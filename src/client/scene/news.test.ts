import { afterEach, expect, test } from "vitest";
import { baseHas, listen, resetNews, shuttleLands } from "./news.ts";

// What the table tells the scene, whether or not a scene is there to hear it.

afterEach(resetNews);

function scene() {
  const heard: string[] = [];
  return {
    heard,
    settle: (modules: number) => heard.push(`base ${String(modules)}`),
    land: () => heard.push("shuttle"),
  };
}

test("a scene that starts hears the Base as it is, and then each change and each shuttle", () => {
  baseHas(3);
  const one = scene();
  listen(one);
  baseHas(4);
  shuttleLands();
  expect(one.heard).toEqual(["base 3", "base 4", "shuttle"]);
});

test("the same Base is not told twice", () => {
  const one = scene();
  listen(one);
  baseHas(2);
  baseHas(2);
  expect(one.heard).toEqual(["base 0", "base 2"]);
});

test("a scene that ended hears no more, and with no scene nothing fails", () => {
  const one = scene();
  const end = listen(one);
  end();
  baseHas(5);
  shuttleLands();
  expect(one.heard).toEqual(["base 0"]);
});

test("the end of an older scene does not silence the one that followed it", () => {
  const first = scene();
  const endFirst = listen(first);
  const second = scene();
  listen(second);
  endFirst();
  shuttleLands();
  expect(second.heard).toEqual(["base 0", "shuttle"]);
});
