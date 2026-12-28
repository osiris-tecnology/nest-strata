import { type KnipConfig } from 'knip';

const config: KnipConfig = {
  project: ['src/**/*.{ts,tsx}'],
  // termcn registry code ships more exports than the app uses.
  ignore: ['src/hooks/**', 'src/components/ui/**'],
  // Peer plugins loaded by `compat.extends('airbnb')`, invisible to knip.
  ignoreDependencies: ['eslint-config-airbnb', 'eslint-plugin-jsx-a11y'],
};

export default config;
