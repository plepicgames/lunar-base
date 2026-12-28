import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { resetSwitches, setFancyWanted } from "../moments/switches.ts";
import { baseIn, builtIn, resetNews } from "./news.ts";
import { MoonScene, resetScene } from "./Scene.tsx";

// The shell of the moon scene: when the scene is drawn, and when the table keeps its own picture.
// The scene itself needs a graphics card; here a stand-in counts what the shell asks of it.

const moon = vi.hoisted(() => ({
  starts: 0,
  draws: 0,
  stops: 0,
  fails: false,
  heard: [] as string[],
}));
vi.mock("./chart.ts", () => ({
  startChart: () => {
    if (moon.fails) throw new Error("no WebGL");
    moon.starts += 1;
    return {
      resize() {},
      draw() {
        moon.draws += 1;
      },
      light() {
        moon.heard.push("light");
      },
      plateau(_x: number, _y: number, size: number) {
        moon.heard.push(`base ${String(size)}`);
      },
      ring() {
        moon.heard.push("ring");
      },
      land() {
        moon.heard.push("shuttle");
      },
      stop() {
        moon.stops += 1;
      },
    };
  },
}));

let less = false;
let now = 0;
let frames: ((at: number) => void)[] = [];
beforeEach(() => {
  Object.assign(moon, { starts: 0, draws: 0, stops: 0, fails: false, heard: [] });
  less = false;
  now = 0;
  frames = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: less && query.includes("reduce"),
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("requestAnimationFrame", (run: (at: number) => void) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
  vi.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => {
  cleanup();
  resetSwitches();
  resetScene();
  resetNews();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const BOX = { left: 0, top: 0, width: 10, height: 10 };
const shown = () => document.documentElement.hasAttribute("data-scene");
const canvas = () => document.querySelector("canvas");
/** Lets the scene's file load. */
const load = async () => {
  await act(async () => {
    await vi.dynamicImportSettled();
  });
};
/** The browser draws frames `every` ms apart for `ms`. */
const run = (ms: number, every: number) => {
  act(() => {
    for (const until = now + ms; now < until;) {
      now += every;
      for (const frame of frames.splice(0)) frame(now);
    }
  });
};

test("with the fancy visuals on the scene is drawn behind the table, and says nothing", async () => {
  render(<MoonScene />);
  await load();
  expect(moon.starts).toBe(1);
  expect(shown()).toBe(true);
  expect(canvas()?.getAttribute("aria-hidden")).toBe("true");
});

test("it draws 30 frames a second on a screen that offers 60", async () => {
  render(<MoonScene />);
  await load();
  const before = moon.draws;
  run(1000, 1000 / 60);
  expect(moon.draws - before).toBeGreaterThanOrEqual(29);
  expect(moon.draws - before).toBeLessThanOrEqual(31);
});

test("with the fancy visuals off nothing of the scene is there, and its file is not started", async () => {
  setFancyWanted(false);
  render(<MoonScene />);
  await load();
  expect(canvas()).toBeNull();
  expect(moon.starts).toBe(0);
  expect(shown()).toBe(false);
});

test("where the system asks for less motion the table keeps its picture", async () => {
  less = true;
  render(<MoonScene />);
  await load();
  expect(canvas()).toBeNull();
  expect(moon.starts).toBe(0);
});

test("switching the fancy visuals off ends the scene and frees it", async () => {
  render(<MoonScene />);
  await load();
  act(() => {
    setFancyWanted(false);
  });
  expect(moon.stops).toBe(1);
  expect(shown()).toBe(false);
  expect(canvas()).toBeNull();
});

test("where the browser gives no WebGL the table keeps its picture", async () => {
  moon.fails = true;
  render(<MoonScene />);
  await load();
  expect(shown()).toBe(false);
  expect(canvas()).toBeNull();
});

test("a device that draws too few frames goes back to the picture, and is not tried again", async () => {
  const first = render(<MoonScene />);
  await load();
  // Ten frames a second, well after the start.
  run(7000, 100);
  expect(moon.stops).toBe(1);
  expect(shown()).toBe(false);
  expect(canvas()).toBeNull();
  first.unmount();
  render(<MoonScene />);
  await load();
  expect(moon.starts).toBe(1);
});

test("a device that keeps up keeps the scene", async () => {
  render(<MoonScene />);
  await load();
  run(7000, 1000 / 30);
  expect(moon.stops).toBe(0);
  expect(shown()).toBe(true);
});

test("when the graphics card takes the picture away the table goes back to its own", async () => {
  render(<MoonScene />);
  await load();
  act(() => {
    canvas()?.dispatchEvent(new Event("webglcontextlost"));
  });
  expect(moon.stops).toBe(1);
  expect(shown()).toBe(false);
});

test("the chart shows the Base as the table last told it, and what is built", async () => {
  baseIn(BOX, 3);
  render(<MoonScene />);
  await load();
  baseIn(BOX, 6);
  builtIn(BOX);
  expect(moon.heard).toEqual(["base 0.25", "base 0.5", "ring"]);
});

test("a scene that was switched off is told nothing more", async () => {
  render(<MoonScene />);
  await load();
  act(() => {
    setFancyWanted(false);
  });
  builtIn(BOX);
  expect(moon.heard).toEqual([]);
});

test("time in a hidden tab does not count as frames that were missed", async () => {
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  render(<MoonScene />);
  await load();
  run(1000, 1000 / 30);
  // The player looks at another tab for a while: the browser draws no frame.
  hidden = true;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  now += 5500;
  hidden = false;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  run(7000, 1000 / 30);
  expect(moon.stops).toBe(0);
  expect(shown()).toBe(true);
});

test("a slow device is still found out after the player came back to the tab", async () => {
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  render(<MoonScene />);
  await load();
  hidden = true;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  now += 3000;
  hidden = false;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  run(7000, 100);
  expect(moon.stops).toBe(1);
  expect(shown()).toBe(false);
});
