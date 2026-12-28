# 🏗️ nest-strata

[![npm](https://img.shields.io/npm/v/@osiris-labs/nest-strata)](https://www.npmjs.com/package/@osiris-labs/nest-strata)
[![Bun](https://img.shields.io/badge/Bun-1.3%2B-black?logo=bun)](https://bun.sh)

**Turn a Prisma model into a complete NestJS module, right from your terminal.**

Pick a model, review every file and confirm. nest-strata writes the domain, application, infrastructure and test layers, then registers the new module in your project.

```bash
bunx @osiris-labs/nest-strata --repo .
```

> [!IMPORTANT]
> The generated code follows the structure of NestJs-Boilerplate: Bun, Prisma 8, GraphQL and hexagonal architecture. In a project with another structure, the files are created but their imports will not resolve.

## ✨ What you get

One model, such as `Tag`, becomes 38 files:

| Layer          | Files                                                                                 |
| -------------- | ------------------------------------------------------------------------------------- |
| Domain         | Entity and repository port                                                            |
| Application    | Create DTO and 12 use cases: create, update, delete, find, count, paginate and more   |
| Infrastructure | Prisma repository and mapper, GraphQL resolver, model, inputs and args, and presenter |
| Tests          | Unit tests for the entity and every use case, in-memory repository and e2e test       |

Models with an `active` field also get the activate and deactivate use cases.

It also updates `database.module.ts`, `http.module.ts` and the entity names in `i18n/locales`.

## 🚀 Usage

You need Bun 1.3 or newer and a repository with `prisma/schema.prisma`.

To keep the command installed:

```bash
bun add -g @osiris-labs/nest-strata
nest-strata --repo .
```

The menu lets you edit the model's fields, choose which files to generate and see the diff of each file that already exists.

To skip the menu and generate every layer of one model:

```bash
nest-strata --repo . --model Tag
```

This lists every file and exits with code 1 if the generation fails. Files that already exist are kept, unless you pass `--yes`.

### Options

| Option           | What it does                                                          |
| ---------------- | --------------------------------------------------------------------- |
| `--repo <path>`  | Repository to generate into                                           |
| `--model <Name>` | Generates every layer of one model, without the menu                  |
| `--dry-run`      | Shows the result without writing anything                             |
| `--yes`          | Overwrites existing files without review                              |
| `--no-lint`      | Skips `eslint --fix` on the generated files                           |
| `--theme <name>` | `default`, `tokyo-night`, `catppuccin`, `dracula` or `nord`; is saved |
| `--help`         | Lists the options, environment variables and keyboard shortcuts       |

## ✅ After generating

Create and apply the migration, run the tests and update the GraphQL types:

```bash
bun prisma migration plan --name <change>
bun prisma db migrate
bun run test:e2e
bun run graphql:generate
```

## 🛠️ Development

```bash
bun install
bun run dev
bun run check
```

`bun run check` runs the type check, lint, dead code and format checks.

## 📦 Releases

Every push to `main` that passes CI goes through semantic-release, which picks the version from the commit messages, updates `CHANGELOG.md`, publishes to npm and creates the GitHub release.

| Commit                                  | Release |
| --------------------------------------- | ------- |
| `fix:`, `perf:`, `refactor:`, `revert:` | patch   |
| `feat:`                                 | minor   |
| `feat!:` or a `BREAKING CHANGE:` footer | major   |
| anything else                           | none    |

Publishing uses the `NPM_TOKEN` repository secret. To stop depending on it, set `release.yml` as the package's trusted publisher on npm and delete the secret.

## 📄 License

[MIT](LICENSE)
