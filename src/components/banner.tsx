import { useState, useEffect } from 'react';

import { Box, Text } from 'ink';

import { BigText } from '@/components/ui/big-text';
import { useTheme } from '@/components/ui/theme-provider';

export type BannerProps = {
  subtitle?: string;
  /**
   * Single-line header. Ink redraws poorly once a frame is taller than the
   * terminal, so screens after the first trade the ASCII title for rows.
   */
  compact?: boolean;
  /** Animate the title by cycling theme colors. Disable for static/CI output. */
  animated?: boolean;
};

export const Banner = ({
  subtitle,
  animated = true,
  compact = false,
}: BannerProps) => {
  const theme = useTheme();
  const [index, setIndex] = useState(0);

  const cycle = [
    theme.colors.primary,
    theme.colors.info,
    theme.colors.accent,
    theme.colors.success,
  ];

  useEffect(() => {
    if (!animated || compact) return;

    const timer = setInterval(() => {
      setIndex(previous => (previous + 1) % cycle.length);
    }, 450);

    return () => clearInterval(timer);
  }, [animated, compact, cycle.length]);

  if (compact) {
    return (
      <Box gap={1} marginBottom={1}>
        <Text color={theme.colors.primary} bold>
          ◆ nest-strata
        </Text>
        {subtitle && <Text dimColor>{subtitle}</Text>}
      </Box>
    );
  }

  return (
    <Box marginBottom={1} flexDirection="column">
      <Box gap={2} alignItems="flex-end">
        <BigText font="slim" color={cycle[index]}>
          STRATA
        </BigText>
        <Text dimColor>nest</Text>
      </Box>
      {subtitle && <Text dimColor>{subtitle}</Text>}
    </Box>
  );
};
