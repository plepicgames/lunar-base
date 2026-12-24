// A dialog that closes can leave a card under a pointer that nobody moved. That is no wish to read
// the card, so its zoom view waits until the pointer moves (architecture, Behaviour).

let release: (() => void) | null = null;

/** Whether a card under the pointer only came there because something over it closed. */
export const pointerIsStill = (): boolean => release !== null;

/** Call it when what lies over the table closes: no hover counts until the pointer moves. */
export function holdHover(): void {
  release?.();
  let at: readonly [number, number] | null = null;
  // Some browsers send a move without a movement when the page changes under the pointer.
  const onMove = ({ clientX, clientY }: PointerEvent) => {
    if (at !== null && (at[0] !== clientX || at[1] !== clientY)) release?.();
    at = [clientX, clientY];
  };
  const types = ["pointerover", "pointermove"] as const;
  release = () => {
    for (const type of types) window.removeEventListener(type, onMove, true);
    release = null;
  };
  for (const type of types) window.addEventListener(type, onMove, true);
}
