import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { GameState } from "../connection.ts";
import { HelpDialog } from "../table/Help.tsx";
import { Table } from "../table/Table.tsx";
import { player, view } from "../testing/view-fixture.ts";
import { fakeAudio, type FakeAudio } from "../testing/fake-audio.ts";
import { resetMusic } from "./music.ts";
import { listenForSound, resetSound } from "./sound.ts";
import {
  resetSwitches,
  setFancyWanted,
  setMusicWanted,
  setSoundWanted,
  soundWanted,
} from "./switches.ts";

type Events = GameState["events"];

let heard: FakeAudio;

beforeEach(() => {
  vi.useFakeTimers();
  heard = fakeAudio(vi.stubGlobal.bind(vi));
  // The sounds of what happens: the music has its own tests.
  setMusicWanted(false);
});

afterEach(() => {
  cleanup();
  resetSwitches();
  resetSound();
  resetMusic();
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
  expect(heard.fetched).toEqual([]);
  expect(heard.started).toEqual([]);
});

test("the loudspeaker on the table switches the sound on inside the press, and plays its own sound", async () => {
  mount();
  const sound = screen.getByRole("button", { name: "Sound" });
  expect(sound.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(sound);
  await settle();
  expect(sound.getAttribute("aria-pressed")).toBe("true");
  expect(window.localStorage.getItem("lunar-base.sound")).toBe("on");
  expect(heard.state).toBe("running");
  expect(heard.started.map(({ url }) => url)).toEqual(["/sounds/switch-on.mp3"]);
  fireEvent.click(sound);
  expect(sound.getAttribute("aria-pressed")).toBe("false");
  expect(window.localStorage.getItem("lunar-base.sound")).toBe("off");
});

test("your own turn calls you, and another player's turn is silent, with the fancy visuals off", async () => {
  setFancyWanted(false);
  setSoundWanted(true);
  heard.state = "running";
  const update = mount();
  update([turnOf(1)]);
  await settle();
  expect(heard.started).toEqual([]);
  update([turnOf(0)]);
  await settle();
  expect(heard.started.map(({ url }) => url)).toEqual(["/sounds/your-turn.mp3"]);
  expect(heard.started[0]?.level).toBeLessThan(1);
  expect(document.querySelector("[data-moments]")).toBeNull();
});

test("a sound is loaded once", async () => {
  setSoundWanted(true);
  heard.state = "running";
  const update = mount();
  update([turnOf(0)]);
  await settle();
  update([turnOf(0)]);
  await settle();
  expect(heard.fetched).toEqual(["/sounds/your-turn.mp3"]);
  expect(heard.started).toHaveLength(2);
});

test("a page that was loaded with the sound on is silent until the first press wakes the audio", async () => {
  setSoundWanted(true);
  const stop = listenForSound();
  const update = mount();
  update([turnOf(0)]);
  await settle();
  expect(heard.started).toEqual([]);
  fireEvent.pointerDown(document.body);
  expect(heard.state).toBe("running");
  update([turnOf(0)]);
  await settle();
  expect(heard.started).toHaveLength(1);
  // Switching the sound off stops what plays, so that it cannot go on when the sound comes back.
  heard.stopped = 0;
  act(() => {
    setSoundWanted(false);
  });
  expect(heard.stopped).toBe(1);
  expect(heard.state).toBe("suspended");
  stop();
});

test("switching the fancy visuals off keeps the sounds that wait for their time", async () => {
  setSoundWanted(true);
  setFancyWanted(true);
  heard.state = "running";
  const update = mount();
  update([turnOf(0)]);
  act(() => {
    setFancyWanted(false);
  });
  await settle();
  expect(heard.started.map(({ url }) => url)).toEqual(["/sounds/your-turn.mp3"]);
});

test("a restored history plays nothing", async () => {
  setSoundWanted(true);
  heard.state = "running";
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
  expect(heard.started).toEqual([]);
});

test("the phone table, which has no loudspeaker yet, has the switches of the sound in its Help", () => {
  render(createElement(HelpDialog, { view: table, onClose: vi.fn(), device: true }));
  const device = within(screen.getByRole("region", { name: "On this device" }));
  expect(device.getAllByRole("switch").map((one) => one.closest("label")?.textContent)).toEqual([
    "Sound",
    "Background musicPlays when the sound is on",
  ]);
  fireEvent.click(device.getByRole("switch", { name: "Sound" }));
  expect(soundWanted()).toBe(true);
  expect(device.queryByText("Plays when the sound is on")).toBeNull();
});

test("the desktop table's Help has no switch: they are behind the loudspeaker and the cogwheel", () => {
  render(createElement(HelpDialog, { view: table, onClose: vi.fn() }));
  expect(screen.queryByRole("switch")).toBeNull();
});
