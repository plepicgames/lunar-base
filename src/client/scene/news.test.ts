import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { baseIn, builtIn, lightOn, listen, resetNews, shuttleTo } from "./news.ts";

// What the table tells the chart, whether or not a chart is there to hear it.

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1000);
  vi.stubGlobal("innerHeight", 500);
});
afterEach(() => {
  resetNews();
  vi.unstubAllGlobals();
});

function scene() {
  const heard: string[] = [];
  const said =
    (what: string) =>
    (...numbers: number[]) =>
      heard.push(`${what} ${numbers.join(" ")}`);
  return {
    heard,
    light: said("light"),
    plateau: said("plateau"),
    ring: said("ring"),
    land: said("land"),
  };
}
const box = (left: number, top: number) => ({ left, top, width: 100, height: 100 });

test("a point is the middle of its box, as a fraction of the window", () => {
  const one = scene();
  listen(one);
  lightOn(box(200, 50));
  builtIn(box(450, 200));
  shuttleTo(box(0, 400));
  expect(one.heard).toEqual(["light 0.25 0.2", "ring 0.5 0.5", "land 0.05 0.9"]);
});

test("a chart that starts hears where the light and the Base are, and then each change", () => {
  lightOn(box(200, 50));
  baseIn(box(450, 200), 6);
  const one = scene();
  listen(one);
  baseIn(box(450, 200), 12);
  expect(one.heard).toEqual(["light 0.25 0.2", "plateau 0.5 0.5 0.5", "plateau 0.5 0.5 1"]);
});

test("the same Base is not told twice, and a Base is never larger than large", () => {
  const one = scene();
  listen(one);
  baseIn(box(450, 200), 30);
  baseIn(box(450, 200), 40);
  expect(one.heard).toEqual(["plateau 0.5 0.5 1"]);
});

test("a chart that ended hears no more, and with no chart nothing fails", () => {
  const one = scene();
  const end = listen(one);
  end();
  lightOn(box(0, 0));
  builtIn(box(0, 0));
  shuttleTo(box(0, 0));
  baseIn(box(0, 0), 1);
  expect(one.heard).toEqual([]);
});

test("the end of an older chart does not silence the one that followed it", () => {
  const first = scene();
  const endFirst = listen(first);
  const second = scene();
  listen(second);
  endFirst();
  builtIn(box(450, 200));
  expect(second.heard).toEqual(["ring 0.5 0.5"]);
});
