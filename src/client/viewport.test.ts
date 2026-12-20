import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useViewportClass, viewportClass } from "./viewport.ts";

interface Size {
  readonly width: number;
  readonly height: number;
}

function openWindow(initial: Size) {
  let size = initial;
  const listeners = new Set<() => void>();
  const matches = (query: string) => {
    const [, bound, side, limit] = /^\((min|max)-(width|height): (\d+)px\)$/.exec(query) ?? [];
    if (limit === undefined) throw new Error(`The test window cannot answer ${query}`);
    const length = size[side as keyof Size];
    return bound === "min" ? length >= Number(limit) : length <= Number(limit);
  };
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return matches(query);
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    listeners,
    resize(next: Size) {
      size = next;
      for (const listener of listeners) listener();
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("viewportClass", () => {
  test.each([
    [639, 900, "compact"],
    [639, 501, "compact"],
    [639, 500, "short"],
    [640, 900, "medium"],
    [640, 899, "short"],
    [640, 500, "short"],
    [1023, 900, "medium"],
    [1023, 899, "short"],
    [1023, 501, "short"],
    [1023, 500, "short"],
    [1024, 900, "wide"],
    [1024, 899, "wide"],
    [1024, 500, "wide"],
  ])("a window of %i x %i is %s", (width, height, expected) => {
    openWindow({ width, height });
    expect(viewportClass()).toBe(expected);
  });

  test("a window that answers no media query is wide", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(viewportClass()).toBe("wide");
  });
});

describe("useViewportClass", () => {
  test("follows a phone that is turned on its side", () => {
    const phone = openWindow({ width: 390, height: 844 });
    const { result } = renderHook(useViewportClass);
    expect(result.current).toBe("compact");
    act(() => {
      phone.resize({ width: 844, height: 390 });
    });
    expect(result.current).toBe("short");
  });

  test("stops listening when its component goes", () => {
    const phone = openWindow({ width: 390, height: 844 });
    const { unmount } = renderHook(useViewportClass);
    expect(phone.listeners.size).toBeGreaterThan(0);
    unmount();
    expect(phone.listeners.size).toBe(0);
  });
});
