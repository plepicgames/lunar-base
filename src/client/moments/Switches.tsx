import { useId } from "react";
import { setFancyWanted, useFancyWanted, useReducedMotion } from "./switches.ts";
import styles from "./Switches.module.css";

/**
 * The switches of this browser, in the lobby and in the Help dialog of both
 * tables. "Fancy visuals" turns the moments of the table on and off, also
 * during a game. Where the system asks for less motion it is off, cannot be
 * turned on, and says why.
 */
export function Switches() {
  const wanted = useFancyWanted();
  const reduced = useReducedMotion();
  const why = useId();
  return (
    <label className={styles.switch}>
      <input
        type="checkbox"
        role="switch"
        checked={wanted && !reduced}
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
  );
}
