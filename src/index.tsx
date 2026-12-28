#!/usr/bin/env bun
import { render } from 'ink';

import { HelpPage } from '@/components/help-page';

import { ErrorBoundary } from '@/components/ui/error-boundary';
import { ThemeProvider } from '@/components/ui/theme-provider';

import { CLI } from '@/lib/cli';
import { THEMES, isThemeName } from '@/lib/themes';
import { loadConfig, saveConfig } from '@/lib/config';

import { App } from '@/app';

const config = loadConfig();
if (CLI.theme && isThemeName(CLI.theme)) saveConfig({ theme: CLI.theme });
const themeName = isThemeName(CLI.theme)
  ? CLI.theme
  : (config.theme ?? 'default');

if (CLI.help) {
  const { unmount } = render(
    <ThemeProvider theme={THEMES[themeName]}>
      <HelpPage />
    </ThemeProvider>,
  );
  unmount();
} else {
  const { waitUntilExit } = render(
    <ThemeProvider theme={THEMES[themeName]}>
      <ErrorBoundary
        onError={() => {
          process.exitCode = 1;
        }}
        title="nest-strata crashed"
      >
        <App />
      </ErrorBoundary>
    </ThemeProvider>,
  );

  await waitUntilExit();
}
