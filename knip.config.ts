import { type KnipConfig } from 'knip';

const config: KnipConfig = {
  project: ['src/**/*.{ts,tsx}'],
  ignore: ['src/hooks/**', 'src/components/ui/**'],
  ignoreDependencies: ['eslint-config-airbnb', 'eslint-plugin-jsx-a11y'],
};

export default config;
