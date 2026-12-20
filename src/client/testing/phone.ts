/** `matchMedia` of a window where only these queries match. */
export const matchMediaWhere =
  (...matching: readonly string[]) =>
  (query: string) => ({ ...matchMediaOfPhone(), matches: matching.includes(query) });

/** `matchMedia` of a window of the class `compact`, where no query of `viewport.ts` matches. */
export const matchMediaOfPhone = () => ({
  matches: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
});
