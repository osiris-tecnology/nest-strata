import { useMemo, useState } from 'react';

import { Box, Text } from 'ink';

import { SearchableSelect } from '@/components/searchable-select';

import { useTheme } from '@/components/ui/theme-provider';
import { type SelectOption } from '@/components/ui/select';

import {
  isFsRoot,
  normalizePath,
  listDirectories,
  parentDirectory,
  isCompatibleRepo,
} from '@/lib/fs-browser';

const SELECT = '__select__';
const UP = '__up__';

export type DirectoryPickerProps = {
  isActive?: boolean;
  /** Directory the browser starts in. */
  initialPath: string;
  windowSize?: number;
  /** Called with the absolute path once the user confirms a compatible repo. */
  onSelect: (path: string) => void;
};

/**
 * Filesystem browser: arrow/Enter to enter a folder, ".." to go up, and a
 * pinned "use this directory" action to confirm the current path. A directory
 * can only be confirmed when it is a scaffolder-compatible repo (has
 * `prisma/schema.prisma` + `src/infrastructure`).
 */
export const DirectoryPicker = ({
  onSelect,
  initialPath,
  isActive = true,
  windowSize = 10,
}: DirectoryPickerProps) => {
  const theme = useTheme();
  const [cwd, setCwd] = useState(() => normalizePath(initialPath));
  const [error, setError] = useState('');

  const entries = useMemo(() => listDirectories(cwd), [cwd]);
  const isCompatible = useMemo(() => isCompatibleRepo(cwd), [cwd]);

  const options = useMemo<SelectOption[]>(
    () => [
      {
        value: SELECT,
        disabled: !isCompatible,
        label: '✓ Usar este diretório',
        hint: isCompatible
          ? 'repo compatível'
          : 'schema/src/infrastructure não encontrados',
      },
      ...(isFsRoot(cwd) ? [] : [{ value: UP, label: '..', hint: 'voltar' }]),
      ...entries.map(entry => ({
        value: entry.path,
        label: `${entry.name}/`,
        hint: entry.isRepo ? '★ repo' : undefined,
      })),
    ],
    [entries, cwd, isCompatible],
  );

  const handleSubmit = (value: string) => {
    if (value === UP) {
      setError('');
      setCwd(parentDirectory(cwd));

      return;
    }

    if (value === SELECT) {
      if (!isCompatibleRepo(cwd)) {
        setError(
          'Diretório incompatível: faltam prisma/schema.prisma e/ou src/infrastructure.',
        );

        return;
      }

      onSelect(cwd);

      return;
    }

    setError('');
    setCwd(value);
  };

  return (
    <Box flexDirection="column">
      <Box gap={1}>
        <Text color={theme.colors.primary}>📁</Text>
        <Text bold>{cwd}</Text>
      </Box>
      <Box marginTop={1}>
        <SearchableSelect
          key={cwd}
          options={options}
          isActive={isActive}
          onSubmit={handleSubmit}
          windowSize={windowSize}
        />
      </Box>
      {error && (
        <Box marginTop={1}>
          <Text color={theme.colors.warning}>{error}</Text>
        </Box>
      )}
    </Box>
  );
};
