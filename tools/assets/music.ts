// The music of the game (docs/decisions/0013-show-events-as-moments.md),
// written for the game and made by this script alone. No sample and no
// recording is in it. `npm run assets:music` renders it and writes
// `assets/music/`; the verify step checks the files against the manifest.
//
// "Regolith Drift" is the background: slow pads, a low tone and glass bells,
// in three parts of 48 s. The first has a tune of the bells, the second has
// no bell but a few far ones, the third answers the tune lower. It is rendered
// round, so that its end leads into its beginning, and fades out at its end
// and in at its start: the client plays it over and over.
//
// "Touchdown" is the sound of a victory: bells that climb over a pad that
// opens, in two seconds.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const RATE = 44_100;
const CHORD_S = 12;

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

type Pair = readonly [Float32Array, Float32Array];
const pair = (length: number): Pair => [new Float32Array(length), new Float32Array(length)];

/**
 * Adds a tone that swells and fades to `to`, anywhere in it: what runs past
 * the end comes in at the start, which makes a piece go round.
 */
function swell(
  [toL, toR]: Pair,
  from: number,
  seconds: number,
  attack: number,
  release: number,
  pan: number,
  wave: (t: number) => number,
): void {
  const n = toL.length;
  const start = Math.round(from * RATE);
  const length = Math.round(seconds * RATE);
  const [gainL, gainR] = [Math.cos((pan + 1) * (Math.PI / 4)), Math.sin((pan + 1) * (Math.PI / 4))];
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    const up = Math.min(1, t / attack);
    const down = Math.min(1, (seconds - t) / release);
    // Raised cosines: no corner to hear.
    const level = (0.5 - 0.5 * Math.cos(Math.PI * up)) * (0.5 - 0.5 * Math.cos(Math.PI * down));
    const value = wave(t) * level;
    const at = (((start + i) % n) + n) % n;
    toL[at] = (toL[at] ?? 0) + value * gainL;
    toR[at] = (toR[at] ?? 0) + value * gainR;
  }
}

/** A voice of the pad: a tone twice, a little apart in pitch, which makes it move slowly. */
function padVoice(to: Pair, next: () => number, note: number, pan: number, level: number) {
  return (from: number, seconds: number, attack: number, release: number) => {
    for (const apart of [-0.03, 0.03]) {
      const f = hz(note + apart);
      const [p1, p2, p3] = [next(), next(), next()].map((x) => x * 2 * Math.PI);
      const breath = 0.05 + next() * 0.05;
      swell(to, from, seconds, attack, release, pan + apart * 7, (t) => {
        const a = 2 * Math.PI * f * t;
        const sway = 1 + 0.25 * Math.sin(2 * Math.PI * breath * t + (p3 ?? 0));
        return (
          level *
          sway *
          (Math.sin(a + (p1 ?? 0)) + 0.3 * Math.sin(2 * a + (p2 ?? 0)) + 0.1 * Math.sin(3 * a))
        );
      });
    }
  };
}

/** A bell of glass, struck softly: one tone that bends another, dying as it rings. */
function strike(to: Pair, from: number, note: number, loud: number, pan: number): void {
  const f = hz(note);
  swell(to, from, 4.5, 0.004, 4.4, pan, (t) => {
    const ring = Math.exp(-t * 1.5);
    const bend = 1.3 * Math.exp(-t * 4);
    return loud * ring * Math.sin(2 * Math.PI * f * t + bend * Math.sin(2 * Math.PI * f * 3.5 * t));
  });
}

/** The bells echo from side to side, each echo softer; an echo past the end comes in at the start. */
function echoed([bellL, bellR]: Pair): void {
  const n = bellL.length;
  const echo = Math.round(0.75 * RATE);
  const [struckL, struckR] = [bellL.slice(), bellR.slice()];
  for (let nth = 1, level = 0.25; nth <= 6; nth++, level *= 0.25) {
    const [fromL, fromR] = nth % 2 === 1 ? [struckR, struckL] : [struckL, struckR];
    for (let i = 0; i < n; i++) {
      const from = (((i - nth * echo) % n) + n) % n;
      bellL[i] = (bellL[i] ?? 0) + level * (fromL[from] ?? 0);
      bellR[i] = (bellR[i] ?? 0) + level * (fromR[from] ?? 0);
    }
  }
}

/**
 * The room: eight echoes of different lengths that feed each other and lose
 * their height as they go. It does not get the low tones, which would cloud
 * it. `times` is 2 for a piece that goes round, so that what rings past the
 * end is there at the start.
 */
function room([inL, inR]: Pair, times: 1 | 2): Pair {
  const n = inL.length;
  const lengths = [1423, 1699, 1973, 2281, 2617, 2903, 3251, 3559].map((length) => length * 2);
  const lines = lengths.map((length) => new Float32Array(length));
  const damped = new Float32Array(lengths.length);
  const heads = new Int32Array(lengths.length);
  const out = new Float32Array(lengths.length);
  const [wetL, wetR] = pair(n);
  const lowCut = 1 - Math.exp((-2 * Math.PI * 180) / RATE);
  let [lowL, lowR] = [0, 0];
  for (let time = 0; time < times; time++) {
    for (let i = 0; i < n; i++) {
      lowL += lowCut * ((inL[i] ?? 0) - lowL);
      lowR += lowCut * ((inR[i] ?? 0) - lowR);
      const [l0, r0] = [(inL[i] ?? 0) - lowL, (inR[i] ?? 0) - lowR];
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
        line[head] = (k % 2 === 0 ? l0 : r0) + 0.76 * ((out[k] ?? 0) - mixed);
        heads[k] = (head + 1) % line.length;
        if (k % 2 === 0) l += out[k] ?? 0;
        else r += out[k] ?? 0;
      }
      wetL[i] = l;
      wetR[i] = r;
    }
  }
  return [wetL, wetR];
}

/** Brings `sound` to `peak` of the full scale, and fades it in and out. */
function finished([left, right]: Pair, peak: number, fadeIn: number, fadeOut: number): Pair {
  let most = 0;
  for (let i = 0; i < left.length; i++) {
    most = Math.max(most, Math.abs(left[i] ?? 0), Math.abs(right[i] ?? 0));
  }
  const [up, down] = [fadeIn * RATE, fadeOut * RATE];
  for (let i = 0; i < left.length; i++) {
    const level =
      (peak / most) * Math.min(1, up === 0 ? 1 : i / up, down === 0 ? 1 : (left.length - i) / down);
    left[i] = (left[i] ?? 0) * level;
    right[i] = (right[i] ?? 0) * level;
  }
  return [left, right];
}

// D minor, with the ninth: wide, cool and unresolved. Each chord is a low
// tone and four voices that move by a step at most.
const D2 = 38;
const CHORDS = [
  { low: D2, voices: [57, 60, 64, 65], bells: [74, 77, 81, 76, 84] }, // Dm9
  { low: D2 - 4, voices: [57, 60, 62, 65], bells: [74, 77, 81, 72, 82] }, // Bbmaj9
  { low: D2 + 3, voices: [57, 60, 64, 67], bells: [76, 79, 81, 72, 84] }, // Fmaj9
  { low: D2 - 2, voices: [55, 60, 62, 64], bells: [74, 76, 79, 72, 86] }, // Cadd9
] as const;

/** The tune of the bells in each chord: when, in seconds of the chord, and which of its bells. */
const TUNE = [
  [1.5, 2],
  [3, 1],
  [4.5, 0],
  [7.5, 3],
  [9.75, 1],
] as const;
/** The answer of the third part: fewer notes, later, and the other way. */
const ANSWER = [
  [2.25, 0],
  [3.75, 1],
  [8.25, 4],
  [10.5, 2],
] as const;

/** The three parts. Each voices the chords in its own way, so that the same harmony is new. */
const PARTS = [
  { turn: [0, 0, 0, 0], air: 0.008, low: 0.16 },
  // The lowest voice goes up an octave: lighter, and no bell but far ones.
  { turn: [12, 0, 0, 0], air: 0.012, low: 0.12 },
  // The highest goes down: darker and closer.
  { turn: [0, 0, 0, -12], air: 0.006, low: 0.17 },
] as const;

function drift(): Pair {
  const seconds = PARTS.length * CHORDS.length * CHORD_S;
  const n = seconds * RATE;
  const [dry, bells, far] = [pair(n), pair(n), pair(n)];
  const next = random(1969);

  PARTS.forEach((part, partAt) => {
    CHORDS.forEach((chord, index) => {
      const from = (partAt * CHORDS.length + index) * CHORD_S;
      chord.voices.forEach((note, voice) => {
        const pan = (voice - 1.5) / 2.2;
        // It comes before its chord and stays into the next: the chords melt.
        padVoice(
          dry,
          next,
          note + (part.turn[voice] ?? 0),
          pan,
          0.05,
        )(from - 3, CHORD_S + 7.5, 4.5, 6);
      });
      // The low tone under it.
      const low = hz(chord.low);
      swell(dry, from - 1, CHORD_S + 3, 3, 4, 0, (t) => {
        const a = 2 * Math.PI * low * t;
        return part.low * (Math.sin(a) + 0.25 * Math.sin(2 * a));
      });
      // A high, thin air over it, two octaves above the voices.
      const air = hz(chord.voices[2] + 24);
      swell(dry, from + 2, CHORD_S - 2, 5, 5, index % 2 === 0 ? 0.5 : -0.5, (t) => {
        return part.air * Math.sin(2 * Math.PI * air * t + 3 * Math.sin(2 * Math.PI * 0.11 * t));
      });

      const pan = () => next() * 1.6 - 0.8;
      if (partAt === 0) {
        for (const [when, which] of TUNE) {
          // The second half answers the first, and leaves a note out.
          if (index >= 2 && which === 3) continue;
          strike(
            bells,
            from + when,
            (chord.bells[which] ?? 74) - (index === 3 ? 12 : 0),
            0.085,
            pan(),
          );
        }
        for (let extra = 0; extra < 2; extra++) {
          const which = Math.floor(next() * chord.bells.length);
          strike(bells, from + 5.5 + next() * 5.5, (chord.bells[which] ?? 74) + 12, 0.03, pan());
        }
      } else if (partAt === 1) {
        // Far bells: only the room has them.
        for (let one = 0; one < 2; one++) {
          const which = Math.floor(next() * chord.bells.length);
          strike(far, from + 1 + next() * 9, (chord.bells[which] ?? 74) + 12, 0.11, pan());
        }
      } else {
        for (const [when, which] of ANSWER) {
          // The last chord of the piece is left to the pad: the round closes in quiet.
          if (index === 3 && when > 4) continue;
          strike(bells, from + when, (chord.bells[which] ?? 74) - 12, 0.08, pan());
        }
      }
    });
  });

  echoed(bells);
  const send = pair(n);
  for (let i = 0; i < n; i++) {
    for (const side of [0, 1] as const) {
      const to = send[side];
      to[i] = (dry[side][i] ?? 0) * 0.6 + (bells[side][i] ?? 0) + (far[side][i] ?? 0);
    }
  }
  const wet = room(send, 2);
  const mix = pair(n);
  for (let i = 0; i < n; i++) {
    for (const side of [0, 1] as const) {
      const to = mix[side];
      to[i] = (dry[side][i] ?? 0) + (bells[side][i] ?? 0) * 0.8 + (wet[side][i] ?? 0) * 0.2;
    }
  }
  // The browser repeats the file, and an MP3 has a short silence at its ends:
  // the piece is quiet there, so the silence is a breath and not a gap.
  return finished(mix, 0.7, 3, 4);
}

function touchdown(): Pair {
  const n = Math.round(3.2 * RATE);
  const [dry, bells] = [pair(n), pair(n)];
  const next = random(1972);
  // D major, after a game in D minor: the pad opens under bells that climb.
  [50, 57, 62, 66, 69].forEach((note, voice) => {
    padVoice(dry, next, note, (voice - 2) / 2.5, 0.07)(0, 2.6, 0.7, 1.6);
  });
  [62, 66, 69, 74, 78, 81, 86].forEach((note, step) => {
    strike(bells, 0.05 + step * 0.13, note, 0.1 + step * 0.012, ((step % 2) * 2 - 1) * 0.5);
  });
  // Nothing may run past the end here: it is no round.
  const send = pair(n);
  const mix = pair(n);
  for (let i = 0; i < n; i++) {
    for (const side of [0, 1] as const) {
      send[side][i] = (dry[side][i] ?? 0) * 0.6 + (bells[side][i] ?? 0);
    }
  }
  const wet = room(send, 1);
  for (let i = 0; i < n; i++) {
    for (const side of [0, 1] as const) {
      mix[side][i] = (dry[side][i] ?? 0) + (bells[side][i] ?? 0) * 0.9 + (wet[side][i] ?? 0) * 0.3;
    }
  }
  return finished(mix, 0.8, 0, 1.2);
}

function wav([left, right]: Pair): Buffer {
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

/** Every piece: its file, how it is made, its bit rate and the most it may weigh. */
export const pieces = [
  { file: "regolith-drift.mp3", render: drift, rate: "96k", mostBytes: 1_800_000 },
  { file: "touchdown.mp3", render: touchdown, rate: "112k", mostBytes: 60_000 },
] as const;

interface MusicManifest {
  readonly version: 1;
  readonly source: string;
  readonly files: readonly { readonly file: string; readonly sha256: string }[];
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const SOURCE = "tools/assets/music.ts";

export async function verifyMusicAssets(assetsDir: string): Promise<void> {
  let manifest: MusicManifest;
  try {
    manifest = JSON.parse(
      await readFile(join(assetsDir, "manifest.json"), "utf8"),
    ) as MusicManifest;
  } catch (error) {
    throw new Error("Missing or invalid assets/music/manifest.json", { cause: error });
  }
  if (manifest.version !== 1 || manifest.source !== SOURCE || !Array.isArray(manifest.files)) {
    throw new Error("Invalid assets/music/manifest.json");
  }
  if (manifest.files.length !== pieces.length) throw new Error("Wrong music manifest file count");
  for (const piece of pieces) {
    const entry = manifest.files.find(({ file }) => file === piece.file);
    if (entry === undefined) throw new Error(`Missing music manifest entry: ${piece.file}`);
    let bytes: Buffer;
    try {
      bytes = await readFile(join(assetsDir, piece.file));
    } catch (error) {
      throw new Error(`Missing music: ${piece.file}`, { cause: error });
    }
    if (sha256(bytes) !== entry.sha256) throw new Error(`Changed music: ${piece.file}`);
    if (bytes.length > piece.mostBytes) throw new Error(`Music too large: ${piece.file}`);
  }
  for (const file of await readdir(assetsDir)) {
    if (file !== "manifest.json" && !pieces.some((piece) => piece.file === file)) {
      throw new Error(`Unlisted file: ${file}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const assetsDir = join(process.cwd(), "assets/music");
  await mkdir(assetsDir, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "lunar-music-"));
  // `--wav <folder>` keeps the sound as it was rendered, to look at or listen to.
  const keep = process.argv.indexOf("--wav");
  const kept = keep > 0 ? process.argv[keep + 1] : undefined;
  const files: MusicManifest["files"][number][] = [];
  try {
    for (const piece of pieces) {
      const sound = wav(piece.render());
      const raw = join(work, `${piece.file}.wav`);
      await writeFile(raw, sound);
      if (kept !== undefined) await writeFile(join(resolve(kept), `${piece.file}.wav`), sound);
      await promisify(execFile)("ffmpeg", [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        raw,
        "-b:a",
        piece.rate,
        // Nothing that names the machine or the day it was built on.
        "-map_metadata",
        "-1",
        "-fflags",
        "+bitexact",
        "-write_xing",
        "0",
        "-id3v2_version",
        "0",
        join(assetsDir, piece.file),
      ]);
      files.push({ file: piece.file, sha256: sha256(await readFile(join(assetsDir, piece.file))) });
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  const manifest: MusicManifest = { version: 1, source: SOURCE, files };
  await writeFile(join(assetsDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`Music built: ${files.map(({ file }) => file).join(", ")}.\n`);
}
