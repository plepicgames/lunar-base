import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SETTLE_MS, useScreenSettling } from "./settling.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const press = vi.fn();
const submit = vi.fn();

function Screen({ name }: { readonly name: string }) {
  return (
    <div data-testid="shell" {...useScreenSettling(name)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <button type="button" onClick={press}>
          Join
        </button>
        <button type="submit">Create game</button>
      </form>
    </div>
  );
}

const settles = () => screen.getByTestId("shell").hasAttribute("data-settling");
const tap = (name: string) => {
  const target = screen.getByRole("button", { name });
  fireEvent.pointerDown(target, { pointerType: "touch" });
  fireEvent.click(target, { detail: 1 });
};
const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

test("a screen that replaces another under a finger takes no touch for 700 ms", () => {
  const { rerender } = render(<Screen name="table" />);
  expect(settles()).toBe(false);
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  rerender(<Screen name="lobby" />);
  expect(settles()).toBe(true);
  wait(SETTLE_MS - 10);
  press.mockClear();
  submit.mockClear();
  tap("Join");
  tap("Create game");
  expect(press).not.toHaveBeenCalled();
  // The browser's own submit is stopped too, not only what the page listens to.
  expect(submit).not.toHaveBeenCalled();
  wait(10);
  expect(settles()).toBe(false);
  tap("Join");
  tap("Create game");
  expect(press).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledTimes(1);
});

test("a finger that comes down in the 700 ms and lifts after them presses nothing", () => {
  const { rerender } = render(<Screen name="table" />);
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  rerender(<Screen name="lobby" />);
  submit.mockClear();
  const create = screen.getByRole("button", { name: "Create game" });
  fireEvent.pointerDown(create, { pointerType: "touch" });
  wait(SETTLE_MS);
  fireEvent.click(create, { detail: 1 });
  expect(submit).not.toHaveBeenCalled();
});

test("another screen in that time waits the whole time anew", () => {
  const { rerender } = render(<Screen name="name" />);
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  rerender(<Screen name="lobby" />);
  wait(500);
  rerender(<Screen name="waiting" />);
  wait(SETTLE_MS - 10);
  expect(settles()).toBe(true);
  wait(10);
  expect(settles()).toBe(false);
});

test("after a mouse, and on the first screen, nothing waits", () => {
  const { rerender } = render(<Screen name="name" />);
  fireEvent.pointerDown(document.body, { pointerType: "mouse" });
  rerender(<Screen name="lobby" />);
  expect(settles()).toBe(false);
  press.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Join" }), { detail: 1 });
  expect(press).toHaveBeenCalledTimes(1);
});
