/**
 * Command-line flags and environment variables. `NEST_STRATA_*` is the
 * canonical prefix; the legacy `SIMBA_TUI_*` names are still honoured so
 * existing scripts keep working after the rename.
 */
const argv = process.argv.slice(2);

const hasFlag = (flag: string) => argv.includes(flag);

const getOpt = (flag: string): string | undefined => {
  const index = argv.indexOf(flag);

  return index >= 0 ? argv[index + 1] : undefined;
};

const env = (name: string): string | undefined =>
  process.env[`NEST_STRATA_${name}`] ?? process.env[`SIMBA_TUI_${name}`];

export const CLI = {
  overwrite: hasFlag('--yes'),
  runLint: !hasFlag('--no-lint'),
  animated: process.env.CI !== 'true',
  repo: getOpt('--repo') ?? env('REPO'),
  model: getOpt('--model') ?? env('AUTO'),
  help: hasFlag('--help') || hasFlag('-h'),
  theme: getOpt('--theme') ?? env('THEME'),
  dryRun: hasFlag('--dry-run') || env('DRY') === '1',
};

export const FLAGS: { flag: string; description: string }[] = [
  {
    flag: '--repo <path>',
    description: 'Target repository (skips the folder picker start dir)',
  },
  {
    flag: '--model <Name>',
    description: 'Non-interactive: generate every layer for one model',
  },
  {
    flag: '--theme <name>',
    description: 'Color theme (saved as the new default)',
  },
  { flag: '--dry-run', description: 'Render everything, write nothing' },
  {
    flag: '--yes',
    description: 'Overwrite existing files without reviewing them',
  },
  { flag: '--no-lint', description: 'Skip ESLint --fix on generated files' },
  { flag: '-h, --help', description: 'Show this help' },
];

export const ENV_VARS: { flag: string; description: string }[] = [
  { flag: 'NEST_STRATA_AUTO', description: 'Same as --model' },
  { flag: 'NEST_STRATA_REPO', description: 'Same as --repo' },
  { flag: 'NEST_STRATA_THEME', description: 'Same as --theme' },
  { flag: 'NEST_STRATA_DRY=1', description: 'Same as --dry-run' },
  { flag: 'NO_MOTION=1', description: 'Disable animations' },
];
