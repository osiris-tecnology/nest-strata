import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { rm, mkdtemp } from 'node:fs/promises';
import { it, expect, describe, afterAll, beforeAll } from 'bun:test';

const COMMAND = resolve(import.meta.dir, '../dist/index.js');
const MODULE = 'src/infrastructure/http/modules/project';
const HTTP_MODULE = 'src/infrastructure/http/http.module.ts';
const DATABASE_MODULE =
  'src/infrastructure/adapters/persistence/prisma/database.module.ts';

const FIXTURE = {
  'bun.lock': '',
  'i18n/locales/en-US/entities.json': '{ "User": "User" }',
  'src/infrastructure/http/contracts/decorators/contract.decorator.ts': '',
  'package.json': JSON.stringify({ scripts: { 'prisma:generate': 'true' } }),
  [HTTP_MODULE]: `import { Module } from '@nestjs/common';

@Module({
  imports: [],
})
export class HttpModule {}
`,
  [DATABASE_MODULE]: `import { Module } from '@nestjs/common';

@Module({
  providers: [],
  exports: [],
})
export class DatabaseModule {}
`,
  'prisma/schema.prisma': `model Organization {
  id       String    @id @default(uuid(7)) @db.Uuid
  projects Project[]
}

model Project {
  id              String    @id @default(uuid(7)) @db.Uuid
  name            String
  external_code   String    @unique
  description     String?
  budget          Int
  starts_at       DateTime?
  active          Boolean   @default(true)
  organization_id String    @db.Uuid

  created_at DateTime @default(now())
  updated_at DateTime @default(now()) @updatedAt

  organization Organization @relation(fields: [organization_id], references: [id])
}
`,
};

const ALIASES: Record<string, string> = {
  '@test/': 'test/',
  '@domain/': 'src/domain/',
  '@application/': 'src/application/',
  '@infrastructure/': 'src/infrastructure/',
};

const createProject = async () => {
  const project = await mkdtemp(join(tmpdir(), 'nest-strata-'));

  await Promise.all(
    Object.entries(FIXTURE).map(([path, content]) =>
      Bun.write(join(project, path), content),
    ),
  );

  return project;
};

const generate = async (project: string, ...flags: string[]) => {
  const subprocess = Bun.spawn(
    [
      process.execPath,
      COMMAND,
      '--repo',
      project,
      '--model',
      'Project',
      '--no-lint',
      ...flags,
    ],
    {
      stderr: 'pipe',
      stdout: 'pipe',
      env: { ...process.env, CI: 'true', XDG_CONFIG_HOME: project },
    },
  );

  const [output, errors, exitCode] = await Promise.all([
    new Response(subprocess.stdout).text(),
    new Response(subprocess.stderr).text(),
    subprocess.exited,
  ]);

  return { exitCode, output: output + errors };
};

const generatedFiles = async (project: string) => {
  const files = await Array.fromAsync(
    new Bun.Glob('{src,test}/**/*.ts').scan(project),
  );

  return files.filter(path => !(path in FIXTURE)).toSorted();
};

const read = (project: string, path: string) =>
  Bun.file(join(project, path)).text();

const brokenImports = async (project: string, files: string[]) => {
  const transpiler = new Bun.Transpiler({ loader: 'ts' });

  const imports = await Promise.all(
    files.map(async file => {
      const content = await read(project, file);

      transpiler.transformSync(content);

      return [...content.matchAll(/from '(@[^']+)'/g)].map(([, path]) => path);
    }),
  );

  return imports.flat().filter(path => {
    const alias = Object.keys(ALIASES).find(name => path.startsWith(name));

    if (!alias || !/project/i.test(path) || path.includes('/generated/')) {
      return false;
    }

    return !files.includes(`${path.replace(alias, ALIASES[alias])}.ts`);
  });
};

describe.each([
  { flags: [], total: 46, isRest: false },
  { total: 49, isRest: true, flags: ['--rest'] },
])('Generate a model with flags $flags', ({ flags, total, isRest }) => {
  let project: string;
  let files: string[];
  let result: Awaited<ReturnType<typeof generate>>;

  beforeAll(async () => {
    project = await createProject();
    result = await generate(project, ...flags);
    files = await generatedFiles(project);
  }, 30_000);

  afterAll(() => rm(project, { force: true, recursive: true }));

  it('should finish without errors', () => {
    expect(result.exitCode, result.output).toBe(0);
  });

  it('should create every layer', () => {
    expect(files).toHaveLength(total);
    expect(files).toContain('src/domain/entities/project/Project.ts');
    expect(files).toContain(`${MODULE}/contract/project.contract.ts`);
    expect(files).toContain(`${MODULE}/graphql/project.resolver.ts`);
    expect(files).toContain('test/repositories/InMemoryProjectRepository.ts');
    expect(files.includes(`${MODULE}/rest/project.controller.ts`)).toBe(isRest);
    expect(files.includes('test/e2e/modules/projects-rest.test.ts')).toBe(
      isRest,
    );
  });

  it('should create valid files that import each other', async () => {
    expect(await brokenImports(project, files)).toEqual([]);
  });

  it('should register the model in the project', async () => {
    expect(await read(project, HTTP_MODULE)).toContain('    ProjectModule,');
    expect(await read(project, DATABASE_MODULE)).toContain(
      'useClass: PrismaProjectRepository',
    );
    expect(
      await Bun.file(join(project, 'i18n/locales/en-US/entities.json')).json(),
    ).toEqual({ User: 'User', Project: 'Project' });

    const module = await read(project, `${MODULE}/project.module.ts`);

    expect(module.includes('controllers: [ProjectController]')).toBe(isRest);
  });

  it('should filter the in-memory repository by id and unique fields', async () => {
    const repository = await read(
      project,
      'test/repositories/InMemoryProjectRepository.ts',
    );

    expect(repository).toContain('currentProject.id === parameters.where.id');
    expect(repository).toContain(
      'currentProject.externalCode === parameters.where.external_code',
    );
  });

  it('should keep the files that already exist', async () => {
    const entity = 'src/domain/entities/project/Project.ts';

    await Bun.write(join(project, entity), 'edited');

    const { exitCode } = await generate(project, ...flags);

    expect(exitCode).toBe(0);
    expect(await read(project, entity)).toBe('edited');
  }, 30_000);
});

describe('Generate in an old project', () => {
  it('should fail when the contracts are missing', async () => {
    const project = await createProject();

    await rm(join(project, 'src/infrastructure/http/contracts'), {
      recursive: true,
    });

    const { output, exitCode } = await generate(project);

    await rm(project, { force: true, recursive: true });

    expect(exitCode).toBe(1);
    expect(output).toContain('Update NestJs-Boilerplate');
  }, 30_000);
});
