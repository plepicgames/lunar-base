// A motion as a row of pictures, for a reviewer: a still picture cannot show
// what moves. The page's clock is held and stepped, and every animation is set
// to the time of its frame, so a strip is the same each time it is drawn.
// `npm run shots:motion` writes them to test-results/motion-strips/.

import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import sharp from "sharp";
import { clock } from "./phone/touch.ts";

const FOLDER = "test-results/motion-strips";
/** How finely the start of an animation is known. */
const TICK_MS = 20;
const GAP = 6;
/** The widest strip that is still read without scrolling. */
const SHEET = 1800;

interface Clip {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface StripOptions {
  /** The part of the window that the motion crosses. */
  readonly clip: Clip;
  /** The frames after the one before the motion starts. */
  readonly frames: number;
  /** The time between two frames. */
  readonly every: number;
  /** Each frame is drawn this much smaller, for a motion that crosses the window. Default 1. */
  readonly shrink?: number;
  /** What starts the motion. */
  readonly start: () => void | Promise<void>;
}

/** Lets `ms` pass on the page, and puts each CSS and script animation at the time that has passed. */
async function advance(page: Page, ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += TICK_MS) {
    await clock.wait(page, TICK_MS);
    await page.evaluate((tick) => {
      const held = window as unknown as { stripStarts?: Map<Animation, number>; stripNow?: number };
      const starts = held.stripStarts ?? new Map<Animation, number>();
      const now = (held.stripNow ?? 0) + tick;
      held.stripStarts = starts;
      held.stripNow = now;
      for (const animation of document.getAnimations()) {
        // One that is new began during this tick.
        if (!starts.has(animation)) starts.set(animation, now - tick);
        const at = now - (starts.get(animation) ?? now);
        const end = animation.effect?.getComputedTiming().endTime;
        // A paused animation that is set to its very end is over and never says so: end it here.
        if (typeof end === "number" && at >= end - 1) {
          animation.finish();
          continue;
        }
        animation.pause();
        animation.currentTime = at;
      }
    }, TICK_MS);
  }
}

/**
 * Draws the strip `name` of the window's width. The page was opened with its
 * clock held (`openHeld`). The first frame is the table before the motion.
 */
export async function strip(page: Page, name: string, options: StripOptions): Promise<string> {
  const { clip, frames, every, start, shrink = 1 } = options;
  const width = Math.round(clip.width / shrink);
  const height = Math.round(clip.height / shrink);
  const shot = async () =>
    sharp(await page.screenshot({ clip }))
      .resize(width, height)
      .toBuffer();
  const shots = [await shot()];
  await start();
  for (let frame = 0; frame < frames; frame += 1) {
    await advance(page, every);
    shots.push(await shot());
  }
  // As many frames in a row as a screen is wide, and the rest under them.
  const across = Math.max(1, Math.min(shots.length, Math.floor((SHEET + GAP) / (width + GAP))));
  const rows = Math.ceil(shots.length / across);
  const file = `${FOLDER}/${name}-${String(page.viewportSize()?.width ?? 0)}.png`;
  mkdirSync(FOLDER, { recursive: true });
  await sharp({
    create: {
      width: across * (width + GAP) - GAP,
      height: rows * (height + GAP) - GAP,
      channels: 3,
      background: "#ffffff",
    },
  })
    .composite(
      shots.map((input, at) => ({
        input,
        left: (at % across) * (width + GAP),
        top: Math.floor(at / across) * (height + GAP),
      })),
    )
    .png()
    .toFile(file);
  return file;
}
