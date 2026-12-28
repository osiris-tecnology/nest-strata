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
  'domain' | 'nestjs' | 'testing' | 'application' | 'infrastructure';

export type GenFile = {
  layer: Layer;
  /** Absolute output path. */
  outPath: string;
  /** Repo-relative output path (for display). */
  relPath: string;
  /** Absolute path to the .hbs template. */
  template: string;
};

type WriteStatus = 'created' | 'skipped' | 'overwritten';

type PreviewFile = {
  layer: Layer;
  relPath: string;
  /** true when the target file already exists on disk. */
  exists: boolean;
};

/** A single model's generation request (used for multi-model runs). */
export type GenJob = {
  name: string;
  layers: Layer[];
  /** Edited fields to persist/generate with; omit to use the schema as-is. */
  fields?: PrismaField[];
  /** Existing files approved for overwrite in the review step. */
  overwritePaths?: string[];
  /** Restrict output to these repo-relative paths; null/omitted = all planned. */
  selectedRelPaths?: null | string[];
};

/** A planned file rendered in memory, compared against what is on disk. */
export type ReviewFile = {
  /** Rendered output. */
  content: string;
  /** Exists and would be rewritten with identical content. */
  unchanged: boolean;
  /** Current file content, when it exists. */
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

/** Activate/Deactivate only make sense for models with an `active` column. */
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
  /** Absolute path to the target repository. */
  repoRoot: string;
  /** Absolute path to the target repo's `prisma/schema.prisma`. */
  schemaPath: string;
  listModels: () => string[];
  /** Renders a job's files in memory for review; nothing is written. */
  reviewJob: (job: GenJob) => ReviewFile[];
  /** Returns the parsed Prisma fields for a model (relations excluded). */
  getModelFields: (name: string) => PrismaField[];
  /** Like planFiles, but annotates each file with whether it already exists. */
  previewPlan: (name: string, layers: Layer[]) => PreviewFile[];
  renderFile: (file: GenFile, context: RenderContext) => string;
  wireNestModules: (name: string, dryRun?: boolean) => GenResult[];
  /** Runs `prisma format` on the target repo (best-effort). */
  runPrismaFormat: () => Promise<{ ok: boolean; message: string }>;
  /**
   * Regenerates the Prisma client and GraphQL inputs (the repo's
   * `prisma:generate` script when present), so generated args/inputs resolve.
   */
  runPrismaGenerate: () => Promise<{ ok: boolean; message: string }>;
  /** Idempotently adds the entity name to every `i18n/locales/<locale>/entities.json`. */
  registerI18nEntity: (name: string, dryRun?: boolean) => GenResult[];
  /**
   * Builds the render context for a model. Pass `fieldsOverride` to render with
   * an edited field set (from the TUI field editor) instead of the fields
   * currently declared in `schema.prisma`.
   */
  buildContext: (name: string, fieldsOverride?: PrismaField[]) => RenderContext;
  runEslint: (
    relativePaths: string[],
  ) => Promise<{ ok: boolean; message: string }>;
  planFiles: (
    name: string,
    layers: Layer[],
    fields?: PrismaField[],
  ) => GenFile[];
  /** Computes the model block before/after the edits without writing. */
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
  /**
   * Persists an edited field set back into the model block in
   * `prisma/schema.prisma`. Performs surgical, attribute-preserving edits:
   * adds new fields, removes deleted ones and updates name/type/optionality/
   * `@unique` on kept fields while leaving untracked attributes (`@id`,
   * `@relation`, `@db.*`, existing `@default(...)`, comments) intact.
   */
  writeModelFields: (
    name: string,
    fields: PrismaField[],
    dryRun?: boolean,
  ) => { ok: boolean; message: string; changed: boolean };
};

const TEMPLATE_MARKER = 'templates/domain/entities/entity.hbs';

/**
 * Templates ship with nest-strata, so target repos need no local copy. Walks up
 * from this module because it runs both from `src/lib` and bundled in `dist`.
 */
const findTemplatesDirectory = (): string => {
  let directory = dirname(fileURLToPath(import.meta.url));

  while (!existsSync(resolve(directory, TEMPLATE_MARKER))) {
    const parent = dirname(directory);

    if (parent === directory)
      throw new Error('nest-strata templates not found.');

    directory = parent;
  }

  return resolve(directory, 'templates');
};

const TEMPLATES_DIR = findTemplatesDirectory();

/**
 * Builds a generator bound to a specific repository root. Schema and output
 * paths are derived from `repoRoot`, so the same TUI can scaffold into any
 * scaffolder-compatible repo the user selects.
 */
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
      .map(m => m.name)
      .sort((a, b) => a.localeCompare(b));

  const getModelFields = (name: string): PrismaField[] => {
    const model = parsePrismaSchema(SCHEMA_PATH).find(m => m.name === name);
    if (!model) throw new Error(`Model "${name}" not found in schema.`);

    return model.fields;
  };

  /**
   * Pure computation of the edited model block. Reads the current schema and
   * returns the model block before/after the edits plus the full rewritten
   * schema — without touching disk.
   */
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
      [...schema.matchAll(/model (\w+) {/g)].map(([, n]) => n),
    );

    // Original scalar/enum field names for this model (relations excluded).
    const originalNames = new Set(getModelFields(name).map(f => f.name));
    const editedByName = new Map(fields.map(f => [f.name, f]));

    // A body line is a "managed field" line when it declares a scalar/enum
    // column (not a relation, attribute, comment or blank line).
    const fieldNameOf = (line: string): null | string => {
      const t = line.trim();
      if (!t || t.startsWith('@') || t.startsWith('//')) return null;
      const parts = t.split(/\s+/);
      if (parts.length < 2) return null;
      const cleanType = parts[1].replace('?', '').replace('[]', '');
      // Relations are not managed fields.
      if (modelNames.has(cleanType)) return null;

      return parts[0];
    };

    const reconcile = (raw: string, field: PrismaField): string => {
      const indent = /^(\s*)/.exec(raw)?.[1] ?? '  ';
      const parts = raw.trim().split(/\s+/);
      const [origName, origType, ...attributes] = parts;
      const hasUnique = attributes.some(a => a.startsWith('@unique'));

      if (
        origName === field.name &&
        origType === field.type &&
        hasUnique === field.isUnique
      ) {
        // Nothing tracked changed → keep original formatting.
        return raw;
      }

      const kept = attributes.filter(a => !a.startsWith('@unique'));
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

      // Deleted: an original field no longer present in the edited set.
      if (originalNames.has(fieldName) && !editedByName.has(fieldName)) {
        return;
      }

      const field = editedByName.get(fieldName);
      outLines.push(field ? reconcile(raw, field) : raw);
      lastFieldIndex = outLines.length - 1;
    });

    // Append fields that did not exist in the original model.
    const newFields = fields.filter(f => !originalNames.has(f.name));

    if (newFields.length > 0) {
      const additions = newFields.map(f => newFieldLine(f, indent));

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
      const r = computeModelBlock(name, fields);
      if (!r) return { after: '', before: '', changed: false };

      return { after: r.after, before: r.before, changed: r.changed };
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
      const r = computeModelBlock(name, fields);

      if (!r) {
        return {
          ok: false,
          changed: false,
          message: `Model "${name}" not found.`,
        };
      }

      if (r.changed && !dryRun) writeFileSync(SCHEMA_PATH, r.nextSchema);

      const summary = r.changed
        ? `Updated model ${name} in prisma/schema.prisma${dryRun ? ' (dry-run, not written)' : ''}.`
        : `No schema changes for ${name}.`;

      return { ok: true, message: summary, changed: r.changed };
    } catch (error) {
      return {
        ok: false,
        changed: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  };

  /** Plans every file a model's selected layers produce, mapped to its template. */
  const planFiles = (
    name: string,
    layers: Layer[],
    fields: PrismaField[] = getModelFields(name),
  ): GenFile[] => {
    const p = pascalCase(name);
    const k = kebabCase(name);
    const kp = kebabCase(pluralize(name));

    const files: GenFile[] = [];
    const add = (layer: Layer, template: string, outPath: string) =>
      files.push({
        layer,
        outPath,
        template,
        relPath: relative(root, outPath),
      });

    const has = (l: Layer) => layers.includes(l);

    if (has('domain')) {
      add(
        'domain',
        tpl('domain/entities/entity.hbs'),
        out(`src/domain/entities/${k}/${p}.ts`),
      );
      add(
        'domain',
        tpl('domain/entities/entity.spec.hbs'),
        out(`src/domain/entities/${k}/${p}.spec.ts`),
      );
      add(
        'domain',
        tpl('domain/ports/repository.hbs'),
        out(`src/domain/ports/repositories/${p}Repository.ts`),
      );
    }

    if (has('application')) {
      add(
        'application',
        tpl('application/dtos/createDTO.hbs'),
        out(`src/application/dtos/${k}/Create${p}UseCaseDTO.ts`),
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

    if (has('infrastructure')) {
      const infra = 'src/infrastructure';
      add(
        'infrastructure',
        tpl('infrastructure/adapters/persistence/prisma/mapper.hbs'),
        out(`${infra}/adapters/persistence/prisma/mappers/Prisma${p}Mapper.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/adapters/persistence/prisma/repository.hbs'),
        out(
          `${infra}/adapters/persistence/prisma/repositories/Prisma${p}Repository.ts`,
        ),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/dtos/response.hbs'),
        out(`${infra}/http/dtos/${k}/${p}ResponseDTO.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/graphql/resolver.hbs'),
        out(`${infra}/http/graphql/resolvers/${k}.resolver.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/graphql/model.hbs'),
        out(`${infra}/http/graphql/models/${k}.model.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/graphql/input.hbs'),
        out(`${infra}/http/graphql/inputs/${k}.input.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/graphql/args.hbs'),
        out(`${infra}/http/graphql/args/${k}.args.ts`),
      );
      add(
        'infrastructure',
        tpl('infrastructure/http/presenter.hbs'),
        out(`${infra}/http/presenters/${p}Presenter.ts`),
      );
      add(
        'infrastructure',
        tpl('test/in-memory-repository.hbs'),
        out(`test/repositories/InMemory${p}Repository.ts`),
      );
    }

    if (has('testing')) {
      add('testing', tpl('test/e2e.test.hbs'), out(`test/e2e/${kp}.test.ts`));
    }

    return files;
  };

  const previewPlan = (name: string, layers: Layer[]): PreviewFile[] =>
    planFiles(name, layers).map(f => ({
      layer: f.layer,
      relPath: f.relPath,
      exists: existsSync(f.outPath),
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

  /** Idempotently wires the generated repository into DatabaseModule + HTTPModule. */
  const wireNestModules = (name: string, dryRun = false): GenResult[] => {
    const results: GenResult[] = [];
    const p = pascalCase(name);
    const k = kebabCase(name);

    // DatabaseModule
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

        if (content.includes(`Prisma${p}Repository`)) {
          results.push({ status: 'skipped', relPath: databaseModulePath });
        } else {
          const importBlock = `import { ${p}Repository } from '@domain/ports/repositories/${p}Repository';\nimport { Prisma${p}Repository } from '@infrastructure/adapters/persistence/prisma/repositories/Prisma${p}Repository';`;
          const providerBlock = `    {\n      provide: ${p}Repository,\n      useClass: Prisma${p}Repository,\n    },`;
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
              `exports: [${inner.trimEnd()}\n    ${p}Repository,\n  ]`,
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

    // HTTPModule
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

        if (content.includes(`${p}Resolver`)) {
          results.push({ status: 'skipped', relPath: httpModulePath });
        } else {
          const useCases = selectUseCases(getModelFields(name)).map(uc =>
            useCaseNames(name, uc),
          );
          const importLines = [
            `import { ${p}Resolver } from '@infrastructure/http/graphql/resolvers/${k}.resolver';`,
            ...useCases.map(
              ({ folder, className }) =>
                `import { ${className} } from '@application/${folder}/${className}';`,
            ),
          ].join('\n');
          const providerBlock = [
            `${p}Resolver`,
            ...useCases.map(({ className }) => className),
          ]
            .map(provider => `${provider},`)
            .join('\n');

          content = content.replace(
            /import { Module } from '@nestjs\/common';/,
            `$&\n${importLines}`,
          );
          content = content.replace(
            /providers:\s*\[((?:.|\n)*?)\]/m,
            (_m, inner) =>
              `providers: [${inner.trimEnd()}\n${providerBlock}\n  ]`,
          );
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

  const reviewJob = (job: GenJob): ReviewFile[] => {
    const context = buildContext(job.name, job.fields);
    let files = planFiles(job.name, job.layers, job.fields);

    if (job.selectedRelPaths) {
      const allow = new Set(job.selectedRelPaths);
      files = files.filter(f => allow.has(f.relPath));
    }

    return files.map(f => {
      const isPresent = existsSync(f.outPath);
      const current = isPresent ? readFileSync(f.outPath, 'utf8') : null;
      const content = renderFile(f, context);

      return {
        content,
        current,
        layer: f.layer,
        exists: isPresent,
        relPath: f.relPath,
        unchanged: current === content,
      };
    });
  };

  /** Runs `eslint --fix` on the generated files (best-effort). */
  const runEslint = async (
    relativePaths: string[],
  ): Promise<{ ok: boolean; message: string }> => {
    const existing = relativePaths.filter(path =>
      existsSync(resolve(root, path)),
    );

    if (existing.length === 0)
      return { ok: true, message: 'No files to lint.' };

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

  /** Runs `prisma:format` (or `prisma format`) to normalise the schema (best-effort). */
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
    const p = pascalCase(name);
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

          if (Object.hasOwn(entities, p)) {
            return { relPath: relativePath, status: 'skipped' as const };
          }

          const sorted = Object.fromEntries(
            Object.entries({ ...entities, [p]: p }).sort(([a], [b]) =>
              a.localeCompare(b),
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

    // nestjs-i18n only regenerates its typings on boot, so patch them too or
    // `this.i18n.t('entities.<Name>')` fails to typecheck until the app runs.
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
        const entityLine = `        "${p}": string;\n`;

        if (body.includes(`"${p}": string;`)) {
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
    runPrismaGenerate,
    registerI18nEntity,
    previewModelFields,
    schemaPath: SCHEMA_PATH,
  };
};
