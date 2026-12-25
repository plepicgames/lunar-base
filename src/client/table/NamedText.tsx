// A sentence of the engine or of the bar with the players' names in it. Where there is no room each
// long name is shortened on its own, so that every player in the sentence can still be recognised.
// The control that shows it carries the whole sentence as its accessible name.

import type { ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { nameParts } from "../words/short-names.ts";
import styles from "./NamedText.module.css";

/** "Flip ", a player, "'s", and what belongs on the same line after it. */
const OWNER = /([Ff]lip )?Player (\d+)(['’]s)?( \+)?( Stations?)?/g;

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
  const pieces: ReactNode[] = [];
  let end = 0;
  let first = before;
  for (const found of text.matchAll(OWNER)) {
    const [all, flip = "", number, s = "", plus = "", what = ""] = found;
    const name = players.find(({ seat }) => seat === Number(number) - 1)?.name;
    if (name === undefined) continue;
    if (found.index > end) {
      pieces.push(first, text.slice(end, found.index));
      first = null;
    }
    end = found.index + all.length;
    const { head, key, rest } = nameParts(name, names);
    pieces.push(
      <span key={found.index} className={styles.part}>
        <span className={styles.owner}>
          <span>
            {first}
            {flip}
          </span>
          <span className={styles.name} data-short-name="">
            <span className={styles.head}>{head}</span>
            {key !== "" && <span data-key="">{key}</span>}
            {rest !== "" && <span className={styles.rest}>{rest}</span>}
          </span>
          <span>
            {s}
            {plus}
            {what !== "" && " "}
          </span>
        </span>
        {what !== "" && <span>{what.trim()}</span>}
      </span>,
    );
    first = null;
  }
  return (
    <span className={row ? styles.row : undefined}>
      {pieces}
      {first}
      {text.slice(end)}
    </span>
  );
}
