import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

import { type ThemeName } from '@/lib/themes';

export type GenMode = 'full' | 'partial';

export type TuiConfig = {
  lastRepo?: string;
  runLint?: boolean;
  theme?: ThemeName;
  lastMode?: GenMode;
  lastModels?: Record<string, string[]>;
};

const configBase = (): string =>
  process.env.XDG_CONFIG_HOME || join(homedir(), '.config');

const configPath = (): string =>
  join(configBase(), 'nest-strata', 'config.json');

const legacyConfigPath = (): string =>
  join(configBase(), 'simba-tui', 'config.json');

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
  } catch {}
};
