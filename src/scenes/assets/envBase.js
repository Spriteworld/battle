/**
 * The consumer's `VITE_ASSETS_URL`, read at build time. battle-pr is compiled from source by the
 * consuming Vite app, so this is that app's value (character points it at its asset host).
 * Kept in its own module because Jest cannot parse `import.meta`; tests map it to a stub.
 */
export const ENV_ASSETS_URL = import.meta.env?.VITE_ASSETS_URL || null;
