// The accessible name of a control that shows fewer words than the engine's label (architecture,
// Screens). Somebody who speaks to the browser says what they see, so the name begins with that.

/** Letters and digits alone, for punctuation is not spoken, between spaces: only whole words match. */
const spoken = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/**
 * `label` when it holds the words that show, in their order, and else those words with the label
 * after them. What shows is enough when the label says the same.
 */
export function nameShowing(shown: string, label: string): string {
  const [seen, meant] = [shown, label].map(spoken);
  if (seen === meant) return shown;
  return meant.includes(seen) ? label : `${shown}: ${label}`;
}
