import { existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

export type DirectoryEntry = {
  name: string;
  path: string;
  /** True when the directory looks like a scaffolder-compatible repo. */
  isRepo: boolean;
};

/**
 * A directory is a valid generation target when it has a Prisma schema and the
 * hexagonal `src/infrastructure` layer the generated code is wired into.
 */
export const isCompatibleRepo = (directory: string): boolean => {
  try {
    return (
      existsSync(join(directory, 'prisma', 'schema.prisma')) &&
      existsSync(join(directory, 'src', 'infrastructure'))
    );
  } catch {
    return false;
  }
};

/** Lists immediate sub-directories (hidden ones omitted), sorted by name. */
export const listDirectories = (directory: string): DirectoryEntry[] => {
  let entries: string[];

  try {
    entries = readdirSync(directory, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .map(d => d.name);
  } catch {
    return [];
  }

  return entries
    .sort((a, b) => a.localeCompare(b))
    .map(name => {
      const path = join(directory, name);

      return { name, path, isRepo: isCompatibleRepo(path) };
    });
};

/** Absolute parent directory, or the same path when already at the fs root. */
export const parentDirectory = (directory: string): string => {
  const parent = dirname(directory);

  return parent === directory ? directory : parent;
};

export const isFsRoot = (directory: string): boolean =>
  dirname(directory) === directory;

export const normalizePath = (directory: string): string => resolve(directory);
