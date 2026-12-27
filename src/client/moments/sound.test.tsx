import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { GameState } from "../connection.ts";
import { Lobby } from "../screens/Lobby.tsx";
import { Table } from "../table/Table.tsx";
import { player, view } from "../testing/view-fixture.ts";
import { listenForSound, resetSound } from "./sound.ts";
import { setFancyWanted, setSoundWanted, soundWanted } from "./switches.ts";

type Events = GameState["events"];

/** What the page asked the audio device to do. */
let started: { readonly url: string; readonly level: number }[];
let fetched: string[];
let state: "suspended" | "running";

class FakeAudioContext {
  readonly destination = {};
  currentTime = 0;
  get state() {
    return state;
  }
  resume = vi.fn(() => {
    state = "running";
    return Promise.resolve();
  });
  suspend = vi.fn(() => {
    state = "suspended";
    return Promise.resolve();
  });
  decodeAudioData = (bytes: ArrayBuffer) =>
    Promise.resolve({ url: new TextDecoder().decode(bytes) });
  createGain() {
    const gain = { gain: { value: 1 }, connect: (to: unknown) => to };
    last = gain;
    return gain;
  }
  createBufferSource() {
    const source = {
      buffer: null as { url: string } | null,
      connect: (to: unknown) => to,
      onended: null as (() => void) | null,
      stop: () => {
        stopped += 1;
      },
      start: () => {
        started.push({ url: source.buffer?.url ?? "", level: last.gain.value });
      },
    };
    return source;
  }
}
let last = { gain: { value: 1 } };
let stopped = 0;

beforeEach(() => {
  vi.useFakeTimers();
  started = [];
  fetched = [];
  state = "suspended";
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("fetch", (url: string) => {
    fetched.push(url);
    return Promise.resolve({
      ok: true,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(url).buffer),
    });
  });
});

afterEach(() => {
  cleanup();
  setSoundWanted(false);
  setFancyWanted(false);
  resetSound();
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const table = view({ players: [player(0), player(1)] });
const turnOf = (seat: number): Events[number] => ({
  type: "turn_started",
  seat,
  turn: 4,
  text: "",
});

function mount() {
  const props = { onDecide: vi.fn(), leaving: { disabled: false, leave: vi.fn() } };
  const game = (events: Events, seq: number): GameState => ({
    game: "g1",
    seq,
    view: table,
    events,
    restored: seq === 1,
    log: [],
    history: events,
  });
  const drawn = render(createElement(Table, { game: game([], 1), ...props }));
  let seq = 1;
  return (events: Events) => {
    seq += 1;
    drawn.rerender(createElement(Table, { game: game(events, seq), ...props }));
  };
}

/** Lets the timers and the promises of loading run out. */
const settle = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
};

test("with the sound off, which it is at first, nothing is loaded and no audio is opened", async () => {
  const update = mount();
  update([turnOf(0)]);
  await settle();
  expect(soundWanted()).toBe(false);
  expect(fetched).toEqual([]);
  expect(started).toEqual([]);
});

test("the loudspeaker on the table switches the sound on inside the press, and plays its own sound", async () => {
  mount();
  const sound = screen.getByRole("button", { name: "Sound" });
  expect(sound.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(sound);
  await settle();
  expect(sound.getAttribute("aria-pressed")).toBe("true");
  expect(window.localStorage.getItem("lunar-base.sound")).toBe("on");
  expect(state).toBe("running");
  expect(started.map(({ url }) => url)).toEqual(["/sounds/switch-on.mp3"]);
  fireEvent.click(sound);
  expect(sound.getAttribute("aria-pressed")).toBe("false");
  expect(window.localStorage.getItem("lunar-base.sound")).toBe("off");
});

test("your own turn calls you, and another player's turn is silent, with the fancy visuals off", async () => {
  setSoundWanted(true);
  state = "running";
  const update = mount();
  update([turnOf(1)]);
  await settle();
  expect(started).toEqual([]);
  update([turnOf(0)]);
  await settle();
  expect(started.map(({ url }) => url)).toEqual(["/sounds/your-turn.mp3"]);
  expect(started[0]?.level).toBeLessThan(1);
  expect(document.querySelector("[data-moments]")).toBeNull();
});

test("a sound is loaded once", async () => {
  setSoundWanted(true);
  state = "running";
  const update = mount();
  update([turnOf(0)]);
  await settle();
  update([turnOf(0)]);
  await settle();
  expect(fetched).toEqual(["/sounds/your-turn.mp3"]);
  expect(started).toHaveLength(2);
});

test("a page that was loaded with the sound on is silent until the first press wakes the audio", async () => {
  setSoundWanted(true);
  const stop = listenForSound();
  const update = mount();
  update([turnOf(0)]);
  await settle();
  expect(started).toEqual([]);
  fireEvent.pointerDown(document.body);
  expect(state).toBe("running");
  update([turnOf(0)]);
  await settle();
  expect(started).toHaveLength(1);
  // Switching the sound off stops what plays, so that it cannot go on when the sound comes back.
  stopped = 0;
  act(() => {
    setSoundWanted(false);
  });
  expect(stopped).toBe(1);
  expect(state).toBe("suspended");
  stop();
});

test("switching the fancy visuals off keeps the sounds that wait for their time", async () => {
  setSoundWanted(true);
  setFancyWanted(true);
  state = "running";
  const update = mount();
  update([turnOf(0)]);
  act(() => {
    setFancyWanted(false);
  });
  await settle();
  expect(started.map(({ url }) => url)).toEqual(["/sounds/your-turn.mp3"]);
});

test("a restored history plays nothing", async () => {
  setSoundWanted(true);
  state = "running";
  const props = { onDecide: vi.fn(), leaving: { disabled: false, leave: vi.fn() } };
  const game = (seq: number): GameState => ({
    game: "g1",
    seq,
    view: table,
    events: [turnOf(0)],
    restored: true,
    log: [],
    history: [turnOf(0)],
  });
  const drawn = render(createElement(Table, { game: game(1), ...props }));
  drawn.rerender(createElement(Table, { game: game(2), ...props }));
  await settle();
  expect(started).toEqual([]);
});

test("the lobby and Help have the Sound switch before Fancy visuals", () => {
  render(createElement(Lobby, { games: [], onCreate: vi.fn(), onJoin: vi.fn() }));
  const device = within(screen.getByRole("region", { name: "On this device" }));
  expect(device.getAllByRole("switch").map((one) => one.closest("label")?.textContent)).toEqual([
    "Sound",
    "Fancy visuals",
  ]);
  fireEvent.click(device.getByRole("switch", { name: "Sound" }));
  expect(soundWanted()).toBe(true);
});

test("a table without moments offers the sound alone", async () => {
  const { Switches } = await import("./Switches.tsx");
  render(createElement(Switches, { fancy: false }));
  expect(screen.getAllByRole("switch").map((one) => one.closest("label")?.textContent)).toEqual([
    "Sound",
  ]);
});
