import { type KnipConfig } from 'knip';

const config: KnipConfig = {
  project: ['src/**/*.{ts,tsx}'],
  ignore: ['src/hooks/**', 'src/components/ui/**'],
};

export default config;
