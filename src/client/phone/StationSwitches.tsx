// The body and the Confirm of a Flip (architecture, Phone table, Decisions):
// one switch for each Station the decision names, with the side it shows and
// the side it would turn to. A switch only chooses. Confirm says what it does,
// and sends the option that Flips exactly the Stations switched on; while no
// option does, it is a disabled button that says how many to choose.

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { isFull, setOf, stations, toChoose, toggled, type Flip } from "../table/flip/selection.ts";
import { NamedText } from "../table/NamedText.tsx";
import { flipping, stationBack } from "../words/stations.ts";
import { CommitButton } from "./CommitButton.tsx";
import type { Body } from "./decision-body.ts";
import { choiceOf, type Asked } from "./decision-model.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import styles from "./DecisionSheet.module.css";
import sheet from "./Sheet.module.css";

interface Chosen {
  readonly chosen: ReadonlySet<number>;
  readonly onChoose: (seats: ReadonlySet<number>) => void;
}

type Player = GameView["players"][number];

export const you = (view: GameView, player: Player) =>
  player.seat === view.you ? `${player.name} (you)` : player.name;

/** The same, drawn where there may be no room: the name alone is cut. */
export function You({ view, player }: { readonly view: GameView; readonly player: Player }) {
  const text = `Player ${String(player.seat + 1)}${player.seat === view.you ? " (you)" : ""}`;
  return <NamedText row text={text} players={view.players} />;
}

/** The visible side of a player's Station, small. */
export function StationFace({ player }: { readonly player: Player }) {
  return (
    <span className={styles.station}>
      <PhoneCard cardId={player.base.station.cardId} />
    </span>
  );
}

export function StationSwitches({
  view,
  players,
  flip,
  chosen,
  onChoose,
}: Extract<Body, { kind: "stations" }> & Chosen & { readonly view: GameView }) {
  const { fewest, most } = flip;
  const full = isFull(flip, chosen);
  return (
    <>
      <p className={`${sheet.hint} ${styles.flipHint}`}>
        {fewest === most
          ? `Turn on ${stations(most)} to Flip.`
          : `Turn on each Station you want to Flip.${fewest === 0 ? " You may Flip none." : ""}`}
      </p>
      <ul className={styles.stations} aria-label="Stations">
        {players.map((player) => {
          const { station } = player.base;
          const on = chosen.has(player.seat);
          const back = stationBack(station);
          const other = back === null ? "its hidden side" : cardName(back);
          return (
            <li key={player.seat}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`Flip ${you(view, player)}: ${cardName(station.cardId)} to ${other}`}
                className={styles.switch}
                disabled={full && !on}
                onClick={() => {
                  onChoose(toggled(flip, chosen, player.seat));
                }}
              >
                <StationFace player={player} />
                <span className={styles.who}>
                  <span className={styles.owner}>
                    <b>
                      <You view={view} player={player} />
                    </b>{" "}
                    <i className={styles.knob} aria-hidden="true" />
                  </span>
                  <span className={styles.side}>{cardName(station.cardId)}</span>{" "}
                  <span className={styles.side}>to {other}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ConfirmStations({
  view,
  asked,
  flip,
  chosen,
  onSent,
}: {
  readonly view: GameView;
  readonly asked: Asked;
  readonly flip: Flip;
  readonly chosen: ReadonlySet<number>;
  readonly onSent: () => void;
}) {
  const set = setOf(flip, chosen);
  if (set === undefined) {
    return (
      <button type="button" className={`${sheet.option} ${styles.confirm}`} disabled>
        {toChoose(flip, chosen)}
      </button>
    );
  }
  return (
    <CommitButton
      className={`${sheet.option} ${styles.confirm}`}
      choice={choiceOf(view, asked, set.option)}
      onSent={onSent}
    >
      Confirm: {flipping(view, set.seats)}
    </CommitButton>
  );
}
