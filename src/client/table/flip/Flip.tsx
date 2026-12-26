// A Flip on the picture table (architecture, Screens): a button for each Station on its player's panel, and the bar's button that sends the Stations
// chosen. Where every option Flips one Station, the panel's button sends it and the bar has none.

import type { GameView } from "../../../protocol/messages.ts";
import { cardName } from "../../cards.ts";
import type { Option } from "../card-options.ts";
import { withNames } from "../../words/decisions.ts";
import { nameShowing } from "../../words/names.ts";
import { flipping, stationBack } from "../../words/stations.ts";
import table from "../PictureTable.module.css";
import { NamedText } from "../NamedText.tsx";
import styles from "./Flip.module.css";
import { isFull, seatsOf, setOf, toChoose, toggled, type Flip } from "./selection.ts";

type Player = GameView["players"][number];

/** Every option Flips one Station: a press on the Station is the whole answer. */
const sendsAtOnce = ({ fewest, most }: Flip) => fewest === 1 && most === 1;

/** The bar's words after the title: how many Stations to choose, and what there is to know. */
export function flipHint(flip: Flip, chosen: ReadonlySet<number>): string {
  const { fewest, most, sets } = flip;
  if (sets.length === 0) return "Choose which Stations.";
  if (sendsAtOnce(flip)) return "Choose a Station. Use the highlighted player panels.";
  if (fewest === 2 && chosen.size === 2 && most === 2) return "Two chosen.";
  // The title and the button beside it say "Stations", and a long line would move the Base.
  if (fewest === 0) return "You may choose none.";
  const ask = `${toChoose(flip, chosen)}.`;
  return fewest === most ? ask.replace(/ Stations?/, "") : ask;
}

interface FlipProps {
  readonly view: GameView;
  readonly flip: Flip;
  readonly chosen: ReadonlySet<number>;
  readonly onDecide: (decision: string, option: string) => void;
}

/** The button that sends the Stations chosen, enabled while an option Flips exactly those. */
function SendStations({ view, flip, chosen, onDecide }: FlipProps) {
  const set = setOf(flip, chosen);
  if (set === undefined) {
    return (
      <button type="button" className={`${table.option} ${styles.send}`} disabled>
        {toChoose(flip, chosen)}
      </button>
    );
  }
  const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
  const says = capital(flipping(view, set.seats));
  // The same words with "Player 2" for a name, for `NamedText`.
  const players = view.players.map((one) => ({ ...one, name: `Player ${String(one.seat + 1)}` }));
  const label = withNames(set.option.label, view.players);
  return (
    <button
      type="button"
      className={`${table.option} ${styles.send}`}
      aria-label={nameShowing(says, label)}
      onClick={() => {
        onDecide(flip.decision, set.option.id);
      }}
    >
      <NamedText
        text={capital(flipping({ ...view, players }, set.seats))}
        players={view.players}
        row
      />
    </button>
  );
}

/** The bar's buttons of a Flip. */
export function FlipButtons(props: FlipProps) {
  const { view, flip, onDecide } = props;
  const sends = flip.sets.length > 0 && !sendsAtOnce(flip);
  if (!sends && flip.others.length === 0) return null;
  return (
    <ul className={table.options}>
      {sends && (
        <li>
          <SendStations {...props} />
        </li>
      )}
      {flip.others.map((option) => (
        <li key={option.id}>
          <button
            type="button"
            className={table.option}
            onClick={() => {
              onDecide(flip.decision, option.id);
            }}
          >
            {withNames(option.label, view.players)}
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * An option on the panel of the player it is about: a target, or a Station to exchange. A target
 * that Flips Stations shows whose, "Flip Ann's + Cy's Stations", because the panel says who the
 * target is; the accessible name adds the engine's label. Your own panel has nothing but the button,
 * which says that it is yours.
 */
export function PanelButton({
  view,
  option,
  yours,
  onPress,
}: {
  readonly view: GameView;
  readonly option: Option;
  readonly yours: boolean;
  readonly onPress: () => void;
}) {
  const label = withNames(option.label, view.players);
  const owners = (seatsOf(option, view.players) ?? []).map(
    (seat) => `Player ${String(seat + 1)}'s`,
  );
  const flips = `Flip ${owners.join(" + ")} ${owners.length === 1 ? "Station" : "Stations"}`;
  const plain = owners.length === 0;
  const before = yours && !plain ? "You: " : "";
  const after = yours && plain ? " (you)" : "";
  return (
    <button
      type="button"
      className={`${table.option} ${styles.station}`}
      aria-label={
        plain ? label + after : nameShowing(before + withNames(flips, view.players), label)
      }
      title={label}
      onClick={onPress}
    >
      <span className={styles.what}>
        <NamedText text={plain ? option.label : flips} players={view.players} before={before} />
        {after}
      </span>
    </button>
  );
}

/** One Station of a Flip on its player's panel: whose it is, and the side it turns to. */
export function StationButton({
  view,
  flip,
  chosen,
  onDecide,
  player,
  onChoose,
}: FlipProps & {
  readonly player: Player;
  readonly onChoose: (seats: ReadonlySet<number>) => void;
}) {
  const { seat } = player;
  const { station } = player.base;
  const back = stationBack(station);
  const alone = sendsAtOnce(flip) ? setOf(flip, new Set([seat])) : undefined;
  const on = chosen.has(seat);
  const label = alone?.option.label ?? `Player ${String(seat + 1)}'s Station`;
  const press = () => {
    if (alone !== undefined) {
      onDecide(flip.decision, alone.option.id);
      return;
    }
    onChoose(toggled(flip, chosen, seat));
  };
  const name = withNames(label, view.players);
  const you = seat === view.you ? "You: " : "";
  const front = cardName(station.cardId);
  const turned = back === null ? "hidden side" : cardName(back);
  return (
    <button
      type="button"
      className={`${table.option} ${styles.station}`}
      aria-label={`${you}${name}: ${front} → ${turned}`}
      aria-pressed={alone === undefined ? on : undefined}
      disabled={alone === undefined && !on && isFull(flip, chosen)}
      title={name}
      onClick={press}
    >
      <span className={styles.what}>
        <NamedText text={label} players={view.players} before={you} />
      </span>{" "}
      <span className={styles.side}>
        <span>{front} →</span> <span>{turned}</span>
      </span>
    </button>
  );
}
