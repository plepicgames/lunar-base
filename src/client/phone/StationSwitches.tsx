// The body and the Confirm of a Flip (architecture, Phone table, Decisions):
// one switch for each Station the decision names, with the side it shows and
// the side it would turn to. A switch only chooses. Confirm says what it does,
// and sends the option that Flips exactly the Stations switched on; while no
// option does, it is a disabled button that says how many to choose.

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { CommitButton } from "./CommitButton.tsx";
import { mostStations, setOf, toggled, type Body, type StationSet } from "./decision-body.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import { stationBack } from "./ui.ts";
import styles from "./DecisionSheet.module.css";
import sheet from "./Sheet.module.css";

interface Chosen {
  readonly chosen: ReadonlySet<number>;
  readonly onChoose: (seats: ReadonlySet<number>) => void;
}

type Player = GameView["players"][number];

export const you = (view: GameView, player: Player) =>
  player.seat === view.you ? `${player.name} (you)` : player.name;

/** The visible side of a player's Station, small. */
export function StationFace({ player }: { readonly player: Player }) {
  return (
    <span className={styles.station}>
      <PhoneCard cardId={player.base.station.cardId} />
    </span>
  );
}

const COUNTS = ["no", "one", "two"];

export function StationSwitches({
  view,
  players,
  sets,
  chosen,
  onChoose,
}: Extract<Body, { kind: "stations" }> & Chosen & { readonly view: GameView }) {
  const most = mostStations(sets);
  const any = sets.some(({ seats }) => seats.length !== most);
  const full = most > 1 && chosen.size >= most;
  return (
    <>
      <p className={`${sheet.hint} ${styles.flipHint}`}>
        {any
          ? "Turn on each Station you want to Flip. You may Flip none."
          : `Turn on ${COUNTS[most] ?? String(most)} ${most === 1 ? "Station" : "Stations"} to Flip.`}
      </p>
      <ul className={styles.stations} aria-label="Stations">
        {players.map((player) => {
          const { station } = player.base;
          const on = chosen.has(player.seat);
          const back = stationBack(station);
          return (
            <li key={player.seat}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`Flip ${you(view, player)}: ${cardName(station.cardId)}`}
                className={styles.switch}
                disabled={full && !on}
                onClick={() => {
                  onChoose(toggled(chosen, player.seat, most));
                }}
              >
                <StationFace player={player} />
                <span className={styles.who}>
                  <span className={styles.owner}>
                    <b>{you(view, player)}</b>
                    <i className={styles.knob} aria-hidden="true" />
                  </span>
                  <span className={styles.side}>{cardName(station.cardId)}</span>
                  <span className={styles.side}>
                    to {back === null ? "its hidden side" : cardName(back)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * What Confirm does: "flip Bea’s and Cy’s Stations", "flip your Station and Bea’s", or how many
 * from three on.
 */
function flipping(view: GameView, { seats }: StationSet): string {
  if (seats.length === 0) return "flip no Stations";
  if (seats.length > 2) return `flip ${String(seats.length)} Stations`;
  const others = seats.flatMap((seat) => {
    const name = view.players.find((player) => player.seat === seat)?.name ?? "a player";
    return seat === view.you ? [] : [`${name}’s`];
  });
  if (others.length < seats.length) return `flip ${["your Station", ...others].join(" and ")}`;
  return `flip ${others.join(" and ")} ${seats.length === 1 ? "Station" : "Stations"}`;
}

export function ConfirmStations({
  view,
  sets,
  chosen,
  onSent,
}: {
  readonly view: GameView;
  readonly sets: readonly StationSet[];
  readonly chosen: ReadonlySet<number>;
  readonly onSent: () => void;
}) {
  const set = setOf(sets, chosen);
  if (set === null) {
    const most = mostStations(sets);
    return (
      <button type="button" className={`${sheet.option} ${styles.confirm}`} disabled>
        Choose {COUNTS[most] ?? String(most)} {most === 1 ? "Station" : "Stations"}
      </button>
    );
  }
  return (
    <CommitButton
      className={`${sheet.option} ${styles.confirm}`}
      choice={set.choice}
      onSent={onSent}
    >
      Confirm: {flipping(view, set)}
    </CommitButton>
  );
}
