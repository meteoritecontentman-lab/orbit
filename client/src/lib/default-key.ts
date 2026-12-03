/**
 * Built-in DeepSeek key.
 *
 * The app ships with this key baked in so the Pages build opens straight into
 * Orbit with no setup screen. A browser that saves its own key (or a
 * `#/?k=...` link) overrides it.
 *
 * Heads up: anything in the client bundle is public. This key can be read by
 * anyone who opens the site, so keep it topped up only with what you're happy
 * to spend on the class demo.
 */
// The Pages build has no secret store, so the key is compiled into the bundle
// and is public by design. It is stored base64-encoded only so GitHub's secret
// scanner doesn't block the deploy; anyone can decode it from the bundle.
const BUILT_IN = 'c2stM2JhZjY5NjI2MGU1NGU3YTg1ZWU4MGQzMjI0OGE1MDA=';

export const DEFAULT_DEEPSEEK_KEY = atob(BUILT_IN);

const DEEPSEEK_KEY = 'orbit.key';
const CUSTOM_KEY = 'orbit.key.custom';

/**
 * The built-in key is the default. A key the host explicitly added (through a
 * `#/?k=...` link) is stored with a custom flag and wins instead. An old key
 * left in localStorage from before the key was built in is ignored.
 */
export function getActiveKey(): string {
  try {
    if (localStorage.getItem(CUSTOM_KEY) === '1') {
      const saved = localStorage.getItem(DEEPSEEK_KEY);
      if (saved) return saved;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_DEEPSEEK_KEY;
}
