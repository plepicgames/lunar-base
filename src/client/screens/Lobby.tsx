import { useRef, useState, type SyntheticEvent } from "react";
import type { BotBrain, ErrorMessage, LobbyGame } from "../../protocol/messages.ts";
import styles from "./Lobby.module.css";

interface LobbyProps {
  readonly jev?: boolean;
  readonly games: readonly LobbyGame[];
  /** The latest refusal, shown as the server worded it. */
  readonly error: ErrorMessage | null;
  readonly onCreate: (options: {
    seats: number;
    bots: number;
    influences: boolean;
    kickstarter: boolean;
    botBrain?: BotBrain;
  }) => void;
  readonly onJoin: (game: string) => void;
}

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;

/** The number in `text` held between `min` and `max`; `fallback` when it is no number. */
function clamp(text: string, min: number, max: number, fallback: number): number {
  const value = Number.parseInt(text, 10);
  if (Number.isNaN(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

interface CountProps {
  readonly name: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

/**
 * A number held between two others. A phone has no arrows in the field, so there two buttons
 * stand beside it; and each key is held to the nearest number, so a touch selects the field's
 * content, and so does each change after it: a digit always replaces the number.
 */
function Count({ name, value, min, max, onChange }: CountProps) {
  const noun = name.toLowerCase();
  const touched = useRef(false);
  const steps = [
    { by: -1, sign: "−", label: `Fewer ${noun}`, ends: value <= min },
    { by: 1, sign: "+", label: `More ${noun}`, ends: value >= max },
  ];
  return (
    <div className={styles.count}>
      <label className={styles.field}>
        {name}
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onPointerDown={(event) => {
            touched.current = event.pointerType === "touch";
          }}
          // The browser sets the caret when the finger lifts: the selection comes after it.
          onClick={(event) => {
            if (touched.current) event.currentTarget.select();
          }}
          onChange={(event) => {
            const field = event.currentTarget;
            onChange(clamp(field.value, min, max, value));
            // The next digit replaces this one, once React has written the number held.
            if (touched.current) {
              queueMicrotask(() => {
                field.select();
              });
            }
          }}
        />
      </label>
      {steps.map(({ by, sign, label, ends }) => (
        <button
          key={sign}
          type="button"
          className={styles.step}
          aria-label={label}
          disabled={ends}
          onClick={() => {
            onChange(value + by);
          }}
        >
          <span aria-hidden="true">{sign}</span>
        </button>
      ))}
    </div>
  );
}

export function Lobby({ games, error, onCreate, onJoin, jev = false }: LobbyProps) {
  const [seats, setSeats] = useState(MIN_PLAYERS);
  const [bots, setBots] = useState(0);
  const [botBrain, setBotBrain] = useState<BotBrain>("builtin");
  const [influences, setInfluences] = useState(false);
  const [kickstarter, setKickstarter] = useState(false);

  function submit(event: SyntheticEvent): void {
    event.preventDefault();
    onCreate({
      seats,
      bots,
      influences,
      kickstarter,
      ...(jev && botBrain === "jev" ? { botBrain } : {}),
    });
  }

  return (
    <section className={styles.layout}>
      <div className={styles.panel}>
        <h2>Open games</h2>
        {games.length === 0 ? (
          <p className={styles.empty}>No open games.</p>
        ) : (
          <ul className={styles.games}>
            {games.map((game) => (
              <li className={styles.game} key={game.id}>
                <span className={styles.gameInfo}>
                  <strong>{game.creator}</strong>
                  <span>
                    {game.seats} players · {game.humans.length} of {game.humansWanted} humans joined
                    · {game.bots} non-human
                  </span>
                  <small>
                    Influences: {game.options.influences ? "on" : "off"} · Kickstarter cards:{" "}
                    {game.options.kickstarter ? "on" : "off"}
                  </small>
                </span>
                <button
                  className={styles.button}
                  type="button"
                  onClick={() => {
                    onJoin(game.id);
                  }}
                >
                  Join
                </button>
              </li>
            ))}
          </ul>
        )}
        {error !== null && (
          <p className={styles.error} role="alert">
            {error.message}
          </p>
        )}
      </div>
      <form className={styles.panel} onSubmit={submit}>
        <h2>Create a game</h2>
        <Count
          name="Players"
          value={seats}
          min={MIN_PLAYERS}
          max={MAX_PLAYERS}
          onChange={(next) => {
            setSeats(next);
            setBots((current) => Math.min(current, next));
          }}
        />
        <Count name="Non-human players" value={bots} min={0} max={seats} onChange={setBots} />
        {jev ? (
          <label className={styles.field}>
            Non-human brain
            <select
              value={botBrain}
              onChange={(event) => {
                setBotBrain(event.target.value === "jev" ? "jev" : "builtin");
              }}
            >
              <option value="builtin">Built-in player</option>
              <option value="jev">Jev</option>
            </select>
          </label>
        ) : (
          <p>Non-human players use the built-in player.</p>
        )}
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={influences}
            onChange={(event) => {
              setInfluences(event.target.checked);
            }}
          />
          Influences
        </label>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={kickstarter}
            onChange={(event) => {
              setKickstarter(event.target.checked);
            }}
          />
          Kickstarter cards
        </label>
        <p>Kickstarter cards have no printed rules and follow the readings of the specification.</p>
        <button className={styles.button} type="submit">
          Create game
        </button>
      </form>
    </section>
  );
}
