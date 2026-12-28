import { existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

export type DirectoryEntry = {
  name: string;
  path: string;
  isRepo: boolean;
};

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

export const listDirectories = (directory: string): DirectoryEntry[] => {
  let entries: string[];

  try {
    entries = readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(entry => entry.name);
  } catch {
    return [];
  }

  return entries
    .sort((first, second) => first.localeCompare(second))
    .map(name => {
      const path = join(directory, name);

      return { name, path, isRepo: isCompatibleRepo(path) };
    });
};

export const parentDirectory = (directory: string): string => {
  const parent = dirname(directory);

  return parent === directory ? directory : parent;
};

export const isFsRoot = (directory: string): boolean =>
  dirname(directory) === directory;

export const normalizePath = (directory: string): string => resolve(directory);
