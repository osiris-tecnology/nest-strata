import * as React from "react";

import { defaultTheme } from "@/lib/terminal-themes/default";
import type {
  AutoThemeProviderProps,
  Theme,
  ThemeProviderProps,
} from "@/components/ui/types";

export type {
  AutoThemeProviderProps,
  BorderStyle,
  BorderTokens,
  ColorTokens,
  MotionContextValue,
  SpacingTokens,
  Theme,
  ThemeContextValue,
  ThemeProviderProps,
  TypographyTokens,
  UnicodeContextValue,
} from "@/components/ui/types";

import { ThemeContext } from "@/hooks/use-theme";
import { isReducedMotion, MotionContext } from "@/hooks/use-motion";
import { isNoUnicode, UnicodeContext } from "@/hooks/use-unicode";

// Contexts live in @/hooks so newer termcn components (which import
// @/hooks/use-theme etc.) share the same provider as the older ones.
export { ThemeContext, useTheme, useThemeUpdater } from "@/hooks/use-theme";
export { isReducedMotion, MotionContext, useMotion } from "@/hooks/use-motion";
export { isNoUnicode, UnicodeContext, useUnicode } from "@/hooks/use-unicode";

const getEnv = (name: string): string | undefined =>
  typeof process !== "undefined" && process.env ? process.env[name] : undefined;

export const detectColorScheme = (): "dark" | "light" => {
  const colorFgBg = getEnv("COLORFGBG");
  if (colorFgBg) {
    const parts = colorFgBg.split(";");
    const background = Number.parseInt(parts.at(-1) ?? "0", 10);
    if (!Number.isNaN(background)) {
      return background <= 6 ? "dark" : "light";
    }
  }

  const termBackground = getEnv("TERM_BACKGROUND");
  if (termBackground === "light") {
    return "light";
  }
  if (termBackground === "dark") {
    return "dark";
  }

  return "dark";
};

export const ThemeProvider = ({
  children,
  noUnicode,
  reducedMotion,
  theme = defaultTheme,
}: ThemeProviderProps) => {
  const [currentTheme, setCurrentTheme] = React.useState(theme);

  React.useEffect(() => {
    setCurrentTheme(theme);
  }, [theme]);

  const motionValue = React.useMemo(
    () => ({ reduced: reducedMotion ?? isReducedMotion() }),
    [reducedMotion]
  );

  const unicodeValue = React.useMemo(
    () => ({
      unicode: noUnicode === undefined ? !isNoUnicode() : !noUnicode,
    }),
    [noUnicode]
  );

  const themeValue = React.useMemo(
    () => ({ setTheme: setCurrentTheme, theme: currentTheme }),
    [currentTheme]
  );

  return (
    <MotionContext.Provider value={motionValue}>
      <UnicodeContext.Provider value={unicodeValue}>
        <ThemeContext.Provider value={themeValue}>
          {children}
        </ThemeContext.Provider>
      </UnicodeContext.Provider>
    </MotionContext.Provider>
  );
};

export const AutoThemeProvider = ({
  children,
  darkTheme,
  lightTheme,
}: AutoThemeProviderProps) => {
  const scheme = detectColorScheme();
  return (
    <ThemeProvider theme={scheme === "dark" ? darkTheme : lightTheme}>
      {children}
    </ThemeProvider>
  );
};

export const createTheme = (
  overrides: Partial<Theme> & { name: string }
): Theme => ({
  ...defaultTheme,
  ...overrides,
  border: {
    ...defaultTheme.border,
    ...overrides.border,
  },
  colors: {
    ...defaultTheme.colors,
    ...overrides.colors,
  },
  spacing: {
    ...defaultTheme.spacing,
    ...overrides.spacing,
  },
  typography: {
    ...defaultTheme.typography,
    ...overrides.typography,
  },
});
