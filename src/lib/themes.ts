import { type Theme } from '@/components/ui/types';

import { nordTheme } from '@/lib/terminal-themes/nord';
import { defaultTheme } from '@/lib/terminal-themes/default';
import { draculaTheme } from '@/lib/terminal-themes/dracula';
import { catppuccinTheme } from '@/lib/terminal-themes/catppuccin';
import { tokyoNightTheme } from '@/lib/terminal-themes/tokyo-night';

export const THEMES = {
  'default': defaultTheme,
  'tokyo-night': tokyoNightTheme,
  'catppuccin': catppuccinTheme,
  'dracula': draculaTheme,
  'nord': nordTheme,
} satisfies Record<string, Theme>;

export type ThemeName = keyof typeof THEMES;

export const THEME_NAMES = Object.keys(THEMES) as ThemeName[];

export const isThemeName = (value: string | undefined): value is ThemeName =>
  value !== undefined && value in THEMES;
