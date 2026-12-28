import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Table } from "../table/Table.tsx";
import { fakeAudio, type FakeAudio } from "../testing/fake-audio.ts";
import { player, view } from "../testing/view-fixture.ts";
import { resetMusic } from "./music.ts";
import { listenForSound, resetSound } from "./sound.ts";
import { resetSwitches, setMusicWanted, setSoundWanted } from "./switches.ts";

const MUSIC = "/music/regolith-drift.mp3";
let heard: FakeAudio;

beforeEach(() => {
  vi.useFakeTimers();
  heard = fakeAudio(vi.stubGlobal.bind(vi));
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

const pass = async (seconds: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(seconds * 1000);
  });
};
const piece = () => heard.players[0];

test("with the sound off, which it is at first, the music is not even asked for", async () => {
  mount();
  await pass(1);
  expect(heard.players).toEqual([]);
});

test("the loudspeaker starts the music with the sound, quietly and over and over, and stops it with the sound", async () => {
  mount();
  const sound = screen.getByRole("button", { name: "Sound" });
  fireEvent.click(sound);
  await pass(0.1);
  expect(heard.players).toHaveLength(1);
  expect(piece()).toMatchObject({ src: MUSIC, loop: true, playing: true, starts: 1 });
  expect(piece()?.level).toBeLessThan(0.5);
  fireEvent.click(sound);
  expect(piece()?.playing).toBe(false);
  // Again from its beginning, where it fades in, with the same player.
  const same = piece();
  if (same !== undefined) same.currentTime = 70;
  fireEvent.click(sound);
  await pass(0.1);
  expect(heard.players).toHaveLength(1);
  expect(piece()).toMatchObject({ playing: true, starts: 2, currentTime: 0 });
});

test("a start that the browser refuses is tried again at the first press", async () => {
  setSoundWanted(true);
  heard.refuses = true;
  const stop = listenForSound();
  mount();
  await pass(0.1);
  expect(piece()?.playing).toBe(false);
  heard.refuses = false;
  fireEvent.pointerDown(document.body);
  await pass(0.1);
  expect(piece()).toMatchObject({ playing: true, starts: 1 });
  stop();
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
  expect(piece()?.playing).toBe(false);
  expect(heard.state).toBe("running");
  fireEvent.click(background);
  await pass(0.1);
  expect(piece()).toMatchObject({ playing: true, starts: 2 });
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
  expect(heard.players).toEqual([]);
  act(() => {
    setMusicWanted(true);
  });
  await pass(0.1);
  expect(piece()?.playing).toBe(true);
  drawn.unmount();
  expect(piece()?.playing).toBe(false);
});
