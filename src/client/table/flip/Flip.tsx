// A Flip on the picture table (architecture, Screens): what the engine's options let you choose,
// a button for each Station on its player's panel, and the bar's button that sends the Stations
// chosen. Where every option Flips one Station, the panel's button sends it and the bar has none.

import type { GameView } from "../../../protocol/messages.ts";
import { useId } from "react";
import { cardName } from "../../cards.ts";
import type { yourDecision } from "../card-options.ts";
import { withNames } from "../../words/decisions.ts";
import { flipping, stationBack } from "../../words/stations.ts";
import table from "../PictureTable.module.css";
import { NamedText } from "../NamedText.tsx";
import styles from "./Flip.module.css";

type Asked = NonNullable<ReturnType<typeof yourDecision>>;
type Option = Asked["options"][number];
type Player = GameView["players"][number];

/** An option and the seats whose Stations it Flips. */
interface StationSet {
  readonly option: Option;
  readonly seats: readonly number[];
}

export interface Flip {
  readonly decision: string;
  readonly sets: readonly StationSet[];
  /** Options that no set of Stations on the table stands for: buttons in the bar. */
  readonly others: readonly Option[];
  /** The seats that an option names. */
  readonly offered: ReadonlySet<number>;
  /** The fewest and the most Stations that one option Flips. */
  readonly fewest: number;
  readonly most: number;
}

/** The seats of an option, or null when it does not list seats of this game. */
function seatsOf({ seats }: Option, players: GameView["players"]): readonly number[] | null {
  if (!Array.isArray(seats)) return null;
  const known = seats.filter((seat): seat is number => players.some((p) => p.seat === seat));
  return known.length === seats.length ? [...new Set(known)] : null;
}

/** What your Flip offers, or null when that is not what is asked of you. */
export function flipOf(view: GameView, asked: Asked | null): Flip | null {
  if (asked?.kind !== "flip") return null;
  const sets: StationSet[] = [];
  const others: Option[] = [];
  for (const option of asked.options) {
    const seats = seatsOf(option, view.players);
    if (seats === null) others.push(option);
    else sets.push({ option, seats });
  }
  const sizes = sets.map(({ seats }) => seats.length);
  return {
    decision: asked.id,
    sets,
    others,
    offered: new Set(sets.flatMap(({ seats }) => seats)),
    fewest: Math.min(...sizes),
    most: Math.max(...sizes),
  };
}

/** Every option Flips one Station: a press on the Station is the whole answer. */
const sendsAtOnce = ({ fewest, most }: Flip) => fewest === 1 && most === 1;

/** The set of exactly these Stations, or undefined when no option Flips them. */
const setOf = ({ sets }: Flip, chosen: ReadonlySet<number>) =>
  sets.find(({ seats }) => seats.length === chosen.size && seats.every((seat) => chosen.has(seat)));

/** The bar's words: what is asked, and what there is to know about it. */
export function flipAsks(flip: Flip): readonly [ask: string, more?: string] {
  if (flip.sets.length === 0) return ["Choose which Stations to Flip."];
  if (sendsAtOnce(flip)) {
    return ["Choose a Station to Flip.", "Use the highlighted player panels."];
  }
  if (flip.fewest === 2 && flip.most === 2) return ["Choose two Stations to Flip."];
  const ask = "Choose Stations to Flip.";
  return flip.fewest === 0 ? [ask, "You may choose none."] : [ask];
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
    const two = flip.fewest === 2 && flip.most === 2;
    return (
      <button type="button" className={`${table.option} ${styles.send}`} disabled>
        {two ? "Choose two Stations" : "Choose Stations"}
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
      // The engine's label follows the words that show, unless only the apostrophe differs.
      aria-label={says.replaceAll("’", "'") === label ? says : `${says}: ${label}`}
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
 * target is; the accessible name is the engine's label. Your own panel has nothing but the button,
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
  const whose = useId();
  return (
    <button
      type="button"
      className={`${table.option} ${styles.station}`}
      aria-label={label}
      aria-describedby={yours ? whose : undefined}
      title={label}
      onClick={onPress}
    >
      <span className={styles.what}>
        <NamedText
          text={owners.length === 0 ? option.label : flips}
          players={view.players}
          before={yours && owners.length > 0 ? <span id={whose}>You: </span> : null}
        />
        {yours && owners.length === 0 && <span id={whose}> (you)</span>}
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
  const side = useId();
  const whose = useId();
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
    const next = new Set(chosen);
    if (!next.delete(seat)) next.add(seat);
    onChoose(next);
  };
  const name = withNames(label, view.players);
  return (
    <button
      type="button"
      className={`${table.option} ${styles.station}`}
      aria-label={name}
      aria-describedby={seat === view.you ? `${whose} ${side}` : side}
      aria-pressed={alone === undefined ? on : undefined}
      disabled={alone === undefined && !on && chosen.size >= flip.most}
      title={name}
      onClick={press}
    >
      <span className={styles.what}>
        <NamedText
          text={label}
          players={view.players}
          before={seat === view.you ? <span id={whose}>You: </span> : null}
        />
      </span>
      <span id={side} className={styles.side}>
        <span>
          {cardName(station.cardId)}{" "}
          <span role="img" aria-label="turns to">
            →
          </span>
        </span>{" "}
        <span>{back === null ? "hidden side" : cardName(back)}</span>
      </span>
    </button>
  );
}
