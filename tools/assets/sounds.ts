// The sounds of the game (docs/decisions/0013-show-events-as-moments.md): CC0
// samples of three Kenney packs, cut to one channel and written as MP3, which
// every browser of the game plays. `npm run assets:sounds -- <folder>` builds
// them from a folder that holds the unpacked packs, each in a folder of its
// own name; the verify step checks the files against the manifest.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

interface SoundSource {
  /** The name the client plays it by: `sounds/<name>.mp3`. */
  readonly name: string;
  readonly pack: "kenney_interfaceSounds" | "kenney_casino-audio" | "sci-fi_sounds";
  /** The file in the pack's `Audio` folder. */
  readonly file: string;
  /** Cut to this many seconds, with a fade at the end. */
  readonly seconds?: number;
}

export const soundSources: readonly SoundSource[] = [
  { name: "switch-on", pack: "kenney_interfaceSounds", file: "toggle_001.ogg" },
  { name: "your-turn", pack: "kenney_interfaceSounds", file: "confirmation_001.ogg" },
  // Cards.
  { name: "card-slide", pack: "kenney_casino-audio", file: "card-slide-1.ogg" },
  { name: "card-place", pack: "kenney_casino-audio", file: "card-place-1.ogg" },
  { name: "card-shove", pack: "kenney_casino-audio", file: "card-shove-1.ogg" },
  { name: "agent", pack: "kenney_casino-audio", file: "card-place-3.ogg" },
  { name: "deal", pack: "kenney_casino-audio", file: "card-fan-1.ogg" },
  { name: "shuffle", pack: "kenney_casino-audio", file: "card-shuffle.ogg", seconds: 1.6 },
  { name: "flip", pack: "kenney_interfaceSounds", file: "switch_002.ogg" },
  // Credits.
  { name: "coins-gain", pack: "kenney_casino-audio", file: "chips-stack-1.ogg" },
  { name: "coins-pay", pack: "kenney_casino-audio", file: "chip-lay-1.ogg" },
  { name: "coins-lost", pack: "kenney_casino-audio", file: "chips-collide-1.ogg" },
  { name: "coins-stolen", pack: "kenney_casino-audio", file: "chips-handle-1.ogg" },
  // What one player does to another.
  { name: "module-stolen", pack: "sci-fi_sounds", file: "impactMetal_000.ogg" },
  { name: "blocked", pack: "sci-fi_sounds", file: "forceField_000.ogg" },
  { name: "exchange", pack: "sci-fi_sounds", file: "doorOpen_000.ogg" },
  { name: "look", pack: "kenney_interfaceSounds", file: "question_002.ogg" },
  // The turn and the end.
  { name: "shuttles", pack: "sci-fi_sounds", file: "thrusterFire_000.ogg", seconds: 1.4 },
  { name: "one-more", pack: "kenney_interfaceSounds", file: "open_002.ogg" },
  { name: "win", pack: "kenney_interfaceSounds", file: "confirmation_004.ogg" },
];

interface SoundManifest {
  readonly version: 1;
  readonly files: readonly {
    readonly file: string;
    readonly source: string;
    readonly sha256: string;
  }[];
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const sourceOf = ({ pack, file }: SoundSource) => `${pack}/Audio/${file}`;

/** The largest sound: a sample of the game is a second or a few, not a tune. */
const MOST_BYTES = 120_000;

export async function verifySoundAssets(assetsDir: string): Promise<void> {
  let manifest: SoundManifest;
  try {
    manifest = JSON.parse(
      await readFile(join(assetsDir, "manifest.json"), "utf8"),
    ) as SoundManifest;
  } catch (error) {
    throw new Error("Missing or invalid assets/sounds/manifest.json", { cause: error });
  }
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) {
    throw new Error("Invalid assets/sounds/manifest.json");
  }
  const listed = new Map(manifest.files.map((entry) => [entry.file, entry]));
  if (listed.size !== soundSources.length || manifest.files.length !== soundSources.length) {
    throw new Error("Wrong sound manifest file count or duplicate entry");
  }
  for (const item of soundSources) {
    const file = `${item.name}.mp3`;
    const entry = listed.get(file);
    if (entry?.source !== sourceOf(item) || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
      throw new Error(`Missing or invalid sound manifest entry: ${file}`);
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(join(assetsDir, file));
    } catch (error) {
      throw new Error(`Missing sound: ${file}`, { cause: error });
    }
    if (sha256(bytes) !== entry.sha256) throw new Error(`Changed sound: ${file}`);
    if (bytes.length > MOST_BYTES) throw new Error(`Sound too large: ${file}`);
  }
  for (const file of await readdir(assetsDir)) {
    if (file !== "manifest.json" && !listed.has(file)) throw new Error(`Unlisted file: ${file}`);
  }
}

async function build(packs: string, assetsDir: string): Promise<void> {
  await mkdir(assetsDir, { recursive: true });
  const files: SoundManifest["files"][number][] = [];
  for (const item of soundSources) {
    const file = `${item.name}.mp3`;
    const cut =
      item.seconds === undefined
        ? []
        : ["-t", String(item.seconds), "-af", `afade=t=out:st=${String(item.seconds - 0.3)}:d=0.3`];
    await promisify(execFile)("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      join(packs, sourceOf(item)),
      ...cut,
      // One channel, and nothing that names the machine or the day it was built on.
      "-ac",
      "1",
      "-ar",
      "44100",
      "-b:a",
      "96k",
      "-map_metadata",
      "-1",
      "-fflags",
      "+bitexact",
      "-write_xing",
      "0",
      "-id3v2_version",
      "0",
      join(assetsDir, file),
    ]);
    files.push({
      file,
      source: sourceOf(item),
      sha256: sha256(await readFile(join(assetsDir, file))),
    });
  }
  const manifest: SoundManifest = { version: 1, files };
  await writeFile(join(assetsDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const packs = process.argv[2];
  if (packs === undefined) throw new Error("Usage: npm run assets:sounds -- <folder of the packs>");
  await build(resolve(packs), join(process.cwd(), "assets/sounds"));
  process.stdout.write(`Sounds built: ${String(soundSources.length)} files.\n`);
}
