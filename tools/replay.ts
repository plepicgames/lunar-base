import { readFileSync } from "node:fs";
import {
  applyChoice,
  continueGame,
  startGame,
  viewFor,
  type Choice,
  type GameConfig,
} from "../src/engine/index.ts";
import { MAX_TURNS } from "../src/server/limits.ts";

/** A line after the header: a choice, or that the game went on after its end on that turn. */
type Input = Choice | { readonly continue: number };

/** `at` counts the lines after the header, so a continuation counts as a choice does. */
export function replayFile(file: string, at?: number) {
  const lines = readFileSync(file, "utf8").trimEnd().split("\n");
  const first = JSON.parse(lines[0]) as { config: GameConfig; seed: string };
  if (typeof first.seed !== "string") throw new Error("Invalid game log header");
  let state = startGame(first.config, first.seed).state;
  /** Where the room ends an ordinary game; a round of one more turn each goes on past it. */
  const overLimit = () =>
    state.result === null && state.turn.number > MAX_TURNS && state.extraRound === undefined;
  const inputs = lines.slice(1);
  if (at !== undefined && (!Number.isSafeInteger(at) || at < 0 || at > inputs.length))
    throw new Error(`--at must be between 0 and ${String(inputs.length)}`);
  const limit = at ?? inputs.length;
  for (let n = 0; n < limit; n++) {
    const input = JSON.parse(inputs[n]) as Input;
    if (overLimit()) throw new Error(`Line ${String(n + 2)}: the game had ended at its turn limit`);
    if ("continue" in input) {
      if (state.result?.reason !== "victory" || state.turn.number !== input.continue)
        throw new Error(`Line ${String(n + 2)}: no victory on turn ${String(input.continue)}`);
      state = continueGame(state).state;
      continue;
    }
    const applied = applyChoice(state, input);
    if (!applied.ok) throw new Error(`Choice ${String(n + 1)}: ${applied.error.code}`);
    state = applied.state;
  }
  const result =
    state.result ??
    (overLimit()
      ? {
          reason: "turn_limit" as const,
          winners: [],
          scores: Array<number>(state.config.seats).fill(0),
        }
      : null);
  return { state, choices: limit, result, view: viewFor(state, null) };
}

function main(args: string[]): void {
  const file = args[0];
  if (
    !file ||
    (args.length !== 1 && args.length !== 3) ||
    (args.length === 3 && args[1] !== "--at")
  )
    throw new Error("Usage: npm run replay -- <file> [--at <n>]");
  const at = args[1] === "--at" ? Number(args[2]) : undefined;
  const replay = replayFile(file, at);
  process.stdout.write(
    `turns=${String(replay.state.turn.number)} choices=${String(replay.choices)} result=${replay.result?.reason ?? "ongoing"} winners=${JSON.stringify(replay.result?.winners ?? [])}\n`,
  );
  if (at !== undefined) process.stdout.write(`${JSON.stringify(replay.view, null, 2)}\n`);
}

if (process.argv[1]?.endsWith("tools/replay.ts")) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
