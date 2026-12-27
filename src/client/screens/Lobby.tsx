import { useId, useRef, useState, type SyntheticEvent } from "react";
import type {
  BotBrain,
  ClientMessageInput,
  HouseRules,
  LobbyGame,
} from "../../protocol/messages.ts";
import { HOUSE_RULES, HOUSE_RULE_LABELS, houseRulesSaid } from "../words/house-rules.ts";
import { Switches } from "../moments/Switches.tsx";
import styles from "./Lobby.module.css";

interface LobbyProps {
  readonly jev?: boolean;
  readonly games: readonly LobbyGame[];
  readonly onCreate: (
    options: Omit<Extract<ClientMessageInput, { type: "lobby.create" }>, "type">,
  ) => void;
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
  readonly label: string;
  /** What the buttons beside the field count: "More players". */
  readonly noun: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

/**
 * A number of one digit, held between two others, so a digit typed at any place of the field is
 * the number. A phone has no arrows in the field: there two buttons stand beside it,
 * and a touch selects the number, as does each change after it.
 */
function Count({ label, noun, value, min, max, onChange }: CountProps) {
  const touched = useRef(false);
  const steps = [
    { by: -1, sign: "−", says: `Fewer ${noun}`, ends: value <= min },
    { by: 1, sign: "+", says: `More ${noun}`, ends: value >= max },
  ];
  return (
    <div className={styles.count}>
      <label className={styles.field}>
        {label}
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
          onChange={({ currentTarget: field }) => {
            // What the field holds beside the last number is the digit typed.
            const next = clamp(field.value.replace(String(value), ""), min, max, value);
            // React leaves "02" in the field, because it is the same number.
            field.value = String(next);
            onChange(next);
            if (touched.current) {
              queueMicrotask(() => {
                field.select();
              });
            }
          }}
        />
      </label>
      {steps.map(({ by, sign, says, ends }) => (
        <button
          key={sign}
          type="button"
          className={styles.step}
          aria-label={says}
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

export function Lobby({ games, onCreate, onJoin, jev = false }: LobbyProps) {
  const [seats, setSeats] = useState(MIN_PLAYERS);
  const [bots, setBots] = useState(0);
  const [botBrain, setBotBrain] = useState<BotBrain>("builtin");
  const [influences, setInfluences] = useState(false);
  const [kickstarter, setKickstarter] = useState(false);
  // Only what is on: a rule that is off is not sent.
  const [houseRules, setHouseRules] = useState<HouseRules>({});
  const needsId = useId();
  const deviceId = useId();

  function setHouseRule(rule: keyof HouseRules, on: boolean): void {
    setHouseRules(({ [rule]: _, ...others }) => (on ? { ...others, [rule]: true } : others));
  }

  function submit(event: SyntheticEvent): void {
    event.preventDefault();
    onCreate({
      seats,
      bots,
      influences,
      kickstarter,
      ...(jev && botBrain === "jev" ? { botBrain } : {}),
      ...houseRules,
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
                  {houseRulesSaid(game.options) !== null && (
                    <span>{houseRulesSaid(game.options)}</span>
                  )}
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
        <section className={styles.device} aria-labelledby={deviceId}>
          <h3 id={deviceId}>On this device</h3>
          <Switches />
        </section>
      </div>
      <form className={styles.panel} onSubmit={submit}>
        <h2>Create a game</h2>
        <Count
          label="Players, human or not"
          noun="players"
          value={seats}
          min={MIN_PLAYERS}
          max={MAX_PLAYERS}
          onChange={(next) => {
            setSeats(next);
            setBots((current) => Math.min(current, next));
          }}
        />
        <Count
          label="Non-human players"
          noun="non-human players"
          value={bots}
          min={0}
          max={seats}
          onChange={setBots}
        />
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
              // Without the cards there is no such victory to turn off.
              if (!event.target.checked) setHouseRule("noInfluenceVictory", false);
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
        <fieldset className={styles.group}>
          <legend>{HOUSE_RULES}</legend>
          <p>Not in the rulebook. They change how the game is won; choose any of them.</p>
          {HOUSE_RULE_LABELS.map(([rule, label]) => {
            const needsInfluences = rule === "noInfluenceVictory" && !influences;
            return (
              <div key={rule}>
                <label className={styles.option}>
                  <input
                    type="checkbox"
                    checked={houseRules[rule] === true}
                    disabled={needsInfluences}
                    aria-describedby={needsInfluences ? needsId : undefined}
                    onChange={(event) => {
                      setHouseRule(rule, event.target.checked);
                    }}
                  />
                  {label}
                </label>
                {needsInfluences && (
                  <small id={needsId}>Tick Influences above to choose this one.</small>
                )}
              </div>
            );
          })}
        </fieldset>
        <button className={styles.button} type="submit">
          Create game
        </button>
      </form>
    </section>
  );
}
