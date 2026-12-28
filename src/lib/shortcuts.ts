import { type Shortcut } from '@/components/ui/keyboard-shortcuts';

/**
 * Key bindings per screen. Each screen renders its own map with `<Help compact>`
 * and `--help` lists all of them, so hints and docs never drift apart.
 */
export const KEYMAPS = {
  'Repository': {
    type: 'filter folders',
    Enter: 'open / use folder',
    Tab: 'type a path instead',
  },
  'Repository path': {
    Enter: 'use path',
    Tab: 'autocomplete',
    Esc: 'back to browser',
  },
  'Models': {
    Esc: 'back',
    Space: 'toggle',
    Enter: 'confirm',
  },
  'Fields': {
    'Esc': 'back',
    '↑/↓': 'move',
    'Enter': 'choose',
  },
  'Field form': {
    'Tab': 'next input',
    'Space': 'toggle',
    '←/→': 'change type',
    'Ctrl+S': 'save field',
    'Esc': 'cancel',
  },
  'Strategy': {
    'Esc': 'back',
    '↑/↓': 'move',
    'Enter': 'choose',
  },
  'File selection': {
    'Space': 'toggle',
    '←/→': 'collapse / expand',
    'Enter': 'confirm',
    'Esc': 'back',
  },
  'Review': {
    'Esc': 'back',
    '↑/↓': 'move',
    'g': 'generate',
    'a': 'write all',
    '←/→': 'switch tab',
    'Enter': 'expand diff',
    'y / n': 'write / skip file',
  },
  'Review · Code': {
    'Enter': 'open file',
    '←/→': 'switch tab',
    'Esc': 'back to list',
    '↑/↓': 'pick file / scroll',
  },
  'Done': {
    'q': 'quit',
    '↑/↓': 'scroll results',
  },
} satisfies Record<string, Record<string, string>>;

export const SHORTCUTS: Shortcut[] = Object.entries(KEYMAPS).flatMap(
  ([category, map]) =>
    Object.entries(map).map(([key, description]) => ({
      key,
      category,
      description,
    })),
);
