# nest-strata

Terminal UI that turns Prisma models into NestJS modules with domain, application, infrastructure and test layers.

It targets repositories that follow the structure of NestJs-Boilerplate: Bun, Prisma 8, GraphQL, Better Auth and hexagonal architecture.

## Requirements

- Bun 1.3 or newer
- A repository with `prisma/schema.prisma`

## Usage

```bash
bunx @osiris-labs/nest-strata --repo .
```

Or install it once:

```bash
bun add -g @osiris-labs/nest-strata
nest-strata --repo .
```

Pick the models, review every file and confirm. `nest-strata --help` lists the options.

To skip the menu and generate every layer of one model:

```bash
nest-strata --repo . --model Tag
```

It lists every file and exits with code 1 if anything fails.

## After generating

```bash
bun prisma migration plan --name <change>
bun prisma db migrate
bun run test:e2e
bun run graphql:generate
```

## Development

```bash
bun install
bun run dev
bun run check
```

## Releases

Every push to `main` that passes CI is released by semantic-release: it picks the version from the commit messages, updates `CHANGELOG.md`, publishes to npm and creates the GitHub release.

| Commit                                  | Release |
| --------------------------------------- | ------- |
| `fix:`, `perf:`, `refactor:`, `revert:` | patch   |
| `feat:`                                 | minor   |
| `feat!:` or a `BREAKING CHANGE:` footer | major   |
| anything else                           | none    |

The first release needs an `NPM_TOKEN` repository secret. Once the package exists, you can set `release.yml` as its trusted publisher on npm and delete the secret.
