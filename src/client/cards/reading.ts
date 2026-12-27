// The one rule for whatever opens to read: a card, by a press, a hover or the space bar, and the
// Discard pile. It makes way when the table asks for you (architecture, Behaviour).

import { createContext, useContext, useState } from "react";

/**
 * What asks for you on the table: your decision, a dialog of it shown again, or the result, each by
 * a name of its own. Null while nothing does.
 */
export const AsksYou = createContext<string | null>(null);

/** What is open to read, or null, and its setter. It closes, for good, when something new asks for you. */
export function useReading<Read>() {
  const asks = useContext(AsksYou);
  const [reading, setReading] = useState<Read | null>(null);
  const [seen, setSeen] = useState(asks);
  if (seen !== asks) {
    setSeen(asks);
    if (asks !== null) setReading(null);
  }
  return [reading, setReading] as const;
}

/** Closes the card that was opened last. */
let closeLast: ((nothing: null) => void) | null = null;

/** Opens a card to read. One that is open closes: of two, the hidden one could hold the focus. */
export function readAlone<Read>(set: (reading: Read | null) => void, reading: NoInfer<Read>): void {
  if (closeLast !== set) closeLast?.(null);
  closeLast = set;
  set(reading);
}
