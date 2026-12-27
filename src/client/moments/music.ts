// The background music (architecture, Moments): one piece of two and a half
// minutes that the browser plays over and over, for as long as a table is
// open, the sound is on and the music is on. The browser plays it as it
// arrives and keeps none of it decoded, so a long piece costs a phone no
// memory. The piece is quiet at its ends: the short silence that an MP3 has
// there is a breath and not a gap.

import { useEffect } from "react";
import { assetUrl } from "../base.ts";
import { audio, watchAudio } from "./sound.ts";
import { musicWanted, soundWanted, watchSwitches } from "./switches.ts";

/** Under the sounds of the game: it is the room, not the event. */
const LEVEL = 0.3;

let tables = 0;
let player: HTMLAudioElement | null = null;
let going = false;

function wanted(): boolean {
  return tables > 0 && soundWanted() && musicWanted();
}

/** The player of the piece, made at the first call: its sound goes through the audio device, which sets how loud it is. */
function piece(on: AudioContext): HTMLAudioElement {
  if (player !== null) return player;
  player = new Audio(assetUrl("music/regolith-drift.mp3"));
  player.loop = true;
  player.preload = "none";
  const gain = on.createGain();
  gain.gain.value = LEVEL;
  on.createMediaElementSource(player).connect(gain).connect(on.destination);
  return player;
}

function stop(): void {
  going = false;
  player?.pause();
}

/**
 * Starts or stops the music, to fit what is wanted now. A browser lets it
 * start only inside a press or a key: a start that is refused is tried again
 * when the audio is woken.
 */
function fit(): void {
  if (!wanted()) {
    stop();
    return;
  }
  const on = audio();
  if (going || on === null) return;
  going = true;
  const playing = piece(on);
  // From its beginning: it fades in there.
  playing.currentTime = 0;
  void playing.play().catch(() => {
    going = false;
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

/** For tests: forget the player and what plays. */
export function resetMusic(): void {
  stop();
  player = null;
  tables = 0;
}
