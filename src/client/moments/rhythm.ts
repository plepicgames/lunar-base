// The rhythm of the game and its end (architecture, Moments): a turn starts,
// the shuttles arrive, the Supply is dealt, the Deck is reshuffled; somebody
// wins, Influences are revealed, a round of one more turn each begins.

import { assetUrl } from "../base.ts";
import { lightOn, shuttleTo } from "../scene/news.ts";
import { cardKey, creditsKey, pileKey, seatKey, type Box } from "./anchors.ts";
import { flash, shot, stamp, streak } from "./setpieces.ts";
import type { Cast, Stage } from "./stage.ts";
import { middle, thrown } from "./throw.ts";

export const SWEEP_MS = 560;
export const DEAL_MS = 360;
/** The time between two cards that are dealt or shuffled. */
const CARD_STEP_MS = 70;
const SHUFFLE_MS = 420;
/** As many backs fly as make a shuffle, however many cards it was. */
const SHUFFLED = 6;
/** The sparks over a winner come this often, this many times. */
const CHEER_STEP_MS = 260;
const CHEERS = 5;
/** Longer than a spark lives. */
const SPARKS_MS = 1200;

const TURN = "var(--action)";
const WIN = "var(--credit)";

/** A band of light crosses the panel of a player once, from left to right. */
function sweep(box: Box, stage: Stage): void {
  const frame = document.createElement("span");
  frame.dataset["sweep"] = "";
  Object.assign(frame.style, {
    position: "absolute",
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
    overflow: "hidden",
    borderRadius: "8px",
    opacity: "0",
  });
  const band = document.createElement("span");
  Object.assign(band.style, {
    position: "absolute",
    top: "0",
    left: "0",
    width: "45%",
    height: "100%",
    background: `linear-gradient(100deg, transparent, color-mix(in srgb, ${TURN} 38%, transparent) 50%, transparent)`,
    transform: "translateX(-110%)",
  });
  frame.append(band);
  if (typeof band.animate === "function") {
    band.animate([{ transform: "translateX(-110%)" }, { transform: "translateX(240%)" }], {
      duration: SWEEP_MS,
      easing: "ease-in-out",
    });
  }
  stage.show(frame, [{ opacity: 1 }, { opacity: 1 }], { duration: SWEEP_MS });
}

function back(width: number): HTMLElement {
  const image = document.createElement("img");
  image.src = assetUrl("cards/w240/back-deck.webp");
  image.alt = "";
  image.draggable = false;
  Object.assign(image.style, {
    width: `${String(width)}px`,
    borderRadius: `${String(width * 0.06)}px`,
    boxShadow: "0 2px 6px rgb(0 0 0 / 50%)",
  });
  return image;
}

/** The middle of the table, for what is said to everybody: the upper part of the window. */
function centre(): Box {
  return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight * 0.7 };
}

export const RHYTHM: Cast = {
  turn_started: ({ seat }, stage) => {
    const box = stage.boxOf(seatKey(seat));
    if (box === null) return;
    // On the chart behind the table the moonlight goes to that player.
    lightOn(box);
    sweep(box, stage);
    flash(seat, TURN, 0, stage);
  },

  // The coins are those of credits.ts: here the shuttle comes down to each player it pays.
  shuttles_arrived: ({ gains }, stage) => {
    for (const { seat, delta } of gains) {
      const box = stage.boxOf(creditsKey(seat));
      if (box === null || delta <= 0) continue;
      // On the chart behind the table the shuttle's course is plotted.
      shuttleTo(box);
      const to = middle(box);
      const shuttle = streak(40, "#f7f4ec");
      shuttle.dataset["shuttle"] = String(seat);
      shot(
        shuttle,
        { x: to.x + 70, y: to.y - 150 },
        to,
        { ms: 300, delay: 0, fades: false },
        stage,
      );
    }
  },

  supply_dealt: ({ cards }, stage) => {
    cards.forEach((card, index) => {
      // Each card comes up in its place, one after another: dim until its turn.
      stage.pulse(
        cardKey(card.instance),
        [
          { scale: 0.8, opacity: 0.15, filter: `drop-shadow(0 0 10px ${TURN})` },
          { scale: 1.05, opacity: 1, filter: `drop-shadow(0 0 10px ${TURN})`, offset: 0.7 },
          { scale: 1, opacity: 1, filter: "none" },
        ],
        { duration: DEAL_MS, delay: index * CARD_STEP_MS, easing: "ease-out", fill: "backwards" },
      );
    });
  },

  deck_reshuffled: ({ count }, stage) => {
    const [from, to] = [stage.boxOf(pileKey("discard")), stage.boxOf(pileKey("deck"))];
    if (from === null || to === null) return;
    const backs = Math.min(count, SHUFFLED);
    for (let one = 0; one < backs; one += 1) {
      const card = back(Math.min(to.width, 60));
      card.dataset["shuffled"] = "";
      thrown(
        card,
        middle(from),
        middle(to),
        {
          ms: SHUFFLE_MS,
          delay: one * CARD_STEP_MS,
          sizes: [0.9, 1.1, 0.9],
          spin: one % 2 === 0 ? 20 : -20,
          fades: "late",
        },
        stage,
      );
    }
    stage.pulse(pileKey("deck"), [{ scale: 1 }, { scale: 1.08 }, { scale: 1 }], {
      duration: 300,
      delay: (backs - 1) * CARD_STEP_MS + SHUFFLE_MS - 80,
      easing: "ease-out",
    });
  },

  game_ended: ({ reason, winners }, stage) => {
    // A game that a limit stopped has no winner to cheer.
    if (reason !== "victory") return;
    for (const seat of winners) {
      const box = stage.boxOf(seatKey(seat));
      if (box === null) continue;
      stamp(box, "Winner", WIN, 0, stage);
      for (let cheer = 0; cheer < CHEERS; cheer += 1) {
        flash(seat, WIN, cheer * CHEER_STEP_MS, stage);
        stage.later(cheer * CHEER_STEP_MS, () => {
          // Along the top of the panel, from the left to the right and back. The result of the
          // game lies over the table by now: the sparks belong along the top of that.
          const along = cheer % 2 === 0 ? cheer / CHEERS : 1 - cheer / CHEERS;
          const lit = stage.over(SPARKS_MS) ?? box;
          stage.sparks(lit.left + lit.width * (0.15 + 0.7 * along), lit.top + 8, "#fcb61f", 14);
        });
      }
    }
  },

  influences_revealed: ({ seat }, stage) => {
    const box = stage.boxOf(seatKey(seat));
    if (box === null) return;
    flash(seat, "var(--influence)", 0, stage);
    stamp(box, "Revealed", "var(--influence)", 0, stage);
  },

  extra_round_started: (_event, stage) => {
    stamp(centre(), "One more turn each", TURN, 0, stage);
  },
};
