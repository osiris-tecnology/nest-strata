import { useMemo, useState } from 'react';

import { Box, Text } from 'ink';

import { useTheme } from '@/components/ui/theme-provider';
import { Select, type SelectOption } from '@/components/ui/select';

import { useInput } from '@/hooks/use-input';

export type SearchableSelectProps = {
  isActive?: boolean;
  windowSize?: number;
  options: SelectOption[];
  onSubmit: (value: string) => void;
};

export const SearchableSelect = ({
  options,
  onSubmit,
  windowSize = 8,
  isActive = true,
}: SearchableSelectProps) => {
  const theme = useTheme();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const list = search
      ? options.filter(option => option.label.toLowerCase().includes(search))
      : options;

    return list.slice(0, windowSize);
  }, [options, query, windowSize]);

  useInput(
    (input, key) => {
      if (key.backspace || key.delete) {
        setQuery(current => current.slice(0, -1));

        return;
      }

      if (
        input &&
        !key.ctrl &&
        !key.meta &&
        !key.return &&
        !key.tab &&
        !key.escape &&
        !/\p{Cc}/u.test(input)
      ) {
        setQuery(current => current + input);
      }
    },
    { isActive },
  );

  const totalMatches = query.trim()
    ? options.filter(option =>
        option.label.toLowerCase().includes(query.trim().toLowerCase()),
      ).length
    : options.length;

  return (
    <Box flexDirection="column">
      <Box gap={1}>
        <Text color={theme.colors.primary}>🔎</Text>
        <Text>{query || <Text dimColor>type to filter…</Text>}</Text>
        <Text dimColor>
          ({Math.min(filtered.length, windowSize)}/{totalMatches})
        </Text>
      </Box>
      <Box marginTop={1}>
        {filtered.length > 0 ? (
          <Select key={query} options={filtered} onSubmit={onSubmit} />
        ) : (
          <Text color={theme.colors.warning}>No matches.</Text>
        )}
      </Box>
    </Box>
  );
};
