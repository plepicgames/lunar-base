import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import source from "../../../docs/design/cards.json" with { type: "json" };
import { buildOption, buildView } from "../testing/build-fixture.ts";
import { matchMediaOfPhone, matchMediaWhere } from "../testing/phone.ts";
import { player, view } from "../testing/view-fixture.ts";
import { ZoomHost } from "../cards/ZoomHost.tsx";
import { PictureTable } from "./PictureTable.tsx";

beforeEach(() => {
  // jsdom has no pointer capture.
  HTMLElement.prototype.setPointerCapture = () => undefined;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const cards = [
  { instance: "a", cardId: "mod-depot", x: 1, y: 0, q: 0 as const },
  { instance: "b", cardId: "mod-lab", x: -1, y: 0, q: 0 as const },
  { instance: "c", cardId: "mod-fusion-reactor", x: 0, y: 2, q: 1 as const },
];

function mount(overrides: Parameters<typeof view>[0] = {}) {
  const ann = player(0);
  const bea = player(1);
  const onDecide = vi.fn();
  render(
    createElement(PictureTable, {
      view: view({
        players: [
          { ...ann, base: { ...ann.base, modules: cards } },
          { ...bea, base: { ...bea.base, modules: [{ ...cards[0], instance: "other" }] } },
        ],
        ...overrides,
      }),
      log: [],
      onDecide,
    }),
    { wrapper: ZoomHost },
  );
  return onDecide;
}

type Station = ReturnType<typeof player>["base"]["station"];

function withStation(seat: number, station: Partial<Station>) {
  const base = player(seat).base;
  return player(seat, { base: { ...base, station: { ...base.station, ...station } } });
}

/** Ann and Bea with these Stations; returns the mock that would send a decision. */
function mountStations(ann: Partial<Station>, bea: Partial<Station> = {}) {
  const onDecide = vi.fn();
  render(
    createElement(PictureTable, {
      view: view({ players: [withStation(0, ann), withStation(1, bea)] }),
      log: [],
      onDecide,
    }),
    { wrapper: ZoomHost },
  );
  return onDecide;
}

const OTHER_SIDE = /other side/i;

describe("Base view", () => {
  test("draws the Station and three Modules on distinct grid boxes", () => {
    mount();
    const base = screen.getByRole("region", { name: "Base" });
    const boxes = within(base).getAllByTestId("base-card");
    expect(boxes).toHaveLength(4);
    expect(boxes.map((box) => [box.dataset.gridX, box.dataset.gridY])).toEqual([
      ["0", "0"],
      ["1", "0"],
      ["-1", "0"],
      ["-1", "2"],
    ]);
    const occupied = boxes
      .map((box) => {
        const x = Number(box.dataset.gridX);
        const y = Number(box.dataset.gridY);
        const w = Number(box.dataset.gridWidth);
        const h = Number(box.dataset.gridHeight);
        return Array.from(
          { length: w * h },
          (_, i) => `${String(x + (i % w))},${String(y + Math.floor(i / w))}`,
        );
      })
      .flat();
    expect(new Set(occupied).size).toBe(8);
  });

  test("selects an opponent and returns to your Base", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    const base = screen.getByRole("region", { name: "Base" });
    expect(within(base).getAllByTestId("base-card")).toHaveLength(2);
    fireEvent.click(within(base).getByRole("button", { name: "Your Base" }));
    expect(within(base).getAllByTestId("base-card")).toHaveLength(4);
  });

  test("zoom controls change scale and Fit includes every card", () => {
    mount();
    const base = screen.getByRole("region", { name: "Base" });
    const area = within(base).getByTestId("base-viewport");
    const initial = Number(area.dataset.scale);
    fireEvent.click(within(base).getByRole("button", { name: "Zoom in" }));
    expect(Number(area.dataset.scale)).toBeGreaterThan(initial);
    fireEvent.click(within(base).getByRole("button", { name: "Zoom out" }));
    expect(Number(area.dataset.scale)).toBeCloseTo(initial);
    fireEvent.click(within(base).getByRole("button", { name: "Fit Base" }));
    expect(area.dataset.fitted).toBe("true");
    const stage = area.firstElementChild as HTMLElement;
    const scale = Number(area.dataset.scale);
    expect(Number.parseFloat(stage.style.width) * scale).toBeLessThanOrEqual(600 - 36);
    expect(Number.parseFloat(stage.style.height) * scale).toBeLessThanOrEqual(360 - 36);
    fireEvent.keyDown(area, { key: "ArrowRight" });
    expect(stage.style.left).toContain("30px");
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -1 });
    act(() => {
      area.dispatchEvent(wheel);
    });
    expect(wheel.defaultPrevented).toBe(true);
    expect(Number(area.dataset.scale)).toBeGreaterThan(scale);
    fireEvent.keyDown(area, { key: "+" });
    expect(Number(area.dataset.scale)).toBeGreaterThan(scale * 1.1);
    fireEvent.keyDown(area, { key: "-" });
    expect(Number(area.dataset.scale)).toBeCloseTo(scale * 1.1);
  });
});

const grid = () =>
  within(screen.getByRole("region", { name: "Base" })).getByTestId("base-viewport");
const cardInBase = (name: string) => within(grid()).getByRole("img", { name });
const stage = () => grid().firstElementChild as HTMLElement;
const noView = () => screen.queryByRole("dialog") === null;

type Spot = readonly [x: number, y: number];

// The events a browser sends for a finger or a mouse, in its order.
function pointer(id: number, pointerType: string) {
  const init = ([clientX, clientY]: Spot) => ({
    pointerId: id,
    pointerType,
    isPrimary: id === 1,
    clientX,
    clientY,
  });
  return {
    down: (element: Element, spot: Spot) => fireEvent.pointerDown(element, init(spot)),
    move: (element: Element, spot: Spot) => fireEvent.pointerMove(element, init(spot)),
    up: (element: Element, spot: Spot) => fireEvent.pointerUp(element, init(spot)),
  };
}
const finger = pointer(1, "touch");
const secondFinger = pointer(2, "touch");
const mouse = pointer(1, "mouse");

function press(by: typeof finger, element: Element, from: Spot = [50, 50], to: Spot = from) {
  by.down(element, from);
  if (to !== from) by.move(element, to);
  by.up(element, to);
  fireEvent.click(element, { detail: 1 });
}

describe("reading a card of a Base", () => {
  test.each([
    ["a tap", finger],
    ["a mouse click", mouse],
  ])("%s on a Module opens its zoom view, and Close gives the focus back", (_name, by) => {
    const onDecide = mount();
    press(by, cardInBase("Fusion Reactor"));
    const zoom = screen.getByRole("dialog", { name: "Fusion Reactor" });
    expect(
      within(zoom)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Close"]);
    fireEvent.click(within(zoom).getByRole("button", { name: "Close" }));
    expect(noView()).toBe(true);
    expect(document.activeElement).toBe(grid());
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a tap opens the Station and a Module of an opponent's Base", () => {
    mount();
    press(finger, cardInBase("Terran Outpost"));
    expect(screen.getByRole("dialog", { name: "Terran Outpost" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    press(finger, cardInBase("Depot"));
    expect(screen.getByRole("dialog", { name: "Depot" })).toBeTruthy();
  });

  test("a press beside the cards opens nothing", () => {
    mount();
    press(finger, cardInBase("Fusion Reactor"));
    fireEvent.keyDown(document.body, { key: "Escape" });
    press(finger, grid());
    expect(noView()).toBe(true);
  });

  test.each([
    ["finger", finger],
    ["mouse", mouse],
  ])("a %s that moves 8 px pans the Base and opens nothing", (_name, by) => {
    mount();
    press(by, cardInBase("Fusion Reactor"), [50, 50], [58, 50]);
    expect(stage().style.left).toBe("calc(50% + 8px)");
    expect(noView()).toBe(true);
  });

  test("a press that moves 7 px opens the card and does not pan", () => {
    mount();
    press(finger, cardInBase("Fusion Reactor"), [50, 50], [57, 50]);
    expect(stage().style.left).toBe("calc(50% + 0px)");
    expect(screen.getByRole("dialog", { name: "Fusion Reactor" })).toBeTruthy();
  });

  test("a held touch opens the card, and it stays when the finger lifts", () => {
    vi.useFakeTimers();
    mount();
    const reactor = cardInBase("Fusion Reactor");
    finger.down(reactor, [50, 50]);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const close = within(screen.getByRole("dialog", { name: "Fusion Reactor" })).getByRole(
      "button",
    );
    finger.move(reactor, [80, 50]);
    finger.up(reactor, [80, 50]);
    fireEvent.click(close, { detail: 1 });
    expect(screen.getByRole("dialog", { name: "Fusion Reactor" })).toBeTruthy();
    expect(stage().style.left, "the Base under the view stays").toBe("calc(50% + 0px)");
  });

  test("a held touch that has become a drag opens nothing", () => {
    vi.useFakeTimers();
    mount();
    finger.down(cardInBase("Fusion Reactor"), [50, 50]);
    finger.move(cardInBase("Fusion Reactor"), [80, 50]);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(noView()).toBe(true);
  });

  test("a held touch does not open the menu of the browser, and a right click does", () => {
    mount();
    finger.down(cardInBase("Fusion Reactor"), [50, 50]);
    expect(fireEvent.contextMenu(cardInBase("Fusion Reactor")), "the event goes on").toBe(false);
    finger.up(cardInBase("Fusion Reactor"), [50, 50]);
    mouse.down(cardInBase("Fusion Reactor"), [50, 50]);
    expect(fireEvent.contextMenu(cardInBase("Fusion Reactor")), "the event goes on").toBe(true);
  });
});

describe("two fingers on the Base", () => {
  function pinch() {
    const reactor = cardInBase("Fusion Reactor");
    finger.down(reactor, [-50, 0]);
    secondFinger.down(reactor, [50, 0]);
    finger.move(reactor, [-75, 0]);
    secondFinger.move(reactor, [75, 0]);
  }

  test("change its scale by how far they part, open nothing, and Fit restores it", () => {
    mount();
    const initial = Number(grid().dataset.scale);
    pinch();
    expect(Number(grid().dataset.scale)).toBeCloseTo(initial * 1.5);
    finger.up(cardInBase("Fusion Reactor"), [-75, 0]);
    secondFinger.up(cardInBase("Fusion Reactor"), [75, 0]);
    fireEvent.click(cardInBase("Fusion Reactor"), { detail: 1 });
    expect(noView()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Fit Base" }));
    expect(Number(grid().dataset.scale)).toBe(initial);
    expect(grid().dataset.fitted).toBe("true");
  });

  test("leave a drag to the finger that stays", () => {
    mount();
    pinch();
    const scale = grid().dataset.scale;
    const left = Number.parseFloat(stage().style.left.slice("calc(50% + ".length));
    secondFinger.up(cardInBase("Fusion Reactor"), [75, 0]);
    finger.move(cardInBase("Fusion Reactor"), [-65, 0]);
    expect(stage().style.left).toBe(`calc(50% + ${String(left + 10)}px)`);
    expect(grid().dataset.scale).toBe(scale);
  });

  test("a finger whose lift was lost does not turn the next drag into a pinch", () => {
    mount();
    const initial = grid().dataset.scale;
    secondFinger.down(cardInBase("Fusion Reactor"), [50, 0]);
    press(finger, cardInBase("Fusion Reactor"), [0, 0], [20, 0]);
    expect(grid().dataset.scale).toBe(initial);
    expect(stage().style.left).toBe("calc(50% + 20px)");
  });
});

describe("a Module that answers Steal Module", () => {
  const LABEL = "Steal Depot at 1,0 from Player 2";
  const steal = () =>
    mount({
      pending: {
        id: "d11",
        seat: 0,
        kind: "steal_module",
        options: [{ id: "theirs", label: LABEL, card: "other", target: 1 }],
      },
    });
  const target = () => within(grid()).getByRole("button", { name: LABEL });

  test("a tap opens the card, and the button of the view sends the option once", () => {
    vi.useFakeTimers();
    const onDecide = steal();
    press(finger, target());
    expect(onDecide).not.toHaveBeenCalled();
    const zoom = screen.getByRole("dialog", { name: "Depot" });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    press(finger, within(zoom).getByRole("button", { name: LABEL }));
    expect(onDecide.mock.calls).toEqual([["d11", "theirs"]]);
    expect(noView()).toBe(true);
  });

  test("a mouse click sends it at once", () => {
    const onDecide = steal();
    press(mouse, target());
    expect(onDecide.mock.calls).toEqual([["d11", "theirs"]]);
    expect(noView()).toBe(true);
  });

  test("Enter sends it at once, also after a tap", () => {
    const onDecide = steal();
    press(finger, target());
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(target());
    fireEvent.keyDown(target(), { key: "Enter" });
    fireEvent.click(target(), { detail: 0 });
    expect(onDecide.mock.calls).toEqual([["d11", "theirs"]]);
  });

  test("a finger that drags from it pans and sends nothing", () => {
    const onDecide = steal();
    press(finger, target(), [50, 50], [50, 80]);
    expect(stage().style.top).toBe("calc(50% + 30px)");
    expect(noView()).toBe(true);
    expect(onDecide).not.toHaveBeenCalled();
  });
});

test("a finger that drags from a place of a Build pans, and a tap picks the place", () => {
  const { hand, pending } = buildView();
  mount({ hand, pending });
  fireEvent.click(screen.getByRole("button", { name: "Build Depot" }));
  const place = screen.getAllByRole("button", { name: /^Place Depot at / })[0];
  press(finger, place, [50, 50], [80, 50]);
  expect(stage().style.left).toBe("calc(50% + 30px)");
  expect(stage().querySelector("[data-offer-preview]")).toBeNull();
  press(finger, place);
  expect(stage().querySelector("[data-offer-preview]")).not.toBeNull();
  expect(noView()).toBe(true);
});

describe("the places of a Build far apart", () => {
  const PLACE_PX = 90;

  function offerFarApart() {
    mount({
      hand: buildView().hand,
      pending: {
        id: "d6",
        seat: 0,
        kind: "build",
        options: [buildOption("c-1", 1, -5, 0, 1, []), buildOption("c-1", 1, 6, 0, 1, [])],
      },
    });
  }
  const pickDepot = () => {
    fireEvent.click(screen.getByRole("button", { name: "Build Depot" }));
  };
  const placeSize = () => Number(grid().dataset.scale) * PLACE_PX;

  test("are at least 44 px on a phone, also when the Base was zoomed out before", () => {
    vi.stubGlobal("matchMedia", matchMediaOfPhone);
    offerFarApart();
    for (let i = 0; i < 12; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    }
    expect(placeSize(), "without places the Base may be smaller").toBeLessThan(44);
    pickDepot();
    expect(placeSize()).toBeCloseTo(44);
    fireEvent.click(screen.getByRole("button", { name: "Fit Base" }));
    expect(placeSize()).toBeCloseTo(44);
  });

  test("do not get smaller than 44 px on a phone by the button, the wheel or a pinch", () => {
    vi.stubGlobal("matchMedia", matchMediaOfPhone);
    offerFarApart();
    pickDepot();
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(placeSize()).toBeCloseTo(44);
    fireEvent.wheel(grid(), { deltaY: 1 });
    expect(placeSize()).toBeCloseTo(44);
    finger.down(grid(), [-100, 0]);
    secondFinger.down(grid(), [100, 0]);
    finger.move(grid(), [-50, 0]);
    secondFinger.move(grid(), [50, 0]);
    expect(placeSize()).toBeCloseTo(44);
    expect(stage().style.left, "nor does the Base drift").toBe("calc(50% + 0px)");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(placeSize()).toBeCloseTo(55);
  });

  test.each([
    ["a phone on its side", ["(max-height: 500px)", "(min-width: 640px)"]],
    ["a tablet", ["(min-width: 1024px)", "(pointer: coarse)"]],
  ])("are at least 44 px on %s", (_, matching) => {
    vi.stubGlobal("matchMedia", matchMediaWhere(...matching));
    offerFarApart();
    pickDepot();
    expect(placeSize()).toBeCloseTo(44);
  });

  test("are all in view on a desktop, however small", () => {
    offerFarApart();
    pickDepot();
    expect(placeSize()).toBeLessThan(44);
    expect(Number.parseFloat(stage().style.height) * Number(grid().dataset.scale)).toBeCloseTo(
      360 - 36,
    );
  });
});

describe("the Modules that answer Steal Module, far apart", () => {
  const MODULE_PX = 90;

  function stealFarApart(kind: "steal_module" | "draft") {
    const modules = [-6, 7].map((x) => ({ ...cards[0], instance: `far${String(x)}`, x }));
    const bea = player(1);
    mount({
      players: [player(0), { ...bea, base: { ...bea.base, modules } }],
      pending: {
        id: "d11",
        seat: 0,
        kind,
        options: modules.map(({ instance, x }) => ({
          id: instance,
          label: `Steal Depot at ${String(x)},0`,
          card: instance,
          target: 1,
        })),
      },
    });
    if (kind === "draft") fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
  }
  const moduleSize = () => Number(grid().dataset.scale) * MODULE_PX;

  test.each([
    ["a tablet", ["(min-width: 1024px)", "(pointer: coarse)"]],
    ["a phone on its side", ["(max-height: 500px)", "(min-width: 640px)"]],
  ])("are at least 44 px on %s, also after Zoom out and Fit", (_, matching) => {
    vi.stubGlobal("matchMedia", matchMediaWhere(...matching));
    stealFarApart("steal_module");
    expect(moduleSize()).toBeCloseTo(44);
    for (const name of ["Zoom out", "Fit Base"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(moduleSize(), name).toBeCloseTo(44);
    }
  });

  test("are as small as the Base with a mouse, and for a finger when none answers", () => {
    stealFarApart("steal_module");
    expect(moduleSize()).toBeLessThan(44);
    cleanup();
    vi.stubGlobal("matchMedia", matchMediaWhere("(min-width: 1024px)", "(pointer: coarse)"));
    stealFarApart("draft");
    expect(moduleSize()).toBeLessThan(44);
  });
});

describe("the other side of a Station", () => {
  test("an Outpost that carries its named side has a button to look at it", () => {
    mountStations({ named: "stn-shackleton" });
    const base = screen.getByRole("region", { name: "Base" });
    expect(
      within(base).getByRole("button", { name: "Look at the other side of your Station" }),
    ).toBeTruthy();
    expect(within(base).getByRole("img", { name: "Terran Outpost" })).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("stn-shackleton");
    expect(document.body.innerHTML).not.toContain("Shackleton");
  });

  test("the button opens the named side in a modal dialog and Close closes it", () => {
    const onDecide = mountStations({ named: "stn-shackleton" });
    fireEvent.click(screen.getByRole("button", { name: "Look at the other side of your Station" }));
    const dialog = screen.getByRole("dialog", { name: "Shackleton" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("Escape closes the dialog and gives the focus back to the button", () => {
    mountStations({ named: "stn-shackleton" });
    const button = screen.getByRole("button", { name: "Look at the other side of your Station" });
    // jsdom does not move the focus on a click.
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Shackleton" }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  test("another player's Station that was Flipped up and down again is offered under their name", () => {
    mountStations({}, { named: "stn-imbrium", revealed: true });
    const opponents = screen.getByRole("region", { name: "Opponents" });
    expect(within(opponents).queryByRole("button", { name: OTHER_SIDE })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    const base = screen.getByRole("region", { name: "Base" });
    fireEvent.click(
      within(base).getByRole("button", { name: "Look at the other side of Bea's Station" }),
    );
    expect(screen.getByRole("dialog", { name: "Imbrium" })).toBeTruthy();
  });

  test("a Station with no named side in the view has no button and no trace of one", () => {
    mountStations({ named: null }, { named: null });
    const named = source.cards.filter(
      (card) => card.type === "station" && card.id !== "stn-terran-outpost",
    );
    expect(named.length).toBeGreaterThan(0);
    const expectNoTrace = () => {
      expect(screen.queryByRole("button", { name: OTHER_SIDE })).toBeNull();
      for (const card of named) {
        expect(document.body.innerHTML).not.toContain(card.id);
        expect(document.body.innerHTML).not.toContain(card.name);
      }
    };
    expectNoTrace();
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    expectNoTrace();
  });

  test("a Station with its named side up has no button", () => {
    mountStations({
      side: "named",
      cardId: "stn-shackleton",
      named: "stn-shackleton",
      revealed: true,
    });
    expect(
      within(screen.getByRole("region", { name: "Base" })).getByRole("img", { name: "Shackleton" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: OTHER_SIDE })).toBeNull();
  });
});
