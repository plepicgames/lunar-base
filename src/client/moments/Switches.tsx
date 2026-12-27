import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { play, wake } from "./sound.ts";
import {
  setFancyWanted,
  setMusicWanted,
  setSoundWanted,
  useFancyWanted,
  useMusicWanted,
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

interface SwitchProps {
  readonly name: string;
  readonly on: boolean;
  readonly onSwitch: (on: boolean) => void;
  /** Why it takes no press, when it takes none. */
  readonly locked?: string;
  /** What the player should know about it now. */
  readonly note?: string;
}

function Switch({ name, on, onSwitch, locked, note }: SwitchProps) {
  const told = useId();
  const says = locked ?? note;
  return (
    <label className={styles.switch}>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={locked !== undefined}
        aria-describedby={says === undefined ? undefined : told}
        onChange={(event) => {
          onSwitch(event.target.checked);
        }}
      />
      {name}
      {says !== undefined && (
        <span id={told} className={styles.why}>
          {says}
        </span>
      )}
    </label>
  );
}

/** All sound of the game: the sounds of what happens, and the music. Off at first. */
export function SoundSwitch() {
  return <Switch name="Sound" on={useSoundWanted()} onSwitch={switchSound} />;
}

/** The music alone. It is on at first, and is heard only while the sound is on. */
export function MusicSwitch() {
  const sound = useSoundWanted();
  return (
    <Switch
      name="Background music"
      on={useMusicWanted()}
      onSwitch={setMusicWanted}
      {...(sound ? {} : { note: "Plays when the sound is on" })}
    />
  );
}

/**
 * The moments of the table. On at first; where the system asks for less motion
 * it is off, cannot be turned on, and says why.
 */
export function FancySwitch() {
  const fancy = useFancyWanted();
  const reduced = useReducedMotion();
  return (
    <Switch
      name="Fancy visuals"
      on={fancy && !reduced}
      onSwitch={setFancyWanted}
      {...(reduced ? { locked: "Off: your system asks for less motion" } : {})}
    />
  );
}

/** Switches side by side, where there is room for a row of them. */
export function SwitchRow({ children }: { readonly children: ReactNode }) {
  return <span className={styles.switches}>{children}</span>;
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
      className={`${styles.icon} ${className ?? ""}`}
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

/**
 * The settings of this browser behind a cogwheel beside the loudspeaker: the
 * fancy visuals and the background music. A press opens them and a second
 * press, Escape or a press elsewhere closes them. The table gives the button
 * its look, and `panelClassName` says on which side of it the settings open.
 */
export function SettingsButton({
  className,
  panelClassName,
}: {
  readonly className?: string;
  readonly panelClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) {
        setOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Its own Escape: it does not also close what is under it.
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [open]);
  return (
    <span ref={root} className={styles.settings}>
      <button
        ref={button}
        type="button"
        className={`${styles.icon} ${className ?? ""}`}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        aria-label="Settings"
        title="Settings"
        onClick={() => {
          setOpen(!open);
        }}
      >
        <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" aria-hidden="true">
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M10.3 2h3.4l.5 2.6 1.7.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.7 2.6.5v3.4l-2.6.5-.7 1.7 1.5 2.2-2.4 2.4-2.2-1.5-1.7.7-.5 2.6h-3.4l-.5-2.6-1.7-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.7L2 13.700v-3.400l2.600-.5.7-1.7-1.500-2.200 2.400-2.400 2.200 1.500 1.700-.7zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z"
          />
        </svg>
      </button>
      {open && (
        <div
          id={panel}
          role="group"
          aria-label="Settings"
          className={`${styles.panel} ${panelClassName ?? ""}`}
        >
          <FancySwitch />
          <MusicSwitch />
        </div>
      )}
    </span>
  );
}
