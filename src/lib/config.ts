import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

import { type ThemeName } from '@/lib/themes';

export type GenMode = 'full' | 'partial';

/** User preferences persisted between runs. */
export type TuiConfig = {
  /** Last repository root the user generated into. */
  lastRepo?: string;
  /** Whether ESLint --fix ran last time (informational). */
  runLint?: boolean;
  /** Color theme, set via --theme. */
  theme?: ThemeName;
  /** Last generation strategy chosen. */
  lastMode?: GenMode;
  /** Last models selected, keyed by repo root. */
  lastModels?: Record<string, string[]>;
};

const configBase = (): string =>
  process.env.XDG_CONFIG_HOME || join(homedir(), '.config');

const configPath = (): string =>
  join(configBase(), 'nest-strata', 'config.json');

/** Pre-rename location, read once so existing preferences carry over. */
const legacyConfigPath = (): string =>
  join(configBase(), 'simba-tui', 'config.json');

/** Loads persisted config; returns an empty object if missing/invalid. */
export const loadConfig = (): TuiConfig => {
  try {
    let path = configPath();
    if (!existsSync(path)) path = legacyConfigPath();
    if (!existsSync(path)) return {};

    const parsed = JSON.parse(readFileSync(path, 'utf8'));

    return typeof parsed === 'object' && parsed !== null
      ? (parsed as TuiConfig)
      : {};
  } catch {
    return {};
  }
};

/** Merges a partial update into the persisted config (best-effort). */
export const saveConfig = (patch: Partial<TuiConfig>): void => {
  try {
    const path = configPath();
    const current = loadConfig();
    const next: TuiConfig = { ...current, ...patch };

    if (patch.lastModels) {
      next.lastModels = { ...current.lastModels, ...patch.lastModels };
    }

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
  } catch {
    /* preferences are best-effort; never block generation */
  }
};
