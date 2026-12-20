/** `matchMedia` of a window of the class `compact`, where no query of `viewport.ts` matches. */
export const matchMediaOfPhone = () => ({
  matches: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
});
