// A sentence of the engine or of the bar with the players' names in it. Where there is no room each
// long name is shortened on its own, so that every player in the sentence can still be recognised.
// The control that shows it carries the whole sentence as its accessible name.

import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { nameParts } from "../words/short-names.ts";
import styles from "./NamedText.module.css";

/** "Flip ", a player, "'s", and what belongs on the same line after it. */
const OWNER = /([Ff]lip )?Player (\d+)(['’]s)?( \+)?( Stations?)?/g;

/** How much of the box of a cut text lies empty behind its "…"; nothing for a whole text. */
function emptyEnd(run: HTMLElement): number {
  const letters = run.firstChild;
  if (!(letters instanceof Text) || run.scrollWidth <= run.clientWidth) return 0;
  const pen = document.createElement("canvas").getContext("2d");
  if (pen === null) return 0;
  const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(run);
  pen.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
  const room = run.getBoundingClientRect().width - pen.measureText("…").width;
  const range = document.createRange();
  range.setStart(letters, 0);
  for (let end = letters.length - 1; end > 0; end -= 1) {
    range.setEnd(letters, end);
    const { width } = range.getBoundingClientRect();
    if (width <= room) return room - width;
  }
  return 0;
}

/**
 * A browser cuts a text between two letters and leaves the rest of its box empty, so a gap would
 * stand before the "'s". What follows on the line is drawn that much further left. No box changes
 * its size, so the button and the bar around it stay as they are.
 */
function useNoGaps(words: string) {
  const root = useRef<HTMLSpanElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: other words are cut at another place
  useLayoutEffect(() => {
    const box = root.current?.closest("button") ?? root.current?.parentElement;
    if (
      root.current === null ||
      box == null ||
      typeof ResizeObserver === "undefined" ||
      !("fonts" in document)
    )
      return;
    const runs = [...root.current.querySelectorAll<HTMLElement>("[data-run]")];
    const close = () => {
      for (const run of runs) run.style.left = "";
      let shift = 0;
      let line = Number.NaN;
      const shifts = runs.map((run) => {
        const { top } = run.getBoundingClientRect();
        if (Math.abs(top - line) > 2 || run.getClientRects().length > 1) shift = 0;
        line = top;
        const own = shift;
        shift += emptyEnd(run);
        return own;
      });
      for (const [at, run] of runs.entries())
        if (shifts[at] > 0) run.style.left = `${String(-shifts[at])}px`;
    };
    close();
    const observer = new ResizeObserver(close);
    observer.observe(box);
    document.fonts.addEventListener("loadingdone", close);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", close);
    };
  }, [words]);
  return root;
}

/** A seat's word, "(seat 3)", stands by itself: the narrowest places on a phone do not draw it. */
function Key({ text }: { readonly text: string }) {
  const [before, after] = text.split("seat ");
  if (after === undefined) return text;
  return (
    <>
      {before}
      <span data-seat-word="">seat </span>
      {after}
    </>
  );
}

interface NamedTextProps {
  /** The sentence as the engine says it, with "Player 2" for a name. */
  readonly text: string;
  readonly players: GameView["players"];
  /** What stands before the sentence, on its first line. */
  readonly before?: ReactNode;
  /** All on one line. */
  readonly row?: boolean;
}

export function NamedText({ text, players, before = null, row = false }: NamedTextProps) {
  const names = players.map(({ name }) => name);
  const root = useNoGaps([text, ...names].join("\n"));
  const pieces: ReactNode[] = [];
  let end = 0;
  let first = before;
  for (const found of text.matchAll(OWNER)) {
    const [all, flip = "", number, s = "", plus = "", what = ""] = found;
    const player = players.find(({ seat }) => seat === Number(number) - 1);
    if (player === undefined) continue;
    if (found.index > end) {
      pieces.push(
        first,
        <span key={`to ${String(found.index)}`} data-run="">
          {text.slice(end, found.index)}
        </span>,
      );
      first = null;
    }
    end = found.index + all.length;
    const { head, key, rest } = nameParts(player, names);
    pieces.push(
      <span key={found.index} className={styles.part}>
        <span className={styles.owner}>
          <span data-run="">
            {first}
            {flip}
          </span>
          <span className={styles.name} data-short-name="">
            <span className={styles.head} data-run="">
              {head}
            </span>
            {key !== "" && (
              <span data-key="" data-run="">
                <Key text={key} />
              </span>
            )}
            {rest !== "" && (
              <span className={styles.rest} data-run="">
                {rest}
              </span>
            )}
          </span>
          <span data-run="">
            {s}
            {plus}
            {what !== "" && " "}
          </span>
        </span>
        {what !== "" && <span data-run="">{what.trim()}</span>}
      </span>,
    );
    first = null;
  }
  return (
    <span ref={root} className={row ? styles.row : undefined}>
      {pieces}
      {first}
      {end < text.length && <span data-run="">{text.slice(end)}</span>}
    </span>
  );
}
