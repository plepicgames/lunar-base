import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { build } from "vite";

// Pages of a few real components around the zoom view, built into the ignored
// .cache and served under /__harness/.
// The build copies `assets/`, so the card images sit beside the page.
const root = join(import.meta.dirname, "..");
const harness = join(root, ".cache", "zoom-harness");
const out = join(harness, "out");
const BASE = "/__harness/";
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
};

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" /><title>Zoom harness</title></head>
<body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>
`;

const ENTRY = `import { Fragment, createElement } from "react";
import { createRoot } from "react-dom/client";
import ${JSON.stringify(join(root, "src/client/styles/global.css"))};
import { ZoomCard } from ${JSON.stringify(join(root, "src/client/cards/Zoom.tsx"))};
import { ZoomHost } from ${JSON.stringify(join(root, "src/client/cards/ZoomHost.tsx"))};
import { Result } from ${JSON.stringify(join(root, "src/client/screens/Result.tsx"))};
import { player, view } from ${JSON.stringify(join(root, "src/client/testing/view-fixture.ts"))};
import { BaseView } from ${JSON.stringify(join(root, "src/client/table/BaseView.tsx"))};
import { Hand } from ${JSON.stringify(join(root, "src/client/table/Hand.tsx"))};
import { useHelp } from ${JSON.stringify(join(root, "src/client/table/Help.tsx"))};
import { Log } from ${JSON.stringify(join(root, "src/client/table/Log.tsx"))};

const centre = {
  display: "grid",
  placeItems: "center",
  minHeight: "100vh",
};
// Where Help lies over the panes, on the layer it has beside the table.
const Help = () => {
  const help = useHelp();
  const style = { position: "fixed", zIndex: 5, top: 12, right: 12 };
  return createElement(Fragment, null, createElement("button", { style, onClick: help.open }, "Help"), help.dialog);
};
const root = createRoot(document.getElementById("root"));
const draw = (...children) => root.render(createElement(ZoomHost, null, ...children));
if (location.search === "?hand") {
  // The hand sits at the bottom of a window-high shell that must not scroll.
  const cards = Array.from({ length: 12 }, (_, index) => ({ instance: "h-" + index, cardId: "mod-depot" }));
  const shell = {
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-end",
    height: "100vh",
    overflow: "hidden",
  };
  draw(
    createElement(
      "main",
      { id: "shell", style: shell },
      createElement("p", { id: "counters" }, "Opponent counters"),
      createElement(Hand, { cards, actions: new Map() }),
    ),
  );
} else if (location.search === "?panes") {
  // A pane that clips, scales and stacks its card, and the card with the most text in a log.
  const pane = {
    position: "relative",
    zIndex: 1,
    width: 120,
    height: 100,
    overflow: "hidden",
    transform: "scale(0.5)",
  };
  const event = {
    type: "card_drafted",
    seat: 0,
    card: { instance: "c1", cardId: "ks-inf-blood-moon" },
    text: "Ann drafted Blood Moon.",
  };
  draw(
    createElement(ZoomCard, { cardId: "mod-depot", width: 60 }),
    createElement("div", { id: "pane", style: pane }, createElement(ZoomCard, { cardId: "mod-depot", width: 110 })),
    createElement(Log, { lines: [event.text], events: [event] }),
    createElement(Help),
  );
} else if (location.search === "?base") {
  // A Base in a pane as large as the smallest phone will give it.
  const modules = [
    { instance: "m1", cardId: "mod-depot", x: 1, y: 0, q: 0 },
    { instance: "m2", cardId: "mod-fusion-reactor", x: -1, y: 0, q: 0 },
  ];
  const pane = { display: "flex", width: 320, height: 240 };
  draw(
    createElement(
      "main",
      null,
      createElement("div", { style: pane }, createElement(BaseView, { base: { ...player(0).base, modules } })),
    ),
  );
} else if (location.search === "?cards") {
  // The cards that only a dialog shows: a seen hand, then a winner's Influences.
  const cards = ["mod-depot", "mod-fusion-reactor"].map((cardId) => ({ instance: cardId, cardId }));
  const seen = { type: "hand_seen", looker: 0, opponent: 1, cards, text: "Ann looked at Bea's hand." };
  const revealed = {
    type: "influences_revealed",
    seat: 1,
    cards: [{ instance: "i1", cardId: "inf-quarantine" }],
    text: "Bea revealed Quarantine.",
  };
  const show = (events) =>
    draw(
      createElement(Log, { lines: events.map(({ text }) => text), events, players: [player(0), player(1)] }),
      createElement(Result, {
        view: view({ result: { reason: "victory", winners: [1], scores: [0, 1] } }),
        history: [revealed],
        onBack: () => undefined,
      }),
    );
  show([]);
  // A look opens its dialog only when it arrives after the first drawing.
  setTimeout(() => show([seen]), 100);
} else {
  draw(
    createElement("main", { style: centre }, createElement(ZoomCard, { cardId: "mod-depot", width: 110 })),
  );
}
`;

export async function buildZoomHarness(): Promise<void> {
  await rm(harness, { recursive: true, force: true });
  await mkdir(harness, { recursive: true });
  await writeFile(join(harness, "index.html"), PAGE);
  await writeFile(join(harness, "main.tsx"), ENTRY);
  await build({
    configFile: false,
    root: harness,
    base: BASE,
    logLevel: "silent",
    publicDir: join(root, "assets"),
    plugins: [react()],
    build: { outDir: out, emptyOutDir: true },
  });
}

export async function openZoomHarness(page: Page, query = ""): Promise<void> {
  await page.route(`**${BASE}**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const file = pathname.slice(BASE.length) || "index.html";
    const path = join(out, file);
    const type = TYPES[path.slice(path.lastIndexOf("."))] ?? "application/octet-stream";
    await route.fulfill({ body: await readFile(path), contentType: type });
  });
  await page.goto(`${BASE}index.html${query}`);
}
