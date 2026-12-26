// What the buttons that send share on the phone table (concept, "A tap never sends by accident"):
// how long they wait, and the `Sending` of the game with the press that sent last. Only
// `CommitButton` sends with it.

import { createContext } from "react";
import type { RefObject } from "react";
import type { Sending } from "../sending.ts";

/** A button drops presses for this long after it is drawn or starts sending another option. */
export const ARM_MS = 400;
/**
 * In a sheet or the reader it drops them for this long: these come over the control that opened
 * them, so the second tap of an impatient finger lands on what they draw there.
 */
export const COVER_ARM_MS = 700;
/** A finger that moves this far from where it came down is no press. */
export const MOVE_PX = 10;
/** The wait of the table's own buttons under a sheet or the reader: they wait anew when it closes. */
export const COVERED_MS = 2 ** 31 - 1;

export interface Committer extends Sending {
  /**
   * The time stamp of the `pointerdown` that sent the last choice, or null for the keyboard: while
   * no finger came down since, the table is at rest.
   */
  readonly sentBy: RefObject<number | null>;
}

/** How long the buttons drawn here wait. A sheet and the reader set `COVER_ARM_MS`. */
export const ArmContext = createContext(ARM_MS);

export const CommitContext = createContext<Committer | null>(null);
