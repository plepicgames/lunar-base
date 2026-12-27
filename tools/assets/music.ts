// The background music of the game (docs/decisions/0013-show-events-as-moments.md):
// "Regolith Drift", a slow piece for pads, a low tone and glass bells, written
// for the game and made by this script alone. No sample and no recording is in
// it. `npm run assets:music` renders it and writes `assets/music/`; the verify
// step checks the file against the manifest.
//
// The piece goes round: its end leads into its beginning. The file holds one
// round and a tail of 3 s that repeats the beginning. It fades in over its
// first 3 s and out over that tail, so the client plays it again over the tail
// of the round before and the two add up to an unbroken sound.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

export const MUSIC_FILE = "regolith-drift.mp3";
/** One round, and the tail that the next round is played over, in seconds. */
export const ROUND_S = 48;
export const TAIL_S = 3;

const RATE = 44_100;
const N = ROUND_S * RATE;
const CHORD_S = ROUND_S / 4;

/** A small generator with a seed, so that every build is the same piece. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The frequency of a note: 69 is the A of 440 Hz. */
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

// D minor, with the ninth: wide, cool and unresolved. Each chord is a low
// tone and four voices that move by a step at most.
const D2 = 38;
const CHORDS = [
  { low: D2, voices: [57, 60, 64, 65], bells: [74, 77, 81, 76, 84] }, // Dm9
  { low: D2 - 4, voices: [57, 60, 62, 65], bells: [74, 77, 81, 72, 82] }, // Bbmaj9
  { low: D2 + 3, voices: [57, 60, 64, 67], bells: [76, 79, 81, 72, 84] }, // Fmaj9
  { low: D2 - 2, voices: [55, 60, 62, 64], bells: [74, 76, 79, 72, 86] }, // Cadd9
] as const;

/** A tune of the bells in each chord: when, in seconds of the chord, and which of its bells. */
const TUNE = [
  [1.5, 2],
  [3, 1],
  [4.5, 0],
  [7.5, 3],
  [9.75, 1],
] as const;

function render(): { left: Float32Array; right: Float32Array } {
  const dryL = new Float32Array(N);
  const dryR = new Float32Array(N);
  const bellL = new Float32Array(N);
  const bellR = new Float32Array(N);
  const next = random(1969);

  /** Adds a tone that swells and fades, anywhere in the round: what runs past the end comes in at the start. */
  const swell = (
    [toL, toR]: readonly [Float32Array, Float32Array],
    from: number,
    seconds: number,
    attack: number,
    release: number,
    pan: number,
    wave: (t: number) => number,
  ) => {
    const start = Math.round(from * RATE);
    const length = Math.round(seconds * RATE);
    const [gainL, gainR] = [
      Math.cos((pan + 1) * (Math.PI / 4)),
      Math.sin((pan + 1) * (Math.PI / 4)),
    ];
    for (let i = 0; i < length; i++) {
      const t = i / RATE;
      const up = Math.min(1, t / attack);
      const down = Math.min(1, (seconds - t) / release);
      // Raised cosines: no corner to hear.
      const level = (0.5 - 0.5 * Math.cos(Math.PI * up)) * (0.5 - 0.5 * Math.cos(Math.PI * down));
      const value = wave(t) * level;
      const at = (((start + i) % N) + N) % N;
      toL[at] = (toL[at] ?? 0) + value * gainL;
      toR[at] = (toR[at] ?? 0) + value * gainR;
    }
  };

  CHORDS.forEach((chord, index) => {
    const from = index * CHORD_S;
    // The pad: each voice twice, a little apart in pitch, which makes it move slowly.
    chord.voices.forEach((note, voice) => {
      for (const apart of [-0.03, 0.03]) {
        const f = hz(note + apart);
        const [p1, p2, p3] = [next(), next(), next()].map((x) => x * 2 * Math.PI);
        const breath = 0.05 + next() * 0.05;
        const pan = (voice - 1.5) / 2.2 + apart * 7;
        // It comes before its chord and stays into the next: the chords melt.
        swell([dryL, dryR], from - 3, CHORD_S + 7.5, 4.5, 6, pan, (t) => {
          const a = 2 * Math.PI * f * t;
          const sway = 1 + 0.25 * Math.sin(2 * Math.PI * breath * t + (p3 ?? 0));
          return (
            0.05 *
            sway *
            (Math.sin(a + (p1 ?? 0)) + 0.3 * Math.sin(2 * a + (p2 ?? 0)) + 0.1 * Math.sin(3 * a))
          );
        });
      }
    });
    // The low tone under it.
    const low = hz(chord.low);
    swell([dryL, dryR], from - 1, CHORD_S + 3, 3, 4, 0, (t) => {
      const a = 2 * Math.PI * low * t;
      return 0.16 * (Math.sin(a) + 0.25 * Math.sin(2 * a));
    });
    // A high, thin air over it, an octave and more above the voices.
    const air = hz(chord.voices[2] + 24);
    swell([dryL, dryR], from + 2, CHORD_S - 2, 5, 5, index % 2 === 0 ? 0.5 : -0.5, (t) => {
      return 0.008 * Math.sin(2 * Math.PI * air * t + 3 * Math.sin(2 * Math.PI * 0.11 * t));
    });

    // The bells: glass, struck softly. The tune, then one or two more, where they fall.
    const strike = (when: number, note: number, loud: number) => {
      const f = hz(note);
      const pan = next() * 1.6 - 0.8;
      swell([bellL, bellR], from + when, 4.5, 0.004, 4.4, pan, (t) => {
        // One tone that bends another: the sound of a struck bar, dying as it rings.
        const ring = Math.exp(-t * 1.5);
        const bend = 1.3 * Math.exp(-t * 4);
        return (
          loud * ring * Math.sin(2 * Math.PI * f * t + bend * Math.sin(2 * Math.PI * f * 3.5 * t))
        );
      });
    };
    for (const [when, which] of TUNE) {
      // The second half of the round answers the first an octave down, and leaves a note out.
      if (index >= 2 && which === 3) continue;
      strike(when, (chord.bells[which] ?? 74) - (index === 3 ? 12 : 0), 0.085);
    }
    for (let extra = 0; extra < 2; extra++) {
      const which = Math.floor(next() * chord.bells.length);
      strike(5.5 + next() * 5.5, (chord.bells[which] ?? 74) + 12, 0.03);
    }
  });

  // The bells echo from side to side, each echo softer. An echo that runs past
  // the end of the round comes in at its start.
  const echo = Math.round(0.75 * RATE);
  const [struckL, struckR] = [bellL.slice(), bellR.slice()];
  for (let nth = 1, level = 0.25; nth <= 6; nth++, level *= 0.25) {
    const [fromL, fromR] = nth % 2 === 1 ? [struckR, struckL] : [struckL, struckR];
    for (let i = 0; i < N; i++) {
      const from = (((i - nth * echo) % N) + N) % N;
      bellL[i] = (bellL[i] ?? 0) + level * (fromL[from] ?? 0);
      bellR[i] = (bellR[i] ?? 0) + level * (fromR[from] ?? 0);
    }
  }

  // The room: eight echoes of different lengths that feed each other, and
  // lose their height as they go. Run twice round for the same reason.
  const lengths = [1423, 1699, 1973, 2281, 2617, 2903, 3251, 3559].map((n) => n * 2);
  const lines = lengths.map((length) => new Float32Array(length));
  const damped = new Float32Array(lengths.length);
  const heads = new Int32Array(lengths.length);
  const wetL = new Float32Array(N);
  const wetR = new Float32Array(N);
  const out = new Float32Array(lengths.length);
  const LOW_CUT = 1 - Math.exp((-2 * Math.PI * 180) / RATE);
  let [lowL, lowR] = [0, 0];
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < N; i++) {
      // The room does not get the low tones: they would cloud it.
      const rawL = (dryL[i] ?? 0) * 0.6 + (bellL[i] ?? 0);
      const rawR = (dryR[i] ?? 0) * 0.6 + (bellR[i] ?? 0);
      lowL += LOW_CUT * (rawL - lowL);
      lowR += LOW_CUT * (rawR - lowR);
      const [inL, inR] = [rawL - lowL, rawR - lowR];
      let sum = 0;
      for (let k = 0; k < lines.length; k++) {
        const value = lines[k]?.[heads[k] ?? 0] ?? 0;
        damped[k] = (damped[k] ?? 0) * 0.45 + value * 0.55;
        out[k] = damped[k] ?? 0;
        sum += out[k] ?? 0;
      }
      // Each line takes the others, turned over: the echoes spread and do not ring.
      const mixed = sum * (2 / lines.length);
      let [l, r] = [0, 0];
      for (let k = 0; k < lines.length; k++) {
        const line = lines[k];
        const head = heads[k] ?? 0;
        if (line === undefined) continue;
        line[head] = (k % 2 === 0 ? inL : inR) + 0.76 * ((out[k] ?? 0) - mixed);
        heads[k] = (head + 1) % line.length;
        if (k % 2 === 0) l += out[k] ?? 0;
        else r += out[k] ?? 0;
      }
      wetL[i] = l;
      wetR[i] = r;
    }
  }

  const left = new Float32Array(N + TAIL_S * RATE);
  const right = new Float32Array(N + TAIL_S * RATE);
  let peak = 0;
  for (let i = 0; i < left.length; i++) {
    const at = i % N;
    left[i] = (dryL[at] ?? 0) + (bellL[at] ?? 0) * 0.8 + (wetL[at] ?? 0) * 0.2;
    right[i] = (dryR[at] ?? 0) + (bellR[at] ?? 0) * 0.8 + (wetR[at] ?? 0) * 0.2;
    peak = Math.max(peak, Math.abs(left[i] ?? 0), Math.abs(right[i] ?? 0));
  }
  // As loud as the file can hold with room to spare, then the fade in and the fade out.
  const scale = 0.7 / peak;
  const fade = TAIL_S * RATE;
  for (let i = 0; i < left.length; i++) {
    const level = scale * Math.min(1, i / fade, (left.length - i) / fade);
    left[i] = (left[i] ?? 0) * level;
    right[i] = (right[i] ?? 0) * level;
  }
  return { left, right };
}

function wav({ left, right }: { left: Float32Array; right: Float32Array }): Buffer {
  const data = Buffer.alloc(left.length * 4);
  for (let i = 0; i < left.length; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i] ?? 0)) * 32_767), i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i] ?? 0)) * 32_767), i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

interface MusicManifest {
  readonly version: 1;
  readonly file: string;
  readonly source: string;
  readonly sha256: string;
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const SOURCE = "tools/assets/music.ts";
const MOST_BYTES = 800_000;

export async function verifyMusicAssets(assetsDir: string): Promise<void> {
  let manifest: MusicManifest;
  try {
    manifest = JSON.parse(
      await readFile(join(assetsDir, "manifest.json"), "utf8"),
    ) as MusicManifest;
  } catch (error) {
    throw new Error("Missing or invalid assets/music/manifest.json", { cause: error });
  }
  if (manifest.version !== 1 || manifest.file !== MUSIC_FILE || manifest.source !== SOURCE) {
    throw new Error("Invalid assets/music/manifest.json");
  }
  let bytes: Buffer;
  try {
    bytes = await readFile(join(assetsDir, MUSIC_FILE));
  } catch (error) {
    throw new Error(`Missing music: ${MUSIC_FILE}`, { cause: error });
  }
  if (sha256(bytes) !== manifest.sha256) throw new Error(`Changed music: ${MUSIC_FILE}`);
  if (bytes.length > MOST_BYTES) throw new Error(`Music too large: ${MUSIC_FILE}`);
  for (const file of await readdir(assetsDir)) {
    if (file !== "manifest.json" && file !== MUSIC_FILE) throw new Error(`Unlisted file: ${file}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const assetsDir = join(process.cwd(), "assets/music");
  await mkdir(assetsDir, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "lunar-music-"));
  try {
    await writeFile(join(work, "round.wav"), wav(render()));
    // `--wav <path>` keeps the sound as it was rendered, to look at or listen to.
    const keep = process.argv.indexOf("--wav");
    const kept = keep > 0 ? process.argv[keep + 1] : undefined;
    if (kept !== undefined) await writeFile(resolve(kept), await readFile(join(work, "round.wav")));
    await promisify(execFile)("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      join(work, "round.wav"),
      "-b:a",
      "112k",
      // Nothing that names the machine or the day it was built on.
      "-map_metadata",
      "-1",
      "-fflags",
      "+bitexact",
      "-write_xing",
      "0",
      "-id3v2_version",
      "0",
      join(assetsDir, MUSIC_FILE),
    ]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  const manifest: MusicManifest = {
    version: 1,
    file: MUSIC_FILE,
    source: SOURCE,
    sha256: sha256(await readFile(join(assetsDir, MUSIC_FILE))),
  };
  await writeFile(join(assetsDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`Music built: ${MUSIC_FILE}.\n`);
}
