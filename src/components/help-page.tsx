import { Box } from 'ink';

import { HelpScreen } from '@/components/ui/help-screen';
import { KeyboardShortcuts } from '@/components/ui/keyboard-shortcuts';

import { THEME_NAMES } from '@/lib/themes';
import { FLAGS, ENV_VARS } from '@/lib/cli';
import { SHORTCUTS } from '@/lib/shortcuts';

/** Static output for `nest-strata --help`. */
export const HelpPage = () => (
  <Box gap={1} padding={1} flexDirection="column">
    <HelpScreen
      font="slim"
      title="STRATA"
      usage="nest-strata [options]"
      tagline="Prisma → NestJS Clean Architecture scaffolder"
      description="Pick a repo and Prisma models, edit fields, review every file, then generate domain / application / infrastructure / tests and wire the NestJS modules."
    >
      <HelpScreen.Section label="Options">
        {FLAGS.map(f => (
          <HelpScreen.Row
            key={f.flag}
            flag={f.flag}
            description={f.description}
          />
        ))}
      </HelpScreen.Section>
      <HelpScreen.Section label="Environment">
        {ENV_VARS.map(f => (
          <HelpScreen.Row
            key={f.flag}
            flag={f.flag}
            description={f.description}
          />
        ))}
      </HelpScreen.Section>
      <HelpScreen.Section label="Themes">
        <HelpScreen.Row flag="--theme" description={THEME_NAMES.join(', ')} />
      </HelpScreen.Section>
    </HelpScreen>
    <KeyboardShortcuts columns={4} title="Keys" shortcuts={SHORTCUTS} />
  </Box>
);
