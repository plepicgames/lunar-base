// The living moon behind the table (docs/working/visuals/plan.md, slice 3).
// With the fancy visuals on, the table stands on a scene of the Moon. The scene
// library is a file of its own that loads only then. Until it draws, and where
// it cannot, the table keeps the picture it always had.

import { useEffect, useRef, useState } from "react";
import { useFancyWanted, useReducedMotion } from "../moments/switches.ts";
import { DUSK } from "./looks.ts";
import { listen } from "./news.ts";
import styles from "./Scene.module.css";

/** Half the frames of a usual screen: enough for what moves this slowly. */
const FRAME_MS = 1000 / 30;

/** Under this many frames a second the scene is a burden: the table goes back to its picture. */
const LEAST_FRAMES = 18;
/** How long the frames are counted before that is judged, after a start that may stutter. */
const WARM_UP_MS = 1500;
const JUDGED_MS = 4000;

/** Set once the scene failed in this page: it is not tried again until the page is loaded anew. */
let failed = false;

/** For tests. */
export function resetScene(): void {
  failed = false;
}

export function MoonScene() {
  const fancy = useFancyWanted();
  const less = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [gone, setGone] = useState(failed);
  const on = fancy && !less && !gone;
  useEffect(() => {
    const element = canvas.current;
    if (!on || element === null) return;
    let ended = false;
    let end: (() => void) | null = null;
    const giveUp = () => {
      failed = true;
      setGone(true);
    };
    void import("./moon.ts")
      .then(({ startMoon }) => {
        if (ended) return;
        const moon = startMoon(element, DUSK);
        const started = performance.now();
        let last = Number.NEGATIVE_INFINITY;
        let frame = 0;
        // The frames are counted from `counted` on. A tab that was hidden starts the count anew:
        // the browser drew nothing then, and that says nothing of the device.
        let counted = started;
        let seen = 0;
        let judged = false;
        const recount = () => {
          counted = performance.now();
          seen = 0;
        };
        const tick = (now: number) => {
          frame = window.requestAnimationFrame(tick);
          // A hidden tab draws nothing. Every second frame of a 60 Hz screen comes a hair early
          // or late: it counts.
          if (now - last < FRAME_MS - 4 || document.hidden) return;
          last = now;
          moon.draw((now - started) / 1000);
          const since = now - counted;
          if (judged || since < WARM_UP_MS) return;
          seen += 1;
          if (since < WARM_UP_MS + JUDGED_MS) return;
          judged = true;
          if (seen / (JUDGED_MS / 1000) < LEAST_FRAMES) giveUp();
        };
        frame = window.requestAnimationFrame(tick);
        moon.draw(0);
        window.addEventListener("resize", moon.resize);
        document.addEventListener("visibilitychange", recount);
        const deaf = listen(moon);
        // The graphics card may take the picture away: a phone that is short of memory does.
        element.addEventListener("webglcontextlost", giveUp);
        // The table shows through to the scene only once it is drawn.
        document.documentElement.dataset["scene"] = "";
        end = () => {
          window.cancelAnimationFrame(frame);
          window.removeEventListener("resize", moon.resize);
          document.removeEventListener("visibilitychange", recount);
          deaf();
          element.removeEventListener("webglcontextlost", giveUp);
          document.documentElement.removeAttribute("data-scene");
          moon.stop();
        };
      })
      // No WebGL, or the file did not load: the table keeps its picture.
      .catch(giveUp);
    return () => {
      ended = true;
      end?.();
    };
  }, [on]);
  return on ? <canvas ref={canvas} className={styles.scene} aria-hidden="true" /> : null;
}
