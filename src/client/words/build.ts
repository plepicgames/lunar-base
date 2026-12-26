// The words both tables use for a Build: what the placement chosen costs and the Orbs it forms.

export function credits(price: number): string {
  return `${String(price)} ${price === 1 ? "Credit" : "Credits"}`;
}

/** Which of the placements that cover the place is shown. "Turn" would read like a turn of the game. */
export function wayOf<T>(ways: readonly T[], shown: T): string {
  return `way ${String(ways.indexOf(shown) + 1)} of ${String(ways.length)}`;
}

/** The Orbs in one short part: "forms yellow, red and blue Orbs", "forms 2 red Orbs". */
export function formed(orbs: readonly string[]): string {
  if (orbs.length === 0) return "forms no Orb";
  if (orbs.length === 1) return `forms a ${orbs[0]} Orb`;
  const colours = [...new Set(orbs)];
  const names = colours.map((colour) => {
    const count = orbs.filter((orb) => orb === colour).length;
    return colours.length < orbs.length ? `${String(count)} ${colour}` : colour;
  });
  const last = names.pop() ?? "";
  return `forms ${names.length === 0 ? last : `${names.join(", ")} and ${last}`} Orbs`;
}
