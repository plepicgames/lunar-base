// Where the log of the desktop tables is scrolled to (architecture, Behaviour). It follows the
// newest line until the reader scrolls up; then the line they read stands still.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** Under this a log is at its end, in CSS pixels: a zoomed browser rounds its heights. */
const AT_END = 2;
/** The letters of a line begin this far below its top. */
const ABOVE_LETTERS = 3;

/** The first line that is at least partly in view, and where its foot is in the whole log. */
interface Reading {
  readonly line: Element;
  readonly foot: number;
  /** With another width the lines wrap elsewhere, and the foot says nothing. */
  readonly width: number;
}

const footOf = (log: HTMLElement, line: Element) =>
  line.getBoundingClientRect().bottom - log.getBoundingClientRect().top + log.scrollTop;

function readingOf(log: HTMLElement): Reading | null {
  const lines = log.querySelectorAll("li");
  // From the end: a long log is mostly read there.
  let at = lines.length - 1;
  while (at > 0 && footOf(log, lines[at - 1]) > log.scrollTop) at -= 1;
  if (at < 0) return null;
  return { line: lines[at], foot: footOf(log, lines[at]), width: log.clientWidth };
}

/** How much of the log's top is the rest of a line that its edge cuts. */
function cutOf(log: HTMLElement): number {
  const edge = log.getBoundingClientRect().top;
  const heading = log.scrollTop === 0 ? null : log.querySelector("h3");
  let cut = 0;
  for (const block of [heading, readingOf(log)?.line]) {
    if (block == null || block.getBoundingClientRect().top >= edge) continue;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const { top, bottom } of range.getClientRects())
        if (top - edge < -ABOVE_LETTERS) cut = Math.max(cut, bottom - edge);
    }
  }
  return cut;
}

const belowOf = (log: HTMLElement) => log.scrollHeight - log.scrollTop - log.clientHeight;

/**
 * Keeps the place of the log in `region`, which has `count` lines. `away` says that its end is out of
 * sight, and `toEnd` goes there and follows it again.
 */
export function useLogPlace(region: RefObject<HTMLElement | null>, count: number) {
  const [away, setAway] = useState(false);
  const pinned = useRef(true);
  const reading = useRef<Reading | null>(null);

  /** At rest at its end the log covers the rest of a cut line. While you scroll it only fades. */
  const settle = (log: HTMLElement) => {
    reading.current = pinned.current ? null : readingOf(log);
    if (pinned.current) log.style.setProperty("--cut", `${String(cutOf(log))}px`);
    else log.style.removeProperty("--cut");
    setAway(!pinned.current && belowOf(log) >= AT_END);
  };

  // The divider of your last choice comes and goes above the reader. Before the browser paints.
  useLayoutEffect(() => {
    const log = region.current;
    const { line, foot, width } = reading.current ?? {};
    if (log === null || line === undefined || foot === undefined) return;
    if (!log.contains(line) || width !== log.clientWidth) return;
    const moved = footOf(log, line) - foot;
    if (moved !== 0) log.scrollTop += moved;
    reading.current = readingOf(log);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new line scrolls a pinned log to the bottom
  useEffect(() => {
    if (pinned.current && region.current) region.current.scrollTop = region.current.scrollHeight;
  }, [count]);
  useEffect(() => {
    if (region.current !== null) settle(region.current);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `settle` reads refs only
  useEffect(() => {
    const log = region.current;
    if (log === null || typeof ResizeObserver === "undefined") return;
    // The window, the regions above and a font that arrives late change the log or its lines.
    const observer = new ResizeObserver(() => {
      if (pinned.current) log.scrollTop = log.scrollHeight;
      settle(log);
    });
    observer.observe(log);
    const list = log.querySelector("ul");
    if (list !== null) observer.observe(list);
    return () => {
      observer.disconnect();
    };
  }, [region]);

  const onScroll = () => {
    const log = region.current;
    if (log === null) return;
    pinned.current = belowOf(log) < AT_END;
    settle(log);
  };
  const toEnd = () => {
    const log = region.current;
    if (log === null) return;
    pinned.current = true;
    log.scrollTop = log.scrollHeight;
    // The button that was pressed goes. The log takes its focus, and is no stop of Tab later.
    log.tabIndex = -1;
    log.focus({ preventScroll: true });
    log.addEventListener("blur", () => log.removeAttribute("tabindex"), { once: true });
    settle(log);
  };
  return { onScroll, away, toEnd };
}
