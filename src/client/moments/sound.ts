// The sounds of the game (architecture, Moments): samples that the browser
// plays with Web Audio. Nothing is loaded and no audio device is opened until
// the player has switched the sound on. A browser plays no sound before the
// first press on the page, so the first press wakes the audio.

import { assetUrl } from "../base.ts";
import { soundWanted, watchSwitches } from "./switches.ts";

/** Every sound, with how loud it is played: 1 is as loud as the file. */
const LEVELS = {
  "switch-on": 0.5,
  "your-turn": 0.55,
  // The cards and coins were recorded quietly, the signals and machines loudly.
  "card-slide": 0.8,
  "card-place": 0.9,
  "card-shove": 0.8,
  agent: 0.9,
  deal: 0.6,
  shuffle: 0.8,
  flip: 0.6,
  "coins-gain": 0.9,
  "coins-pay": 0.8,
  "coins-lost": 0.9,
  "coins-stolen": 0.9,
  "module-stolen": 0.6,
  blocked: 0.35,
  exchange: 0.45,
  look: 0.35,
  shuttles: 0.35,
  "one-more": 0.5,
  win: 0.6,
} as const;

export type SoundName = keyof typeof LEVELS;

/** Every sound the game can play. */
export const SOUND_NAMES = Object.keys(LEVELS) as SoundName[];

let context: AudioContext | null = null;
const loaded = new Map<SoundName, Promise<AudioBuffer | null>>();
/** What plays now. Switching the sound off stops it, so that it cannot go on when the sound comes back. */
const playing = new Set<AudioBufferSourceNode>();

/** The audio device of the page, opened at the first call. Null where a browser has none. */
export function audio(): AudioContext | null {
  if (context !== null) return context;
  if (typeof window.AudioContext !== "function") return null;
  context = new window.AudioContext();
  return context;
}

const woken = new Set<() => void>();

/** Tells `listener` each time the audio was woken: what could not play before may play now. */
export function watchAudio(listener: () => void): () => void {
  woken.add(listener);
  return () => woken.delete(listener);
}

function load(name: SoundName, on: AudioContext): Promise<AudioBuffer | null> {
  const before = loaded.get(name);
  if (before !== undefined) return before;
  const buffer = fetch(assetUrl(`sounds/${name}.mp3`))
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(name))))
    .then((bytes) => on.decodeAudioData(bytes))
    // A sound that cannot be had is left out: the game goes on without it.
    .catch(() => null);
  loaded.set(name, buffer);
  return buffer;
}

/** Plays `name` now, if the player has the sound on. */
export function play(name: SoundName): void {
  if (!soundWanted()) return;
  const on = audio();
  if (on === null) return;
  const asked = on.currentTime;
  void load(name, on).then((buffer) => {
    // Still wanted, and not so late that it would belong to something else.
    if (buffer === null || !soundWanted() || on.state !== "running") return;
    if (on.currentTime - asked > 0.5) return;
    const source = on.createBufferSource();
    const gain = on.createGain();
    source.buffer = buffer;
    gain.gain.value = LEVELS[name];
    source.connect(gain).connect(on.destination);
    playing.add(source);
    source.onended = () => playing.delete(source);
    source.start();
  });
}

/** Wakes the audio. A browser lets it start only inside a press or a key. */
export function wake(): void {
  if (!soundWanted()) return;
  const on = audio();
  if (on === null) return;
  const tell = () => {
    for (const listener of woken) listener();
  };
  if (on.state === "suspended") void on.resume().then(tell);
  else tell();
}

/** Every press and key wakes the audio while the sound is on, and switching it off silences it. */
export function listenForSound(): () => void {
  const off = watchSwitches(() => {
    if (soundWanted() || context === null) return;
    for (const source of playing) source.stop();
    playing.clear();
    if (context.state === "running") void context.suspend();
  });
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("keydown", wake, true);
  return () => {
    off();
    window.removeEventListener("pointerdown", wake, true);
    window.removeEventListener("keydown", wake, true);
  };
}

/** For tests: forget the audio device and what was loaded. */
export function resetSound(): void {
  context = null;
  loaded.clear();
  playing.clear();
}
