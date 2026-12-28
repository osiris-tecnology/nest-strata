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
