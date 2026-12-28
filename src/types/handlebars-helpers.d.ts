declare module 'handlebars-helpers' {
  const helpers: (
    groups?: string | string[] | Record<string, unknown>,
  ) => Record<string, (...args: unknown[]) => unknown>;

  export default helpers;
}
