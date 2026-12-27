import { useId } from "react";
import { play, wake } from "./sound.ts";
import {
  setFancyWanted,
  setSoundWanted,
  useFancyWanted,
  useReducedMotion,
  useSoundWanted,
} from "./switches.ts";
import styles from "./Switches.module.css";

/** Switches the sound, inside the press that asked for it: only there may a browser start audio. */
function switchSound(on: boolean): void {
  setSoundWanted(on);
  if (!on) return;
  wake();
  // The sound of the switch says that the sound works, and how loud it is.
  play("switch-on");
}

/**
 * The switches of this browser, in the lobby and in the Help dialog of both
 * tables. Both are off at first. "Sound" plays the sounds of the game. "Fancy
 * visuals" turns the moments of the table on and off, also during a game;
 * where the system asks for less motion it is off, cannot be turned on, and
 * says why. A table that shows no moment yet leaves that switch out: a switch
 * that changes nothing is not offered.
 */
export function Switches({ fancy: offered = true }: { readonly fancy?: boolean }) {
  const sound = useSoundWanted();
  const fancy = useFancyWanted();
  const reduced = useReducedMotion();
  const why = useId();
  return (
    <span className={styles.switches}>
      <label className={styles.switch}>
        <input
          type="checkbox"
          role="switch"
          checked={sound}
          onChange={(event) => {
            switchSound(event.target.checked);
          }}
        />
        Sound
      </label>
      {offered && (
        <label className={styles.switch}>
          <input
            type="checkbox"
            role="switch"
            checked={fancy && !reduced}
            disabled={reduced}
            aria-describedby={reduced ? why : undefined}
            onChange={(event) => {
              setFancyWanted(event.target.checked);
            }}
          />
          Fancy visuals
          {reduced && (
            <span id={why} className={styles.why}>
              Off: your system asks for less motion
            </span>
          )}
        </label>
      )}
    </span>
  );
}

/**
 * The sound, one press away during a game: a button with a loudspeaker, which
 * is crossed out while the sound is off. The table gives it its place and look.
 */
export function SoundButton({ className }: { readonly className?: string }) {
  const sound = useSoundWanted();
  return (
    <button
      type="button"
      className={`${styles.sound} ${className ?? ""}`}
      aria-pressed={sound}
      aria-label="Sound"
      title={sound ? "Sound is on" : "Sound is off"}
      onClick={() => {
        switchSound(!sound);
      }}
    >
      <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" aria-hidden="true">
        <path d="M3 9.5v5h3.5L11 19V5L6.5 9.5z" fill="currentColor" />
        {sound ? (
          <path
            d="M14.5 8.5a5 5 0 0 1 0 7M17 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M15 9.5l5 5m0-5l-5 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
      </svg>
    </button>
  );
}
