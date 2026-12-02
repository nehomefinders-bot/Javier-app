/** Shared address key for geocode and route caches. Safe to import in tests and the browser. */
export const normalizeAddress = (a: string) =>
  a.toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
