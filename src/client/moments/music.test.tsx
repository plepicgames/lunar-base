import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Table } from "../table/Table.tsx";
import { fakeAudio, type FakeAudio } from "../testing/fake-audio.ts";
import { player, view } from "../testing/view-fixture.ts";
import { resetMusic } from "./music.ts";
import { resetSound } from "./sound.ts";
import { resetSwitches, setMusicWanted, setSoundWanted } from "./switches.ts";

const MUSIC = "/music/regolith-drift.mp3";
/** The stand-in's piece: a round of 48 s and its tail of 3 s. */
const LENGTH_S = 51;
let heard: FakeAudio;

beforeEach(() => {
  vi.useFakeTimers();
  heard = fakeAudio(vi.stubGlobal.bind(vi), LENGTH_S);
});

afterEach(() => {
  cleanup();
  resetSwitches();
  resetSound();
  resetMusic();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount() {
  return render(
    createElement(Table, {
      game: {
        game: "g1",
        seq: 1,
        view: view({ players: [player(0), player(1)] }),
        events: [],
        restored: true,
        log: [],
        history: [],
      },
      onDecide: vi.fn(),
      leaving: { disabled: false, leave: vi.fn() },
    }),
  );
}

/** The device's clock and the page's timers go on together, a tenth of a second at a time. */
const pass = async (seconds: number) => {
  for (let tenth = 0; tenth < Math.round(seconds * 10); tenth++) {
    heard.now += 0.1;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
  }
};
const music = () => heard.started.filter(({ url }) => url === MUSIC);

test("with the sound off, which it is at first, the music is not even fetched", async () => {
  mount();
  await pass(1);
  expect(heard.fetched).toEqual([]);
});

test("the loudspeaker starts the music with the sound, quietly, and stops it with the sound", async () => {
  mount();
  const sound = screen.getByRole("button", { name: "Sound" });
  fireEvent.click(sound);
  await pass(0.1);
  expect(music()).toHaveLength(1);
  expect(music()[0]?.level).toBeLessThan(0.5);
  fireEvent.click(sound);
  expect(heard.stopped).toBeGreaterThan(0);
  await pass(60);
  expect(music()).toHaveLength(1);
});

test("each round starts over the tail of the round before", async () => {
  setSoundWanted(true);
  heard.state = "running";
  mount();
  await pass(0.1);
  const first = music()[0]?.at ?? Number.NaN;
  await pass(LENGTH_S);
  await pass(LENGTH_S);
  expect(music().map(({ at }) => Math.round((at - first) * 1000) / 1000)).toEqual([0, 48, 96]);
});

test("Background music in the settings stops the music and leaves the sounds, and starts it again", async () => {
  setSoundWanted(true);
  heard.state = "running";
  mount();
  await pass(0.1);
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  const settings = within(screen.getByRole("group", { name: "Settings" }));
  const switches = settings.getAllByRole("switch").map((one) => one.closest("label")?.textContent);
  expect(switches).toEqual(["Fancy visuals", "Background music"]);
  const background = settings.getByRole("switch", { name: "Background music" });
  expect(background).toHaveProperty("checked", true);
  fireEvent.click(background);
  expect(window.localStorage.getItem("lunar-base.music")).toBe("off");
  expect(heard.stopped).toBe(1);
  expect(heard.state).toBe("running");
  await pass(60);
  expect(music()).toHaveLength(1);
  fireEvent.click(background);
  await pass(0.1);
  expect(music()).toHaveLength(2);
});

test("with the sound off the settings say when the music plays", () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  const background = screen.getByRole("switch", { name: /^Background music/ });
  expect(background.getAttribute("aria-describedby")).not.toBeNull();
  expect(screen.getByText("Plays when the sound is on")).toBeTruthy();
});

test("the music is the table's: with the music switched off, or after the table, none plays", async () => {
  setSoundWanted(true);
  setMusicWanted(false);
  heard.state = "running";
  const drawn = mount();
  await pass(1);
  expect(heard.fetched).toEqual([]);
  act(() => {
    setMusicWanted(true);
  });
  await pass(0.1);
  expect(music()).toHaveLength(1);
  drawn.unmount();
  expect(heard.stopped).toBe(1);
  await pass(60);
  expect(music()).toHaveLength(1);
});
