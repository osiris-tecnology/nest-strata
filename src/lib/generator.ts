import pluralize from 'pluralize';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { dirname, resolve, relative } from 'node:path';
import { camelCase, kebabCase, pascalCase } from 'change-case';
import {
  mkdirSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';

import { type PrismaField, parsePrismaSchema } from '@/lib/prisma-schema';
import {
  getHandlebars,
  type TemplateField,
  buildTemplateFields,
} from '@/lib/handlebars-helpers';

const run = promisify(execFile);

const commandOptions = (cwd: string) => ({ cwd, timeout: 120_000 });

const firstLine = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0];

export type Layer =
  'rest' | 'domain' | 'nestjs' | 'testing' | 'application' | 'infrastructure';

export type GenFile = {
  layer: Layer;
  outPath: string;
  relPath: string;
  template: string;
};

type WriteStatus = 'created' | 'skipped' | 'overwritten';

type PreviewFile = {
  layer: Layer;
  relPath: string;
  exists: boolean;
};

export type GenJob = {
  name: string;
  layers: Layer[];
  fields?: PrismaField[];
  overwritePaths?: string[];
  selectedRelPaths?: null | string[];
};

export type ReviewFile = {
  content: string;
  unchanged: boolean;
  current: null | string;
} & PreviewFile;

export type GenResult = {
  error?: string;
  relPath: string;
  status: 'error' | WriteStatus;
};

type RenderContext = {
  name: string;
  fields: TemplateField[];
};

type UseCase = {
  name: string;
  type: 'single' | 'plural';
};

const USE_CASES: UseCase[] = [
  { name: 'Create', type: 'single' },
  { name: 'Update', type: 'single' },
  { name: 'Delete', type: 'single' },
  { type: 'single', name: 'Activate' },
  { type: 'single', name: 'FindFirst' },
  { type: 'single', name: 'FindUnique' },
  { type: 'plural', name: 'CreateMany' },
  { type: 'single', name: 'Deactivate' },
  { name: 'Count', type: 'plural' },
  { type: 'plural', name: 'FindAll' },
  { type: 'plural', name: 'DeleteMany' },
  { type: 'plural', name: 'UpdateMany' },
  { type: 'plural', name: 'PaginationOffset' },
  { type: 'plural', name: 'PaginationCursor' },
];

const selectUseCases = (fields: PrismaField[]) =>
  fields.some(field => field.name === 'active')
    ? USE_CASES
    : USE_CASES.filter(({ name }) => !name.endsWith('ctivate'));

const useCaseNames = (model: string, { name, type }: UseCase) => {
  const target = pascalCase(type === 'plural' ? pluralize(model) : model);

  return {
    className: `${name}${target}UseCase`,
    folder: `use-cases/${kebabCase(model)}/${kebabCase(name + target)}`,
  };
};

export type Generator = {
  repoRoot: string;
  schemaPath: string;
  listModels: () => string[];
  hasModuleSupport: () => boolean;
  reviewJob: (job: GenJob) => ReviewFile[];
  getModelFields: (name: string) => PrismaField[];
  previewPlan: (name: string, layers: Layer[]) => PreviewFile[];
  renderFile: (file: GenFile, context: RenderContext) => string;
  wireNestModules: (name: string, dryRun?: boolean) => GenResult[];
  runPrismaFormat: () => Promise<{ ok: boolean; message: string }>;
  wireRestController: (name: string, dryRun?: boolean) => GenResult;
  runPrismaGenerate: () => Promise<{ ok: boolean; message: string }>;
  registerI18nEntity: (name: string, dryRun?: boolean) => GenResult[];
  buildContext: (name: string, fieldsOverride?: PrismaField[]) => RenderContext;
  runEslint: (
    relativePaths: string[],
  ) => Promise<{ ok: boolean; message: string }>;
  planFiles: (
    name: string,
    layers: Layer[],
    fields?: PrismaField[],
  ) => GenFile[];
  previewModelFields: (
    name: string,
    fields: PrismaField[],
  ) => { after: string; before: string; changed: boolean };
  writeGenFile: (
    file: GenFile,
    context: RenderContext,
    overwrite: boolean,
    dryRun?: boolean,
  ) => GenResult;
  writeModelFields: (
    name: string,
    fields: PrismaField[],
    dryRun?: boolean,
  ) => { ok: boolean; message: string; changed: boolean };
};

const MODULE_SUPPORT =
  'src/infrastructure/http/contracts/decorators/contract.decorator.ts';

const TEMPLATE_MARKER = 'templates/domain/entities/entity.hbs';

const findTemplatesDirectory = (): string => {
  let directory = dirname(fileURLToPath(import.meta.url));

  while (!existsSync(resolve(directory, TEMPLATE_MARKER))) {
    const parent = dirname(directory);

    if (parent === directory) {
      throw new Error('nest-strata templates not found.');
    }

    directory = parent;
  }

  return resolve(directory, 'templates');
};

const TEMPLATES_DIR = findTemplatesDirectory();

export const createGenerator = (repoRoot: string): Generator => {
  const root = resolve(repoRoot);
  const SCHEMA_PATH = resolve(root, 'prisma/schema.prisma');

  const isBunProject = ['bun.lock', 'bun.lockb'].some(lock =>
    existsSync(resolve(root, lock)),
  );
  const [exec, ...execArgs] = isBunProject ? ['bunx', '--bun'] : ['npx'];
  const packageManager = isBunProject ? 'bun' : 'npm';

  const tpl = (...segments: string[]) => resolve(TEMPLATES_DIR, ...segments);
  const out = (...segments: string[]) => resolve(root, ...segments);

  const listModels = (): string[] =>
    parsePrismaSchema(SCHEMA_PATH)
      .map(candidate => candidate.name)
      .sort((first, second) => first.localeCompare(second));

  const getModelFields = (name: string): PrismaField[] => {
    const model = parsePrismaSchema(SCHEMA_PATH).find(
      candidate => candidate.name === name,
    );
    if (!model) throw new Error(`Model "${name}" not found in schema.`);

    return model.fields;
  };

  const computeModelBlock = (
    name: string,
    fields: PrismaField[],
  ): null | {
    after: string;
    before: string;
    changed: boolean;
    nextSchema: string;
  } => {
    const schema = readFileSync(SCHEMA_PATH, 'utf8');
    const modelNames = new Set(
      [...schema.matchAll(/model (\w+) {/g)].map(([, modelName]) => modelName),
    );

    const originalNames = new Set(
      getModelFields(name).map(field => field.name),
    );
    const editedByName = new Map(fields.map(field => [field.name, field]));

    const fieldNameOf = (line: string): null | string => {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('//')) {
        return null;
      }

      const parts = trimmed.split(/\s+/);
      if (parts.length < 2) return null;
      const cleanType = parts[1].replace('?', '').replace('[]', '');
      if (modelNames.has(cleanType)) return null;

      return parts[0];
    };

    const reconcile = (raw: string, field: PrismaField): string => {
      const indent = /^(\s*)/.exec(raw)?.[1] ?? '  ';
      const parts = raw.trim().split(/\s+/);
      const [origName, origType, ...attributes] = parts;
      const hasUnique = attributes.some(attribute =>
        attribute.startsWith('@unique'),
      );

      if (
        origName === field.name &&
        origType === field.type &&
        hasUnique === field.isUnique
      ) {
        return raw;
      }

      const kept = attributes.filter(
        attribute => !attribute.startsWith('@unique'),
      );
      if (field.isUnique) kept.unshift('@unique');

      return `${indent}${[field.name, field.type, ...kept].join(' ')}`.trimEnd();
    };

    const newFieldLine = (field: PrismaField, indent: string): string => {
      const parts = [field.name, field.type];
      if (field.isUnique) parts.push('@unique');
      if (field.defaultValue) parts.push(`@default(${field.defaultValue})`);

      return `${indent}${parts.join(' ')}`;
    };

    const blockRe = new RegExp(
      `(model\\s+${name}\\s*\\{)([\\s\\S]*?)(^\\})`,
      'm',
    );
    const match = blockRe.exec(schema);
    if (!match) return null;

    const [, open, body, close] = match;
    const lines = body.split('\n');
    const outLines: string[] = [];
    let indent = '  ';
    let lastFieldIndex = -1;

    lines.forEach(raw => {
      const fieldName = fieldNameOf(raw);

      if (fieldName === null) {
        outLines.push(raw);

        return;
      }

      indent = /^(\s*)/.exec(raw)?.[1] || indent;

      if (originalNames.has(fieldName) && !editedByName.has(fieldName)) {
        return;
      }

      const field = editedByName.get(fieldName);
      outLines.push(field ? reconcile(raw, field) : raw);
      lastFieldIndex = outLines.length - 1;
    });

    const newFields = fields.filter(field => !originalNames.has(field.name));

    if (newFields.length > 0) {
      const additions = newFields.map(field => newFieldLine(field, indent));

      if (lastFieldIndex >= 0) {
        outLines.splice(lastFieldIndex + 1, 0, ...additions);
      } else {
        outLines.push(...additions);
      }
    }

    const newBlock = `${open}${outLines.join('\n')}${close}`;
    const nextSchema = schema.replace(blockRe, () => newBlock);

    return {
      nextSchema,
      after: newBlock,
      before: match[0],
      changed: nextSchema !== schema,
    };
  };

  const previewModelFields = (
    name: string,
    fields: PrismaField[],
  ): { after: string; before: string; changed: boolean } => {
    try {
      const block = computeModelBlock(name, fields);
      if (!block) return { after: '', before: '', changed: false };

      return {
        after: block.after,
        before: block.before,
        changed: block.changed,
      };
    } catch {
      return { after: '', before: '', changed: false };
    }
  };

  const writeModelFields = (
    name: string,
    fields: PrismaField[],
    dryRun = false,
  ): { ok: boolean; message: string; changed: boolean } => {
    try {
      const block = computeModelBlock(name, fields);

      if (!block) {
        return {
          ok: false,
          changed: false,
          message: `Model "${name}" not found.`,
        };
      }

      if (block.changed && !dryRun) {
        writeFileSync(SCHEMA_PATH, block.nextSchema);
      }

      const summary = block.changed
        ? `Updated model ${name} in prisma/schema.prisma${dryRun ? ' (dry-run, not written)' : ''}.`
        : `No schema changes for ${name}.`;

      return { ok: true, message: summary, changed: block.changed };
    } catch (error) {
      return {
        ok: false,
        changed: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const hasModuleSupport = () => existsSync(out(MODULE_SUPPORT));

  const planFiles = (
    name: string,
    layers: Layer[],
    fields: PrismaField[] = getModelFields(name),
  ): GenFile[] => {
    const pascalName = pascalCase(name);
    const kebabName = kebabCase(name);
    const kp = kebabCase(pluralize(name));

    const module = `src/infrastructure/http/modules/${kebabName}`;

    const files: GenFile[] = [];
    const add = (layer: Layer, template: string, outPath: string) =>
      files.push({
        layer,
        outPath,
        template,
        relPath: relative(root, outPath),
      });

    const has = (layer: Layer) => layers.includes(layer);

    if (has('domain')) {
      add(
        'domain',
        tpl('domain/entities/entity.hbs'),
        out(`src/domain/entities/${kebabName}/${pascalName}.ts`),
      );
      add(
        'domain',
        tpl('domain/entities/entity.spec.hbs'),
        out(`src/domain/entities/${kebabName}/${pascalName}.spec.ts`),
      );
      add(
        'domain',
        tpl('domain/ports/repository.hbs'),
        out(`src/domain/ports/repositories/${pascalName}Repository.ts`),
      );
    }

    if (has('application')) {
      add(
        'application',
        tpl('application/dtos/createDTO.hbs'),
        out(
          `src/application/dtos/${kebabName}/Create${pascalName}UseCaseDTO.ts`,
        ),
      );

      selectUseCases(fields).forEach(uc => {
        const ucc = camelCase(uc.name);
        const { folder, className } = useCaseNames(name, uc);

        add(
          'application',
          tpl(`application/useCases/${ucc}/${ucc}.hbs`),
          out(`src/application/${folder}/${className}.ts`),
        );
        add(
          'application',
          tpl(`application/useCases/${ucc}/${ucc}.spec.hbs`),
          out(`src/application/${folder}/${className}.spec.ts`),
        );
      });
    }

    if ((has('infrastructure') || has('rest')) && !hasModuleSupport()) {
      throw new Error(
        `${MODULE_SUPPORT} is missing. Update NestJs-Boilerplate and try again.`,
      );
    }

    if (has('infrastructure')) {
      const infra = 'src/infrastructure';
      add(
        'infrastructure',
        tpl('infrastructure/adapters/persistence/prisma/mapper.hbs'),
        out(
          `${infra}/adapters/persistence/prisma/mappers/Prisma${pascalName}Mapper.ts`,
        ),
      );
      add(
        'infrastructure',
        tpl('infrastructure/adapters/persistence/prisma/repository.hbs'),
        out(
          `${infra}/adapters/persistence/prisma/repositories/Prisma${pascalName}Repository.ts`,
        ),
      );

      ['contract', 'input', 'query', 'response'].forEach(role => {
        add(
          'infrastructure',
          tpl(`infrastructure/http/contracts/${role}.hbs`),
          out(`${module}/contract/${kebabName}.${role}.ts`),
        );
      });

      ['resolver', 'model', 'input', 'args'].forEach(role => {
        add(
          'infrastructure',
          tpl(`infrastructure/http/graphql/${role}.hbs`),
          out(`${module}/graphql/${kebabName}.${role}.ts`),
        );
      });

      add(
        'infrastructure',
        tpl('infrastructure/http/module.hbs'),
        out(`${module}/${kebabName}.module.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/presenter.hbs'),
        out(`${module}/presenter/${kebabName}.presenter.ts`),
      );

      add(
        'infrastructure',
        tpl('test/in-memory-repository.hbs'),
        out(`test/repositories/InMemory${pascalName}Repository.ts`),
      );
    }

    if (has('rest')) {
      add(
        'rest',
        tpl('infrastructure/http/contracts/page.hbs'),
        out(`${module}/contract/${kebabName}.page.ts`),
      );
      add(
        'rest',
        tpl('infrastructure/http/rest/controller.hbs'),
        out(`${module}/rest/${kebabName}.controller.ts`),
      );
      add(
        'rest',
        tpl('test/e2e-rest.test.hbs'),
        out(`test/e2e/modules/${kp}-rest.test.ts`),
      );
    }

    if (has('testing')) {
      add(
        'testing',
        tpl('test/e2e.test.hbs'),
        out(`test/e2e/modules/${kp}.test.ts`),
      );
    }

    return files;
  };

  const previewPlan = (name: string, layers: Layer[]): PreviewFile[] =>
    planFiles(name, layers).map(file => ({
      layer: file.layer,
      relPath: file.relPath,
      exists: existsSync(file.outPath),
    }));

  const buildContext = (
    name: string,
    fieldsOverride?: PrismaField[],
  ): RenderContext => {
    const fields = fieldsOverride ?? getModelFields(name);

    return { name, fields: buildTemplateFields(fields) };
  };

  const renderFile = (file: GenFile, context: RenderContext): string => {
    const hbs = getHandlebars();
    const source = readFileSync(file.template, 'utf8');

    return hbs.compile(source, { noEscape: true })(context);
  };

  const writeGenFile = (
    file: GenFile,
    context: RenderContext,
    overwrite: boolean,
    dryRun = false,
  ): GenResult => {
    try {
      const didExist = existsSync(file.outPath);

      if (didExist && !overwrite) {
        return { status: 'skipped', relPath: file.relPath };
      }

      const content = renderFile(file, context);

      if (!dryRun) {
        mkdirSync(dirname(file.outPath), { recursive: true });
        writeFileSync(file.outPath, content);
      }

      return {
        relPath: file.relPath,
        status: didExist ? 'overwritten' : 'created',
      };
    } catch (error) {
      return {
        status: 'error',
        relPath: file.relPath,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const wireNestModules = (name: string, dryRun = false): GenResult[] => {
    const results: GenResult[] = [];
    const pascalName = pascalCase(name);
    const kebabName = kebabCase(name);

    const databasePath = out(
      'src/infrastructure/adapters/persistence/prisma/database.module.ts',
    );
    const databaseModulePath = relative(root, databasePath);

    try {
      if (!existsSync(databasePath)) {
        results.push({
          status: 'skipped',
          error: 'file not found',
          relPath: databaseModulePath,
        });
      } else {
        let content = readFileSync(databasePath, 'utf8');

        if (content.includes(`Prisma${pascalName}Repository`)) {
          results.push({ status: 'skipped', relPath: databaseModulePath });
        } else {
          const importBlock = `import { ${pascalName}Repository } from '@domain/ports/repositories/${pascalName}Repository';\nimport { Prisma${pascalName}Repository } from '@infrastructure/adapters/persistence/prisma/repositories/Prisma${pascalName}Repository';`;
          const providerBlock = `    {\n      provide: ${pascalName}Repository,\n      useClass: Prisma${pascalName}Repository,\n    },`;
          content = content.replace(
            /import { Module } from '@nestjs\/common';/,
            `$&\n${importBlock}`,
          );
          content = content.replace(
            /providers:\s*\[((?:.|\n)*?)\]/m,
            (_m, inner) =>
              `providers: [${inner.trimEnd()}\n${providerBlock}\n  ]`,
          );
          content = content.replace(
            /exports:\s*\[((?:.|\n)*?)\]/m,
            (_m, inner) =>
              `exports: [${inner.trimEnd()}\n    ${pascalName}Repository,\n  ]`,
          );
          if (!dryRun) writeFileSync(databasePath, content);
          results.push({ status: 'overwritten', relPath: databaseModulePath });
        }
      }
    } catch (error) {
      results.push({
        status: 'error',
        relPath: databaseModulePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const httpPath = out('src/infrastructure/http/http.module.ts');
    const httpModulePath = relative(root, httpPath);

    try {
      if (!existsSync(httpPath)) {
        results.push({
          status: 'skipped',
          relPath: httpModulePath,
          error: 'file not found',
        });
      } else {
        let content = readFileSync(httpPath, 'utf8');

        if (content.includes(`${pascalName}Module`)) {
          results.push({ status: 'skipped', relPath: httpModulePath });
        } else {
          content = content
            .replace(
              /import { Module } from '@nestjs\/common';/,
              `$&\nimport { ${pascalName}Module } from '@infrastructure/http/modules/${kebabName}/${kebabName}.module';`,
            )
            .replace(
              /imports:\s*\[([^\]]*)\]/,
              (_match, inner: string) =>
                `imports: [${inner.trimEnd()}\n    ${pascalName}Module,\n  ]`,
            );

          if (!content.includes(`    ${pascalName}Module,`)) {
            throw new Error('no imports list to add the module to');
          }

          if (!dryRun) writeFileSync(httpPath, content);
          results.push({ status: 'overwritten', relPath: httpModulePath });
        }
      }
    } catch (error) {
      results.push({
        status: 'error',
        relPath: httpModulePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return results;
  };

  const wireRestController = (name: string, dryRun = false): GenResult => {
    const kebabName = kebabCase(name);
    const className = `${pascalCase(name)}Controller`;
    const folder = `src/infrastructure/http/modules/${kebabName}`;
    const modulePath = out(`${folder}/${kebabName}.module.ts`);
    const moduleRelativePath = relative(root, modulePath);

    try {
      if (dryRun && !existsSync(modulePath)) {
        return { status: 'overwritten', relPath: moduleRelativePath };
      }

      const content = readFileSync(modulePath, 'utf8');

      if (content.includes(className)) {
        return { status: 'skipped', relPath: moduleRelativePath };
      }

      const next = content
        .replace(
          /import { Module } from '@nestjs\/common';/,
          `$&\nimport { ${className} } from '@infrastructure/http/modules/${kebabName}/rest/${kebabName}.controller';`,
        )
        .replace('@Module({', `$&\n  controllers: [${className}],`);

      if (!next.includes(`controllers: [${className}]`)) {
        throw new Error('no @Module() to add the REST controller to');
      }

      if (!dryRun) writeFileSync(modulePath, next);

      return { status: 'overwritten', relPath: moduleRelativePath };
    } catch (error) {
      return {
        status: 'error',
        relPath: moduleRelativePath,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const reviewJob = (job: GenJob): ReviewFile[] => {
    const context = buildContext(job.name, job.fields);
    let files = planFiles(job.name, job.layers, job.fields);

    if (job.selectedRelPaths) {
      const allow = new Set(job.selectedRelPaths);
      files = files.filter(file => allow.has(file.relPath));
    }

    return files.map(file => {
      const isPresent = existsSync(file.outPath);
      const current = isPresent ? readFileSync(file.outPath, 'utf8') : null;
      const content = renderFile(file, context);

      return {
        content,
        current,
        layer: file.layer,
        exists: isPresent,
        relPath: file.relPath,
        unchanged: current === content,
      };
    });
  };

  const runEslint = async (
    relativePaths: string[],
  ): Promise<{ ok: boolean; message: string }> => {
    const existing = relativePaths.filter(path =>
      existsSync(resolve(root, path)),
    );

    if (existing.length === 0) {
      return { ok: true, message: 'No files to lint.' };
    }

    try {
      await run(
        exec,
        [...execArgs, 'eslint', ...existing, '--fix', '--no-warn-ignored'],
        commandOptions(root),
      );

      return { ok: true, message: `Linted ${existing.length} files.` };
    } catch (error) {
      return {
        ok: false,
        message: `Lint finished with warnings: ${firstLine(error)}`,
      };
    }
  };

  const hasPackageScript = (name: string) => {
    try {
      const packageJson = JSON.parse(
        readFileSync(resolve(root, 'package.json'), 'utf8'),
      ) as { scripts?: Record<string, string> };

      return Boolean(packageJson.scripts?.[name]);
    } catch {
      return false;
    }
  };

  const runPrismaFormat = async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (!existsSync(SCHEMA_PATH)) {
      return { ok: true, message: 'No schema to format.' };
    }

    try {
      await (hasPackageScript('prisma:format')
        ? run(packageManager, ['run', 'prisma:format'], commandOptions(root))
        : run(exec, [...execArgs, 'prisma', 'format'], commandOptions(root)));

      return { ok: true, message: 'Formatted prisma/schema.prisma.' };
    } catch (error) {
      return {
        ok: false,
        message: `prisma format skipped: ${firstLine(error)}`,
      };
    }
  };

  const runPrismaGenerate = async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (!existsSync(SCHEMA_PATH)) {
      return { ok: true, message: 'No schema to generate.' };
    }

    try {
      const hasScript = hasPackageScript('prisma:generate');

      await (hasScript
        ? run(packageManager, ['run', 'prisma:generate'], commandOptions(root))
        : run(exec, [...execArgs, 'prisma', 'generate'], commandOptions(root)));

      return {
        ok: true,
        message: hasScript
          ? 'Ran prisma:generate.'
          : 'Generated Prisma client.',
      };
    } catch (error) {
      return {
        ok: false,
        message: `prisma generate failed: ${firstLine(error)}`,
      };
    }
  };

  const registerI18nEntity = (name: string, dryRun = false): GenResult[] => {
    const pascalName = pascalCase(name);
    const localesDirectory = out('i18n/locales');

    if (!existsSync(localesDirectory)) return [];

    const results: GenResult[] = readdirSync(localesDirectory)
      .map(locale => resolve(localesDirectory, locale, 'entities.json'))
      .filter(localePath => existsSync(localePath))
      .map(localePath => {
        const relativePath = relative(root, localePath);

        try {
          const entities = JSON.parse(
            readFileSync(localePath, 'utf8'),
          ) as Record<string, string>;

          if (Object.hasOwn(entities, pascalName)) {
            return { relPath: relativePath, status: 'skipped' as const };
          }

          const sorted = Object.fromEntries(
            Object.entries({ ...entities, [pascalName]: pascalName }).sort(
              ([first], [second]) => first.localeCompare(second),
            ),
          );

          if (!dryRun) {
            writeFileSync(localePath, `${JSON.stringify(sorted, null, 2)}\n`);
          }

          return { relPath: relativePath, status: 'overwritten' as const };
        } catch (error) {
          return {
            relPath: relativePath,
            status: 'error' as const,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      });

    const typesPath = out('i18n/generated/index.ts');

    if (existsSync(typesPath)) {
      const typesRelativePath = relative(root, typesPath);
      const types = readFileSync(typesPath, 'utf8');
      const blockOpen = '"entities": {\n';
      const blockStart = types.indexOf(blockOpen);

      if (blockStart === -1) {
        results.push({
          status: 'skipped',
          relPath: typesRelativePath,
          error: 'no entities block',
        });
      } else {
        const bodyStart = blockStart + blockOpen.length;
        const body = types.slice(bodyStart, types.indexOf('};', bodyStart));
        const entityLine = `        "${pascalName}": string;\n`;

        if (body.includes(`"${pascalName}": string;`)) {
          results.push({ status: 'skipped', relPath: typesRelativePath });
        } else {
          if (!dryRun) {
            writeFileSync(
              typesPath,
              types.slice(0, bodyStart) + entityLine + types.slice(bodyStart),
            );
          }

          results.push({ status: 'overwritten', relPath: typesRelativePath });
        }
      }
    }

    return results;
  };

  return {
    planFiles,
    reviewJob,
    runEslint,
    listModels,
    renderFile,
    previewPlan,
    buildContext,
    writeGenFile,
    repoRoot: root,
    getModelFields,
    wireNestModules,
    runPrismaFormat,
    writeModelFields,
    hasModuleSupport,
    runPrismaGenerate,
    wireRestController,
    registerI18nEntity,
    previewModelFields,
    schemaPath: SCHEMA_PATH,
  };
};
