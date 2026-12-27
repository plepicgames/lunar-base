// The background music (architecture, Moments): one piece that goes round, for
// as long as a table is open, the sound is on and the music is on. The file
// holds one round and a tail that repeats its beginning; it fades in at its
// start and out over the tail. Each round is started over the tail of the one
// before, and the two add up to an unbroken sound.

import { useEffect } from "react";
import { assetUrl } from "../base.ts";
import { audio, watchAudio } from "./sound.ts";
import { musicWanted, soundWanted, watchSwitches } from "./switches.ts";

/** Under the sounds of the game: it is the room, not the event. */
const LEVEL = 0.3;
/** The tail of the file, in seconds: tools/assets/music.ts renders it. */
const TAIL_S = 3;

let tables = 0;
let piece: Promise<AudioBuffer | null> | null = null;
let going = false;
let timer: number | null = null;
const rounds = new Set<AudioBufferSourceNode>();

function load(on: AudioContext): Promise<AudioBuffer | null> {
  piece ??= fetch(assetUrl("music/regolith-drift.mp3"))
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error())))
    .then((bytes) => on.decodeAudioData(bytes))
    // Music that cannot be had is left out: the game goes on without it.
    .catch(() => null);
  return piece;
}

function wanted(): boolean {
  return tables > 0 && soundWanted() && musicWanted();
}

function round(on: AudioContext, buffer: AudioBuffer, at: number): void {
  const source = on.createBufferSource();
  const gain = on.createGain();
  source.buffer = buffer;
  gain.gain.value = LEVEL;
  source.connect(gain).connect(on.destination);
  rounds.add(source);
  source.onended = () => rounds.delete(source);
  source.start(at);
  // The next round begins where the tail of this one does, and is asked for a second before.
  const next = at + buffer.duration - TAIL_S;
  timer = window.setTimeout(
    () => {
      timer = null;
      if (going) round(on, buffer, Math.max(next, on.currentTime));
    },
    Math.max(0, (next - on.currentTime - 1) * 1000),
  );
}

function stop(): void {
  going = false;
  if (timer !== null) window.clearTimeout(timer);
  timer = null;
  for (const source of rounds) source.stop();
  rounds.clear();
}

/** Starts or stops the music, to fit what is wanted now and whether the audio is awake. */
function fit(): void {
  if (!wanted()) {
    stop();
    return;
  }
  const on = audio();
  if (going || on === null || on.state !== "running") return;
  going = true;
  void load(on).then((buffer) => {
    // Asked for and stopped again while it loaded, or started by another call.
    if (buffer === null || !going || rounds.size > 0 || !wanted()) {
      if (buffer === null) going = false;
      return;
    }
    round(on, buffer, on.currentTime + 0.05);
  });
}

/** The music plays while the table that calls this is open. */
export function useMusic(): void {
  useEffect(() => {
    tables += 1;
    const offSwitches = watchSwitches(fit);
    const offAudio = watchAudio(fit);
    fit();
    return () => {
      tables -= 1;
      offSwitches();
      offAudio();
      fit();
    };
  }, []);
}

/** For tests: forget what was loaded and what plays. */
export function resetMusic(): void {
  stop();
  piece = null;
  tables = 0;
}
