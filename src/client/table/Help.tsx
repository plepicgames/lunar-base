import { useEffect, useId, useRef, useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { assetUrl } from "../base.ts";
import { useModalFocus } from "../cards/modal-focus.ts";
import {
  MusicSwitch,
  SettingsButton,
  SoundButton,
  SoundSwitch,
  SwitchRow,
} from "../moments/Switches.tsx";
import { goalsNeeded, influencesWin, oneCount } from "../words/goal.ts";
import { houseRulesSaid } from "../words/house-rules.ts";
import { ONE_MORE, whoKeeps } from "../words/round.ts";
import { Goal } from "./Goal.tsx";
import styles from "./Help.module.css";

const pages = [4, 21, 22, 23, 24, 25, 26] as const;

const readingsOf = (view: GameView): readonly string[] => [
  "Placement: Modules cover two grid cells; touching Orb halves must match. Blank edges may touch.",
  oneCount(view)
    ? `${ONE_MORE}: victory is not checked in these turns. All players are counted once, after the Shuttle Credits of the last turn.`
    : influencesWin(view)
      ? "Game end: victory is checked after each state change. At turn end, Shuttle Credits and the active player's four Influences are checked together."
      : "Game end: victory is checked after each state change, and at turn end after the Shuttle Credits. Influences are never counted.",
  "Achievements: only icons printed on cards count. Asteroid Grinder and Inflatable Habitat have none.",
  "Influence defence: an affected player may ignore an Agent's remaining effects on them or their Base, after the Agent's choices and before the effect. The same stops an effect of another player's Main Action on them, which is not in the rulebook.",
  "Kickstarter cards: optional, with eight Influences per game. Transparency shows only the Deck top and hides the Discard pile while active.",
  "Non-human seats: any number, including every seat. An all-bot game's creator watches the public view.",
  `After a victory: any player may ask for ${ONE_MORE.toLowerCase()}. Then all players are counted once more. This is not in the rulebook.`,
  "Service limits: a game with no winner stops after 300 turns; a turn stops after 5,000 engine steps.",
];

interface HelpDialogProps {
  readonly view: GameView;
  readonly onClose: () => void;
  /** A selector for where the focus goes on close when its origin is gone. */
  readonly returnTo?: string;
  /** The rulings scroll on their own beside the pages, so the keyboard must reach them. */
  readonly rulingsScroll?: boolean;
  /** With the switches of the sound: for the phone table, which has no icon for them yet. */
  readonly device?: boolean;
}

export function HelpDialog({
  view,
  onClose,
  returnTo,
  rulingsScroll = false,
  device = false,
}: HelpDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const deviceId = useId();
  const [index, setIndex] = useState(0);
  useModalFocus(ref, { onEscape: onClose, fallback: returnTo });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        setIndex((current) =>
          Math.max(0, Math.min(pages.length - 1, current + (event.key === "ArrowRight" ? 1 : -1))),
        );
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  const page = pages[index];
  const houseRules = houseRulesSaid(view.config);
  const two = goalsNeeded(view) === 2;
  return (
    <div className={styles.backdrop}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.dialog}
      >
        <header className={styles.header}>
          <h2 id={titleId}>Rulebook help</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </header>
        <section className={styles.goal} aria-label="How to win">
          <Goal view={view} />
          {oneCount(view) ? (
            <p>
              {ONE_MORE}: no goal ends the game at once. After the last of these turns all players
              are counted, whoever had won before, and the one who has reached the most of these
              goals wins; a tie is shared. The achievements must all be different.
              {influencesWin(view) && " Four Influences count in every hand, and are shown."}{" "}
              {whoKeeps(view)}
            </p>
          ) : (
            <p>
              {two
                ? "The game ends as soon as somebody has reached two of these goals at the same moment; one alone does not end it. "
                : "The game ends as soon as somebody gets there. "}
              The achievements must all be different. When several players get there together, the
              one who has reached the most of these goals wins, and a tie is shared.
            </p>
          )}
          {houseRules !== null && (
            <p>
              {houseRules}. These are not in the rulebook, and count instead of what its pages say.
              {view.influenceVictory === false &&
                " Four Influences do not win; the cards do everything else."}
            </p>
          )}
        </section>
        {/* After how to win, which Help begins with, and after Close, which takes the focus. */}
        {device && (
          <section className={styles.device} aria-labelledby={deviceId}>
            <h3 id={deviceId}>On this device</h3>
            <SwitchRow>
              <SoundSwitch />
              <MusicSwitch />
            </SwitchRow>
          </section>
        )}
        <div className={styles.content}>
          <section className={styles.pages} aria-label="Rulebook pages">
            <img
              src={assetUrl(`help/page-${String(page)}.webp`)}
              alt={`Rulebook page ${String(page)}`}
            />
            <nav className={styles.navigation} aria-label="Help pages">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => {
                  setIndex(index - 1);
                }}
              >
                Previous
              </button>
              <span>
                Page {page} · {index + 1} of {pages.length}
              </span>
              <button
                type="button"
                disabled={index === pages.length - 1}
                onClick={() => {
                  setIndex(index + 1);
                }}
              >
                Next
              </button>
            </nav>
          </section>
          <aside
            className={styles.readings}
            aria-label="Lunar Base rulings"
            tabIndex={rulingsScroll ? 0 : undefined}
          >
            <h3>How this game reads the rules</h3>
            <p>These choices fill gaps in the printed rulebook.</p>
            <ul>
              {readingsOf(view).map((reading) => (
                <li key={reading}>{reading}</li>
              ))}
            </ul>
          </aside>
        </div>
      </div>
    </div>
  );
}

export function Help({ view }: { readonly view: GameView }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.key !== "?" ||
        (target instanceof HTMLElement &&
          (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)))
      )
        return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <>
      <div className={styles.corner}>
        <SoundButton className={styles.soundButton} />
        <SettingsButton className={styles.soundButton} panelClassName={styles.settingsPanel} />
        <button
          type="button"
          className={styles.helpButton}
          onClick={() => {
            setOpen(true);
          }}
        >
          Help
        </button>
      </div>
      {open && (
        <HelpDialog
          view={view}
          rulingsScroll
          // A choice or the result can take the place of the dialog that Help was opened over. The
          // result takes the focus itself, and comes before its own buttons.
          returnTo='[data-focus-self], [role="dialog"][aria-modal="true"] button'
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
