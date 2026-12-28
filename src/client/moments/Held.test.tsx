import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Held, LEAN } from "./Held.tsx";
import { resetSwitches, setFancyWanted } from "./switches.ts";

// A card held up to be read: what leans, what lights it, and that nothing of it is there with the
// fancy visuals off or where the system asks for less motion.

let less = false;
let frames: (() => void)[] = [];
beforeEach(() => {
  less = false;
  frames = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: less && query.includes("reduce"),
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  Object.assign(window, { innerWidth: 1000, innerHeight: 800 });
});
afterEach(() => {
  cleanup();
  resetSwitches();
  vi.unstubAllGlobals();
});

const picture = <img alt="" src="card.webp" />;
const held = () => document.querySelector<HTMLElement>("[data-held]");
const point = (clientX: number, clientY: number) => {
  act(() => {
    // jsdom has no PointerEvent of its own with coordinates.
    fireEvent(window, new MouseEvent("pointermove", { clientX, clientY }));
    // The next frame draws it.
    for (const run of frames.splice(0)) run();
  });
};

test("light crosses a held card once as it is shown, and says nothing", () => {
  render(<Held>{picture}</Held>);
  expect(held()?.dataset["shown"]).toBe("");
  const light = held()?.querySelector("i");
  expect(light?.getAttribute("aria-hidden")).toBe("true");
  expect(held()?.querySelector("img")).not.toBeNull();
});

test("a card that is drawn and not yet read waits for its light", () => {
  render(<Held shown={false}>{picture}</Held>);
  expect(held()?.dataset["shown"]).toBeUndefined();
});

test("a card that follows leans towards the pointer, and its light moves the other way", () => {
  render(<Held follows>{picture}</Held>);
  expect(held()?.dataset["lit"]).toBeUndefined();
  point(1000, 0);
  expect(held()?.style.getPropertyValue("--lean-across")).toBe(`${LEAN.across.toFixed(2)}deg`);
  expect(held()?.style.getPropertyValue("--lean-along")).toBe(`${LEAN.along.toFixed(2)}deg`);
  expect(held()?.style.getPropertyValue("--light-at")).toBe("5.0%");
  expect(held()?.dataset["lit"]).toBe("");
  point(500, 400);
  expect(held()?.style.getPropertyValue("--lean-across")).toBe("0.00deg");
  expect(held()?.style.getPropertyValue("--light-at")).toBe("50.0%");
});

test("a card that does not follow keeps still under the pointer", () => {
  render(<Held>{picture}</Held>);
  point(1000, 0);
  expect(held()?.getAttribute("style")).toBeNull();
});

test("with the fancy visuals off the picture is drawn alone, in the box its parent gave it", () => {
  setFancyWanted(false);
  const { container } = render(
    <Held className="place" follows>
      {picture}
    </Held>,
  );
  expect(held()).toBeNull();
  expect(container.innerHTML).toBe('<span class="place"><img alt="" src="card.webp"></span>');
  point(1000, 0);
  expect(container.querySelector("span")?.getAttribute("style")).toBeNull();
});

test("where the system asks for less motion nothing leans and no light runs", () => {
  less = true;
  const { container } = render(<Held follows>{picture}</Held>);
  expect(held()).toBeNull();
  expect(container.innerHTML).toBe('<img alt="" src="card.webp">');
});
