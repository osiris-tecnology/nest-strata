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

/**
 * Wraps termcn's <Select> with a live text filter and a scrolling window, so it
 * stays usable with long lists (e.g. dozens of Prisma models). Type to filter,
 * arrows to move, Enter to pick.
 */
export const SearchableSelect = ({
  options,
  onSubmit,
  windowSize = 8,
  isActive = true,
}: SearchableSelectProps) => {
  const theme = useTheme();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? options.filter(o => o.label.toLowerCase().includes(q))
      : options;

    return list.slice(0, windowSize);
  }, [options, query, windowSize]);

  useInput(
    (input, key) => {
      if (key.backspace || key.delete) {
        setQuery(q => q.slice(0, -1));

        return;
      }

      // Capture printable input (single keys, fast typing, or paste). Pure
      // navigation keys (arrows/return) arrive with an empty `input`, so the
      // truthiness check below lets <Select> handle them.
      if (
        input &&
        !key.ctrl &&
        !key.meta &&
        !key.return &&
        !key.tab &&
        !key.escape &&
        // Unicode "control" category: Ctrl+<key>, raw escape bytes, DEL.
        !/\p{Cc}/u.test(input)
      ) {
        setQuery(q => q + input);
      }
    },
    { isActive },
  );

  const totalMatches = query.trim()
    ? options.filter(o =>
        o.label.toLowerCase().includes(query.trim().toLowerCase()),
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
