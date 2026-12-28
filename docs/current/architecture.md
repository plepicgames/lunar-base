# Architecture

One TypeScript code base on Node.js 24. A pure rules engine decides
everything; a small WebSocket server owns the games and sends each player
only what that player may see; a React client draws the table from that
view. `npm start` starts the game. `bash scripts/validate` is the gate;
`npm run check` adds the browser tests.

| Question | Decision |
| --- | --- |
| Language and runtime | TypeScript 7.1.2 on Node.js 24 (24.15 or newer). Node runs the `.ts` files directly |
| Server | `node:http` + `ws` 8.23.4, one process, state in memory |
| Client | React 19.3.1, built by Vite 8.4.6, plain CSS Modules |
| Engine | Pure functions over a JSON state. No I/O, no clock, no `Math.random`. Seeded xoshiro128** |
| Protocol | JSON over one WebSocket. The server sends a full per-seat view after every change |
| Hidden information | One function, `viewFor(state, seat)`, in the engine. Nothing else leaves the server |
| Non-human players | `DecisionMaker` interface. Jev through `@typesafe-ai/sdk` 0.7.0 when `TYPESAFE_API_KEY` is set; a built-in maker otherwise and on every failure |
| Card images | `pdftoppm` 300 dpi, crop to trim, `sharp` to WebP. Committed under `assets/cards/` |
| Check | `bash scripts/validate`: format, shell lint, lint, types, data, unit and integration tests, build. `npm run check` adds the browser tests |
| Start | `npm start`, then open `http://localhost:4780` |

Rule numbers (`R…`), decisions (`D…`) and questions (`Q…`) refer to
[`rules.md`](./rules.md) and [`open-questions.md`](./open-questions.md).

## Stack

The application uses the versions below; `package.json` pins them. Where the
table names a newer release, it says why that one is not used.

| Part | Package | Version | Why this one |
| --- | --- | --- | --- |
| Runtime | Node.js | at least 24.15.0; the image and CI run 26.x | Runs TypeScript by type stripping with no flag and no build step. jsdom 31 needs 24.15 on Node.js 24 |
| Language | `typescript` | 7.1.2 | Type checker only (`noEmit`). TypeScript 7 is the native compiler. Its package root exports only the version: the compiler API of TypeScript 6 is gone, and the new one of 7.1 (`typescript/sync`, `typescript/async`, `typescript/ast`) is a different API. So nothing else here loads `typescript` as a library; a tool that needs the old API takes `@typescript/typescript6` |
| WebSocket | `ws` | 8.23.4 | The standard Node WebSocket server. No framework is needed for one socket endpoint |
| Static files | `sirv` | 3.0.2 | Serves the built client. Safer than a hand-written file handler |
| Validation | `zod` | 4.6.7 | Checks every message at the server boundary and the Jev response |
| Jev | `@typesafe-ai/sdk` | 0.7.0 | Official client for `POST /v1/systemone`. Takes an injected `fetch`, a per-call `AbortSignal`, a timeout and a retry policy. The adapter turns off its zstd request compression |
| UI | `react`, `react-dom` | 19.3.1 | A widely known UI library. No router, no state library |
| Build | `vite`, `@vitejs/plugin-react` | 8.4.6, 6.4.0 | Client build and dev server. Builds with `base: "./"`, so every URL in the build is relative and one build serves any base path. Proxies `/ws` to the game server in development |
| UI font | `@fontsource-variable/outfit` | 5.3.1 | OFL-1.1, served from the game itself. See [Tokens](#tokens) |
| Tests | `vitest` | 5.1.2 | One runner for engine, server and client tests (`test.projects`) |
| Property tests | `fast-check` | 4.11.1 | Random legal games; shrinks a failure to a short decision list |
| Component tests | `@testing-library/react`, `@testing-library/dom`, `jsdom` | 16.3.3, 10.4.2, 31.3.0 | Client tests without a browser |
| Browser tests | `@playwright/test` | 1.66.1 | Each Playwright release drives one Chromium build. The tests never download a browser: after an upgrade, run `npx playwright install chromium` once on a machine that runs them. `.github/workflows/validate.yml` installs the matching build itself |
| Accessibility tests | `axe-core` | 4.14.1 | `e2e/accessibility.spec.ts` loads its script into the page, with no wrapper package. A development dependency: no image holds it |
| Lint | `@biomejs/biome` | 2.6.12 | Lints TypeScript 7 code, which `typescript-eslint` cannot load. `biome.jsonc` is the rule set `biome migrate eslint` made from the ESLint configuration it replaced, with the import boundaries, unhandled promises and exhaustive `switch`. Formatter and import sorting are off: Prettier formats |
| Format | `prettier` | 3.10.3 | One formatter, no options to argue about |
| Images | `sharp` | 0.35.6 | Resize and WebP encoding with a prebuilt binary. No system package |
| Types | `@types/node`, `@types/ws`, `@types/react`, `@types/react-dom` | 26.6.12, 8.18.2, 19.3.4, 19.3.0 | Match the runtime versions; `@types/node` the image's Node.js 26 |
| System tools | `pdftoppm` (poppler), `unzip` | not pinned; 25.03.0 made the committed card images | Only the image build commands need them. Starting the game does not |

Rules for dependencies:

- `package-lock.json` is committed. `.npmrc` sets `save-exact=true`. Install
  with `npm ci`.
- A TypeScript major update waits for approval on the Renovate dependency
  dashboard (the shared Renovate preset). Biome is pinned exactly: its
  `nursery` rules, which `biome.jsonc` uses, can change in any release.
- A change that adds or upgrades a dependency updates this table and says
  why.
- One package, no workspaces. One lockfile and one `node_modules` keep every
  worktree cheap to set up.

Rejected: a Python or Go server (two languages, and the engine could not be
shared with tests of the client); Socket.IO and Fastify (more surface than
one socket needs); a canvas or game framework (cards are images; DOM and CSS
transforms rotate and place them); Tailwind and a component library (a
branded table needs custom CSS anyway); Biome (cannot run the type-aware
rules the engine relies on).

## Layout

```
src/engine/     rules: state, setup, actions, resolution, victory, views
src/protocol/   message schemas (zod), view and event types, protocol version
src/bots/       DecisionMaker, built-in maker, Jev adapter
src/server/     http, ws, sessions, lobby, game rooms, game log
src/client/     React application
tools/          image pipeline, replay, soak run, scenario recorder, Jev probe
assets/         derived images (committed) and their manifests
e2e/            Playwright tests
test/           test setup: the network guard
scripts/        validate (the gate), check.sh, start.sh, validate-cards.sh
```

| Directory | May import | Must not use |
| --- | --- | --- |
| `src/engine` | Its own files and `docs/design/cards.json` | Anything else: no Node, DOM, timers, network, `Math.random`, `Date` |
| `src/protocol` | `src/engine` (types, `viewFor` types), `zod` | Node, DOM |
| `src/bots` | `src/engine`, `src/protocol`, `@typesafe-ai/sdk`, `zod` | `src/server`, `src/client`, DOM |
| `src/server` | `src/engine`, `src/protocol`, `src/bots`, Node, `ws`, `sirv` | `src/client` |
| `src/client` | `src/protocol`, React, CSS, `docs/design/cards.json` | `src/engine` code, `src/server`, `src/bots`, Node |

The boundaries are enforced twice, and both are part of the check:

- Each directory has its own `tsconfig.json`. The engine's has
  `"lib": ["es2024"]` and `"types": []`, so `setTimeout`, `process`,
  `fetch` and `document` do not type-check there.
- Biome `noRestrictedImports` per directory and depth in `biome.jsonc`, the
  plugin `biome/normalized-imports.grit`, which refuses a path such as
  `../engine/../client/x.ts` that the allow-lists would misread, and for the
  engine `noJsRestrictedProperties` on `Math.random` and `Date.now`.

Node's type stripping sets the code style: `erasableSyntaxOnly`,
`verbatimModuleSyntax`, `allowImportingTsExtensions`, `module: nodenext`.
That means no `enum`, no parameter properties, no namespaces, `import type`
for types, and relative imports that end in `.ts`.

Test files live next to the code as `*.test.ts(x)`. A separate
`tsconfig.tests.json` type-checks them with Node types, so engine tests may
use Node while engine code may not.

## Catalogue

`src/engine/catalogue.ts` loads `docs/design/cards.json` at module startup.
It exports readonly `CardDef` data and the 22-variant `ActionDef` union.
The loader checks every nested action code and reports an unknown code with
its card id. It consumes authored repository data, not untrusted client data;
`scripts/validate-cards.sh` checks the catalogue vocabulary and counts.

| Export | Contract |
| --- | --- |
| `catalogue`, `loadCatalogue(data)` | All 68 faces, including the shared Terran Outpost face and the info card; retain physical-copy counts |
| `cardById(id)` | Return the face or throw an error naming the unknown id |
| `stationSides(config)` | The 6 named base faces, or 10 with Kickstarter; excludes the shared reverse |
| `actionsOf(card)` | Main Action boxes, on-play, passive, on-flip, on-discard and Supply-trigger actions; includes each `choose_one` and its recursively flattened options |
| `actionKey(action)` | The op, except Flip uses `flip:<who>` |
| `deckCards(config)` | One id per physical copy of each eligible Module and Agent, in catalogue order; does not shuffle |
| `influenceCards(config)` | The Influence faces of the sets in use, in catalogue order: the 8 base ones, or all 16 with Kickstarter (R12.2 picks 8). Empty without the Influence option |

The base Deck has all 76 copies: 50 Modules and 26 Agents (R3.4).
Seat count and available Station faces do not filter it. `deckCards` never
holds an Influence. Setup adds the eight base Influences, or with both options
shuffles all sixteen using the engine random source and picks eight before
shuffling the Deck (R12.2). Unselected Influences receive no instance id.
`influencesInGame` publishes the selected names in catalogue order.
Setup accepts Kickstarter Stations: shuffle all ten, deal one per seat and
remove the rest unseen. The lobby accepts Kickstarter alone or with Influences.
`exchange_station`, `neighbours_exchange_stations`
and `that_opponent_discards_all_agents` are implemented.

`src/engine/staging.test.ts` checks that every action of every base Module,
Agent and Station face has a handler. It reads the catalogue directly,
so omitting a card from the Deck cannot hide a missing handler.

## Engine

The engine is the rules and nothing else. The quality of the game depends
on it, so it is pure, small in surface and testable in milliseconds.

### Interface

```ts
createGame(config: GameConfig, seed: string): GameState
startGame(config: GameConfig, seed: string): { state: GameState; events: readonly GameEvent[] }
applyChoice(state: GameState, choice: Choice): ChoiceResult
viewFor(state: GameState, seat: Seat | null): PlayerView
eventFor(event: GameEvent, seat: Seat | null): ViewEvent | null
houseRulesOf(config: HouseRules & Pick<GameConfig, "influences">): HouseRules
```

| Type | Holds |
| --- | --- |
| `GameConfig` | `seats` (2 to 6), `influences`, `kickstarter`, optional `startingSeat` (R3.1, R3.2), and the optional house rules `twoGoals`, `biggerBase`, `noInfluenceVictory` (R15) |
| `Choice` | `seat`, `decision` (id of the pending decision), `option` (id of one offered option) |
| `ChoiceResult` | `{ ok: true, state, events }`, or `{ ok: false, error: { code, message } }` for a rejected choice |
| `GameState` | Plain JSON: config, RNG state, card instances, zones, Bases, Credits, turn, resolution stack, the pending decision, counters, result |
| `GameEvent` | One thing that happened, already split by audience (see [Hidden information](#hidden-information)) |

- `createGame` runs setup (section 3 of the rules), starts the first turn
  and stops at the first decision: the starting seat's D1 when that seat
  holds an Agent it can pay for, otherwise its D2.
- `applyChoice` rejects a choice that is not the pending decision, not from
  its seat, or not one of its options. It checks in that order and returns
  the first error: `stale_decision`, `wrong_seat` or `unknown_option`. A
  rejection is a returned value, not a throw, and carries no state: the
  caller keeps the state it has. With nothing pending, as in a finished
  game, every choice is `stale_decision`.
- A valid choice runs the game forward until the next decision, the end of
  the game, or the end of the turn's step budget (see
  [Step budget](#step-budget)). `applyChoice` never mutates its input.
- The engine is synchronous, bounded and total: a valid choice returns after
  at most `STEP_BUDGET` loop steps and cannot fail. It does not promise
  that every choice reaches another decision: the rules allow a turn that
  never ends, and the budget stops it. A thrown error is an engine bug; the
  server ends that game and logs the replay file.
- `continueGame` lets a game that ended by victory go on for one more turn
  each (R15.5). It throws for any other state. The round is part of the
  state, and `applyChoice` plays it like any other turns.
- A game is fully described by `(config, seed, list of choices)`, and by the
  places in that list where it went on after its end. Replaying
  them gives the same states and events, byte for byte. Tests, bug reports
  and the game log all use this.

`src/engine/index.ts` is the interface: it exports `createGame`, `startGame`,
`continueGame`, `applyChoice`, `eventFor`, `viewFor`, and the types of states, choices,
results, events and views. For visible-card evaluation it also exports the
readonly `catalogue`, `legalPlacements`, `priceOf` and their types. Code outside the engine
imports from this module only, except bots may reuse the pure functions in
`src/engine/rng.ts` to keep their own streams.

`src/engine/game.ts` binds the loop to the game's registry.

| Export | Contract |
| --- | --- |
| `gameRegistry` | `turnHandlers(actionHandlers)` and `victoryAfterStep`: every frame kind of the game |
| `startGame(config, seed, registry?)` | `dealGame`, `pushTurn`, `run`. Returns `{ state, events }`; the events are the opening: `game_started`, then what the run emitted, which is `turn_started` of turn 1 |
| `createGame(config, seed)` | The state of `startGame`. It drops the opening events (Q44) |
| `applyChoice(state, choice)` | The loop's `applyChoice` with `gameRegistry` |
| `continueGame(state)` | Clears the result, sets `extraRound`, resets `turn.work`, puts the rest of the cut turn on the stack with `endCutTurn` of `turn.ts` (R15.6) and calls `run`. Returns `{ state, events }`: `extra_round_started`, then what followed. Throws unless the result is a `victory`. Turn, frame and decision numbers go on rising |

### State

| Field | Content |
| --- | --- |
| `cards` | Instance id to catalogue id for every card in the game. Instance ids (`c1`, `c2`, …) are dealt in shuffled order at setup, so an id says nothing about the card |
| `deck`, `discard`, `supply`, `hands[seat]`, `play`, `removedStations` | Lists of instance ids (R2.3) |
| `bases[seat]` | Station (`named` card, which side shows, `revealed` once Flipped, R2.4) and Modules with `(x, y, q)` (R5.3) |
| `credits[seat]` | Integer |
| `turn` | Number, active seat, step (R4.2), and `work`: the loop steps used in this turn |
| `stack` | The resolution stack, see below |
| `pending` | The decision the game waits for, or `null` |
| `counters` | `frames` and `decisions`: how many were made so far. The next frame is `f<n>` and the next decision `d<n>`, so no id is used twice in a game |
| `rng` | Four 32-bit integers |
| `influencesInGame` | The printed names of the 8 Influences when the option is on, in catalogue order; otherwise empty (R3.4, R12.2) |
| `result` | `null`, or winners, scores and the reason: `victory` (R11), or `step_limit` with no winner |
| `extraRound` | There only from the first continuation on: `lastTurn`, the number of the round's last turn, and `previousWinners`. It stays after the round's end, and the next continuation replaces it |

The state is JSON on purpose: no `Map`, `Set`, class instance or
`undefined`. It can be copied, compared, hashed, logged and replayed with no
adapter. Orbs, colonists and achievements are derived from the Base when
needed (R5.8) and are never stored.

`src/engine/state.ts` defines these JSON types. Seats are zero-based;
`turn` is `{ number, seat, step, work }`, with steps `agent`, `main_action`
and `shuttle`. Result scores are the number of victory conditions met per
seat. Frames have `id`, `kind` and JSON data; pending decisions have `id`,
`seat`, `kind` and ordered options with `id`, `label` and JSON data.
[Resolution](#resolution) gives their behaviour.

`dealGame(config, seed)` in `src/engine/setup.ts` returns setup before any
resolution runs. It requires integer `seats` from 2 to 6, boolean options,
and an optional integer `startingSeat` from 0 to N−1. `influences: true`
deals 8 Influences: the base set without Kickstarter, or 8 sampled from all
16 with Kickstarter. `kickstarter: true` adds the 4 Kickstarter Stations
to the Station pool whether or not Influences are enabled.

| Setup detail | Contract |
| --- | --- |
| Random stream | Shuffle the eligible Stations; with both options, shuffle all 16 Influences and keep 8; shuffle the Deck with selected Influences; then choose the starting seat if omitted. An explicit starting seat consumes no random draw |
| Instances | Assign `c1` onward to shuffled Stations (including removed ones), then to the shuffled Deck. Each physical copy has its own id |
| Dealing | Deck index 0 is the top. Each seat draws its three cards together, clockwise from the starting seat; then deal 3 + N to the Supply, or what remains |
| Initial turn | Number 1, starting seat, step `agent`, work 0 |
| Resolution | Empty stack; pending and result are null; both counters are 0. `createGame` later starts the first turn |
| Influences (R3.4, R3.8) | Eight are in the 84-card Deck before the first card is dealt. Their instances start at `c7` without Kickstarter or `c11` with it. The deal treats them as any card, so one can land in a hand or the Supply and stays there. Setup pushes no frame and emits no event for them |
| Options and ownership | Copy the validated config, omit an absent starting seat, omit each house rule that is off and `noInfluenceVictory` without Influences, and store no references to caller data. `influencesInGame` names the selected eight Influences in catalogue order, not shuffle order |

`src/engine/base.ts` holds the `Base` type and what a Base counts. Every
function takes the Base and a resolver from instance id to `CardDef`, so it
needs no game state.

| Export | Contract |
| --- | --- |
| `Base` | `station: { card, side, revealed }` and `modules: { card, x, y, q }[]` in build order. `card` is an instance id; a Station's resolves to its named side. `side` is `"terran_outpost"` or `"named"` |
| `visibleSide(station, cardOf)` | The `CardDef` of the side that is up; Terran Outpost is the named side's `other_side` |
| `placedCards(base, cardOf)` | The Station's visible side at (0, 0, 0) (R5.4), then each Module, with placements |
| `halfOrb(card, slot)` | The colour a card prints in a slot, or `null` (R5.2) |
| `orbOfJoint(a, b)` | The Orb two facing half-orbs form, or `null` (R5.5, R5.6). Two different colours give `null`; R5.11 keeps that joint out of a Base |
| `orbsOf(base, cardOf)` | Counts of red, blue, yellow and wild: printed Orbs of visible sides plus joint Orbs (R5.7, R5.8) |
| `colonistsOf(base, cardOf)` | A number (R5.14) |
| `achievementsOf(base, cardOf)` | A `Set` of achievement names (R5.15) |

`src/engine/placement.ts` applies the placement rules (5.3). Nothing else in
the engine decides where a Module may lie.

| Export | Contract |
| --- | --- |
| `isLegal(base, card, placement, cardOf)` | Whether the `CardDef` `card` may be built at `(x, y, q)`: R5.10 to R5.13. A card with no half-orbs is never legal |
| `legalPlacements(base, card, cardOf)` | Every legal `{ x, y, q, orbs }`, ordered by y, then x, then q. It tries only placements with a cell next to a card of the Base, cut-off Modules included (Q32). The same Base and card give the same list |
| `LegalPlacement.orbs` | The Orbs the placement forms (R5.5, R5.6), one per joint, in the slot order of the new card: T, RU, RL, B, LL, LU. Never empty (R5.12) |

`src/engine/testing/build.ts` builds Bases and the `cards` table by hand
from catalogue ids, for engine tests. `src/engine/testing/rulebook-bases.ts`
holds the Bases pictured on rulebook pages 18, 20, 23, 24 and 32.
`src/engine/testing/rulebook-sample-turn.ts` holds the state before the
sample turn of pages 27 to 30 and the placements and Orbs its pictures show.

`src/engine/testing/play.ts` plays whole games for tests.

| Export | Contract |
| --- | --- |
| `seededPicker(seed)` | A picker that takes every offered option with the same chance. Its stream comes from its own seed with the generator of `rng.ts`, never from the game's |
| `play(config, seed, pick, maxTurns?)` | Starts a game and answers every decision with `pick` until the game has a result or a turn after `maxTurns` begins; it then stops at that turn's first decision. `TURN_CAP` is the default, 300 (Q40) |
| `replay(config, seed, choices)` | Plays exactly those choices. Throws when one is rejected |
| `Played` | `states` and `events` at each stop (the opening, then one per choice), `choices`, the last `state`, and `largestWork`: the largest `turn.work` of any turn, counted in the loop's `afterStep`, so the steps after a turn's last decision are in it |

### Randomness

| Point | Decision |
| --- | --- |
| Generator | xoshiro128**, implemented in `src/engine/rng.ts`. State lives in `GameState.rng` |
| Seed | A string. A fixed hash in `rng.ts` turns it into the four state words. Test vectors pin both |
| Seed hash | Word i is 32-bit FNV-1a over the byte i and then the seed's UTF-16 code units (two bytes each, low byte first), finished with MurmurHash3 `fmix32`. Not cryptographic. Four zero words become `[1, 0, 0, 0]` |
| Bounded numbers | Rejection sampling, so a shuffle has no modulo bias |
| Interface | `seedToState(seed)`, `nextUint32(state)`, `nextInt(state, n)` for n from 1 to 2^32, `shuffle(state, list)`. Each returns its result and the next state and never mutates its input |
| Steps used | `nextInt` takes one generator step plus one per rejected output, also for n = 1. `shuffle` is Fisher-Yates from the last index down and takes no step for a list of 0 or 1 items. Replays depend on these counts |
| Uses | Setup shuffles, starting player, the 8 of 16 Influences (R12.2), reshuffles (R8.7). Nothing else |
| Source of the seed | The server draws 16 random bytes per game. `LUNAR_SEED` fixes it for a reproducible local game. Tests always pass a literal |
| Bots | A bot's own random stream is derived from the seed and the seat and kept outside `GameState`. A bot's choice never changes the game's stream |
| Secrecy | The seed and `rng` never leave the server |

### Resolution

A card can ask several players for choices in the middle of its effect
(R8.3, R8.6, R10.6). The engine therefore keeps its own stack in the state
instead of using the call stack: it can stop at any decision, be saved, and
continue.

- A frame is one unit of work: a turn step, a Main Action box, an Agent, an
  "On playing this card" text, one action, a Shuttle deal, an Influence
  effect.
- The loop takes the top frame and performs one step (R8.5). A step changes
  the state, emits events, and may push frames. After every step the loop
  runs the victory check of R11.2, or the end-of-turn check of R11.4 after
  the Shuttle Credits. Then it continues until a frame needs a choice or
  the step budget of the turn is used up.
- An action is data: `cards.json` gives `op` codes, and
  `src/engine/actions/` has one handler per code (22 codes, section 9 of
  the rules).

| Rule | How the stack expresses it |
| --- | --- |
| Actions left to right, x2 one at a time (R7.2, R8.1) | A box frame holds its action list and a position |
| Resolve a built Module's text now or later (R8.3) | Now: push its frame. Later: append it to the `deferred` list of the text frame that holds the Build (below) |
| Several deferred texts (R8.10) | A text frame that finishes its actions pushes its `deferred` entries one at a time, first deferred first |
| Immediate effects interrupt (R8.4, R10.7) | Pushed on top of the stack. Several at once: a D13 decision orders them |
| Defence (R10.6, R10.10, R10.11) | Before the first step of an Agent action or of a Main Action that reaches another player the engine lists the affected players clockwise and asks each one who holds an Influence. The Agent frame keeps the set of players who defended; later actions skip them |
| Discard all (R7.17) | The frame stores the instance ids of the hand at its start and works that list down |
| Game ends at once (R11.2) | The check sets `result` and clears the stack |
| Kickstarter cards (section 12) | More handlers and Supply-effect flags. No new mechanism |

`src/engine/loop.ts` is the loop and `src/engine/decisions.ts` the
decisions. Neither knows a rule: every frame kind comes from a registry.

| Export | Contract |
| --- | --- |
| `Registry` | `handlers`, one per frame kind, and `afterStep`. `run` and `applyChoice` take it as their last argument; `src/engine/game.ts` binds the game's registry to give the two-argument [interface](#interface) |
| `FrameHandler` | `(state, frame, answer) => { state, events? }`: one step of the top frame. It returns a new state and never mutates |
| `push(state, kind, data)`, `pop(state)` | Add a frame on top with the next frame id; remove the top frame |
| `update(state, frame)` | Replace the frame of the same id, wherever it lies on the stack. Throws when no frame has that id |
| `ask(state, { seat, kind, options })` | Sets `pending` with the next decision id and the options in the order given. Throws on no option, a repeated option id, or a decision already pending |
| `run(state, registry)` | Returns `{ state, events }`. One pass: stop if `result` is set; end with `step_limit` if `turn.work` has reached the budget; stop if `pending` has several options; else step the top frame, add 1 to `turn.work`, call `afterStep` |
| Asking | A handler asks with `ask` and leaves its frame on top. Its next step gets `answer = { decision, option }` with `pending` cleared, whether the engine or a player chose. A step without a decision gets `answer = null` |
| `afterStep(state, frame)` | Gets the state with the step counted and the frame as it was before the step. Use `victoryAfterStep` from `victory.ts`; a result it sets stands, also on the step that uses up the budget |
| `checkChoice(state, choice)` | The answer a choice gives, or the error `applyChoice` returns |
| `TextFrame`, `isTextFrame` | A frame with `actions`, a `position` (the action to resolve next) and `deferred` (instance ids of the built Modules whose texts wait, first deferred first) |
| Engine bugs | `run` throws on an empty stack with no result, a frame kind with no handler, and a pending decision with no option |

`src/engine/victory.ts` implements conditions 1–3 for every seat and
condition 4 for the active player in the end-of-turn check. Its hook checks
after each step, before another frame or decision can resolve.

| Export / case | Contract |
| --- | --- |
| `victoryRules(state)` | `{ targets, goalsNeeded, influenceVictory }`: all that house rules change (R15). The targets default to `{ credits: 20, colonists: 10, achievements: 5 }`, or 30, 12 and 6 with the bigger base. Welfare in the Supply raises achievements to 6 and Longevity colonists to 12, never lowering a target. `goalsNeeded` is 1, or 2 with two goals. Recomputed for every victory check and view (R12.7) |
| `houseRulesOf(config)` | The house rules that are on, for the state, the view and the lobby's list of games. One that is off is left out, and without Influences there is no Influence victory to turn off |
| `INFLUENCES_TO_WIN` | 4: the Influences the active player must hold for condition 4 (R11.1). No card changes it |
| `countGoals(state, revealing)` | The one count of every check. Derives colonists and distinct achievements from each Base's visible cards and counts each met target once for every seat. A seat in `revealing` with 4 or more Influences also scores condition 4, unless the house rule turns it off. Outside a round of one more turn each, the game ends when the highest score reaches `goalsNeeded`; only then each such seat emits one public `influences_revealed` event with all its Influences in hand order |
| `checkVictory(state)` | Counts with no revealing seat: never counts condition 4 (R11.2, R11.6) |
| `checkEndOfTurn(state)` | Counts with `turn.seat`, after the whole `shuttle_step`, even without arrival, before `shuttle_deal` (R11.4) |
| Reveal | An event only: no card moves and the state gains no field. The hand stays in the owner's view alone. The event is emitted before `game_ended`, and never without it |
| `victoryAfterStep(state, frame)` | Calls `checkEndOfTurn` for `shuttle_step`, otherwise `checkVictory`; both return a loop `Step`. While `extraRound` is set and there is no result, it checks nothing before the `shuttle_step` of turn `lastTurn` (R15.7) |
| End of the round | That step counts with every seat revealing and always ends the game. If the highest score is below `goalsNeeded`, `winners` are the `previousWinners`, beside the new scores (R15.8, R15.9) |
| Nobody meets enough | Leaves the state as it is and emits nothing, also when the active player holds 4 Influences (R15.2) |
| A player meets enough | Sets `result = { reason: 'victory', winners, scores }`, clears `stack` and `pending`, emits one `game_ended` event; every seat tied for the highest score wins |
| Finished game | Checks preserve the result without emitting another event. `applyChoice` rejects with `stale_decision`, even if an old pending decision remains; the input state is unchanged |

Which frame owns a deferred text. A text frame is a frame that holds a list
of actions: a Main Action box, an Agent, an "On playing this card" text or
an Influence effect. The frame of one Build action is not a text frame and
never owns a `deferred` list. A Build defers to the nearest text frame
below it on the stack, found by the frame's id, so Builds nested inside it
and Influence effects that interrupt it do not move the entry. A text
deferred while an "On playing this card" text resolves belongs to that
text's frame and so waits only for its end (R8.10). Examples: E4, where
Shackleton's Draw comes before both deferred texts, and a Lang Huan
Concrete built from "Build, Draw, Discard", where a text deferred inside
its own text (Build, each player Loses 1 Credit) resolves when that text
ends, before the box's Draw. Inside Depot's text, which is only Build,
nothing can be deferred: no action remains, so the built Module's text
resolves at once (R8.3).

### Turn frames

`src/engine/turn.ts` holds the frames of a turn and
`src/engine/actions/index.ts` the action registry. `turnHandlers(actions)`
returns the frame handlers below for a set of action handlers;
`pushTurn(state)` puts the turn that `state.turn` names on the stack.

| Frame kind | One step |
| --- | --- |
| `turn` | Begins the next step of R4.2: sets `turn.step` and pushes `agent_step`, `main_action_step` or `shuttle_step`. The first of these steps also sets `turn.work` to 0 and emits `turn_started`. After the Shuttle step, one step ends the turn: `turn.number` grows by one, `turn.seat` moves clockwise, and a new `turn` frame takes the old one's place (R4.10), so the stack does not grow |
| `agent_step` | Asks D1 while the active seat has an Agent it can pay for; otherwise it leaves the stack. An answer that plays an Agent takes the two steps of the table below, and the frame stays under the `agent` frame, so it asks again when that Agent is done (R4.3). "Go on" leaves the stack |
| `agent` | An Agent in the play area (R4.4): a text frame with `seat`, `repeated` and `card`, the Agent's instance id. It steps as a `box` does, its `deferred` list included. With nothing left, one step moves the Agent from the play area to the Discard pile, emits `agent_discarded` and leaves the stack |
| `main_action_step` | Asks D2. The answer emits `box_chosen` and puts a `box` frame in its place |
| `box` | A text frame with `seat` and `repeated`. Pushes one `action` frame for the next repetition of the action at `position` (R7.2, R8.1). With no action left it takes the first entry off `deferred` and pushes that Module's `on_play` frame, one entry per step (R8.10); with none left it leaves the stack |
| `on_play` | The "On playing this card" text of a built Module (R9.5): a text frame with `seat`, `repeated` and `card`, the Module's instance id. It steps as a `box` does, its own `deferred` list included. `pushOnPlay` in `actions/build.ts` pushes it, for [Build](#build) and for a text frame that resolves a deferred text |
| `action` | `{ action, seat }`: one action, or one repetition of it. Steps the handler of `actionKey(action)` and throws `No handler for action <key>` when there is none; an action is never skipped |
| `shuttle_step` | Inspects the Supply once (R4.7). If no Module or Agent remains, computes every Base's payout from yellow and wild Orbs (R4.8), plus red with Artificial Intellect; Terran Embargo makes all gains zero. It applies the payouts in one step, emits one `shuttles_arrived` event with all gains, and replaces itself with `shuttle_deal`. Otherwise it leaves the stack. In either case, `afterStep` receives `shuttle_step` and runs the end-of-turn check instead of the ordinary victory check |
| `shuttle_deal` | Reached only if the end-of-turn check lets play continue. Appends up to 3 + N cards to the Supply, leaving existing Influences there (R4.9). Uses the saved RNG to reshuffle Discards when the Deck runs out; stops if both piles are empty (R8.7). Emits reshuffle events and one `supply_dealt` event for a nonempty deal, then leaves the stack |

The first decision of a turn with no Agent to play comes at `turn.work` 4:
two steps of `turn`, one of `agent_step` and the step that asks.

| Point | Decision |
| --- | --- |
| D1 | Kind `agent`, for the active seat. One option per Agent in hand that the seat can pay for (R6.4), in hand order, then `go_on`. `agentOptions(state, seat)` lists them without `go_on`. With no Agent to offer D1 is not asked: `agent_step` leaves the stack in that step, so no decision id is used |
| D1 option | `{ id: instance, label, card, price }`: the Agent's instance id and its Credit price, by `priceOf` on the Orbs of the Base as it is (R6.6). Label: "Play Kim the Mech Pilot, pay 2". Last: `{ id: "go_on", label: "Go on to the Main Action" }` |
| D2 | Kind `main_action`, for the active seat. One option per Main Action box of the visible Station side, then of each Module in build order, boxes in printed order (R4.5). Every box is offered, whether or not it can do anything (R4.6) |
| D2 option | `{ id: "<instance>:<box>", label, card, box }`: the card's instance id and the zero-based box. Two Modules of one name give equal labels and different ids |
| Label | `<card name>: <actions>`, with the name of the visible side: "Terran Outpost: Resell x2, Draw". `actionsLabel` in `src/engine/actions/label.ts` joins the action names of rules 7 and 9 with ", "; an action done n times ends in " xN". It names every code of the catalogue |
| Action handler | `(state, frame, answer) => Step`, as a frame handler: its `action` frame is on top, it may ask with `ask`, and it pops the frame when the action is done. `actionHandlers` is the game's registry, keyed by `actionKey` |
| Repetitions | `repetitions(action)` is `n` for Draft, Draw, Discard, Build and Resell, and 1 for every other code: there `n` is an amount taken in one step (R8.5) or a count that follows one choice of a player (R7.10, R7.16), and the handler reads it |
| Box position | The box moves `position` and `repeated` on before it pushes a repetition. While a repetition resolves, `position < actions.length` says that the box has actions or repetitions left (R8.3) |

Playing an Agent (R4.4) takes two steps of `agent_step` and the last step
of its `agent` frame (R8.5), so the victory check runs after each.

| Step | Change | Event |
| --- | --- | --- |
| The answer to D1 | Credits go down by the price. The `agent_step` frame keeps the Agent and the price in `paid` | `credits_changed`, unless the price is 0 |
| The next | The Agent moves from the hand to `play`, `paid` is cleared and an `agent` frame with the Agent's `on_play` actions goes on top | `agent_played`, with the price as `cost` |
| The last of `agent` | The Agent moves from `play` to the end of the Discard pile | `agent_discarded` |

Between the last two steps the Agent is in `play` only. A reshuffle takes
the Discard pile, so it leaves the Agent out (R8.8). A Build in an Agent's
text finds the `agent` frame as its holder (R8.3). A game that ends while
an Agent resolves leaves it in `play`.

### Moving cards

`actions/draft.ts`, `draw.ts`, `discard.ts` and `resell.ts` each resolve one
repetition. `zones.ts` moves one instance without mutating the input,
preserves the source order and appends to the destination. Deck index 0 is
the top; the last Discard entry is the newest card.

| Action | Decision and move | Event |
| --- | --- | --- |
| Draft | D4, kind `draft`, legal cards in Supply order; Quarantine excludes other Influences and R12.6 excludes unaffordable Influences. Pay, then move from Supply to the performing seat's hand | `credits_changed` if paid; `card_drafted` |
| Discard | D5, kind `discard`, that seat's hand order; hand to Discard | `card_discarded` |
| Draw | No decision; Deck index 0 to the performing seat's hand | `card_drawn` |
| Resell | D8, kind `resell`, Supply order restricted to Agents and Modules; Supply to Discard, +1 Credit in the same step | `card_resold`, including proceeds of 1 Credit |

D4, D5 and D8 options are `{ id: instance, card: instance, label }`, labelled
`<action> <card name>`. Copies have distinct ids even when their labels match.
An empty eligible zone skips the action with no decision or event. The loop
applies a single option automatically. Every completed handler pops its frame;
the enclosing text pushes each repetition separately, so the after-step hook
observes every card move.

Draw shuffles the Discard pile with the state's RNG only when the Deck is
empty, saves the advanced RNG, clears Discard and emits `deck_reshuffled`
before `card_drawn` in the same handler step. Cards in play stay outside the
shuffle. With both piles empty, Draw changes no zones and emits nothing.

An Influence is a card like any other for Draw, Draft and Discard (R10.1):
D5 offers it; D4 offers it unless Quarantine forbids it. D1 lists only
Agents, D6 only Modules and D8 only Agents and Modules, so none of them ever
offers one. [Supply restrictions](#supply-restrictions),
[Discard effects](#immediate-influence-effects) and
[Draft and Build triggers](#supply-draft-and-build-triggers) are below.

### Satellite and Artificial Intellect

| Effect | Resolution |
| --- | --- |
| Satellite (R7.18) | Count Supply Influences when its on-play action resolves. Push a box with that many Resells for the builder; zero does nothing. The count stays fixed through later Supply changes. Each Resell uses D8 and its own victory check; a Supply without Agents or Modules skips the remainder |
| Artificial Intellect (R9.6, Q21) | At Shuttle arrival, inspect all built Modules for `shuttle_red_orbs_pay`. If any has it, every Base receives Credits for its own red Orbs as well as yellow and wild. Multiple Intellects do not stack; a wild Orb pays once. Terran Embargo suppresses the entire payout. The passive has no stored flag or on-play change |

### Build

`actions/build.ts` resolves one Build (R7.7). Build is the only optional
action (R7.1): its decision always has a way out.

| Point | Decision |
| --- | --- |
| D6 | Kind `build`, for the performing seat. `skip` first, then one option per Module in hand, legal placement and turn that the seat can pay for (R6.4), ordered by hand position, then y, x and q. `buildOptions(state, seat)` lists them without `skip` |
| Not offered | A card that is not a Module, a Module with no legal placement (R7.7), a Module whose price is more than the seat's Credits. With nothing to offer the decision holds only `skip` and the loop applies it |
| `skip` | `{ id: "skip", label: "Do not Build" }`. It ends the action with no event |
| Option | `{ id: "<instance>:<x>,<y>,<q>", label, card, x, y, q, price, orbs }`: the instance id, the placement (R5.3), the Credit price and the Orbs the placement forms, as `legalPlacements` gives them |
| Label | `Build <name> at <x>,<y> <turn>, pay <price>`. The turn for q = 0 to 3 is "upright", "turned right", "upside down", "turned left": "Build Depot at 2,0 turned right, pay 1" |
| Price | `priceOf` on the card's cost and the Orbs of the Base before the Build, so the Module's own half-orbs do not count (R6.6). One Module has one price at every placement |

A chosen Build takes two steps (R8.5), so the victory check runs after each.
A Module with a text can add D7, which is asked in a step of its own: a
Build that ends the game asks nothing.

| Step | Change | Event |
| --- | --- | --- |
| The answer to D6 | Credits go down by the price. The `action` frame keeps the placement and the price in `paid` | `credits_changed`, unless the price is 0 |
| The next | The Module moves from the hand to the end of the Base's `modules`. What follows is in the table below | `module_built`, with the price as `cost` |
| D7, if asked | The frame asks; the answer takes the `action` frame off the stack | `text_deferred` for "later" |

After the placement (R8.3). The holder is the text frame that
[owns a deferred text](#resolution): the nearest one below the Build's
`action` frame.

| Module and holder | What the placement step does |
| --- | --- |
| No "On playing this card" text | The `action` frame leaves the stack |
| A text, and the holder has no action or repetition left (`position` is past its last action), or no text frame lies below | An `on_play` frame takes the `action` frame's place: the text resolves at once, with no D7 |
| A text, and the holder has actions or repetitions left | The `action` frame stays and keeps the Module's instance id in `built`. Its next step asks D7 |

| Point | Decision |
| --- | --- |
| D7 | Kind `defer`, for the performing seat. Two options, in this order: `now` and `later` |
| Option | `{ id, label, card }`: `card` is the Module's instance id. Labels: "Resolve the text of Depot now" and "Resolve the text of Depot after the current card" |
| `now` | An `on_play` frame takes the `action` frame's place, above the holder. No event |
| `later` | The instance id goes to the end of the holder's `deferred` list, written to the holder by its frame id, and the `action` frame leaves the stack. The holder resolves it after its last action (R8.10) |
| Depot | Its text is only Build. A Module built by that Build finds Depot's `on_play` frame with nothing left, so no D7 is asked, whatever the box below still holds |

Supply "when any player Builds" effects interrupt after placement and before
the on-play text or D7 decision (R10.8).

### Step budget

The rules allow a turn that never ends. A player whose hand is only Entropic
Cascade, with an empty Deck and Discard pile, Discards it, Draws it back
after the reshuffle and must Discard it again (R7.5, R8.7, R10.7): every
Discard is forced, so no decision ever stops the loop. A player with two
cards can keep the same cycle going by choice. Neither the turn limit nor a
bot's time limit can interrupt a synchronous loop.

| Point | Decision |
| --- | --- |
| Counter | `turn.work` counts every pass of the loop in the current turn: steps that change the state, actions that are skipped, and decisions the engine applies itself. It is 0 at the start of each turn and is part of the state |
| Limit | `STEP_BUDGET = 5000`, a constant in `src/engine`. One call of `applyChoice` therefore does at most 5000 loop steps, and the stack cannot grow past that many frames |
| When it is reached | The engine sets `result` to `{ reason: "step_limit", winners: [], scores }`, clears the stack and `pending`, and emits one public `game_ended` event. Every score is 0. In an ordinary turn that is also the count, for the victory check runs after each step. In a round of one more turn each players may meet goals by then; they are not counted and the earlier winners are not kept (R15.7). Nobody wins: this is a service limit like the turn limit (Q40, Q42), not a rule victory |
| A decision at the limit | The limit is checked before the loop stops for a decision. A decision asked by the step that uses up the budget is dropped, so no player is asked for a choice that cannot be applied |
| Replay | The counter is deterministic, so replaying `(config, seed, choices)` ends in the same `step_limit` result. The game log needs nothing extra |
| The number | A turn of real play uses a few hundred steps at most; the cycle above uses 5 per round. `properties.test.ts` prints the largest `turn.work` of its random games on every run and fails at 5000. `npm run soak` reports the same figure for longer runs |
| Server | A room treats `step_limit` like any other result. Because a call is bounded, one room cannot hold up the other rooms or the socket heartbeat |

### Decisions

`pending` is `{ id, seat, kind, options }`. The 14 decisions of section 13
of the rules map to `kind` values one to one.

- The engine lists every legal option. A client or bot never computes
  legality; it picks an option id. This is the single place where the
  placement rules (R5.10 to R5.13) and prices (section 6) are applied.
- An option is `{ id, label, …data }`: an English label ("Build Depot at
  2,0 turned right, pay 1"), and the data the interface needs (instance id,
  `(x, y, q)`, target seat, price, Orbs the placement forms).
- Options have a fixed, documented order, so option ids are stable for a
  given state. Option ids are unique within a decision. A decision id
  (`d1`, `d2`, …) is never used again, so a late or repeated choice is
  rejected as stale.
- A decision with exactly one option is applied by the engine at once and
  shows up only as events (section 13 of the rules). Applying an option is
  a loop step for the [step budget](#step-budget), whoever chose it. A player with no Influence is
  never asked D12 (R10.10).
- A Build decision can have a few hundred options (Modules times placements
  times turns). That is fine for a message of a few kilobytes; the Jev
  adapter narrows it (see [Non-human players](#non-human-players)).

## Hidden information

The server holds the only full state. `viewFor(state, seat)` builds what
one seat may see, and `eventFor(event, seat)` does the same for the log.
The server sends nothing else about a game. A bot gets the same view and
the same events as a human in its seat, so a bot cannot cheat and does not
know less either.

| Thing | Owner sees | Others see | Rule |
| --- | --- | --- | --- |
| Hand | Every card | The number of cards | R2.3 |
| Influences in a hand | Their own, as part of the hand | Nothing: no count, no marker. Revealed only by the end-of-turn win of the active player, as one public `influences_revealed` event; the view still shows only the hand size | R2.3, R11.4 |
| Deck | The number of cards | The same. Under Transparency also the top card | R2.3, R12.11 |
| Discard pile | Every card | The same. Under Transparency only the number | R2.3, R12.12 |
| Supply, Bases, Credits, play area | All | All | R2.3, R1.2 |
| Station's named side, never Flipped | Yes | No: the view carries `null` | R2.4 |
| Station's named side after its first Flip | Yes | Yes, for the rest of the game | R2.4 |
| Removed Stations, unused Influences | No | No | R3.3, R12.2 |
| The 8 Influences in the game | Names | Names | R12.2 |
| A Draw | The card | That a card was drawn. Under Transparency the card | R7.6, R12.11 |
| A Discard from hand | The card | The card. Under Transparency only that it happened, unless it is an Influence | R7.5, R12.13 |
| Look at a hand (Spybot.py, Blood Moon) | The looker gets one private event with the cards of that hand. It stays in the looker's event history; the view never shows another hand | That a look happened and whose hand | R7.15, R12.5 |
| Pending decision | Its options | Who decides and the kind of decision | |
| Seed, RNG state, instance-to-card table, Deck order | Nobody | Nobody | R2.5 |

How the view stays safe:

- A hidden card is not in the view at all. Opponents' hands and the Deck
  expose counts, not lists of ids. Under Transparency only the Deck's top
  card is also visible. An instance id appears only together with its card.
- Events are split by audience when they are emitted (`all`, or one seat
  plus a reduced form for the others). Whether a Discard is seen depends on
  Transparency at that moment (R12.13), so it cannot be decided later.
  Every event type declares its audiences and the fields each audience
  gets, in one table in `src/engine/events.ts`.
- A `ViewEvent` holds its type, the fields its audience may see and one
  English sentence for the log. An event is never filtered again: what a
  seat was allowed to see when it happened stays in that seat's history,
  even if the card is hidden later (a public Discard that a reshuffle
  hides, a hand that was looked at).
- The room keeps one event history per seat, built only with `eventFor`:
  the newest 200 events. A human gets it on join and resume; a decision
  maker gets it with every request (see
  [Non-human players](#non-human-players)).
- A view with `seat = null` is the public view. Only the creator of an
  all-bot game gets it (Q39).
- Option labels and data are sent only to the deciding seat.

### View contract

`src/engine/view.ts` builds a fresh JSON `PlayerView`; it neither changes
the state nor retains references to its nested data. Fields are selected
explicitly, so adding an internal state field does not expose it.

| Field | Content |
| --- | --- |
| `you` | The viewing seat, or `null` for the public audience |
| `players` | In seat order: `seat`, `credits`, `colonists`, distinct `achievements`, `handSize`, `base` |
| `base.station` | `instance`, `cardId` of the visible side, `side`, `revealed`, and `named`: the named catalogue id for its owner or after its first Flip, otherwise `null` |
| `base.modules`, `base.orbs` | Modules in build order as `{ instance, cardId, x, y, q }`; derived red, blue, yellow and wild Orb counts |
| `hand` | Only the viewer's cards as `{ instance, cardId }`; `[]` for the public audience |
| `supply`, `play` | Visible cards as `{ instance, cardId }`, retaining zone order |
| `discard`, `discardCount` | Every card in pile order normally; `[]` while Transparency is in Supply. The count is always public |
| `deck`, `deckTop` | Card count, plus `{ instance, cardId }` for index 0 only while Transparency is in Supply. `deckTop` is otherwise `null`, including an empty Deck |
| `turn`, `targets` | Turn `number`, `seat`, `step` and the current victory targets from `victoryRules(state)`. The internal step counter `work` is never sent |
| `goalsNeeded`, `influenceVictory` | There only with a house rule that changes them (R15): `goalsNeeded: 2` and `influenceVictory: false`. A reader takes 1 and true without them, and never works them out from `config` |
| `extraRound` | There only from the first continuation on: `turnsLeft`, the turns not over yet with the current one, 0 once there is a result again, and `previousWinners` (R15.5) |
| `config`, `influencesInGame`, `result` | Game options, the public names of the 8 Influences in the game (empty without the option) for every audience, and the result or `null` |
| `pending` | `null`, the full decision for its deciding seat, or only `{ seat, kind }` for everyone else |

Option ids and data retain the engine decision format. A card referenced
by an option also has its identity in a visible zone of that seat's
view. Hidden hands, removed Stations, the card table, RNG, stack and Deck
order are absent. An Influence in a zone is a card like any other: public
in the Supply, private in a hand, and subject to the Discard pile's visibility.
The view derives Transparency directly from the current Supply every time:
setup and Shuttle deals close the whole pile immediately, Drafting it opens
the whole pile again, and Draws and reshuffles expose the current top only.
View projection never reorders cards or stores visibility flags. Draw and
hand Discard audiences are frozen on their events at emission. Later Supply
changes affect the view, but never change those events or their histories.

`view.test.ts` checks non-interference and provenance on every decision
state of 100 real random games per property and per combination of Influences
and Kickstarter (four combinations), with 2–6 seats and up to 20 turns.
Each batch allows 60 seconds for the larger sample; every seat count is checked.
Every seat and the public audience are checked. Hidden places are
permuted with pending held fixed; never-Flipped named Station identities
are permuted separately. The visible-places allow-list is written in the
test independently of the projection.

`hidden.test.ts` checks every emitted event of 100 random games
per combination of Influences and Kickstarter (2–6 seats, up to the 300-turn game cap) against an
independent copy of the audience table. The test derives Transparency from
the emitting state's Supply, never from the event's audience override, and
requires both public Draws and hidden hand Discards in the both-options run. Registry wrappers check cards at the emitting step, before
later steps can hide them. Fixtures cover private looks, Discard history
after reshuffling, remembered Station sides, Influence hand privacy and
Spybot defence timing. The third seat sees only `pending.seat` and
`pending.kind` differ in the timing fixture; exposing the engine's
`turn.work` would leak another difference. The protocol rejects that field.

### Choose-one and Credit actions

| Action | Resolution |
| --- | --- |
| `choose_one` (R8.2, D3) | Ask the performing seat with kind `choose_one`; options use zero-based string ids and action labels in printed order. Each option also holds `card`, the instance of the card whose text holds the choice: the `card` of the nearest text frame below, or the `source` of a Main Action `box` frame, which `main_action_step` sets. With no such frame the option has no `card`. Keep options even if they do nothing. Replace the action frame with a `box` text frame for the selected action list only; resolve left to right with the normal repetition and deferred-text rules |
| `gain_credit_per_hand_card` (R7.11) | Count the performing seat's current hand, after preceding actions. Gain that many Credits in one step with `credits_changed`; an empty hand skips without an event |
| `each_player_loses_credits` (R7.12, R8.5) | Subtract `n` from every balance, clamped to zero, in one step. Emit one `credits_lost` event with a `losses` array in seat order, including unchanged balances |

The nested R8.10 test Builds Lang Huan Concrete from Fusion Reactor and
resolves it now. A Borehole Built in Lang Huan's text is deferred to that
text: all players lose 1 Credit, the Borehole Draws 2, then the Reactor
Draws and asks for its Discard.

### Discard all

`discardHand` in `actions/discard.ts` resolves `discard_hand` (R7.17). Its
`action` frame stays on the stack until the set is gone, so each Discard is
a step of its own (R8.5) and an effect that a Discard causes resolves above
the frame and returns to it.

| Step | Change | Event |
| --- | --- | --- |
| The first | The frame keeps the seat's hand as `set`, a list of instance ids. The Laika Memorial is in the Base by then and not in it | — |
| Each step without an answer | With no card of `set` in the hand the frame leaves the stack. Otherwise it asks D5, kind `discard`, over the cards of `set` still in the hand, in hand order; options as for Discard | — |
| Each answer | The chosen card moves from the hand to the Discard pile. The frame stays | `card_discarded` |

`set` never changes. A card that enters the hand later is not in it and is
never offered. A card of it that has left the hand is not waited for. The
loop applies the last card of the set without asking.

### Immediate Influence effects

`discardCard` in `actions/discard.ts` moves a hand card to the Discard pile,
emits `card_discarded`, and pushes an Influence's `on_discard` text above
the waiting frames. Every Discard handler and Influence defence use this path. The discarding seat resolves the text even on
another player's turn. Nested Discards interrupt again before the parent
text resumes (R10.7).

| Mechanism | Contract |
| --- | --- |
| `pushImmediate(state, effects)` in `influences/immediate.ts` | Each effect carries its source `card`, resolving `seat`, and `actions`. No effects do nothing; one pushes a text frame directly; several push an `immediate` ordering frame |
| D13, kind `order` | The active player selects the next whole text. Options follow the remaining effects' input order, with their zero-based index as id, public source card, resolving `actor` seat and printed `actions`. The selected text and any nested interrupts finish before another is selected. The last text resolves automatically |
| Entropic Cascade | Its catalogue text runs Draw 4, Discard 3, one repetition at a time. E3 is tested through building Laika Memorial: Discarding X, Y, P keeps Q, R, S; Discarding P, Q, R then X, Y keeps S |
| Terran Crackdown | `flip:all_to_terran_outpost` selects only named Stations and flips them together in one step. Existing Outposts keep their side and reveal state; no named Stations means no Flip event |
| Termination | The forced one-card Cascade cycle reaches `step_limit` with no winner and replays to the same state and events. A synthetic two-Cascade Discard all with a full Deck takes 40 steps, below one tenth of the 5000-step budget; the test prints its count |

### Supply restrictions

`src/engine/influences/supply.ts` exports `supplyEffects(state)`: the
Influences currently in the Supply that have Supply text, in Supply order,
each with its public `card` identity and catalogue `effect`. It reads no
other zone and stores no flags. A Shuttle deal activates an effect for the
very next step; removing its card ends it immediately (R10.3).

| Influence | Resolution |
| --- | --- |
| Quarantine (Q20) | D4 offers Quarantine, Modules and Agents; every other Influence is excluded. Recompute for each Draft repetition, so drafting Quarantine makes the others legal at once. No eligible card skips the Draft |
| Lunar Alliance (Q35) | The shared `steal_credits` handler pops the action before asking D9, with no transfer. This covers Agents, Stations, Modules and Influence actions. Later actions still run. Emit public `action_blocked` with the performing `seat`, `action: "steal_credits"` and the blocking `card`; its sentence explains that Lunar Alliance is in the Supply |
| Terran Embargo (Q21) | Shuttle arrival still emits `shuttles_arrived`, with every gain zero. Yellow, wild and Artificial Intellect red Orbs all pay nothing. The end-of-turn victory check and surviving game's deal still run. An Embargo in that deal cannot cancel the preceding payout |

The client displays a blocked-action log event without card motion.

### Supply Draft and Build triggers

Both handlers pass catalogue actions to `pushImmediate`. The performing
seat resolves each text; the active seat orders simultaneous texts with
D13. The movement or placement still gets its own victory check before
the triggered text runs.

| Trigger | Resolution |
| --- | --- |
| Influence Draft cost (R12.6) | Concatenate Welfare, Free Market and Longevity costs from the current Supply, including the card being Drafted. Apply the performing seat's current Base Orbs once to that combined cost. D4 Influence options carry `price` and a label ending in `pay <price>`; other Supply cards remain free. Recompute for each Draft repetition |
| Draft payment | A positive price reduces Credits and emits `credits_changed` in a separate step, retaining the chosen instance as `paid` on the action frame. Victory is checked before moving it. A zero price moves directly without a payment event. Removing Welfare or Longevity restores its normal target at the next check |
| Influence Draft (R10.9) | Snapshot matching Supply effects before moving the card. Move it into the drafter's hand, then queue each effect once, including the Drafted card's own effect. Module/Agent Drafts, Draws and setup deals do not trigger this text |
| Space Cowboy Capitalism | The drafter chooses an opponent and Steals 2 using the shared Steal handler. Lunar Alliance blocks this if still in the Supply; Drafting Alliance removes the prohibition before the Steal |
| Runaway Bureaucracy | The drafter Discards twice, with the newly Drafted Influence available to Discard. Any Discard text interrupts as usual |
| Laika's Paradise (R10.8) | Match the built Module's catalogue kind against the Supply effect: all four Domes and Laika Memorial qualify. After placement, the builder Drafts 1 and resolves any resulting triggers before the built Module's text or D7. Deferring the Module's text never defers this Draft |
| Satellite (R7.18) | The existing on-play handler counts the Supply Influences when it resolves and Resells that many times. Laika's Paradise does not trigger for a Satellite |

### Kickstarter Influence effects

These effects use the same Supply snapshot and D13 ordering as R10.9.
They resolve as Influence text, so no Agent defence is offered.

| Card | Resolution |
| --- | --- |
| Credit Reform (R12.10) | Each player Loses 3 Credits together, clamped at zero, using `each_player_loses_credits`. One `credits_lost` event records every resulting balance |
| Metamorphosis (R12.4) | Exchange the Stations immediately counterclockwise and clockwise from the drafter, preserving each Station's side and reveal history. Modules stay in place. With two seats the neighbours are the same player, so nothing changes |
| Blood Moon (R12.5) | The drafter chooses an opponent and emits the existing private `hand_seen` snapshot. `that_opponent_discards_all_agents` then offers only that opponent's Agents in D5, one Discard at a time in their chosen order; Modules and Influences stay in hand. An empty hand or a hand without Agents skips Discard |
| Moonstone Cops (R12.9) | A continuous Supply prohibition, not a Draft trigger; see Steal Module below |

Blood Moon's private event stays in the drafter's room event history and
is included in the next decision-maker request. Other seats and spectators
receive only who looked at whom; views never expose the opponent's hand.

### Influence defence

`influences/defence.ts` wraps action dispatch after the acting player's
choice and before its effect. It covers Steal Credits, Steal Module,
An opponent Resells, Target Discards, Look, Spybot's remembered-opponent
Discard, all Flip selections, each opponent Discards, and the acting player's
own Discards. Defence choices finish before the action applies to anyone.

| Mechanism | Contract |
| --- | --- |
| `affectedBy(action, choices, state)` | Lists the selected targets, Station owners or discarding seats. Empty-hand Discards, impossible Resells or Module thefts, and Supply-blocked Steals affect nobody. A Steal from zero Credits still affects its target |
| Source | Choice boxes inherit the enclosing Agent. A Module text or an immediate Influence text is its own source, even with an Agent waiting below it; its actions cannot be defended against. A Main Action box (R10.11) is the frame that names its card as `source`. It stands in for the Agent frame and keeps `defenders`, and the seat that chose it is never asked |
| D12, kind `defence` | Ask only an affected seat holding an Influence. Options are `decline` followed by Influence instance ids in hand order, each with its `card` and name. Every option carries the public `action` and its performing `actor` seat for decision makers, and against a Main Action its card's instance as `source`; no stack or hidden hand is exposed. The action frame saves the attacker's answer as JSON while waiting |
| Decline | Continue to the next affected seat clockwise from the active player. Each seat gets one chance for this action; a later action may ask again |
| Defend | Append the seat to the Agent frame's `defenders` and use `discardCard` for the named Influence. Its complete text resolves before the next defence decision. Exclude the defender from this action; the action still reaches other selected seats |
| Later actions | Keep every chosen target and Station set. A defender is neither asked again nor affected for the lifetime of this Agent; other players remain eligible. Resolved effects stand |
| Continuation | The action frame stores affected and asked seats and the saved choice as JSON. `defenceResolved` prevents another window while a multi-step handler resumes. Repeated Discards use `defenceContinuation`; nested Discard boxes use `defenceCovered` because their parent action already collected decisions |
| Several targets | Filter Flips to unprotected selected Stations without replacing targets. Each-opponent Discard retains `defenceExcluded` while visiting opponents; its individual Discards do not offer additional defence |
| Spybot.py | Save the chosen opponent even when the Look is cancelled. No `hand_seen` event is emitted for a defended Look; the following choice still offers Draw or that opponent Discards (Q34). A declined Look stands if the opponent defends against the later Discard (E2) |

### Steal Credits

`src/engine/actions/steal-credits.ts` handles `steal_credits` (R7.13).

| Topic | Behaviour |
| --- | --- |
| Target (D9) | Unless Lunar Alliance blocks the action, ask the performing seat with kind `target`. List every opponent in seat order, even with zero Credits; never list the thief. Option ids are decimal seat indices, with `target` and a public player label |
| Two seats | The loop selects the sole opponent without waiting for input |
| Transfer (R8.5) | Move `min(n, victim Credits)` from victim to thief in one step; pop the action frame. No intermediate balance is visible to the victory check |
| Event | For an unblocked action, one public `credits_stolen` with `thief`, `victim` and actual `amount`, including zero. Its text names both players and the amount |
| Victory (R11.2) | Check immediately after the transfer. A thief reaching 20 Credits wins before the next action; Imbrium's Build is then skipped |
| Printed order | Imbrium resolves Steal 3 Credits before Build. Panaman Broker's chosen Steal resolves through its existing choose-one text |

### Steal Module

`src/engine/actions/steal-module.ts` handles `steal_module` (R7.14). It is
the only way a Module leaves a Base (R9.3).

| Topic | Behaviour |
| --- | --- |
| What can be Stolen | Every Module whose `kind` is the action's `kind`, in every Base except the performing seat's (Q11). The kind decides, not the STEALABLE tag: a Satellite can be Stolen (Q10) |
| None | The action leaves the stack: no decision, no event, no change (R7.14). Its option of a "do one" text is still offered (R8.2) |
| Module (D11) | Ask the performing seat with kind `steal_module`. One option per Module, by seat and then in the order built. The option id is the Module's instance id; the option holds `card`, that id, and `target`, the seat of the Base. The label names the card, its cell and the player: "Steal Rover at 1,-1 from Player 2" |
| One Module | The loop takes the sole option without waiting for input |
| Transfer (R8.5) | One step removes the Module from `bases[target].modules`, appends it to the thief's hand and pops the action frame |
| The rest of the Base (R5.16) | No other Module moves or is removed, with or without a joint left. Its colonists, achievements, Main Action boxes and printed Orbs still count, because they are derived from `modules` |
| Orbs (R5.8) | Nothing is stored: `orbsOf` no longer finds the joints of the Module that left |
| A later Build (R5.12, Q32) | `legalPlacements` treats a cut-off Module as any card of the Base, so a Build may join it alone |
| Event | One public `module_stolen` with `thief`, `victim` and `card`. Its text names both players and the card |
| Victory (R11.2) | Checked after the step like any other. A Steal can only lower the victim's colonists and achievements |
| Moonstone Cops (R12.9) | While in the Supply, blocks every Steal Module action before any target or defence choice. Emit `action_blocked` with `action: "steal_module"` and a sentence naming the blocked action; move no Module. `affectedBy` returns no seats. Recompute from the Supply for every action |

### Flip

`src/engine/actions/flip.ts` holds `flipStations(state, seats)` and the
handlers of `own`, `each_player`, `any_one`, `any_two`, `any_number` and
`neighbours_of_target` and `all_to_terran_outpost`. Every base Station side
is playable; all cards with a Flip are in the full base Deck.

| Topic | Behaviour |
| --- | --- |
| Step | One step turns every Station of the action at once and leaves the stack (R8.5). Any choice precedes the Flip. The victory check follows it like any step (R11.2) |
| State | Only `bases[seat].station` changes: `side` toggles and `revealed` becomes true and stays true (R2.4). The card, its place and the Modules are untouched, so every joint stays |
| What the Base counts | Nothing is stored. Orbs, colonists, achievements and Main Action boxes are derived from the visible side each time (R5.7, R5.14, R5.15, R9.2) |
| `own` | The Station of the seat that performs the action |
| `each_player` | Every Station, the acting player's included (R2.2) |
| `any_one`, `any_two`, `any_number` (D10) | Ask the performing seat with kind `flip`. Options hold `seats` in seat order. Enumerate subsets by ascending bitmask (bit 0 is seat 0); the decimal mask is the stable option id. Keep only sets of one or two for those actions; `any_number` keeps all sets, including empty. Counts are N, N(N-1)/2, and 2^N |
| Labels | Name each selected Station by public seat label, e.g. "Flip Player 1's Station, Player 3's Station"; the empty set says "Flip no Stations". Never reveal a hidden named side. Six seats yield 64 distinct labels |
| Two-player `any_two` | The loop applies the sole option immediately without waiting for input |
| `neighbours_of_target` (D9) | Ask the performing seat with kind `target`. Options in seat order use the target seat's decimal id, with `target` and the affected `seats`. Label the target and Stations. Any player, including the actor, may be targeted. Turn the previous and next seats in the circle once each; deduplicate the two-player neighbour (Q14) |
| Printed order | Rebel Captain's second option skips an empty-hand Discard and still Flips two Stations (Q15). Beruang Engineers Built from a box resolves its Flip decision before its Build |
| Event | One `station_flipped` with one `{ seat, card }` per Station in seat order; `card.cardId` is the side now visible |
| No seat | `flipStations` with no seat changes nothing and emits no event |
| Kafka | After the Flip, push the visible side's `on_flip_to` text as a `box` with the Station as its source and its holder as the acting seat. It resolves before the interrupted text continues. The normal victory check still follows the Flip (R11.2) |

### Kickstarter Stations and Exchange

| Topic | Behaviour |
| --- | --- |
| D2 | Braun, Korolev and Tipu use existing action handlers and their catalogue boxes; Kafka has Draft and Build only |
| D14 | Kafka's holder gets kind `exchange_station`, with one option per other seat in seat order. Option id is the decimal seat, `target` is that seat, and labels use public player numbers. Two seats auto-resolve the sole option |
| Exchange | `exchangeStations` swaps the complete Station records in one step, including `side` and `revealed`. Each remains at `(0, 0, 0)` in its new Base; Modules stay where they are. All Station half-orbs match, so joints remain valid |
| Counts and victory | Orbs, colonists, achievements and boxes derive from the newly held visible side. The usual victory check follows the Exchange |
| Privacy | A never-Flipped named side is visible only to the new holder. A revealed card stays public. Exchange does not Flip or trigger Kafka again |
| Event | `stations_exchanged` publishes only the two seat numbers, never hidden named sides. Per-seat views show the resulting Stations |

### Discards by other players

`src/engine/actions/other-discards.ts` handles `target_discards` and
`each_opponent_discards` (R7.16). Both hand the Discards to the discarding
seat as a `box` text frame with the one action `discard` x n, so each card
is the Discard of "Moving cards": D5 asked of that seat, one step and one
`card_discarded` per card (R7.2, R8.5), and an empty hand skips what is
left. The active seat does not change.

| Topic | Behaviour |
| --- | --- |
| `target_discards` target (D9) | Ask the performing seat with kind `target`. List every seat in seat order, the performing seat included (R2.2), whatever its hand holds. Option ids are decimal seat indices, with `target` and the label "Player N Discards". Two seats are two options, so the loop never chooses |
| `target_discards` answer | The action frame is replaced by the target's text frame |
| `each_opponent_discards` order (R8.6) | The seats after the active seat, clockwise, without the performing seat. With 4 seats and seat 2 active: 3, 0, 1 |
| `each_opponent_discards` steps | The action frame stays and counts the opponents `served`. Each step pushes the text frame of the next one; with none left it leaves the stack. A hand is read only when its player's Discards begin |
| Events | Only `card_discarded`. Neither action has an event of its own |

### Look at a hand

`src/engine/actions/look-hand.ts` implements R7.15 and the linked Discard
of R7.16. Both action keys are supported, admitting Spybot.py to the Deck.

| Topic | Behaviour |
| --- | --- |
| Target (D9) | The acting seat chooses among all opponents in seat order, including empty hands. Options hold `target`, with decimal seat ids; the sole opponent is automatic |
| Look | Emit `hand_seen` with `looker`, `opponent`, and a snapshot of every `{ instance, cardId }` in that hand. Only the looker receives `cards`; other seats and the public audience receive only who looked at whom |
| Memory | Store `opponent` on the nearest source text: an Agent, or a named Module/Influence text. Nested choice boxes inherit that source. Blood Moon owns its target even with an Agent waiting below it; the target leaves the stack when its source finishes |
| Follow-up | Spybot.py offers Draw or That opponent Discards. The latter pushes a Discard text for the remembered seat; that seat chooses the card, or skips with an empty hand. The active seat stays unchanged |
| Views and bots | `viewFor` still exposes only an opponent's hand size. The room's existing per-seat event history gives the looker's maker the seen cards on its next request; other makers receive the reduced event |

### Event contract

`src/engine/events.ts` defines `GameEvent`, `ViewEvent`, `EVENT_AUDIENCE`
and `eventFor`. The table is exhaustive over the event union; adding a
type without a row fails type-checking. Its `public` list names shared
fields, `privateSeat` names the field holding the private recipient, and
`private` lists that recipient's extra fields. A null `public` list means
no event for other audiences; every event so far has a public form.
Draw and hand Discard rows also declare `defaultCardAudience` (`seat` and
`all`, respectively). Their events may override it with `cardAudience`,
frozen by the emitter from the current Supply. Under Transparency a Draw
uses `all`; a non-Influence hand Discard uses `seat`. Influences retain the
public Discard default. Neither audience field is sent to clients.

| Event type | Public fields | Extra fields for private seat |
| --- | --- | --- |
| `game_started` | `seats`, `startingSeat` | — |
| `turn_started` | `seat`, `turn` | — |
| `box_chosen` | `seat`, `card`, `box` | — |
| `card_drafted`, `text_deferred`, `agent_discarded` | `seat`, `card` | — |
| `card_drawn` | `seat`; also `card` under Transparency | `card`, for `seat` |
| `card_discarded` | `seat`; also `card` unless Transparency hides this non-Influence hand Discard | `card`, for `seat` |
| `hand_seen` | `looker`, `opponent` | `cards`, for `looker` |
| `card_resold` | `seat`, `card`, `credits` (proceeds) | — |
| `module_built` | `seat`, `card`, `x`, `y`, `q`, `cost` | — |
| `agent_played` | `seat`, `card`, `cost` (Credits paid) | — |
| `credits_changed` | `seat`, `delta`, `credits` (new balance) | — |
| `credits_lost` | `losses` (one `{seat, delta, credits}` per player, including zero losses) | — |
| `action_blocked` | `seat`, `action`, `card` (the blocking Lunar Alliance or Moonstone Cops in the Supply) | — |
| `credits_stolen` | `thief`, `victim`, `amount` (actual transfer, including zero) | — |
| `module_stolen` | `thief`, `victim`, `card` (the Module, which was public in the Base) | — |
| `station_flipped` | `flips` (one `{seat, card}` per Flipped Station, in seat order; the card is the side now visible) | — |
| `deck_reshuffled` | `count` | — |
| `shuttles_arrived` | `seat`, `turn`, `gains` (one `{seat, delta, credits}` per player, including zero gains) | — |
| `supply_dealt` | `cards` | — |
| `influences_revealed` | `seat`, `cards` (every Influence in that player's hand, in hand order; R11.4, R15.8) | — |
| `game_ended` | `reason`, `winners`, `scores` | — |
| `extra_round_started` | `turns`: one for each player (R15.5) | — |

Each output also has `type` and English `text`. Seats and box
indices are zero-based; the seats in log labels are one-based, and a box is named
by its actions, as its option is: "Player 2 chose Resell x2, Draw on Terran
Outpost." A card is
`{ instance, cardId }`: its instance id and the catalogue id of the face
visible at emission, never an unresolved instance id. Emitters must supply
that visible face; `eventFor` does not consult game state. It copies only
the declared fields, detaches nested values, then formats text from those
projected fields. A hidden Draw or Discard's public text cannot read the
private card: it says only that the player drew or discarded a card.
Resold cards and resolved Agents remain named in events even while the pile
hides them. When Transparency leaves, unseen Discards become visible in the
pile without acquiring identities in earlier event history. The six cases
in `transparency.test.ts` cover start, hand Discard, Influence Discard,
Resell, reshuffle and end.

Tests that guard it (all in the check). They compare what a seat is told
with what the rules allow it to know. They do not search messages for
forbidden card names: another copy of a hidden card can be in plain sight.

What seat A may know is fixed first: the public facts (sizes of hands and
piles, Supply, Bases, Credits, play area, whose decision it is and of what
kind), A's own hand and Station, what an event showed A when it happened,
and the accepted timing disclosure below. Everything else is hidden from A.

| Test | Checks |
| --- | --- |
| Non-interference of the view | For random reachable states: swap hidden cards between hidden places of the same size (other hands, the Deck below any public top card, removed Stations, never-Flipped named sides), leave `pending` as it is, and `viewFor(A)` is unchanged. Hand sizes and the pending decision's seat and kind are held fixed because they are public |
| View provenance | Every instance id in the serialised `viewFor(A)` belongs to a card visible to A in that state, by a list of visible places written in the test, not taken from `viewFor`: Supply, Bases, play area, A's hand, the Discard pile unless Transparency closes it, the top Deck card under Transparency, the options of A's own pending decision |
| Event audience | For every event of random games and every seat: `eventFor` returns only the fields the event table allows that audience, and a card in it was public at that moment or the seat is the event's private audience. The check is made when the event is emitted, never against a later state |
| Allowed observations | Positive cases that must pass: the looker's event holds the looked-at hand and no other seat's does; under Transparency every seat sees the top Deck card and each Draw; a publicly Discarded card stays in every seat's history after a reshuffle hides it; a named side stays public after its first Flip |
| Influence privacy | Two states that differ only in which cards fill an opponent's hand, one with more Influences, with no defence decision pending: `viewFor(A)` and the opponent's rendered counters are the same |
| Timing disclosure | Two states that differ only in whether an affected opponent holds an Influence: the views for A differ in the pending decision's seat and kind and in nothing else. This pins the accepted limit below |
| Protocol | A game played through the server with recorded sockets: every `game.update` to A equals `viewFor` and `eventFor` for A plus the server's seat fields, and no message holds the seed, the RNG state or the instance-to-card table |
| Transparency | The cases of R12.11 to R12.16: start, hand Discard, Influence Discard, Resell, reshuffle, end |

`src/server/privacy.test.ts` plays 30 seeded games through sessions, the
lobby and rooms with recorded memory connections: 2–6 seats, Influences
off/on, and human-only, mixed and all-bot tables. An independent replay of
accepted choices supplies `viewFor` and `eventFor` expectations for every
update, including the public audience of all-bot games. Raw messages are
checked for private state; captured stdout is checked for seeds, a runtime
credential sentinel and hand card identifiers. Planted leaks and a swapped
seat view prove that the checkers reject and identify the offending message
or log line. The whole-game matrix has a 20-second real-time budget.

Accepted limit: timing is not hidden. A pause before an Agent resolves tells
the table that the affected player holds an Influence and is thinking, and
the public "who decides, what kind" says the same. A table game leaks the
same. Hiding it would need fake prompts and delays; that is not built.

## Protocol

One WebSocket per browser tab at `<base>/ws`; the base path is `/` unless
`LUNAR_BASE_PATH` sets another. Messages are JSON objects with a
`type`. `src/protocol` defines every message as a zod schema; server and
client share the inferred types. The server validates every incoming
message, limits it to 16 KiB, and rejects an upgrade whose `Origin` is not
allowed (see [Visitor limits](#visitor-limits)).

The server is authoritative and the protocol is snapshot-based: after every
applied choice each seat receives its full view (a few kilobytes). The
client keeps no rules and cannot drift; reconnecting is the same message.

### Messages

| From client | Fields | Meaning |
| --- | --- | --- |
| `hello` | `protocol: 1`, `token?`, `name?` | First message. With a known `token` the session resumes. Otherwise a new session is made and `name` is required |
| `lobby.create` | `seats`, `bots`, `influences`, `kickstarter`, `botBrain?`, `twoGoals?`, `biggerBase?`, `noInfluenceVictory?` | Create a game and take seat 0 (unless `bots = seats`, Q39). Without `botBrain` the non-human players are `builtin`; a house rule that is left out is off |
| `lobby.join` | `game` | Take the next free human seat of an open game |
| `game.leave` | | Leave. In an open game the seat is freed; in a running game a bot takes it for good; after the result the session returns to the lobby |
| `game.decide` | `game`, `decision`, `option` | Answer the pending decision |
| `game.continue` | `game`, `turn` | After a victory: one more turn each (R15.5). `turn` is the number of the turn on which the game ended |

| From server | Fields | Meaning |
| --- | --- | --- |
| `welcome` | `protocol`, `token`, `name`, `jev` (on or off) | Session accepted. Followed by `lobby.state` or `game.update` |
| `lobby.state` | `games[]`: id, creator, seats, humans joined and wanted, bots, options | Sent to every session in the lobby when the list changes |
| `game.update` | `game`, `seq`, `view`, `events[]` | The seat's full view and the events since its last update. On join or resume `events` holds the seat's last 200 events |
| `error` | `code`, `message` | The message was refused. Nothing changed |
| `server.restart` | | The server is stopping and its games end with it. It is the last message of the socket, which then closes with code 1012 |

Error codes: `bad_message`, `unsupported_protocol`, `name_invalid`,
`name_taken`, `not_in_lobby`, `game_not_found`, `game_full`,
`not_your_decision`, `stale_decision`, `bad_option`.

`view` is the `PlayerView` of the engine plus what the server knows: for
each seat the name, `human` or `bot`, and `connected`. Its `result` names
the reason the game ended: `victory` or `step_limit` from the engine,
`turn_limit` or `engine_error` from the room; only `victory` has winners. `seq` grows with
every update; a client ignores an older one. A `game.decide` with an old
`decision` id gets `stale_decision`, so a double click cannot answer twice.
A `game.continue` counts only while a victory on its `turn` stands. The first
press goes on for everyone; every other one, a second player's or one that
comes after the next end, is ignored without an error. Someone who only
watches gets `not_your_decision`.

The house rules did not change the protocol version either. Their fields are
sent only in a game that has them (`goalsNeeded`, `influenceVictory` and the
settings in `config` and `options`), so a page from before them works as
always in every other game. Its limit: a page that old refuses a whole
message with a field it does not know. As long as a game with a house rule is
listed, its list of open games stands still, and it must be reloaded.

`server.restart` did not change the protocol version, which stays 1, because
a client built before it still ends in the right place. Such a client
discards the unknown message, as it discards every frame that does not parse.
It then treats the close as a drop: it shows the Reconnecting banner and
retries until the new server answers, which refuses the old token, and it
returns to the Name screen with the game-lost sentence.

One more turn each did not change the version either. `view.extraRound` is
sent only once a game went on after its end, so a page from before it plays
every other game. Such a page drops the updates of a game that goes on: it
keeps showing the result and must be reloaded.

`src/protocol/messages.ts` fixes what the tables leave open:

| Detail | Choice |
| --- | --- |
| Unknown fields | Refused. Every message and every level of `view` is a strict object, so a field of the full state (`rng`, `cards`) does not parse. Two places take any JSON: the data of a decision option beside `id` and `label`, and the fields of an event beside `type` and `text` |
| Seat fields | Each entry of `view.players` also holds `name`, `kind` (`human` or `bot`) and `connected` |
| A game in `lobby.state` | `id`, `creator` (a name), `seats`, `bots`, `humans` (the names of the humans who joined, in seat order), `humansWanted`, `options: { influences, kickstarter, botBrain }` with each house rule that is on (R15). Names are unique, so a client finds its own open game by its name |
| `token` | 32 lower-case hex digits, in `hello` and in `welcome` |
| `name` in `hello` | Any text. The lobby's name rule is `validName`; the server answers a bad name with `name_invalid`, not `bad_message`. A control character anywhere fails it, also a tab or a line break at an end |
| Events | Checked for `type` and `text` only. Their other fields are the engine's event contract; `eventFor` is their one source |
| `ClientMessage`, `ClientMessageInput` | The message as the server handles it (`botBrain` filled in) and as a client may send it (`botBrain` optional) |
| `parseClientMessage(raw)` | `{ ok: true, message }` or `{ ok: false, error }`, where `error` is the `error` message to send back. It checks the size first, as UTF-8 bytes, then JSON, then the schema. A `hello` whose `protocol` is another number gets `unsupported_protocol` whatever else it holds; every other refusal is `bad_message` |
| `GameView` | The type of `view`. Its schema is annotated with it, so a field added to the engine's `PlayerView` fails the Types step until the schema has it. An optional field does not: a test parses a view with every house rule |

### Lobby

| Step | Behaviour |
| --- | --- |
| Name | 1 to 20 characters after trimming, no control characters, unique among live sessions without regard to case. There is no login |
| Create | `seats` 2 to 6. `bots` 0 to `seats`. `influences` and `kickstarter` default off (R3.1). `botBrain` is `jev` or `builtin` and may be left out, which means `builtin`; `jev` is offered only when the server has the credential and is refused with `bad_message` without it. Both options are accepted alone or together, and so are the three house rules. `houseRulesOf` keeps only those that are on, and drops `noInfluenceVictory` without `influences`; the list, the game's config and its log get the same |
| Seats | The creator has seat 0, bots take the next seats at creation, humans who join take the remaining seats in join order (R3.2). The engine picks the starting player |
| Join | Any open game with a free human seat. A known game with no free seat gets `game_full` |
| Start | Automatic, at the moment the last human seat is taken. A game with no free human seat at creation starts at once. The lobby hands a seat snapshot to the room callback once and removes the game from lobby listings |
| Creator leaves an open game | The game is closed; the others return to the lobby. A later join of that ID gets `game_not_found` |
| Leave a running game | The seat becomes a connected non-human seat with the same name and a built-in maker, regardless of `botBrain`. The session returns to the lobby and cannot resume that seat. The room is dropped when its last human participant leaves (including the watching creator of an all-bot game) |
| End | The result stays on screen. A finished game is dropped when its last human leaves, or after 10 minutes |
| One more turn each | After a victory any seated player's `game.continue` starts the round (R15.5); a watcher's does not. The room clears the 10-minute timer and both results, and starts it anew at the next end, also when that is an error in the engine; no turns are left beside a final result. A seat whose player left or expired after the end becomes a non-human seat for good, as in a running game. A player who is only away keeps the seat with what is left of the 60 seconds. The round ends by itself, so the 300-turn limit does not stop it; the step budget of each turn still holds. The next result offers it again. The room keeps no more history for it than for any game |
| Limits | 20 games at a time, or `LUNAR_MAX_GAMES`. One visitor address creates at most 10 games in an hour, or `LUNAR_MAX_NEW_GAMES_PER_HOUR`. A game that passes 300 turns is ended with no winner (Q40). A turn that passes the engine's step budget ends the game with no winner (Q42) |

The game cap includes open, running, and finished rooms. A create request at
the cap gets an `error` with the code `bad_message` and the text "The server
is at its game limit."; it does not create a room. A create request over the
visitor's hourly cap gets the same kind of `error` with the text "You have
started too many games. Try again later." Joining a game is not counted. Finishing starts a 10-minute
timer. At expiry the room releases every remaining participant to the lobby
with `lobby.state`, then drops the room. Leaving first cancels that timer when
the last participant goes.

### Reconnect

| Event | Behaviour |
| --- | --- |
| Session | The token is 16 random bytes, made by the server, kept by the client in `sessionStorage`. Each tab is its own player, so several tabs on one machine can play each other. A reload keeps the seat; a closed tab does not |
| Socket drops | The session and the seat stay. The seat shows as disconnected to everyone. The game goes on |
| The disconnected seat owes a decision | The server waits 60 seconds from the disconnect. Then the built-in maker answers for that seat, this decision and later ones, until the player is back |
| Player returns | `hello` with the token, then `welcome` and `game.update` with the full view. The player decides again from the next pending decision |
| Same token on a second socket | The new socket wins. The old one is closed with code 4001 |
| Session with no socket, not seated in a running game | Dropped after 30 minutes |
| Server restarts | All games are lost. The server sends each socket `server.restart` and closes it with code 1012 (see [Shutdown](#health-and-shutdown)). The client shows a notice and a button back to the Name screen. Resuming games after a restart is not built |

The 30-minute clock starts at disconnect. Resuming cancels it. A running room
keeps its disconnected seated sessions; a watcher without a seat expires on
schedule. When the room ends, a seated session already absent for 30 minutes
expires immediately, before one more turn each can be asked for. Expiry removes an open-game seat or a room membership and
frees the name and token. The limits named in the Lobby and Reconnect contracts,
including protocol message size, history size, take-over delay, and ping interval,
are defined in `src/server/limits.ts`, beside the
[visitor limits](#visitor-limits); the server passes the message size to the
protocol parser.

The session keeps the disconnect timestamp, including time spent in
an open lobby game. Each absent human seat has a room timer for the remainder
of its 60-second grace period. At expiry the built-in maker answers an owed
decision immediately; later answers use the normal bot delay. Temporary takeover
keeps the seat human and disconnected. It never uses Jev.

Resuming cancels the grace timer and restores human control. A bot answer
already requested finishes its current decision; the returning player can
answer the next one. Attempts to answer that in-flight decision receive
`not_your_decision`. A later disconnect starts a fresh grace period. Ending or
dropping the room clears grace timers and aborts pending bot work; late answers
cannot change the room.

The server pings every socket every 15 seconds and drops one that does not
answer, so a dead connection is noticed.

`sessions` and `transport` fix how:

| Detail | Choice |
| --- | --- |
| Timer | One per connection, from `accept`, also before `hello`. It ends with the connection's close and does not keep the process alive |
| Each tick | A connection that has not answered the previous ping is dropped with `terminate`. Otherwise it is pinged. A socket that dies is dropped 15 to 30 seconds later |
| The drop | An ordinary close with code 1006: the session keeps its seat and has no socket, the room sends every seat `connected: false` for it |
| Resume | `hello` with the token on a new socket: `welcome`, then one `game.update` with the seat's view and its history, or `lobby.state` when the session is in no started game. A seat in an open game is kept too. The other seats get the same update with `connected: true` |
| A replaced socket | Closed with 4001. The seat never shows as not connected, and only the new socket's messages count |
| A malformed frame | `ws` closes that socket with 1002. The server treats it as a drop and runs on |
| `PING_INTERVAL_MS`, `pingIntervalMs` | The 15 seconds: defined in `limits.ts` and re-exported by `sessions.ts`. `SessionsOptions` and `ServerOptions` take another value for the test over a real socket |

`src/client/connection.ts` is the client side of these tables:

| Detail | Choice |
| --- | --- |
| Socket | One `WebSocket` to `ws` beside the page (`/ws` at the root, `/play/lunar-base/ws` under that base), opened by `useConnection` and closed on unmount. Status: `connecting`, `resuming`, `open`, `closed` |
| Token | Kept in `sessionStorage` under `lunar-base.token`, with `:<base>/` appended when the base path is not `/`, so two games on one origin keep separate tokens. On open, a stored token is sent as `hello` at once. If the server answers `name_invalid` the token is forgotten without an error and the Name screen shows |
| Server messages | Parsed with `serverMessageSchema`. A frame that is not JSON or does not parse is dropped: no state change, no notification |
| Stale update | A `game.update` of the current game with a lower `seq` is dropped. Another game starts again from its own `seq` |
| State | `session` (from `welcome`), `lobby` (from `lobby.state`, which clears `game`), `game` (from `game.update`, which clears `lobby`), `error` (the latest refusal; the next send or four-second timeout clears it) |
| After a drop | Keep the last screen visible and disable its controls beneath a Reconnecting banner. Retry after 250 ms, doubling the delay to a 5-second cap. On open, send `hello` with the stored token. The first resumed `game.update` replaces retained event history; later updates append new events. Keep the banner until `game.update` or `lobby.state` restores the view. If the token is unavailable when the new socket opens, clear the old session and game and return to Name with the game-lost sentence |
| Lost session | A stored token refused with `name_invalid`, or a welcome with a different token, clears the old game and returns to the Name screen with a game-lost sentence |
| Replaced tab | A close with code 4001 shows the other-tab banner and does not retry |
| Server restart | `server.restart`, or a close with code 1012 without it, forgets the token, keeps the last screen visible with its controls disabled and does not retry. A notice says "The server restarted. This game has ended. Start a new game from the lobby."; outside a game it leaves out the middle sentence. Its one button, **Start again**, has the focus and opens a new socket on the Name screen. Before a session exists nothing is lost, so both are an ordinary drop and the client retries |
| Notices | A server error appears for four seconds as one line fixed in the window (`serverNotice` in `Shell.tsx`), at its foot in the lobby, the waiting room and on the desktop table, so it is in view however far the page is scrolled; the Name screen says it under its field. `stale_decision` leaves the current options usable |

## Server

One Node process. `src/server/main.ts` builds everything from the
environment and listens.

| Module | Job |
| --- | --- |
| `transport` | Wraps a `ws` socket as `Connection` (`send`, `onMessage`, `close`). A second, in-memory `Connection` serves the tests |
| `sessions` | Token to session: name, connection, game and seat |
| `lobby` | Open games, create, join, leave, the lobby broadcast |
| `room` | One game: engine state, seat table, decision makers, one event history per seat. Applies choices one at a time from a queue, sends updates, asks a bot when a bot's seat must decide, runs the disconnect and turn limits, goes on after a victory when a player asks, and ends the game if the engine throws |
| `gamelog` | Appends a header, every choice and each time the game went on after its end to `<id>.jsonl` in the log directory, and deletes old logs. `npm run replay -- <file>` replays a log through the engine. The file holds the seed: it is a debugging aid for the person who runs the server, not for players |
| `static` | Serves `dist/client` with `sirv` below the base path. The bare base redirects to `<base>/` with 308. A path outside the base, or one that names no file, is 404 |
| `base-path` | Checks and normalises `LUNAR_BASE_PATH` |
| `limits` | The constants of the Lobby and Reconnect contracts. Reads and checks the five limit settings and the Jev budget setting, decides whether an `Origin` is allowed, names the visitor address of a request, and counts connections and new games per address |

The log directory is `LUNAR_LOG_DIR`, or `.data/games` under the working
directory (ignored by Git) when that is unset or blank. It is created when the
first game is logged. `main.ts` reads the directory, `LUNAR_LOG_DAYS` and
`LUNAR_BUILD` once and passes them to `http.startServer` as `logs`; the server
hands them to each `createGameLog` and to its sweep. `gamelog` never reads the
environment, so a server's logs and its sweep always use the same directory. A
log directory that is itself a symbolic link stops the start with an error.

The first JSONL line is `{config,seed,build,protocol,created}`: the build is
`LUNAR_BUILD` or `dev`, the protocol is `PROTOCOL_VERSION`, and `created` is
the UTC time in ISO 8601 form. A log written before these fields existed has
`{config,seed}` only and still replays. Each later line has exactly `seat`,
`decision`, `option` and `by` for an accepted choice, or only
`continue`, the number of the turn on which the game had ended, where the
players asked for one more turn each (R15.5). A log holds seat numbers
only: no player name, session token, address or account
([decision 0007](../decisions/0007-keep-game-logs-for-30-days.md)). Writes are
synchronous and a write failure logs `gamelog_write_error` without stopping
play. An `engine_error` line includes the log path. Replay reads a log in any
directory. It refuses a `continue` line where no victory on that turn stands,
and any line after the turn limit ended an ordinary game, as the room does.
It prints the turn number, choice count, result reason and winners;
`--at <n>` also prints the public view after the first `n` choices (`0` is the
opening view). Both counts are of the lines after the header, so a `continue`
line counts as a choice does.

A server that is given `logs.days`, as `main.ts` always does, sweeps its log
directory once it listens and then once a day, on a timer that does not keep
the process alive; the server's `close()` stops it. A server given no days
deletes nothing. A sweep deletes each log last written
more than `LUNAR_LOG_DAYS` days ago (default 30); a log exactly that old stays.
The value must be a whole number, 1 or more: anything else, a fraction
included, stops the start with an error. A sweep deletes only a regular file
directly in the log directory whose name is a UUID game ID and `.jsonl`. It
never deletes a symbolic link, a directory, another file, or the log of a game
whose room still exists in the same server: each server keeps its own set of
open games, shared by its logs and its sweep. The limit: the directory must be
one that only this server writes to. The check and the delete are two steps,
so a file that another process puts in a log's place between them is not
protected. A sweep never throws, even when the log callback does: it logs one
`gamelog_sweep_error` line with the count and the first error code, and the
next sweep tries again. A sweep that deleted something logs one
`gamelog_sweep deleted=<n>` line.

`http.startServer(options)` owns the HTTP listener, WebSocket upgrade and
session/lobby/room wiring. It returns the bound port (including the assigned
port when asked for 0), an async `close()` for tests and `shutdown()` (see
[Health and shutdown](#health-and-shutdown)). The static handler
answers 404 until a client build exists. An upgrade requires `<base>/ws` and an
allowed `Origin`; anything else gets 403. A client reset while the refusal is
sent leaves the server running.
Each room receives its own random 16-byte seed, unless
`LUNAR_SEED` supplies the same seed for every new room.

### Visitor limits

The server has no sign-in. These limits make it safe to reach from the
internet. They cap the games that are started, not the Jev requests those
games make: the [Jev budget](#jev-budget) bounds what Jev can cost
([decision 0010](../decisions/0010-turn-jev-on-in-the-public-deployment.md)).
`main.ts` reads the settings once with `limitSettings`, stops the start on a
bad value, prints one line with the counts, and passes them to
`http.startServer` as `limits`. `limits.ts` never reads the environment.

| Setting | Default | Rule |
| --- | --- | --- |
| `LUNAR_ALLOWED_ORIGINS` | unset | In both modes the `Origin` must be a bare origin: `http` or `https`, a host and an optional port. A missing one, or one with a path (a lone `/` included), a query, a fragment, credentials, a backslash, a space or a control character, is refused. Unset: its host and port must equal the request's `Host`, without regard to case; the `Host` may spell out the scheme's default port (`:443` for `https`, `:80` for `http`). Set: a comma-separated list, and the `Origin` must be one entry: same scheme, host and port, with scheme and host compared without regard to case. The `Host` then plays no part. An entry is `http` or `https`, a host and an optional port; a trailing `/` is accepted. A blank value, an empty entry, or an entry with a path, a query, a fragment or credentials stops the start. The error names the entry by its place, never by its text |
| `LUNAR_TRUST_PROXY` | `false` | `true` or `false`; anything else stops the start. `false`: the visitor address is the socket's, and no header is read. `true`: it is `CF-Connecting-IP` when that is one valid IP address, else the right-most entry of `X-Forwarded-For` when that is one, else the socket's. Set it only behind a proxy that writes these headers itself |
| `LUNAR_MAX_GAMES` | `20` | Games at a time. A whole number, 1 or more, like the two below |
| `LUNAR_MAX_CONNECTIONS_PER_ADDRESS` | `8` | Open sockets of one visitor address. An upgrade over the cap gets 429 before a WebSocket exists, so no session is made |
| `LUNAR_MAX_NEW_GAMES_PER_HOUR` | `10` | Games one visitor address creates in any 60 minutes. A create refused for another reason is not counted |

| Detail | Behaviour |
| --- | --- |
| Address | An IPv4 address counts as itself, also when it arrives as `::ffff:a.b.c.d`. An IPv6 address counts by its /64 prefix, so one network is one visitor |
| Connection place | Taken at the upgrade and held by the TCP socket. Its close gives the place back, whatever ended it: a close from either side, an error, a failed handshake, or the ping timeout |
| Resume | A resuming socket is a new socket: it needs a free place, and the socket it replaces keeps its place until it has closed. A visitor whose places are all held by dead sockets gets 429 until the ping timeout frees them, at most two ping intervals (30 s). The client keeps retrying, and the token then resumes the session |
| New games | One list of times per address. A time is forgotten 60 minutes after it was recorded: when that address next asks, and for every address every minute on a timer that does not keep the process alive and that `close()` and `shutdown()` stop. A refused request records nothing |
| Whose counters | Each `startServer` call has its own counters, clock (`now`, for tests) and salt. Two servers in one process share none |
| Refused upgrade | Every refusal answers with the status, `Content-Length: 0` and `Connection: close`, then destroys the socket: when the answer is flushed, on an error, or after 2 s. A client that never closes its side holds nothing open |
| No address | A socket with no recorded address cannot create a game: the request is refused and logged with `address=none` |
| Log | No address is logged. The first refusal of a tag and reason logs `limit refused=connections address=<tag>` or `limit refused=new_games address=<tag>`. Later ones are counted and logged at most once a minute per tag and reason as the same line with ` count=<n>`, the refusals since the line before. The tag is the first 16 hex characters of a SHA-256 over a random salt of this server and the counted address. The salt is never stored or logged. The server remembers at most 1000 such lines, forgets one after a quiet minute, and counts any further tags together as `address=other` |

### Health and shutdown

`GET <base>/healthz` (`/healthz` at the root, `/play/lunar-base/healthz` under
that base) answers `200` with the body `ok` and a line break, as
`text/plain; charset=utf-8` with `Cache-Control: no-store`. `HEAD` gets the
same without a body; any other method gets `405` with `Allow: GET, HEAD`. The
server answers it before the static handler, so it needs no client build. It
names no version and no count, and outside the base the path is 404. Once a
shutdown has begun it answers `503` with `shutting down`.

`startServer` returns `shutdown(options)` beside `close()`. `main.ts` calls it
on `SIGTERM` and on `SIGINT`:

| Step | What happens |
| --- | --- |
| Begin | One log line: `shutdown begin signal=<name> connections=<open sockets> games=<started games>`. From here the health path answers 503, a WebSocket upgrade is refused with 503 before its path, origin and connection cap are looked at (it takes no connection place, and its socket is closed like every refused upgrade), and every message a client still sends is dropped before the sessions see it: a `lobby.create` or `lobby.join` that arrives during the close handshake starts no game |
| Sockets | Every open socket, also one that has not said `hello`, gets `server.restart` and is closed with code 1012 and the reason `Server restarting` |
| Games | The log sweep and the limits timer stop. Every room stops: its grace timers, its result timer and its bot work end, and its log leaves the open set. Game logs are written synchronously, so nothing is flushed |
| Listener | When the last socket has closed the HTTP listener closes. It stays up until then, so that a probe can read the 503. The server counts the unfinished responses of each connection, so pipelined requests all get their whole response; the connection closes after the last one. A connection with none is closed at once, also one that never sent a request. No response carries `Connection: close`: Node drops the responses queued behind one that does |
| Deadline | 10 seconds after the begin (`SHUTDOWN_DEADLINE_MS`), every connection still open is destroyed and one line says so: `shutdown deadline hit ms=10000 sockets=<n>`. Nothing is destroyed by force before that. A connection place is held by its TCP socket, so each one is given back however the socket ends: by the close handshake or by the deadline |
| End | One log line, `shutdown end`. The promise resolves with `{ deadlineHit }`. A log callback or an injected scheduler that throws does not stop it; the default timer then keeps the deadline. A second call returns the same promise |

`main.ts` exits with code 0 when the promise resolves, also after the
deadline. A second signal during the shutdown exits at once with code 1.
`scripts/start.sh` ends with `exec node src/server/main.ts`, so a signal sent
to that script's process reaches the server. Under `npm start` it does not:
`npm` passes `SIGTERM` and `SIGINT` to its immediate child, and that child is
the shell that runs the script line, which does not pass them on to Node. `npm`
then exits and the server runs on. A container therefore starts Node directly
(`node src/server/main.ts`) or `bash scripts/start.sh`, never `npm start`. `close()` is for tests: it drops every socket without
a message.

`main.ts` trims `TYPESAFE_API_KEY` and builds one `jevMaker` when it is
non-empty, using `LUNAR_JEV_MODEL` or `jev-latest`. The adapter and its
breaker serve every game in the process. `http.startServer` receives that
maker; its presence controls both `welcome.jev` and the lobby's acceptance
of `botBrain: "jev"`. `main.ts` also reads `LUNAR_JEV_MAX_DECISIONS_PER_HOUR`
once with `jevBudgetSetting`, stops the start on a bad value and passes the
number on as `jevDecisionsPerHour`. `http.startServer` builds one budget from
it and wraps the Jev maker once (see [Jev budget](#jev-budget)). The startup
line says whether Jev is on and states the budget:
`Jev is on, at most 2000 decisions per hour`, `Jev is off` without a
credential, or `Jev is off because the budget is 0 decisions per hour`. It
never prints the credential. A second startup line names the log directory,
the days a log is kept and the build.

| Game brain | Maker for each non-human seat |
| --- | --- |
| Omitted or `builtin` | Its own seeded built-in maker, wrapped with itself as fallback; no Jev request |
| `jev` | `withFallback(withDecisionBudget(sharedJev, serverBudget), builtinMaker(seed, seat))`; neither a failure nor a used-up budget prevents built-in play |

An empty or whitespace-only credential means Jev is off. No credential is
passed to the lobby, room, client or game log; only the adapter holds it.

| Setting | Default | Meaning |
| --- | --- | --- |
| `PORT` | 4780 | HTTP and WebSocket port |
| `HOST` | 127.0.0.1 | Set to `0.0.0.0` to let other machines on the network join |
| `LUNAR_BASE_PATH` | `/` | The URL path the game is served under, for example `/play/lunar-base`. A trailing slash is dropped. The server stops at startup on any other form: a relative path, an empty segment, `.` or `..`, a query, or a character outside `A-Z a-z 0-9 . _ ~ -` |
| `TYPESAFE_API_KEY` | not set | Turns Jev on. Read from the environment only. Never written, logged or sent to a client |
| `LUNAR_JEV_MODEL` | `jev-latest` | Model name for Jev |
| `LUNAR_JEV_MAX_DECISIONS_PER_HOUR` | 2000 | Jev decisions the whole server makes in an hour, a whole number, 0 or more. 0: no Jev request is ever made. See [Jev budget](#jev-budget) |
| `LUNAR_SEED` | random | Fixed seed for every new game, for reproduction |
| `LUNAR_LOG_DIR` | `.data/games` | Directory of the game logs |
| `LUNAR_LOG_DAYS` | 30 | Whole days a game log is kept, 1 or more |
| `LUNAR_BUILD` | `dev` | Build version in the log header and the startup line; the client build reads it too |
| `LUNAR_BOT_DELAY_MS` | 700 | Smallest time a bot takes to answer, so people can follow. 0 in tests |
| `LUNAR_TAKEOVER_DELAY_MS` | 60000 | Grace period in milliseconds before the built-in player takes an absent seat's decisions. 1000 in browser tests |

`transport` and `sessions` fix what the table leaves open:

| Detail | Choice |
| --- | --- |
| `Connection` | Text in, text out: `send`, `onMessage`, `onClose(code)`, `close(code?, reason?)`. A binary frame closes the socket with 1003. `ping`, `onPong` and `terminate` serve the heartbeat (see [Reconnect](#reconnect)); the memory pair answers a ping at once unless its `answersPing` option says no |
| First message | Must be `hello`; anything else gets `bad_message` and the connection waits for a `hello`. A second `hello` on a bound connection gets `bad_message` |
| Unknown token | A new session: `name` is required, as with no token |
| Known token | `name` is ignored; the new connection replaces the old, which is closed with 4001 and does not disconnect the session |
| Names | Stored trimmed; compared lower-cased. A name stays taken while its session has no socket, until `drop` |

`room` takes the state and opening events from `startGame` (exported
by `src/engine/index.ts`) and the lobby's complete
seat snapshot. The server supplies the configured bot maker factory, a separate
built-in maker factory for takeover, `onLeave` and
`onEmpty`; it routes session messages, binds and disconnects to the room
while `room.has(session)` is true.

| Room detail | Contract |
| --- | --- |
| Choice queue | Synchronous FIFO, including replies received during a broadcast. Validate the game id, then the engine's decision id, seat and option; map `wrong_seat` to `not_your_decision` and `unknown_option` to `bad_option` |
| Updates | Initial seq is 1. Each broadcast increments it once for all recipients. Seat connection fields come from live sessions; bot seats are connected. A bind sends that seat its history and broadcasts the updated connection fields |
| Histories | Separate newest-200 histories for every seat and the public audience, populated only through `eventFor`. The first broadcast projects the required `RoomOptions.events` opening batch into histories before sending updates or requesting a bot decision (Q44). Normal updates contain the current choice's events; a resume contains history |
| Makers | One `withFallback` maker per bot, built by the server's factory (see [Non-human players](#non-human-players)). Each request copies the seat's view and event history. The answer and its label go back through the choice queue no earlier than the minimum delay (`LUNAR_BOT_DELAY_MS`, default 700 ms), except the first takeover answer at the end of the 60-second grace period. The delay runs beside the decision's budget, not after it: an answer at 8 s is applied at 8 s. The room still validates the option like a human's; a refused option or a wrapper that rejects is logged and leaves the same decision pending without a retry loop |
| Room endings | Check the 300-turn cap at creation and after each applied choice. Room-only endings overlay the view with no pending decision, no winners and zero scores. Engine exceptions produce a log line containing the game, seat and decision kind, never the thrown payload |
| Finished leave | Remove only that participant, call `lobby.release(session)` to clear lobby membership and send `lobby.state`, then `onEmpty` when the last human or watching creator leaves. Other participants retain the result. The lobby forgets its started-game entry after its final member is released |
| Running leave | Convert the departing human seat to a built-in bot, then release the session to the lobby. Keep playing for remaining participants; drop the room and stop its timers and bot work when the final participant leaves. A disconnect uses the grace period in [Reconnect](#reconnect); result expiry is in [Lobby](#lobby) |

The room logs one line per applied decision to stdout:
`game=<id> seat=<n> decision=<kind> by=<who>`. `who` is `human` or the
wrapper's label: `jev`, `builtin`, `builtin-after-jev-failure` or
`builtin-too-many-options`. A refused choice and a decision the engine
forces log no such line. The server never logs a view of another seat's hand
at the default level, and never a header or the credential.

## Non-human players

Any seat can be non-human. All of them work through one interface,
and the game never depends on Jev answering.

### Interface

```ts
interface DecisionMaker {
  decide(request: DecisionRequest, signal: AbortSignal): Promise<OptionId>;
}
type DecisionRequest = {
  view: PlayerView;
  decision: PendingDecision;
  seat: Seat;
  events: ViewEvent[];
};
```

- The request holds only that seat's view and that seat's events. A maker
  cannot see more than a human in the seat, and it sees as much: the hand
  that Spybot.py or Blood Moon showed the seat is in `events`.
- `events` is the seat's event history kept by the room (see
  [Hidden information](#hidden-information)), newest last, at most 200. It
  is built with `eventFor`, never from the full event log. Every maker gets
  the same request: built-in, random and Jev.
- The room validates the returned option id like a human's choice.
- `withFallback(primary, fallback, limits)` wraps two makers. It is the
  only thing the room talks to.

`src/bots/fallback.ts`:

| Wrapper detail | Contract |
| --- | --- |
| Result | `decideBy(request, signal)` resolves `{ option, by }`, where `by` is the label for the log. `decide` gives the option alone |
| Budget | `limits.budgetMs`, default `DECISION_BUDGET_MS` = 8000. The primary gets its own signal. It is aborted when the budget is used up or when the caller's signal aborts. The timer is cleared as soon as the primary settles |
| Fallback asked | When the primary rejects, throws, is aborted, or answers an id that is not offered. An answer that comes after the abort is ignored. The fallback gets the caller's signal. The wrapper does not check the fallback's answer; the room does |
| Labels | `jev`: the primary named an offered option. `builtin-after-jev-failure`: the fallback after any failure of the primary. A primary that makes no attempt rejects with `Declined`: `Declined("too-many-options")` gives `builtin-too-many-options`, `Declined("off")` (breaker open, Jev off after a 401, or the [Jev budget](#jev-budget) used up) gives `builtin` |
| One maker | `withFallback(maker, maker)` has no primary: the maker is asked once, without a budget, and the label is `builtin`. The server gives a non-human seat of a `builtin` game, and a seat a bot took over, `withFallback(builtin, builtin)` |

### Jev budget

The visitor limits cap games, and one game can ask Jev for hundreds of
decisions. Without a budget the ceiling is about 100,000 Jev decisions an
hour. With it, at the default, the whole server makes at most 2,000 Jev
decisions an hour, however many games and visitors there are.

`src/bots/budget.ts`. `http.startServer` creates one budget for the server
and wraps the shared Jev maker in it; `src/bots` knows nothing of the server.

| Budget detail | Contract |
| --- | --- |
| Setting | `LUNAR_JEV_MAX_DECISIONS_PER_HOUR`, default 2000. `ServerOptions.jevDecisionsPerHour` for a server started in a test |
| Scope | One `createDecisionBudget` per server, shared by every Jev seat of every game. A game with the built-in brain, and a seat a bot took over, never touch it |
| One decision | A decision that `withDecisionBudget` passes to the Jev maker counts once, whatever its retries and whether Jev answers, fails or runs out of time. A decision the Jev maker declines (`Declined`: too many options, breaker open, off after a 401) made no request and is taken back. A decision the engine forces reaches no maker and is not counted |
| Refund | `take()` returns the refund of that one decision. It takes from the minute the decision was counted in, never from another decision's minute, and once only: a second call, and a call after the minute left the window, change nothing |
| Window | The last 60 minutes, counted per clock minute: at most 61 numbers are remembered. A decision stays counted for 60 to 61 minutes, so no 60 minutes hold more than the limit. The clock is `ServerOptions.now`, in production `Date.now`, a wall clock. The budget keeps the latest time it has read: an earlier reading, from a clock that was set back, counts as no time passed, so no decision is freed early and no more than 61 minutes are remembered. A clock set forward frees decisions early by that much |
| Over the budget | The wrapper rejects with `Declined("off")` before the Jev maker is asked. `withFallback` asks the built-in maker and labels the decision `builtin`. Jev is not contacted, the breaker hears nothing, and no failure is logged. When the window has room again, later decisions of the same game go to Jev |
| Budget 0 | No Jev request is ever made. `main.ts` builds no Jev maker, also with a credential: `welcome.jev` is off and the lobby refuses `botBrain: "jev"`, as without a credential. A server started with a maker and `jevDecisionsPerHour: 0` refuses every decision |
| Log | `jev budget exhausted limit=<n> window=60m` at the first refused decision, and `jev budget resumed limit=<n> window=60m` at the next decision that is let through. One pair per exhaustion, never a line per refused decision. Nothing with a budget of 0 |
| Players | Nothing changes in the protocol or the client. A seat over the budget plays as a seat does whose Jev request failed: the built-in maker's choice is applied, and no message says which maker chose |

### Built-in maker

Always present. It makes the game playable with no credential and catches
every Jev failure.

| Property | Requirement |
| --- | --- |
| Pure | A synchronous function of the request (view, decision, events) and its own seeded random stream. No network, no clock |
| Total | Always returns one of the offered options. Never throws |
| Fast | Under 5 ms per decision |
| Sensible | Scores each option from the view and the option data: colonists and different achievements gained, Credits gained or kept, price, Orbs formed that hand cards need, cards gained, harm to the leading opponent. Takes the best; its random stream breaks ties |
| Measured | In the check: over 100 seeded two-player games it beats a maker that picks at random in at least 65 |

The remaining base-game decisions use these deterministic heuristics:

| Decision | Score |
| --- | --- |
| D3 choose-one | Evaluate the source card's printed action branch, including Flip, Steal Credits and Steal Module; labels are not parsed |
| D5 Discard, D8 Resell | Remove the card with the lowest discounted Draft value: preserve useful Modules affordable with current Credits and Orbs |
| D9 target | For harmful effects, spare self and prefer the opponent nearest a public victory threshold (Credits, colonists or distinct achievements). An opponent Resells grants Credits: its options carry `op: "opponent_resells"`, and the maker prefers the opponent furthest from those thresholds. Labels are not parsed |
| D10 Flip, D9 neighbour Flip | Sum the affected Stations' changes in colonists, distinct achievements and Orbs; reward own gains and opponents' losses, weighted by their progress. Never guess a hidden named face |
| D14 Kafka Exchange | Compare both Bases using only the showing Station faces: 12 per colonist, 18 per distinct achievement, 5 per printed Orb; weight harm to the opponent by public victory progress. Reaching a colonist or achievement target scores 1,000,000. Exchange preserves sides; hidden named faces are never guessed |
| D11 Steal Module | Value the card entering the hand plus the owner's lost Base value; weight harm toward the leading opponent |
| Spybot.py | Use the newest own `hand_seen` event since the current Agent was played. Value the cheapest forced discard in that hand. One Influence favours Discard; an empty hand favours Draw. Ignore other seats' looks and event prose |

`src/bots/builtin/strength.test.ts` runs in the normal check. Its 100 game
seeds are `builtin-strength:0` through `builtin-strength:99`, with the
built-in maker in seat 0, random maker in seat 1, and the starting seat
alternating. Both receive only their projected view and last 200 projected
events. Games stop at victory or the shared 300-turn cap. The test requires
at least 65 wins, no step-budget endings, and less than 20 seconds. It prints
wins, losses, games without a winner, mean turns and elapsed time.

The same 100 seeds, alternating starting seats and thresholds also run with
Influences enabled, and with both Influences and Kickstarter enabled.
All three variants must win at least 65 games and have
no step-budget endings. The Influence scorer uses only projected information:

| Decision | Influence heuristic |
| --- | --- |
| D12 defence | Defend against a theft reaching the thief's Credit target, a stolen Module, or at least 3 lost Credits. Value harmful Flips from the visible state and forced Discards by the lost cards, collection value and immediate effects. Preserve three Influences when Drafting a visible fourth would retain the collection, unless declining forces Influence losses; compare the Discard costs in that case. Keep four even on another seat's turn when declining preserves the pending win; an immediate lost win takes priority |
| D4 Draft | Deduct 3 per Credit of the offered extra price before evaluating triggers, including a Cowboy theft toward victory. Main Action estimates combine all extra Orb costs before applying own Orbs and exclude unaffordable or Quarantine-blocked Influences. Value collection progress, especially the fourth Influence. Include all matching pre-Draft Supply triggers, including the drafted card's own text. Evaluate Steals after removing the drafted card, so Drafting Alliance unblocks Cowboy |
| D5 Discard | Subtract lost card/collection value and add the discarded Influence's immediate effect. Losing one of exactly four as the active seat incurs a winning-hand penalty, so another legal card is discarded first |
| D13 order | Score the offered printed actions for their resolving seat. Prefer own benefits and opponents' losses; a credit-winning effect takes precedence over subsequent text. Opponents' cards remain unknown |
| Approximation | Collection values for 0–4 held Influences are 0, 6, 15, 36, 250 (house rules change them, below). Unknown drawn cards have generic value 3. Discard effects recurse at most twice; no hidden card identities or exact future sequence is predicted. This is a shallow heuristic, not an engine simulation |

House rules (R15) reach the maker only as the view's `targets`, `goalsNeeded`
and `influenceVictory`. `src/bots/builtin/goals.ts` turns them into scores;
in a game without house rules every score is what the tables here say.

| With | The maker |
| --- | --- |
| Two goals | Scores 1,000,000 only for a change after which two public conditions are met at once, with the Credits paid, gained and stolen before it. Held Influences never make a win, because they are counted later: a first condition met or lost is worth 60, or 250 while four of them wait for the end of its turn and the card built makes it Discard nothing. Colonists and achievements beyond a target count nothing, and a Credit beyond it 1, so it goes for a second goal. An opponent's threat is the mean of its two nearest goals. The fourth Influence is worth 100 in all, or 250 as before when another goal is still met after the Draft is paid |
| No Influence victory | Collection values are 0, 6, 9, 9, 9. It neither saves four for the end of the turn nor keeps three for a fourth |
| A round of one more turn each (R15.5) | Nothing scores 1,000,000, for no choice ends the game: each condition met or lost is worth 60, whatever number the game needs, and four Influences 100 in all, on any turn. A Draft that makes everyone Lose Credits counts the Credit goal it costs, here and with two goals. Beyond a target it scores as with two goals |

`src/bots/builtin/strength.test.ts` also plays four seeded games with the
built-in maker in both seats: one base game and three with Influences and
Kickstarter. Each must end in victory within the 300-turn cap.

A second maker, `randomMaker`, picks uniformly. Tests and property runs use
it. `src/bots/maker.ts` exports the interface, request, `OptionId` (a string)
and `randomMaker(seed, seat)`.

| Random maker detail | Contract |
| --- | --- |
| Stream seed | `seedToState(JSON.stringify(["randomMaker", seed, seat]))`; unambiguous seed/seat encoding, separate from the game stream |
| Selection | `nextInt` rejection sampling over the ordered options; advance the closure's RNG on every call, including a single option |
| Totality | For a valid request with at least one option, immediately resolve an offered id, even if the signal is aborted. An empty option list is an engine bug, not a decision |
| Isolation | Never mutate the request, event history or game state; each maker owns its stream |
| Types and imports | Node types supply `AbortSignal`, without the DOM library. Bots import engine types and the public pure catalogue, price and placement helpers from `index.ts`, plus RNG functions from `rng.ts`; no other engine internals |

The built-in maker exposes `builtinMaker(seed, seat)` and `score(request, option)` in
`src/bots/builtin/index.ts`. Scoring runs synchronously; `decide` immediately
resolves its answer to match `DecisionMaker`. Valid requests have at least one
option, as for the random maker. An aborted signal does not prevent a choice.

| Core scoring | Behaviour |
| --- | --- |
| D6 Build | A Build reaching the view's colonist or achievement target scores 1,000,000. Otherwise: 4 for building, 12 per colonist, 18 per new distinct achievement, quadratic progress toward both targets, minus 3 per Credit spent. Each formed Orb adds 1; each Credit it or a printed Orb saves on another held card adds 5. Skip scores 0 |
| D2 Main Action | Evaluate the printed box of the visible Station or Module. A Steal of Credits is worth nothing while Lunar Alliance forbids it. Build uses the best affordable legal placement from the current hand and Base, sharing placement results within this request. Draw values available Deck and recyclable discard cards (using the public count even when hidden) at 3 each, replacing the first card's value with its visible Module/Agent or Influence collection value when `deckTop` is public; Draft values visible Supply cards; a Module or an Agent the Draft can take counts for at least 1, so a box that takes a card from the Supply beats a box that does nothing, and an Influence keeps its computed value, which can be below 0; Resell values Credits at 3 each, limited by eligible Supply cards; discards lose card value |
| D4 Draft | Discount the Module's future Build value and penalize costs beyond current Credits. A drafted card never scores as an immediate victory. Agents get a modest value minus price |
| D1 Agent | Value its printed actions minus its offered price; prospective Builds use the Credits remaining after payment. Going on scores 0 |
| D7 Now or later | Resolve positive immediate text now; defer negative text such as discarding the hand. Later scores 0 |
| Ties | Private stream seeded with `seedToState(JSON.stringify(["builtinMaker", seed, seat]))`; `nextInt` selects among best options in offered order, advancing on every call |

These are shallow heuristics: they do not predict hidden draws, replay actions,
use hidden Station faces, or credit repeated Builds of the same held Module.
Unscored action effects contribute zero. The remaining decision heuristics and
the seeded win-rate measurement are specified above.

### Jev adapter

The prompt includes the Kickstarter rules digest and D14 Kafka instructions.
Its piles carry `deckTop` and `discardCount` from the projected view, alongside
the visible cards. A snapshot covers the Kickstarter prompt; no hidden pile
identities are reconstructed.

Jev is a System One model: it does not write text, it answers typed
questions about a `state`. A game decision is a Choice question, pick one
of N, which is exactly what the engine offers.

| Point | Decision |
| --- | --- |
| Endpoint | `POST https://api.typesafe.ai/v1/systemone` through `TypeSafeClient.systemOne` |
| Credential | `TYPESAFE_API_KEY` from the environment, passed to the SDK in memory |
| Model | `jev-latest`. The model id in each response is logged |
| Request | One request per decision. `state`: a short rules digest, the seat's view as named JSON fields (you, opponents, Supply, piles), the last 10 of `request.events`, any hand the seat was shown this turn even if that event is older, and the decision in words. `questions.pick`: a Choice whose `criteria` map option id to option label |
| Answer | `answers.pick.choice`. It must be one of the option ids sent, else the built-in maker decides |
| Many options | A Choice takes at most 255 options; that is the hard limit. 60 is the target for a Build decision only: the adapter keeps the skip option and the best placements per Module by the built-in maker's score until 60 are left. Every other kind is sent whole: Flip any number has 64 options with six players, and a hand has no size limit. The rule is deterministic and keeps the engine's option ids. If more than 255 options remain, no request is made and the built-in maker decides (`builtin-too-many-options` in the log) |
| Size | Limit of the model: 32k tokens for `state` plus the question. The adapter aims for under 6k and drops old events first |
| Forced decisions | Never sent. The engine applies them |
| Cost | Input tokens only, $0.042 per million: about $0.0003 per decision at 6k tokens |
| Prompt code | `src/bots/jev/prompt.ts` is a pure function from request to `{ state, questions }`, covered by snapshot tests |

### Prompt construction

`buildPrompt(request)` returns `{ state, questions }` or the literal `"too many"`.
The transport adds `model`; this function performs no I/O. The request shape and
the 255-option Choice limit follow the
[TypeSafe API reference](https://docs.typesafe.ai/api).

| Detail | Behaviour |
| --- | --- |
| Build narrowing | `narrow(request)` reserves skip and the best placement for each physical Module instance. It fills remaining slots to 60 by descending built-in score. Ties use offered order; the result also preserves offered order and IDs. More than 59 Modules may exceed the target to retain every Module; over 255 retained options returns `"too many"` (Q45) |
| Other decisions | Keep all options through 255. Above that, return `"too many"` before constructing state or questions |
| View | Named fields `you`, `opponents`, `Supply`, `piles`, `turn`, `targets`, `config` and `influencesInGame`. Never include the view's pending options a second time or accept authoritative state |
| Events | Last ten filtered events, newest last. `seenHands` separately keeps every own private `hand_seen` since the last `turn_started`. If that boundary has fallen outside the room's event window, all retained events belong to the current turn. Past-turn reveals may remain in the recent ten, but are not pinned |
| Size | Estimate tokens as serialized JSON characters divided by four; remove oldest recent events while over 24,000 characters. Required visible state, Choice criteria and current-turn reveals remain intact even if they exceed the target (Q46). This is not an exact tokenizer or the model's hard context check |
| Offline coverage | Five full prompt snapshots (Build, Draft, target, an engine-produced defence-free Spybot.py and D12 defence), narrowing/limit cases, event trimming and private-information checks |

The rules digest states the goal of the game at hand, with its house rules
(R15), and in a round of one more turn each the turns left, the count at its
end and who keeps the victory if nobody qualifies. It includes the four-Influence end-of-own-turn win where that counts, defence
against current and later Agent actions and another player's Main Action, Discard text, Supply Draft triggers,
Quarantine and Alliance, and simultaneous-effect ordering. D12 includes the
public threatened action and actor; D13 includes each effect's actor and actions.

### Limits and failures

| Limit | Value |
| --- | --- |
| Time for one Jev attempt | 4 s (`timeout`) |
| Retries | 1 (`retry.maxRetries`), only if the budget allows |
| Budget for one decision | 8 s, enforced with the `AbortSignal` |
| Breaker | After 3 failed decisions in a row Jev is off for 60 s for the whole process, then one decision tries again |
| Smallest bot answer time | `LUNAR_BOT_DELAY_MS` |

| Situation | Behaviour |
| --- | --- |
| No credential | The adapter is not built. Every bot uses the built-in maker. The lobby says that Jev is off |
| Timeout, connection error, 429, 529, 5xx | The SDK retries once inside the budget. Then the built-in maker decides. Counts for the breaker |
| 401 | Jev is off until the server restarts. One log line, without the key |
| 422 or an answer that names no offered option | The built-in maker decides. The log names the decision kind. Counts for the breaker |
| Budget used up | The request is aborted. The built-in maker decides. Counts for the breaker (Q47) |
| More than 255 options after narrowing | No request. The built-in maker decides. Does not count for the breaker |
| Any failure | The game continues within the budget. The log records which maker decided: `jev`, `builtin`, `builtin-after-jev-failure` or `builtin-too-many-options` |

Tests never reach Jev. The adapter takes its `fetch` from the
caller; tests pass a stub with recorded responses. See [Tests](#tests) for
the network guard.

### Adapter and breaker

`jevMaker(options)` in `src/bots/jev/adapter.ts` is the primary of
`withFallback`. `createBreaker(now)` in `src/bots/jev/breaker.ts` holds the
on and off state. The client options and error classes are those of
`@typesafe-ai/sdk` 0.7.0. Its zstd request compression is turned off:
the request body is plain JSON.

| Detail | Behaviour |
| --- | --- |
| Options | `apiKey`, `fetch`, `model` (default `jev-latest`), `log` (default `console.log`), `breaker` (default: a new one). The `apiKey` is trimmed. An empty one throws: no adapter is built |
| Whole process | The breaker belongs to the maker. The server builds one maker for the process. Makers given the same `breaker` go off together |
| SDK client | `baseURL`, `defaultModel` and `logLevel: "off"` are always passed, so `TYPESAFE_BASE_URL`, `TYPESAFE_DEFAULT_MODEL` and `TYPESAFE_LOG_LEVEL` change nothing. The SDK's own log prints headers at `debug`; it stays off |
| Attempts | `timeout` 4000 and `retry.maxRetries` 1, with the decision's signal. The SDK retries a timeout, a connection error, 408, 429 and 5xx (529 included) after about 0.5 s, or after `Retry-After`. It does not retry 401 or 422. An abort ends an attempt or the wait before the retry |
| No request | In this order: more than 255 options rejects with `Declined("too-many-options")`; a signal that is already aborted rejects with a plain error; Jev off rejects with `Declined("off")`. None of them counts for the breaker or writes a line |
| Answer | Checked with zod: `model` is a string and `answers.pick.choice` is one of the ids in the `criteria` that were sent. An offered option that narrowing left out is refused like any other id |
| Failure | Rejects with a plain error that holds only the reason. The SDK's error is not passed on: it can quote the response |
| Breaker | Closed: counts failed decisions in a row; a success sets the count to 0. The third failure opens it for 60 s. Then the first decision is the trial and the others are refused until it reports: a success closes the breaker, a failure opens it for another 60 s |
| Late results | `admit()` gives each admitted decision a pass, and the decision reports `success`, `failure` or `disable` on it. A result of a decision admitted before the last pause began changes nothing: it does not end or extend the pause, end the trial, or touch the count after it. Its answer is still used |
| 401 | `disable()`: off until the process ends, also from a late decision. No result turns it on again |

Log lines, one per decision that was sent:

| Line | When |
| --- | --- |
| `jev decision=<kind> model=<id>` | A valid answer. `<id>` is the response's model id, or `unknown` (see below) |
| `jev decision=<kind> model=<id> failed=invalid_answer` | A 200 that names no option that was sent |
| `jev decision=<kind> failed=<reason>` | `timeout`, `connection`, `aborted`, `status_<code>` or `error` |
| `jev decision=<kind> failed=status_401: Jev is off until the server restarts` | The one line of a 401 |
| `jev breaker=open: Jev is off for 60 s` | A failure opened the breaker |

`<id>` is the only text of a response that reaches a line or an error. It
is `unknown` unless all of these hold:

| Check | Rule |
| --- | --- |
| Plain name | 1 to 64 characters of letters, digits, `_`, `.`, `:` and `-` |
| No credential | It does not contain the `apiKey`, in any letter case |
| No header text | It does not contain `authorization`, `bearer` or `api-key`, in any letter case |

A line never holds the credential, a header, the response body or an error
message. The room logs which maker decided.

### Manual Jev probe

`npm run jev:probe` plays one seeded two-seat game with Jev as both seats'
primary maker and the usual built-in fallback. It is a manual command, outside
the gate, `npm run check` and every test. It asks Jev directly, outside the
server's [Jev budget](#jev-budget): it ignores
`LUNAR_JEV_MAX_DECISIONS_PER_HOUR`, also when that is 0. Without `TYPESAFE_API_KEY`, it prints one
missing-credential line and exits without constructing the adapter or making a
request. With a credential, it prints each decision's kind, elapsed time for
`decideBy` (including fallback), maker label and the sanitized response model
id when available. The totals count decisions, Jev answers and fallbacks, the
median and largest decision latency, and approximate input tokens. That token
estimate is the sum of HTTP request body characters divided by four; retries
count again. It is not a billed token count. The command does not log prompts,
responses, transport errors or the credential.

## Assets

The print files are large (3.1 GB) and are not in this repository. The game
must start without them. So the images are made by a tool and the results
are committed.

| Step | What happens |
| --- | --- |
| Input | `docs/design/cards.json` names the PDF and page of every face (`sources`, `backs`). The PDFs are read from the directory in `LUNAR_PRODUCTION_DIR`, default `.cache/production`; if that directory is missing the tool unpacks `CARDS/*` into it from the archive in `LUNAR_PRODUCTION_ARCHIVE`, and stops with a message when that is not set |
| Render | `pdftoppm -r 300 -f P -l P -x 35 -y 35 -W 591 -H 1181 -png`: one page, cropped to the 50 x 100 mm trim. The first page of `sources` is used; further pages are copies of the same face |
| Encode | `sharp`: `w591` (591 x 1181, WebP quality 82) for the zoom view and `w240` (240 x 480, WebP quality 80) for the table |
| Output | `assets/cards/w591/<id>.webp`, `assets/cards/w240/<id>.webp`. `<id>` is the catalogue id, plus `back-deck`. 67 playing faces and the back: 136 files |
| Manifest | `assets/cards/manifest.json`: for each file the card id, source PDF and page, pixel size and SHA-256, and the tool versions |
| Corners | Not cut into the image. The client rounds them with CSS; the radius is measured once from the cutline of the print files |
| Commands | `npm run assets:build` (needs the PDFs and `pdftoppm`; `unzip` for an archive). `npm run assets:verify` (needs no print file; part of the gate) |

`assets:verify` fails when a playing face of `cards.json` has no image, a
file does not match its manifest hash or size, or a file is not in the
manifest.

The full set of 136 images is committed (6.3 MB). `scripts/validate` runs
`assets:verify` in its Data step.

Why committed, not generated at start:

- A fresh clone or worktree has no ignored files. A generated image set
  would have to be rebuilt there from 3 GB of print files, which the
  repository does not hold.
- `npm start` must not need the print files, poppler or minutes of
  rendering.
- The set is small: 55 to 97 KB for a sampled card at `w591` and 16 to
  25 KB at `w240`, 6.3 MB in all.

Other artwork is copied by `tools/assets/brand.ts` into `assets/brand/`
with its own manifest (source label, SHA-256): the logo, the three
backgrounds, the type badges cut from the card type tabs image, the web
icons, the Plepic wordmark, and the 16 achievement icons cut from a render
of rulebook page 10. Vite serves `assets/` as its public directory, so the
client loads `cards/w240/<id>.webp` below the page's base. `assetUrl` and
`socketUrl` in `src/client/base.ts` read that base from `document.baseURI`;
no base path is written into the build.

`npm run assets:brand` copies the two Lunar Base logo forms, website logo and
icon, six web icons, and Plepic wordmark from the directory in
`LUNAR_BRAND_DIR`, which holds the brand source folders `LF`, `LS` and `PF`.
It encodes the three backgrounds as WebP at no more than 1920 px wide. It cuts
seven badges from the card type tabs and 16 printed achievement icons from
printed rulebook page 10 (PDF sheet 7 of the rulebook in
`LUNAR_RULEBOOK_PDF`) at 400 dpi. Crop boxes are in
`tools/assets/brand.ts`; meteorite and habitat are omitted under Q9. The
manifest records each source and output SHA-256. `assets:verify` checks the
fixed file set, source labels, hashes, WebP dimensions, and the combined
background size below 1 MB.

`npm run assets:help` reads the rulebook in `LUNAR_RULEBOOK_PDF`. It renders
printed page 4 from PDF sheet 4 and pages 21–26 from sheets 13–15. It crops each printed page from its two-page
sheet at 600 dpi, encodes it as a 1000 px wide WebP, and writes seven files
and a source, page, sheet, dimensions and SHA-256 manifest to `assets/help/`.
`assets:verify` checks the exact file set, hashes, dimensions, and a combined
image size below 2 MB. The table's Help button and `?` open a modal with
these pages and the highest-impact readings from `open-questions.md`.
Arrow keys or Previous and Next change pages; Escape or Close dismisses it.
Focus stays in the modal and returns to the opening control.

## Interface

Direction: the table is the game's own artwork on its own night sky. The
cards carry the colour; the interface around them stays dark, quiet and
out of the way. Everything a player can do is visibly offered; nothing has
to be remembered from the rulebook.

### Material

| Use | Artifact |
| --- | --- |
| Cards on the table and in the zoom view | Card fronts, Terran Outpost face, deck back, corner radius from the cutline |
| Lobby background and header | Hero nebula, Lunar Base logo |
| Table background | Footer nebula, darkened |
| Panels: log, dialogs | Contour background |
| Counters for Credits, colonists, achievements, Influences and card-type marks | Card type tabs, achievement icons |
| Small icons | Web icons |
| Layout models | Fanned hand with one raised, glowing card; a Base of cards joined at their Orbs, as the brand artwork shows them |
| Credit counter | A compact value ring like the printed counter, with one tick per value, a rotating marker, real current and target text, and the Credits badge in the gap at its foot, so that nobody takes it for a clock |
| Publisher credit in the footer | Plepic wordmark, at least 160 px wide |
| Help overlay | Rulebook pages 4 and 21 to 26 |

Not used: photos of people, campaign graphics.

### Tokens

The colours are sampled from the artwork. They are CSS custom properties in
one file; components use only the tokens.

| Token | Value | From |
| --- | --- | --- |
| `--space-900` | `#101533` | Contour background |
| `--space-800` | `#131E4E` | Footer nebula, mean |
| `--space-700` | `#272476` | Panel of the hand-cards artwork |
| `--nebula` | `#2D1D5B` | Hero image, mean |
| `--paper` | `#F7F4EC` | Plepic warm white; text on dark |
| `--credit` | `#FCB61F` | Credits badge |
| `--colonist` | `#1D8CCC` | Colonists badge |
| `--achievement` | `#D81F38` | Scientific achievement badge |
| `--influence` | `#F4804E` | Influence badge; also the glow of a selected card |
| `--action` | `#25A8C5` | Plepic cyan; things the player can click now |

Typeface: Outfit (variable, OFL-1.1), shipped with the game through
`@fontsource-variable/outfit`. The brand typeface Made Evolve Sans is not
shipped: its web font licence covers websites and names games as a
separate licence (Q41). The card images already carry the brand lettering.

`src/client/styles/tokens.css` owns the ten colours, the shared spacing and
radius scales, the three small text sizes, the height a finger needs
(`--touch`), the outline of a quiet button, the ground under a card reader and
the opacity of a button that takes no press yet. A value gets a name there
when several rules use it with one meaning. `shared.module.css` beside it
holds the looks that several modules take with `composes`. `global.css` loads
Outfit locally and sets the page defaults.
Paper body text has at least 4.5:1 contrast on each of the three space colours.
Available plain controls glow on hover and keyboard focus; card buttons keep their legal or selected highlight, and disabled buttons are muted.
The Shell uses the hero nebula and logo for Name, Lobby and Waiting; the
table uses the darkened footer nebula. It credits Plepic with a 160 px
wordmark on every screen. Name's contour panel is the model for later panels.
Beside the wordmark the footer holds the links "Report a problem" and
"Suggest a change" and the build version (`src/client/ReportLink.tsx`); see
[Overview, Problem reports and suggestions](./overview.md#problem-reports-and-suggestions).

### Cards

| Part | Rule |
| --- | --- |
| `Card` (`src/client/cards/Card.tsx`) | Draws a catalogue id, or `back-deck`, at a pixel width with 0 to 3 quarter turns, from `/cards/w240/<id>.webp`. On a large Base the browser may take the `w591` image (`srcset`, by the drawn width and the density of the screen). The card's name is the alternative text; the Deck back is "Deck back". Height is twice the width |
| Corners | CSS rounds them: `--card-radius-ratio` (0.06) times the width. Measured once from the cutline: 3.0 mm on 50 mm |
| `ZoomCard` (`src/client/cards/Zoom.tsx`) | One button named by the card. Hover for 500 ms with a mouse or pen, a touch held for 500 ms, or the space bar opens a dialog with the `w591` image, the name and the printed rules, defence and footer text from `cards.json` as real text. Escape closes it and returns focus to the card; moving away or ending the press closes it. In a small window (**A small window** below), and in the open Discard pile in every window (`reads`), a press on a card that answers nothing opens the same view to stay, with a Close button and over a backdrop, and the wheel over a card scrolls a view that is longer than the window |
| Data | The client imports `cards.json` for names and texts only (`src/client/cards.ts`) |

### Screens

| Screen | Content |
| --- | --- |
| Name | Logo on the hero nebula, one field, one button |
| Lobby | Open games with seats and options; "Create game" with players, non-human players, Influences, Kickstarter cards, house rules |
| Waiting | Seats and options shown while seats fill; the game starts by itself |
| Table | Below |
| Result | A dialog over the final table: winner or winners, a row a player with the conditions met (R11.3), the winner's revealed Influences, explore the table, back to the lobby. After a victory that took two goals it says so under the headline, on the phone too |

`src/client/App.tsx` picks the screen:

| State | Screen |
| --- | --- |
| No `welcome` yet | Name |
| `game` set (a `game.update` arrived), `view.result` null | Table: the picture table, the [phone table](#phone-table) on a phone, or the plain table at `?plain=1`, and, for a seated player, Leave game; the phone table has Leave game, Help and the result in its own sheets |
| `game` set, `view.result` set | Table, with the Result dialog over it; once that is closed, Show result and Back to lobby in Leave game's place |
| `lobby` holds a game whose `humans` has the player's name | Waiting: seats in seat order (creator, non-human, joined humans, free), and Leave (`game.leave`) |
| Otherwise | Lobby |

A screen that replaces another after a touch takes no touch for 700 ms
(`src/client/settling.ts`, on the shell; `data-settling`), so a second tap on
"Back to lobby" or on the confirming "Leave game" creates, joins and changes
nothing, and one on "Create game" presses nothing on the table. A finger that
comes down in that time, or was down already, and lifts after it does nothing
either; the next touch is a press again. After the
mouse or the keyboard nothing waits. A sheet of the phone table that opened by
itself uses the same rule.

On a phone (the query of `shell.ts`) the Name, Lobby and Waiting screens have
controls at least 44 px high and no sideways scroll, and Create a game has
buttons for one player fewer or more beside each number, because a phone's
number field has no arrows; a wider window hides them. The numbers have one digit, so a digit
typed at any place of a field, on any device, is the number, held to the nearest one allowed.
A touch on the field selects its number, and so does each change after it. "Players, human or not"
says that the first number counts all of them. On its side the Lobby's two panels stand beside
each other and Waiting shows three seats a row. The page reaches under a notch
(`viewport-fit=cover`) and keeps what it holds inside the safe area; its
height is `100dvh`, with `100vh` for a browser without it.

The Lobby's Create sends `seats`, `bots`, and the selected `influences` and
`kickstarter` values. It defaults to the built-in player and omits
`botBrain` for that choice. When `welcome.jev` is true, a Non-human brain
selector also offers Jev and sends `botBrain: "jev"` when selected. With
Jev off, the selector is absent and the form says that non-human players
use the built-in player. Non-human players are held at or below the players. Both card options are enabled; the form explains that Kickstarter cards have no printed rules and follow the specification's readings. The group "House rules" has one checkbox for each of the three (R15), with the words of `src/client/words/house-rules.ts`: "Meet two goals at once", "Bigger base: 30 Credits, 12 colonists or 6 different achievements" and "No Influence victory". The last is disabled while Influences is not ticked, with the reason under it, and unticking Influences clears it. Only the rules that are ticked are sent. The lobby list and Waiting screen show each game's options, and its house rules in the same words when it has any. Any refusal, such as `game_full`, shows as the server worded it, in
the notice of the shell.

The plain table (`src/client/table/PlainTable.tsx`) shows the turn and the
active player; per player the name, Credits, colonists, achievements, hand
size and the Base as a list ("Depot at 1,0 turned right"); the Supply, the
Deck and Discard counts, your hand and the log. The Station's line names the
side that is up and, while the Terran Outpost side is up and the view carries
`base.station.named`, the side under it: "Terran Outpost (other side:
Shackleton)". A pending decision of this
seat shows its kind and one button per option, named by the engine's label
with player names;
a press sends `game.decide` with the game, decision and option ids, through the
guard of [No choice by accident](#no-choice-by-accident). Another
seat's decision shows as a line naming that player and the kind. The log
keeps one line per event, for the newest 200 events (`GameState.log`), as on the picture table. The Result screen (`src/client/screens/Result.tsx`)
names the winner or winners at its top and shows a row a player, the winners
first and then the others, each in seat order: "Winner", the engine's score
and the three public conditions against the view's `targets`, "Credits 6/20",
with a ✓ behind a met one; a screen reader hears "met" or "not met". The
rows, the headline and the reveal come from `src/client/words/result.ts` for both tables. It says
plainly that a `step_limit`, `turn_limit` or `engine_error` game was stopped
with no winner. Every result offers Explore the table and Back to lobby (`game.leave`),
and only a victory [one more turn each](#one-more-turn-each).
Condition 4 shows from the `influences_revealed` events right before the latest
`game_ended`: as "Influences 4/4 ✓" in
the row of the player who revealed them, so the score adds up, and as the winner's
cards below the rows ("Bea's Influences"). No other row says how many Influences
its player holds. `?plain=1` selects
the plain table over the picture table.

When the game ends, the table stays drawn and the Result opens over it as a
modal dialog (`ResultDialog`), at most 60rem wide. Who won and the buttons
always show; only the rows and cards between them scroll. The dialog itself
has the focus when it opens (`initialFocus: "root"` of `modal-focus.ts`), so it
opens at who won each time, and by itself in every game
(`e2e/result.spec.ts`). When it closes, the control that had the focus before
gets it back, or Show result if that control is gone. A card of the table that
then lies under the mouse opens its zoom view only after the mouse moves
(`cards/still-pointer.ts`). Explore the table or
Escape closes it, so the players can look at the final Bases, the log and the
counters; zoom views and the Discard pile work as before, and no decision is
pending. Leave game is gone, and the decision bar says who won, or why the game was stopped. In its
place, by the same layout rules, "Show result" opens the dialog
again, "One more turn each" goes on after a victory, and "Back to lobby" sends `game.leave` without a confirmation, because
the game is over. The server drops a finished game after 10 minutes (see
Lobby), which ends the exploring too: `lobby.state` takes the table away.

#### One more turn each

After a victory a seated player has the button "One more turn each" beside
Back to lobby: in the result, in "Game over" on the desktop tables and in the
phone's prompt. One press sends `game.continue` for everybody. A watcher has no
such button, and no other end of a game has it (`useContinuing`). The words
are in `src/client/words/round.ts`.

- During the round both tables say "One more turn each: 3 turns left", the
  current turn included, also to a screen reader (`role="status"`): over what
  wins on the picture table, under the first line of the plain table, and in
  the foot of the phone's stage, which keeps its size. On a phone on its side
  under 640 px wide it takes the place of the dots there.
- What wins then reads "Most of these at the end wins: …", with "at least two"
  where two goals are needed and the Influences only where they count. Help
  explains the one count and names who keeps the victory if nobody qualifies.
- The next result says who had won before, when that is somebody else, or why
  the earlier winners keep the victory (R15.9), beside the real new scores.
- The result of the first end closes by itself when the game goes on, with a
  card read from it. What is shown, closed or read of a result belongs to one
  end, its turn and its reason (`endOf` in `src/client/going-on.ts`). So each
  end opens its own result: after a reconnect that missed the whole round, and
  when the round fails on the turn of the victory before it.
- When the game goes on, the decision's region takes the focus on every table,
  also from a control that had it before the result (`useFocusOnGoingOn`): it
  may be a card that Enter would play now. While a dialog is open the region
  waits, and has the focus when the last one closes. On the desktop the first
  decision after a result takes no pointer press for 250 ms, for the press may
  have been meant for the result.
- The round is no choice: "Since your last choice" stays where it was.

Both tables show a seated player a "Leave game" button
(`src/client/table/Leave.tsx`); the watching creator of an all-bot game has
none. On the picture table in a window 48rem wide or more it sits at the
right of the footer band, where it covers no table region
(`e2e/table-layout.spec.ts`); on the plain table and in a narrower window it
sits beside Help. There the picture table has a player's counters under
its top right corner, so Help is in the footer band too, left of Leave game;
a watcher sees Help alone there. Under 64rem wide the links of the footer lie at its
left, clear of these buttons and of "Show result" and "Back to lobby". The same test holds that neither button
covers a table region or the other. Leave game opens a confirmation dialog
with "Stay", which has the
focus and is what Escape does, and "Leave game". Only the latter sends
`game.leave`, once (see [Sent once](#sent-once)). What follows is the row
"Leave a running game" in Lobby. The button shares Help's layer, so a choice
dialog or the Discard pile covers it: the player answers or closes that first.

The picture table (`src/client/table/PictureTable.tsx`) lays out the regions
below. Opponents and you share `Counters` (`src/client/table/Counters.tsx`):
name, human or non-human, "● away" while the connection is lost, Credits and
colonists as `n/target` from `view.targets`, then "Hand" and its size on a Deck back
(from 768 to 819 px four opponents in one row have the word and the number without the Deck back), the
Orbs, and achievements as `n/target` with their icons. "connected" is in the
text for a screen reader and is not drawn. Credits use the dial, with their badge
in it. Every counter tells a mouse its name as a title, the words a screen reader
hears: "Credits 4 of 20", "Cards in hand: 5". The Orbs are
`player.base.orbs` of the view, nothing added up: four fixed places, each a
disc of the colour with its letter (R, B, Y, W for wild) and the count, zeros
too, read out as "Orbs. Red 4, blue 5, yellow 2, wild 1". The counters draw the
brand's red and blue lighter, so that text has a contrast of at least 4.5 to 1
and lines, discs and the outlines of the badges 3 to 1. The owner's Influence
count comes last when enabled, with its badge; beside it four Achievement icons or more
are drawn 16 px instead of 20, so that both stay on one line. It draws no Influence count or hand card for an
opponent. The player the game waits for (`pending.seat`, not the one whose turn
it is) has a gold edge and a gold pointer at the name, your own panel too, and
the description "Deciding"; the pointer's place is kept in every panel, on the
line of the name. The Supply is one `ZoomCard` per card beside the Deck and Discard
counts. The Base area draws the focused player's cards on a grid, with pan,
zoom and fit controls. Your Base is in focus by default; selecting an
opponent's preview shows theirs on a grey surface under a chip "Viewing Cy's
Base", and Your Base returns to yours; the heading is as high for either, so
the cards do not move. A watcher sees the Base of the player who decides, else
of the one whose turn it is. Another one that they choose stays while the open
decision does: the next event, or a decision of another player or kind, brings back
the decider's. When the Base shown
changes, it starts fitted; its controls stay, with the focus on them. The browser tab reads
"Your decision · Lunar Base" while you can answer on a desktop table, and gets
its own title back when you cannot (`useTitle` in `Table.tsx`). The decision
bar is generic: a sentence and one button per option that names no card, named
"Your decision" when this seat is asked and "Decision" otherwise. The kind
stays in its `data-kind`. Six kinds have an interaction of their own
(`src/client/table/Decisions.tsx`; `src/client/table/build/`); any other kind
keeps the generic bar:

| Decision | Interaction |
| --- | --- |
| D2 `main_action` | Every card of the Base that has a box is highlighted. The bar lists the boxes in one group per card, named by the card and with its small image. A button shows the box alone, "Draft"; its accessible name is the whole label, "Terran Outpost: Draft". Where two cards offer a box, each group also shows its card's name. A button sends its option |
| D3 `choose_one` | A dialog over the table shows the card named by the options' `card`, its printed text beside it as real text and one button per printed option. With no `card`, or one that is not found, it shows the buttons alone |
| D6 `build` | Module, place, turn, Confirm: [Build](#build-interaction) below |
| D7 `defer` | The same dialog shows the built Module, its text and the two buttons, resolve now or after the current card |
| D12 `defence` | A dialog titled "Bea played Double Agent", or "You played ..." (`defenceTitle`). The Agent in play stands beside "You are a target." when that is so, its printed actions, "You may defend with an Influence from your hand." and the buttons. "Do not defend" is the last, apart from the others in a quieter outline. Against a Main Action the options name its card as `source`: the title is "Bea chose Imbrium" and that card stands there. When the view does not say who played it, the title is "Defend against an effect: Spybot.py"; with neither it is "Defend against an effect", with no card, and "An action is about to affect you or your Base." stands for its actions |
| D13 `order` | A dialog titled "Choose the order" that asks "Which effect resolves next?" Each effect has a row, in the engine's order: its card, name, first printed block and button. "Bea resolves this effect." stands there when the option's `actor` is another player than the one who chooses. A card that is nowhere on the table is named by its `card_drafted` event; one that is not found leaves that sentence and its button |

What a question tells is the same on the phone: `src/client/words/question.ts` finds the card, its
text, the warning, the note and who resolves an effect for both tables (`cardQuestion`, `effectsOf`).
A card that is not found costs only its own picture and text; every option keeps its button.

These dialogs are at most 42rem wide. The heading stands still and
the rest scrolls under it when the window is too low. Their cards are pictures
to look at and no focus stops; they are smaller in windows up to 800 px high.

The lines beside the card, and in D13 its question, describe the dialog (`aria-describedby`), so a
screen reader says them with the title. D12 and D13 take the focus themselves when they open, so a stray Enter or Space
answers nothing; Tab goes to the first choice. The dialog of D3 and D7 moves
focus to its first button. All keep it inside: Tab wraps,
and focus that lands outside is pulled back. When one goes, focus returns to the control that had
it, if that is still on the table. Every button that answers is named by the engine's label.
"You are a target." stands there only for an action on the one player chosen for it, such as a Steal
or a look at a hand (`TARGETS_YOU`). A Flip also reaches others: Double Agent Flips the neighbours of
its target.

The choice has to be made, but the player may look at the table first. "Hide and
look at the table" (`HIDE_CHOICES`, the phone's words too) is the last button of each of
these dialogs, 44 px high in a dashed outline, under the answers and outside what
scrolls. Escape does the same; a click beside the dialog does nothing. Then the
dialog and its backdrop are gone, and the bar has its sentence and one button, "Show choices",
which takes the focus. The bar keeps its height. Cards, other Bases, the log,
the Discard pile, Help and Leave game can be opened, and nothing on the table answers the
decision. "Show choices" opens the dialog as it opened first, in a small window scrolled to its first
answer, and for 250 ms a pointer
presses nothing in it, so a double click answers nothing (`useArming`). `PictureTable` holds
this (`aside`) for one decision only: an update of the same decision keeps
it, and another decision, of the same kind too, waiting or the result ends it. The next
dialog then opens by itself.

Whatever is open to read makes way when something new asks for you: your next decision, also one that
the table answers, the choices shown again, or the result. This holds for a card opened from the hand,
Supply, a Base, the log or the Influences, by a press, a hover or the space bar, and for the Discard pile.
A hover or a held touch that still waits for its 500 ms ends too, and opens nothing over the question.
One card is open to read at a time (`readAlone`): the next one, by a hover too, closes it. In a small
window a mouse at rest opens no card after Close, Escape or a press beside the reader, until it moves.
There is one rule for all of them: `useReading` in `src/client/cards/reading.ts`, which reads what
`PictureTable` gives in `AsksYou`. An update of the same decision closes nothing. Help and Leave
game stay open, because the player opened them on purpose, and the new choice waits under them; so does
another player's hand that you were shown. A key
is for the dialog that lay on top when it was pressed, so an Escape that closes Help does not
hide the choice under it (`useModalFocus`).

The sentence says what is asked and, for a kind that the table answers, where to click: "Draft a
card. Click a glowing card in Supply.", "Choose a Main Action." When no card or player on the table
carries an option, it ends in "Choose here.", because the buttons are in the bar. Both tables ask
with one title for each kind (`decisionTitle` in `src/client/words/decisions.ts`), in the bar, the
prompt, the dialogs and the decision's sheet; a kind it does not know is "Choose an option". The
desktop's bar says beside the title of a Flip how many Stations to choose (`flipHint`). Where to click is
each table's own: `WHERE` in `PictureTable.tsx`, and the phone's hints in `ASKS`. While another player decides it names
the one who does, not the one whose turn it is: "Bea is reselling." A watcher
reads "Watching · Bea is reselling." Those words
are `statusLine` in the same file, which the phone table shows too, and with
nothing asked of anybody it is "Waiting for the next decision". The plain
table keeps the raw kind.

The engine knows seats and not names, so its labels and sentences say "Player
2". Both tables show the name instead: `withNames`
(`src/client/words/decisions.ts`) replaces each "Player N" by the name of seat
N - 1 in one pass, and leaves a seat that is not in the game as it is. On the
picture table it covers the log, the decision bar, the cards that answer, the
Stations and players in the rail, the Modules to steal and the choice dialogs,
"Target Ann: Flip Bea's Station, Cy's Station"; the option ids do not change.
A target that Flips Stations shows only "Flip Bea's + Cy's Stations" on its
button (`PanelButton` in `flip/Flip.tsx`), because the button lies on Ann's
panel; the whole label follows in its accessible name. Your own panel in the rail is the
button alone, which begins with "You:", or ends with "(you)" where the target Flips
nothing.
Two players may share a name, a person and a non-human player for example. Every
table and its result then show the seat behind it, "Bot 2 (seat 3)",
everywhere: `distinctNames` changes the view once, in `Table.tsx`, before the phone or the desktop table is chosen.
Such a player carries the name alone too (`own`): a seat that somebody wrote in their own name is no seat.
On the phone a line with a name uses the desktop's `NamedText` (below): the name gives way, and never its seat or what
stands behind it, "(you)" or "’s Base · Station". In a tab with at most 95 px of
room and in the switches of a Flip only a screen reader gets the word: "Bot 2 (3)"; `distinctNames` sees to it that this
is no other player's name either. The desktop's counters
never cut a name that ends in its seat. In the log, in the choice dialogs and
in the other buttons of the decision bar a long name wraps. The buttons on the
panels, and the one that sends the Stations you chose, keep it on one line and shorten
it where there is no room (`src/client/table/NamedText.tsx`), each name on its own, so that every player in the
sentence can be recognised without a title, which a touch screen does not show:
"Flip Bea Moonw…'s + Flo Moonw…'s Stations". What follows a cut name on its line is drawn right behind the "…" (`useNoGaps`). Of names that begin alike the letters
that tell them apart stay (`src/client/words/short-names.ts`). The accessible name
has every name whole, and the title on a panel is the whole label. Under 64rem wide a panel's button has a fixed height and
three lines. In a rail of four or more, in a window up to 850 px high, or up to 1,100 px
with five or more, a target has two lines, and the name of a Station to Flip one,
because the panel says whose it is; with the larger text a target has three.

Your hand (`src/client/table/Hand.tsx`) is a fan: the cards share the
width of the region, overlapping only as much as the hand needs, and the
hovered or focused card rises. For D1, D4, D5 and D8 (kinds `agent`,
`draft`, `discard`, `resell`) an option's `card` is an instance id. The card
with that instance, in your hand or the Supply, glows in the action colour
and is a button named by the option's label; pressing it
sends that option. Such an option is not in the decision bar. What stands for each option, a card
where cards of its kind lie or a player, is worked out once for both tables (`offersOf` in
`src/client/table/card-options.ts`); an option that nothing stands for, and a second one of the same
card or player, stays in the bar. Options with
no card (`go_on`) stay in the bar, and so does every option of D2, whose
`card` names a box and not a card to pick. Every other card is a zoom
trigger named by the card. While another seat decides, no card glows.

A glowing card has a tag (`src/client/cards/Tag.tsx`) that says what a press
does and, where the engine names one, the price it pays:

| Card | Tag |
| --- | --- |
| Agent to play | "Play · 2", free "Play · 0" |
| Card to Draft | "Draft"; once one of the cards has a price, every card says what it costs: "Draft · 3", "Draft · 0" |
| Card to discard or to Resell | "Discard", "Resell"; a Resell earns a Credit, so it shows no number |
| Module to Build | "Build · 1"; picked, the check mark ✓ is at the foot of the card; the verb alone if its placements differ in price |
| Module to Steal | "Steal" |
| Card of your Base with a box of your main action | "Action"; the boxes are in the bar, and a click on the card, not a drag of the Base that begins on it, gives the focus, with its ring, to its first one there (`showBoxes`). It sends nothing. Tab and a screen reader pass the card |

The price is the option's `price` when that is a number, and is never read
from the label; without one the tag is the verb alone. The one zero the client
adds is on a Module or an Agent in a Draft where another card has a price: they
are free by rule, and only an Influence can cost there (R12.6). The tag is drawn over
the card, changes no size and is hidden from assistive technology, which has
the button's name: that begins with the tag where the label lacks its words. `tagShape` picks its shape from the width of the card that
no neighbour covers: one line, the price under the verb (a narrow card), or a
strip down the card's left edge (a crowded hand). So the price can be read
without a hover. On a card of the hand the tag hangs 8 px over the top edge, clear
of the printed name, and there `tagShape` has one more shape between the first
two: "tight", one line of 11 px type with a small space for the point. At
820x1180 ten cards to discard need it. The room over the cards is that of a
risen card, which rises 8 px; under reduced motion it rises at once. A press on
the part above the card reaches the card's button. The check mark of a picked card
takes no width from the tag. On a Supply card the tag is at the foot, clear of the
printed name; on one 44 px wide a price makes it one line of 11 px type, as wide
as the card. A raised card of the hand shows its tag as one line; the card
with the keyboard focus lies over a hovered one, and a picked Module rises for
the keyboard only, so it does not cover the tag beside it. The zoom view says
the verb and the price under the card's name, because it can cover the card.
On a Base drawn small the tag grows against the scale, at most 1.9 times; on one
drawn wider than 135 px a card it grows no further.

#### Sent once

`Table` sends for every table (`src/client/sending.ts`), above the choice between
them: a window that turns from one to the other before the server answers sends
nothing twice. Another game starts with nothing sent.

- `useSending`: a decision is answered once, with an option it holds. The lock
  opens again when the choice could not be sent, when the server refused it
  (`not_your_decision` or `bad_option`; after `stale_decision` that decision is
  gone), and when the connection drops, because the choice may be lost with it.
  Any other refusal, such as a late `not_in_lobby`, is not of a choice
  (`choiceRefusal`). Nothing is sent again by itself.
- `useLeaving`: the same for `game.leave`. Every control that leaves a game is
  disabled from the press until the server answers: "Leave game", "Back to lobby"
  in the result and beside the final table, and "Leave" in the waiting room. `App`
  holds this one lock above the waiting room and the table, so a game that starts
  while a leave is on its way cannot be left twice; it opens when you are in no game
  or in another. When the message could not be sent, the control stays
  enabled and an open confirmation stays open.
- `useContinuing`: the same for `game.continue`, once for each end; the message names its turn.
  Any refusal and a dropped connection open the lock.
- `useSinceChoice` (`src/client/since-choice.ts`) lies there too. It marks the place
  of each choice in the log, so the divider "Since your last choice" of both tables
  stays where it is when the window turns from one table to the other.
- The Stations chosen for a Flip are kept in the same place (`useStations`), so a turn of
  the window loses none of them.
- Not kept over a turn of the window, because each belongs to one table: the 250 ms
  wait of the desktop before the decision that follows a choice sent on the phone
  table, and an open sheet or dialog.

#### No choice by accident

One click sends a choice, on both desktop tables. `useDeskChoice`
(`src/client/table/desk-choice.ts`) keeps a second one from answering what the
player has not read. It gives the tables its `decide`, which sends through
`useSending`:

- When your next decision appears after a choice of yours, a mouse, pen or
  finger cannot answer it for 250 ms (`DESK_ARM_MS`), however long the server
  took and whoever decided in between. The buttons look the same; the element
  around the table has `data-arming` meanwhile, which the tests wait for.
- What counts is where the press began: one that went down in those 250 ms, on
  another decision or before the connection came back sends nothing when it is
  released, whatever key or other pointer came in between.
- The keyboard and assistive technology have no wait, but an Enter that is held
  down and repeats sends nothing.
- The result takes no press of a pointer for its first 250 ms either
  (`useArming`), so a double click on the choice that ends the game does not
  land on Back to lobby.
- Otherwise only sending is guarded. Reading a card, panning, picking and turning a
  Module and choosing Stations work at once.

The phone table has a guard of its own (see [Phone table](#phone-table)).
`e2e/desk-choice.spec.ts` presses twice at the same place with a mouse and with
a finger, on a clock held still.

#### Build interaction

`buildSelection(options, action, from)` in `build/selection.ts` is a pure
reducer over the D6 options. It groups them by Module (`card`), then by
place, then by the placements that cover the place, and holds the chosen
Module, place and placement. A place is any cell a placement covers: its top
cell (`x`, `y`) or its bottom cell, read from `x`, `y` and `q` with the
client's `layoutOf`. The placements whose top cell is the place come first,
then those whose bottom cell it is, each in the engine's order. Its `option`
is the engine's own option for that choice. An action no option stands behind
changes nothing.
`useBuild` (`build/Build.tsx`) holds one selection per decision id and gives
the hand, the Base and the bar their parts. Decision ids are
numbered per game, so `Table` keys the table by the game: another game starts
with nothing chosen.

| Step | What shows | Control and its name |
| --- | --- | --- |
| 1. Module | Each Module the options name glows in your hand; the picked one is `aria-pressed` and glows in the selection colour. Its tag says the price | Card button "Build · 1: Build Depot" |
| 2. Place | One dashed outline per cell that a placement of that Module covers on your Base, row by row. The Base is fitted around every placement of the Module, and comes back into focus if an opponent's was shown | Outline button "Place Depot at 1,0" |
| 3. Turn | The Module lies on the place as the first of those placements says. The other places stay as outlines; one of them lies over the other cell of the preview, and a press on it picks that place | Preview button "Placing: Turn Depot" and the bar's Turn button, disabled when the place has one placement; a press on either or R takes the next placement that covers the place and comes round. It may move the Module to another top cell; the place stays |
| 4. Confirm | The bar reads "Depot · Price 1 Credit · forms yellow and red Orbs · way 2 of 3" (`words/build.ts`, which the phone shares) from the previewed option's `price` and `orbs`; "of 3" counts the placements that cover the place | Button "Confirm", whose accessible name is "Confirm: " and the engine's label; it sends that option |

| Point | Decision |
| --- | --- |
| Skip | An option that names no placement (`skip`) is a button in the bar with the engine's label at every step. "Do not Build" stands apart at the far end of the row, in a quieter outline, 16 px or more from Confirm, and does not move while a Module is placed. An option whose `card`, `x`, `y`, `q`, `price` or `orbs` is missing is treated the same way, so no option is ever lost |
| Back | Escape, or the Back button, steps from the turn to the places and from the places to the Modules. Escape belongs to an open dialog, such as a zoom view, first |
| Another Base on the table | With a Module picked the bar says "Return to your Base to finish building.", and Turn, R and Confirm do nothing until "Your Base" brings the preview back. The choice is kept, and "Do not Build" still answers |
| Keyboard | Tab, Enter and R are enough. Picking a Module moves focus to its first place, the first row by row; picking a place moves it to the preview; stepping back returns it to the place or the Module that was left. R with Ctrl, Alt or Meta is left to the browser |
| Nothing computed | The client reads the places, turns, price and Orb colours from the options. Each placement is reached from both of its cells and from no other. The client adds no option, checks no placement and works out no price or Orb; the second cell of a placement is the only thing it derives |
| Bar height | The ordinary height of the decision bar at every step, so the Base does not move while a Module is placed. The status, on up to two lines, lies beside the buttons, in smaller text under 100rem wide, where it may take three lines. Each part of the status wraps whole, and the point between two parts goes when the second begins a line. The row ends at 64em, so "Do not Build" stays 16 px from Confirm in a wide window. When the engine offers other options that name no placement, the buttons wrap under the status and the bar is higher. Where the centre column is too narrow (the bar of 72 px below), the status keeps two lines over the buttons. `e2e/build.spec.ts` holds the bar's height at every step in eleven windows, with the longest status a Build can have, and plays the path with the mouse and with the keyboard |
| `BaseView` | Takes an `offer`: cells to outline, a card to preview and the placements to fit. It knows nothing of Build |
| Plain table | Unchanged: one button per option |

Except in a small window (**A small window** below) the table is as tall as the window and the page never scrolls. From 1,024 px
(64rem) wide it is as wide as the window too and has three columns, so that
the Base, where a player builds, is the largest region:

- Left, a rail 217 px wide, wider where the text is larger, so that the two sides of a
  Station to Flip fit on one line of 13 px beside the small Base: the opponents, one below the other, each with its
  counters, its decision buttons and the control that shows its Base.
- Centre, the width that is left: the Base with Supply as a column at its
  right, the decision bar under the Base, and your hand under both. Supply, the
  bar and the hand keep their size. The Base takes the room that is left and
  shrinks before anything scrolls, so the whole Base is on screen, and nothing
  that comes to Supply changes its size. In a window at least 80rem wide and
  700 to 800 px high the bar spans the Base and Supply.
- Right, 14rem wide, 12rem under 72rem and wider where the text is larger: your own counters, what wins, the Influences of the game when there
  are any, and the log, which scrolls inside its column.

The decision bar has one height for waiting and for every ordinary decision, so
the Base stands still between them: 56 px, and 48 px in a window up to 800 px
high. That holds two lines of text beside a row of buttons, which take a press
on 44 px for a finger, and on 40 px in the bar of 48 px. It is 72 px, two rows, from 64rem to 80rem wide, up to 90rem in
a window under 700 or over 800 px high, where Supply lies beside the bar, and at 768 px, because a Build needs two rows there. Only a long list of options makes the bar higher, up to a third of the
window, and then the Base gives it the room. Your own decision has an edge of 4 px at the left, a stronger ground and
a bold first sentence (`data-yours`); while you wait the bar is quiet, and the
words begin at the same place. `e2e/decision-bar.spec.ts` holds the height and the
size of the late game's Base at eight windows, and the place of the Base.

Every player's progress stays on screen: when the rail is short of height it
draws each player denser (three in the rail in a window up to 800 px high, four
up to 950 px, five up to 1,160 px, six up to 1,380 px, or with the larger text five up to 1,310 px and six up to 1,439 px), with a smaller dial,
only the top of the Deck back, the counters in a grid and the name on one line.
In the grid the colonists and the hand, and the Orbs under them, lie beside the
dial, so the Orbs add no height. The achievements lie below over the full
width; icons that do not fit one line wrap, so none is covered. Up to 850, 980
and 1,160 px the rails of four, five and six also have less air, smaller badges
and a lower Base control, as have three up to 800 px who each carry a choice. A
watcher has no seat and so has every player in the rail: six in a window up to
850 px high have lower lines still. Nothing is left out. While no player is to be
chosen, the small Bases share the height that is left, in panels of at most 19rem. In a window up to 850
px high your own counters use the grid too. The button of a Flip, of a target or
of a Station to exchange lies beside a narrower Base control, in smaller text
when the rail is short, so all six are in view without scrolling, from 1024x768
and 1280x720 up. The rail scrolls inside itself only when even that does not
fit, as when names are long.

Under 1,024 px wide the table keeps the stacked arrangement: the opponents,
their counters in the grid, on top, three in a row, or four from 768 px when there are four; Supply and Base (one scrolling
column) beside what wins, the Influences of the game and the log, the decision bar, then your
hand with your counters, 16rem wide, at its right. The foot of each opponent's panel
is 60 px high at all times: it holds the control that shows the Base, and beside
it, as high, the button of a target, of a Flip or of a Station to exchange. Your own
button has its place under your counters, not among the opponents, and that place is
kept free while there is none. So a choice on the panels moves neither them nor the Base. The lobby, waiting, result and plain-table screens keep a width of
72rem; the plain table and the result scroll as an ordinary page.

`e2e/table-layout.spec.ts` holds the three columns at 1280x720 and 1024x768 and
the stacked arrangement at 1000x900; the fit at 1280x720 and 1024x720 with up
to six seats and 200 log events; and with four seats, that the Base at 1280x720
has at least twice the 832x151 px it had in the stacked table, that the whole
Base is on screen at 1440x900 and 1920x1080 with nothing scrolling, that the
table reaches both edges of a 1920 px window, and that the Base is the largest
region at all three sizes. It holds that every count of two to six players,
with five achievements and two-digit Orbs, is whole, clear of the others and in
view without scrolling in 18 windows from 820x1180 to 2560x1440, the two rows
of three at 820x1180, the contrast of the counters, and that a choice on six
panels there cuts no card of the Base. It also holds the size of a Supply card
and of the two piles on both sides of each boundary.

**Supply** (`src/client/table/Supply.tsx`). Under 1,024 px wide it is a strip
above the Base, its cards 44 px wide and the two piles at the end of the row.
From there on it is a column of three cards side by side, or of two in a window
under 80rem wide and at least 700 px high. `SIZES` picks the width of a card:

| Window at least | Supply card | Deck and Discard |
| --- | --- | --- |
| 1024 px wide | 44 px | 31 px, or 24 px in two columns |
| 1440 px wide, 851 px high | 66 px | 46 px |
| 1760 px wide, 1000 px high | 86 px | 56 px |
| 2240 px wide, 1250 px high | 112 px | 56 px |

The cards lie left to right, then down, and nine of them are in view at the seven
landscape windows. The Deck and the Discard pile stay in sight and in place: at
the foot of the column, or in two columns in the place beside the ninth card,
where they show the upper half of a card. Only the cards and the rules scroll,
in two columns also under the piles; `--covered` lets the last of them, and what
gets the focus, come clear of the piles. A line at the edge says what is out of
view: "3 more ↓", or "3 more · Draft ↓" when one of those cards answers your
decision, in the action colour too. A press on it scrolls. The line is not in
the tab order, because a card that gets the focus comes into view.
The rules of the Influences that hold while they lie in Supply come after the
cards, two lines each. A press on them opens the card to read and answers
nothing. A rule that does not fit whole is not drawn, and the line counts it:
"2 rules ↓". In the strip nine cards and the piles lie in one row; the rules come
after the piles, beside them while there is room, and else under the cards, two side by
side. There every rule is drawn.
`e2e/supply.spec.ts` holds this, the least size of a Base of six players and of
one nine cells by three, and where the flight of a drafted and a drawn card
begins: a card that was scrolled out of view flies from the edge of the column.

**Sizes that follow the window** (`src/client/table/sizing.ts`). A list of media
queries, of which the first that matches decides, gives the width of a hand card
and the size of the table's text; Supply uses the same function.

| Window | Hand card | Text |
| --- | --- | --- |
| small, or under 760 px high | 64 px | 16 px |
| 760 to 800 px high | 73 px | 16 px |
| higher, under 80rem wide | 80 px | 16 px |
| higher and wider | 100 px | 16 px |
| at least 1760 px wide, 1000 px high | 126 px | 18 px |
| at least 2240 px wide, 1250 px high | 156 px | 20 px |

Without `matchMedia` a hand card is 110 px wide. In the last two windows the Base is
fitted with cells of at most 190 px instead of 135: a Base of up to three cards
keeps 135, and each further card allows 14 px more. In them a wider hand card would make the Base of six players smaller. The
text grows by `--text` on the table: every size in it is multiplied by that. A
dialog that opens from the table keeps its own sizes. The side columns grow with
the text and the lines of the log lie closer, so at 1920x1080 and 2560x1440 the
log breaks no line sooner and shows no fewer sentences than with 16 px.
`e2e/hand.spec.ts` holds the sizes, the tags and the least Base.

In a window 800
px high or less the gaps
shrink and the Base may be 5rem high. At 1280x720, 1024x768, 1440x900 and
1920x1080, with up to six seats and nine Supply cards, the seven regions
(Opponents, Supply, Base, Log, decision, hand, your counters) and the decision
bar's buttons lie inside the window and no two regions overlap
(`e2e/keyboard.spec.ts`). The zoom view shows the full card.

**A small window** (`src/client/table/Column.tsx`). A browser zoom of 200 % or 400 %
makes the window small in CSS pixels: 1440x900 becomes 720x450 or 360x225, and
1280x1024 becomes 320x256. The whole table does not fit there. `SMALL` in
`sizing.ts` names these windows: under 768 px wide, under 614 px high, or under
1024 px wide and under 900 px high, in pixels whatever the font of the browser. A phone
has its own table. In them the table has `data-column` and is one column in the order of the keyboard: the decision, your
hand, your counters, the Base, Supply, the opponents, what wins, the Influences,
the log, then Leave game, Help and the footer. The page scrolls down and never
sideways. The table starts at the top; a zoom during the game keeps the control that has
the focus in view.

- The decision stays at the top while the page scrolls, and takes half of the
  height at most. When its answers are on the table a button in it goes to the first
  of them, "Go to Supply ↓", and answers nothing; for a Steal it
  first shows a Base that has a Module to steal. What gets the focus stops clear of the bar: `useColumn` keeps `scroll-padding-top` at its height.
- The cards of the hand are 64 px wide and lie side by side in as many rows as they
  need, and pass under the decision. The names of the players and the answers take the lines
  they need.
- The Base is 60% of the window high and at least 16rem. The wheel over it scrolls
  the page; the buttons and the + and - keys enlarge it. "View Cy's Base" brings the
  Base into view.
- The log is at most 20rem high, or 70% of the window, and scrolls inside itself.
- After the game Show result, One more turn each and Back to lobby stay at the foot of the window.
- Over the table every dialog lies inside the window and scrolls. In a window under
  640 px wide or up to 400 px high the view of a card has its text first and the card
  under it, large enough to read. The result scrolls as a whole under 640 px wide or up
  to 440 px high, the dialog of a choice up to 300 px high. Choose one and now or later
  open with their text and the first answer in view. A page of the rulebook is as wide as
  Help, and Close stays in view.

Each style sheet has its rules for the column in one place, under
`[data-column]`. `e2e/desk-zoom.spec.ts` holds both sides of each limit. At
720x450, 640x512, 360x225 and 320x256 it holds that nothing is too wide, that the
decision stays, that Tab goes through the controls of a table with twenty cards in
the hand and of one after the game, each in view, and that a Draft, a Build, a Flip, a
Defence and a Steal send the right answer, by the mouse and by the keyboard; and that
every button and the last line of the dialogs can be brought into view. These are
windows of that size, not the zoom of a browser.

**A finger.** Where the first pointer is coarse (`COARSE` in `sizing.ts`) the
table has `data-coarse`, and the style sheets also use it for the buttons beside
the table. These controls then take a press on at least 44x44 px, and no two of
these areas overlap: the buttons over the Base, Help, Leave game and what stands
there after the game, the Deck and the Discard pile, the small Bases, the
answers on the panels, the names of the Influences, the buttons of the decision
bar but in a bar of 48 px, and those of the dialogs. With a mouse nothing changes.

| Control | How |
| --- | --- |
| Over the Base, in the footer, a pile | Drawn about as before. The press reaches into the air around the button, never onto another control or a card |
| Influences in this game | Each name 44 px high instead of at least 24 px. The log gives the height |
| Answer on a panel | Drawn at least 44 px high in a window over 800 px high, and 34 px from 720 px; your own, which has no counters above it, always 44 px. The small Base beside an answer is 44 px wide. For that the rail is 237 px wide under 1760 px and the Base has 2 px of padding at its sides; your column is 13.5rem wide from 72rem, and under 72rem the gaps between the columns are 4 px |
| Decision bar | 44 px high, or 40 px in the bar of 48 px. In the bar of two rows, 72 px, they are drawn 40 px high, those of a Build 32 px, and the press reaches over the end of the sentence and the padding of the bar to 44 px. No bar gets higher |
| Lower button in the rail | The press reaches over the counters above it, which answer nothing. So six small Bases for a watcher, and the answers in a lower window, stay in view |

The rules and the "3 more ↓" line in Supply, and
the links in the log and the footer keep the size they have with a mouse.
`e2e/desk-touch.spec.ts` measures the areas at 1180x820 and 820x1180, with six
players also for a target, a Flip and an exchange, and holds the size of the Base.
It does the same for the answers at 1024x768 and at 1180x750, a tablet whose browser
keeps its bars, and measures the piles beside three columns of Supply at 1366x768.

**The goal.** One sentence at the top of the right column, over the Influences of
the game, says what wins: "To win: 20 Credits, 10 colonists or 5 achievements, or
4 Influences in your hand at the end of your turn" (`src/client/table/Goal.tsx`).
The numbers are the view's `targets`, and the last part stands there only with the
Influence option and while four Influences win. With `goalsNeeded: 2` it begins
"To win, any two at once:" and has commas alone. `ownInfluences` gives no number
where four do not win, so no counter shows them as a goal. In a game with house
rules Help lists them and says that they count instead of the rulebook pages. It is always in view, for a watcher too. Each of the four numbers
has the badge and the word of its counter, your Influences too, so the sentence is also the legend of the
counters. Help begins with the same sentence and one on how a game ends, over the
rulebook pages, on the phone too. On the desktop the page picture and the rulings give up height to these
sentences, so Previous and Next stay in view. There Tab stops at the rulings too, which scroll on their own beside the
pages; in the phone's Help it does not. The phone's More draws the same `Goal`. The words, how far
a player is (`conditionsOf`) and the count of your own Influences (`ownInfluences`) are in
`src/client/words/goal.ts` for both tables. The goal, the Influences and the log share one place of the
grid (`.beside`): the log gives the height, and the Base and the decision give none.

**Tab order.** The document order is the tab order: the decision bar, your
hand and counters, the Base, Supply, the opponents, the names of the Influences in
the game, the log. The grid places the regions, so the order does not change what is seen: your counters follow
your hand in the order and are drawn in the right column. Every option can be
reached: an option that no card, Station or Module carries (its card is in no
hand or Supply, its target or the Station to exchange has no seat) is a button
in the decision bar.

**Dialogs.** A modal dialog (a choice, a private look at a hand, a zoom view
opened by the space bar, from the log, from the name of an Influence in the
game or by the button for a Station's other side, the leave confirmation, the
result) takes the focus when it opens, keeps
Tab and Shift+Tab inside it, pulls back focus that lands outside, closes on
Escape wherever the focus is, and gives the focus back to the control that had
it, or that was pressed to open it. When that control is gone, the focus goes to an open Defence or Order dialog
itself, else to the first control of the decision bar or the hand. When a dialog makes way for another, the last one to
close gives the focus back to the control that opened the first. Help that
closes over a dialog which arrived under it gives the focus to that dialog, and
when that one closes too, the focus goes to the control it had before both.
A hand you look at, the Discard pile, and a card that has a Close (one from the
log, the name of an Influence or a Station's other side), lie on a backdrop: a
press beside them answers nothing and leaves them open, with the focus inside,
and Close is 44 px high. Escape in the reader of a card of the Discard pile
closes the reader alone and gives the focus back to that card. A choice dialog or the result that arrives closes such
a card, which stays closed after it; a Station's other side closes for every new
decision of yours. A card opened by the space bar has no
backdrop, and a press beside it reaches the table, but for one of the Discard pile and in a small
window.
`src/client/cards/modal-focus.ts` holds the rules.
When dialogs overlap, only the last modal dialog in document order traps focus, and
one Escape closes only the last dialog of any kind. A zoom view that a hover opened
is one too: it takes no focus, but Escape closes it before the Discard pile it lies on, and
Help before it. The leave confirmation follows the table dialogs, and Help
follows both and stays active above them.

```
+-------------+----------------------------------+---------------+
| Opponents,  | Your Base   + - Fit | Supply     | Your counters |
| stacked:    |                     | (3 + N     | 12/20, 6/10,  |
| name,       |  The Base in focus: | cards)     | 3/5, 1/4      |
| Credits     |  yours, or an       |            +---------------+
| n/20,       |  opponent's when    |            | Influences in |
| colonists   |  you click it.      |            | this game     |
| n/10,       |  Pan and zoom.      | Deck n     +---------------+
| hand size,  |                     | Discard n  | Log           |
| achievements+---------------------+            |               |
| n/5, Orbs, a| What is asked of    | Rules of   |               |
| small       | you now             | Influences |               |
| Base        +---------------------+------------+               |
|             | Your hand, overlapping           |               |
+-------------+----------------------------------+---------------+
```

### Behaviour

`BaseView` draws the Station and Modules from each public Base. Its client-only
`layoutOf` follows R5.3: the top cell is `(x,y)`; the bottom lies below, left,
above or right as `q` turns from 0 to 3. The viewport fits on first display
and after its Base changes. Drag or arrow keys pan; wheel (not in a small window), + and - zoom; Fit
centres every card again. Whose Base it is, the zoom buttons and Fit lie in one
row above the viewport, so they cover no card. The same view draws a small, static preview under
each opponent's counters. Selecting that preview focuses the opponent's Base;
Your Base returns to the viewer's Base.

A Station lies with one side up, and R2.4 lets its owner know the other. While
the Terran Outpost side is up and the view carries `base.station.named`, the
full-size view has an "Other side" button in the row above the cards, named "Look at the other side of
your Station", or "Look at the other side of Bea's Station" on another
player's Base. It opens the zoom view of the named side as a modal dialog with
a Close button. The grid still draws the side that is up, and Orbs, colonists
and achievements still count that side. There is no button when `named` is
`null` (another player's never-Flipped Station), when the named side is up
(its other side is the Terran Outpost every Station shares), or in the small
previews. Looking sends nothing to the server, so no one can tell who looked.

- The view decides everything. The client renders `view` and offers the
  `options` of the pending decision; it holds no rules. A thing is
  clickable exactly when an option points at it.
- The table lists `influencesInGame` after the game starts, above the log, in two
  columns. A name is at least 24 px high, and a long one takes two lines.
  Each name is a button that opens its card with the printed text, also during
  a decision and at the final table. Reading answers nothing: the table under
  the card takes no press. A choice dialog or the result that arrives closes
  the card. A name the catalogue does not know is plain text.
  The open-game Lobby and Waiting screens have no selected list yet: it is
  picked at setup.
  The Kickstarter checkbox is enabled and defaults off.
- The Deck shows `deckTop` when public, otherwise a back. The Discard pile
  shows its last public card and opens the complete public pile in a dialog,
  "Discard pile · 15", the newest card first; a press on a card of it, or the space bar, opens the
  card with a Close, in every window;
  when the list is hidden it shows a back. Public pile cards use the same zoom
  view as other cards. A hidden pile closes its dialog. Both counts come from the view in picture and plain tables.
- Kafka (D14) marks each other Station as a button in the opponents rail;
  pressing it sends the option id. An Exchange redraws each Base from the
  next view. A priced Draft uses the option's label on its card button.
- Each decision kind has one fixed interaction. Build (D6): pick a Module
  in hand, the legal places appear as outlines on the Base, pick one, step
  through the placements that cover it, confirm; the price and the Orbs it forms are
  shown before confirming. Choices of a target (D9 to D11) highlight
  Stations, Modules or players. Defence (D12) is a dialog over the table.
- Target decisions (D9) mark only the players named by options, including
  your own seat when offered: first in the rail, or under your counters below
  64rem. Their buttons say the consequence and name each player in it; the accessible
  name goes on with the option's whole label.
  Flip (D10, `src/client/table/flip/Flip.tsx`) offers a Station button for
  each seat named by an option. It says whose Station it is, with "You:" before
  yours, and under that what it turns to: "Selene Labs → Terran Outpost", or
  "Terran Outpost → hidden side" for a side that your view does not name
  (R2.4). Where every option Flips one Station the button sends it, "Flip
  Bea's Station", and the bar has no button. Otherwise it is a toggle, and the
  bar's button is enabled only while an option Flips exactly the Stations
  chosen. It then says what it Flips: "Flip Bea’s and Cy’s Stations", "Flip no
  Stations", or "Flip 3 Stations", on one line whatever the names, so that the bar
  keeps its height. Its accessible name adds the engine's label
  where that differs. Choosing a Station moves no panel. Until then it says "Choose two Stations",
  "Choose one more Station" after the first, or "Choose Stations", and the sentence
  before it counts along: "Flip Stations. Choose one more.", "Flip Stations. Two chosen." With
  as many chosen as an option can Flip, the other Stations are disabled. An
  option without a list of seats of this game is a button of its own in the
  bar. What the options offer, the Stations chosen and "Choose one more Station" are in
  `src/client/table/flip/selection.ts`, and what a Flip does in
  `src/client/words/stations.ts`; the phone table shares both. Steal
  Module (D11) marks candidate Bases, focuses the first one, and puts each
  candidate Module's named option button on its card.
- Cards are small on the table (the hand 64 to 156 px wide, Supply 44 to 112 px,
  by the window). Hover, long press or the space bar opens the `w591`
  image, with the card's name and rules text from `cards.json` as real text
  beside it.
- Progress toward the three public victory conditions (Credits, colonists,
  achievements) is always visible for every player, since that is what
  players watch. The targets come from the view, because Welfare and
  Longevity move them (R12.7).
- Credits use a value ring with a marker that turns to the current value in
  250 ms. The current number and target remain real text and the group names
  both for screen readers. Reduced motion removes the marker transition.
- Influence progress is private. A player sees their own count of 4 when
  the Influence option is on and four Influences win (R15). For an opponent the interface shows the hand
  size and nothing about Influences: no count and no marker (R2.3). An
  opponent's Influences appear only when the end-of-turn win reveals them
  (R11.4), on the result screen. The interface never works a count out
  from the log.
- A Supply Influence shows its card and the printed text of its active Supply
  effect. D12 and D13 use dialogs over the table
  ([Screens](#screens)). D12 shows the Agent in the public play area and
  its printed actions from `cards.json`: the whole Agent, not which action is
  pending. Each D12 option also carries that public action, and its acting
  seat, which the title names. D13 shows the card of each effect. The result
  screen uses the public `influences_revealed` event to draw the winner's
  revealed cards.
- Events drive motion (`src/client/table/motion.ts`): a card moves from where
  it was to where it is in about 250 ms. `prefers-reduced-motion` turns motion
  off. No motion blocks input. With the fancy visuals on (see Moments below)
  it is the same motion with another look (`moments/flight.ts`): 460 ms, and
  at the middle of its way the card is 36 px over a straight slide, 14% larger
  and leans 5 degrees; a flying picture casts a shadow there. A card of the
  Deck and a Station that flips start seen from the edge and turn in depth.

  | Event | Motion |
  | --- | --- |
  | `card_drafted` | Supply to the hand, or to the drafting opponent's counters |
  | `card_drawn` | Deck pile to the hand, or to the opponent's counters |
  | `card_discarded`, `card_resold`, `agent_discarded`, `agent_played` | Hand or opponent's counters to the Discard pile |
  | `module_built` | Hand or opponent's counters to its place in the Base shown |
  | `station_flipped` | The Station turns over in place |

  The phone table uses the same hook, with two differences. No card moves
  there unless the fancy visuals are on: before the moments nothing moved on
  the phone. And every card flies as a picture over the table, for each region
  of the phone table clips or scales what is in it. A card drafted from the
  Supply, which the phone keeps in a sheet, leaves from the Supply button of the
  bar; an opponent's card leaves from and lands on that player's tab.

  The first render and a restored history do not move: `connection.ts` marks
  an update that brought a history as `restored`, and `Table.tsx` gives the
  table no news then. A card that lands
  in the hand is a button at its final place from the start; only the picture
  in it moves, by an inline `transform` with `pointer-events: none`. So a press
  on the place answers at once, and a press on what the picture flies over
  reaches that (`e2e/desk-choice.spec.ts`). A card that lands in a
  scaled or clipped region (a Base), or that has no box of its own at its end
  (a Discard, an opponent's hand), moves as a `pointer-events: none` ghost
  image fixed to the page: it starts on the card's old box, or on its seat's
  panel when the card was a hidden hand card, and it reads its destination
  every frame, so layout that settles during the move cannot leave it behind.
  The real card waits, hidden, until the ghost arrives. The boxes used as
  "where it was" are re-measured whenever the layout settles. A newer update
  ends the running motion and removes every inline style it set before it
  measures.
- Events drive moments (`src/client/moments/`,
  [decision 0013](../decisions/0013-show-events-as-moments.md)): an effect that
  shows what an event says, on a layer over the page.

  | Part | Does |
  | --- | --- |
  | `stage.ts` | `useMoments(root, news, cast)`. The layer is one `div` at the end of the page, fixed over the window at the level of the flying cards: under every dialog and sheet. It is `aria-hidden` and takes no press, for the log says each event in words. A performer gets its event and a `Stage`: `boxOf(key)` for where a card, pile, seat or a seat's credits is now; `show(element, keyframes, options)`, which puts an element on the layer and takes it away when its animation ends; `pulse(key, keyframes, options)`, which animates a part of the table where it stands and leaves nothing on it; `sparks(x, y, colour, count)`; and `later(ms, run)`. `joined(...casts)` gives an event that is in several casts each of its moments. A table may pass `covered`: while it says yes a moment is not shown and its sound still plays. The phone table says yes while a sheet or the reader is open, so nothing is drawn over a sheet about a table the player cannot see; no card flies then either. A stamped word is about as wide as what it is stamped on and at least 11 px high, and a second word on the same part goes under the first. A gain's number that has no room over the credits, as in a tab at the top of the phone, rises to them from below |
  | `queue.ts` | When each moment starts. The moments of one update start 140 ms apart, after those of the update before. None starts later than 1,200 ms after its update arrived, so a burst of updates never leaves the table behind the game |
  | `anchors.ts` | The names both tables give their parts: `data-card`, `data-pile`, `data-seat`, and `data-credits` inside a seat's panel. Card motion finds its boxes by the same names. On the phone table a seat is the player's tab, its credits are the counter in the tab, the piles are the Supply and Discard buttons of the bar, and the Supply button stands in for the Deck, which the phone does not show |
  | `cast.ts` | Every event that has a moment |
  | `flight.ts` | The two looks of a card's motion, plain and fancy, and `lookNow()`, which picks one when a motion starts. Card motion has one implementation and reads its numbers here |
  | `landing.ts` | `module_built`: as the card arrives, a ring in the credit colour opens around its place for 420 ms and fades. Where that player's Base is not the one shown, it opens around the player's panel. Sparks fly from the four corners as it touches the table, and the card gives to 96 % and springs back in 220 ms, with `scale`, so a Module that lies turned stays turned |
  | `credits.ts` | `credits_changed`, `credits_lost`, `shuttles_arrived`, `credits_stolen` and `card_resold`. `payments(event)` says who paid whom: a player and the bank, two players, or the Discard and a player. A coin flies for each credit, at most six, 55 ms apart and 520 ms long, on a way that bends: between the credits of two players for stolen credits, from the Discard for a Resell, and for the bank in from over the credits or out under them. The number with its sign, "+2" or "−3", comes up for 900 ms over the credits for a gain and under them for a loss, so the total stays readable; a gain's number waits for its coins. The credits swell for 380 ms, and sparks fly where coins arrive. The counters show the new total at once |
  | `throw.ts` | `thrown(element, from, to, options, stage)`: a thing that leaves one point and arrives at another on a way that bends. Coins, a stolen card and the lights below all fly with it. A thing that `fades: "late"` is whole until 85 % of its way |
  | `setpieces.ts` | What one player does to another. A word is stamped on the panel of the player it happened to, for 1,100 ms, so colour is never the only sign. `module_stolen`: the victim's panel lights up red and is stamped "Stolen", the card's picture flies in 700 ms to where the Module now lies, or to the thief's panel, which lights up in the credit colour. `credits_stolen`: the victim is stamped "Robbed"; the coins are those of `credits.ts`. `action_blocked`: a streak of light flies in 200 ms from the player whose action it was at the Influence in the Supply; an arc of a shield opens before the card on that side, with a flash and sparks where the streak meets it, and a shorter streak is thrown back in 160 ms; the card swells, and then the player is stamped "Blocked". Where that card is not on the table only the stamp is shown. `stations_exchanged`: two lights cross between the two players, and both are stamped "Exchanged". `hand_seen`: a light goes from the looker to the player whose hand it is, who is stamped "Hand seen"; no card is shown, also to the looker, whose dialog shows them |
  | `rhythm.ts` | The rhythm of the game and its end. `turn_started`: a band of light crosses the panel of the player whose turn it is, in 560 ms, and the panel lights up. `shuttles_arrived`: a streak comes down to the credits of each player it pays, and a shuttle lands in the scene (`scene/news.ts`); the coins are those of `credits.ts`. `supply_dealt`: each card comes up in its place, 70 ms after the one before, dim until its turn. `deck_reshuffled`: at most six card backs fly from the Discard to the Deck, which swells. `game_ended`: each winner's panel is stamped "Winner" and lights up five times with sparks along its top; once the result of the game lies over the table the sparks run along the top of that, and for as long the layer is drawn over it (`stage.over`). A game that a limit stopped shows nothing. `influences_revealed`: the player is stamped "Revealed". `extra_round_started`: "One more turn each" is stamped over the middle of the table |
  | `Held.tsx` | A card held up to be read: the large picture of the desktop's zoom view and of the phone's reader. A band of light, with a faint shade on both sides so that it shows on white paper, crosses it once in 900 ms as it is shown; in the reader that is when the card becomes the one that is read. In the zoom view the picture also leans towards the pointer, at most 7 degrees across and 4 along, and the light then lies where the pointer puts it. The light is `aria-hidden` and takes no press. With the fancy visuals off, or where the system asks for less motion, the picture is drawn alone |
  | `scene/` | The moon behind the table: the ground with its craters, the stars and Earth, drawn with three.js. `Scene.tsx` is the shell, which `Shell.tsx` draws on the table screen only. With the fancy visuals on it fetches `moon.ts` and the library, a file of their own, and draws on a canvas fixed behind the table, `aria-hidden`, that takes no press. Once the first frame is drawn the page has `data-scene`, and the table's own picture gives way to the scene under a veil of 46 %. It draws at most 30 frames a second, at most 1.5 device pixels to a pixel, and none in a hidden tab. The table keeps its own picture where the browser gives no WebGL, where the file does not load, when the graphics card takes the context away, and when fewer than 18 frames a second were drawn in the four seconds after the first 1.5, counted anew when the tab was hidden; the scene is then not tried again until the page is loaded anew. `looks.ts` holds the look as numbers: where the skyline, Earth and the Sun stand, and the colours of the ground in light and in shade. It is Dusk: a low warm Sun and a large waning Earth at the left. The scene shows two things of the game, which the table tells it through `news.ts` whether or not a scene is drawn. Your Base stands under the skyline, a little right of the middle: a Station with a mast, and a lit habitat for each Module of the player at this browser, up to 16; a light comes on or goes out in 1.5 s. A watcher has only the Station. When the shuttles arrive, one comes down for each player they pay, in 2.7 s, to the pad left of the Base, with dust for 0.65 s more; at most six at a time. While the scene is drawn the surface of your own Base in the desk table is clear, so that the place shows under the cards; another player's Base keeps its grey. The phone table gives its own picture up for the scene, under the one veil of the shell; there your Base's surface is nearly clear (22 %), and a tab that is not chosen is darker (92 %), so that Earth behind it leaves the red of the achievements readable |
  | `sparks.ts` | One canvas on the layer, made for the first spark and removed with the last. It is drawn only while a spark lives, about half a second. A spark is a short streak along its way |
  | `switches.ts`, `Switches.tsx` | The three switches of this browser. "Sound" rules all sound and is off at first: a page makes no sound that nobody asked for. "Fancy visuals" is on at first; off, the table is as it was before the moments: a card slides to its place and nothing else moves. "Background music" is on at first and is heard only while the sound is on; with the sound off it says "Plays when the sound is on". `localStorage` keeps each choice, under `lunar-base.sound`, `lunar-base.fancy` and `lunar-base.music`; where storage is blocked a choice lasts as long as the page. `fancyOn()` is the one question a moment asks: the player's choice, unless the system asks for less motion. Then that switch is off, takes no press and says "Off: your system asks for less motion". On the desktop table two icons stand before Help, in one group with it, so whatever moves Help moves them too. `SoundButton` is a loudspeaker, crossed out while the sound is off, with `aria-pressed`. `SettingsButton` is a cogwheel with `aria-expanded`: it opens "Fancy visuals" and "Background music" in a group named Settings, upwards where the group is at the foot of the page, and Escape, a second press or a press elsewhere closes it; Escape gives the focus back to the cogwheel. On the phone table the same two icons stand in the head of the More sheet, before its Close, each 46 px wide. The lobby and Help have no switch |
  | `sound.ts` | `play(name)` plays a sample with Web Audio. Nothing is fetched and no audio device is opened while the sound is off. A sample is fetched once, from `sounds/<name>.mp3`, and one that cannot be had is left out. The victory is no sample: it is `music/touchdown.mp3`, written for the game. Each has a level of its own, low enough that two at once do not distort, and cards and coins are played a little higher or lower each time. `play(name, lead)` starts a sound `lead` seconds later. A browser starts audio only inside a press or a key: switching the sound on wakes it and plays the sound of the switch, and `listenForSound` in `App.tsx` wakes it at the first press of a page that was loaded with the sound on. Switching the sound off suspends the device |
  | `voices.ts` | The sound of each event for the player of this browser, 19 sounds in all. Your own turn calls you, and another player's is silent. Cards slide, are placed, are shoved to the Discard, are dealt and shuffled; a Station flips. A gain and a payment of credits sound apart, and so do credits lost and credits stolen; a Resell is heard as its credit. A stolen Module, a blocked action, exchanged Stations and a look at a hand each have a sound, and so do the shuttles, the round of one more turn each and a victory. `game_started`, `box_chosen`, `text_deferred`, `influences_revealed` and a game that a limit stopped are silent. `leadOf` says how long after its event a sound is played: a Module is heard as its card touches the table, later with the fancy visuals, which carry it longer. The events of one update are 140 ms apart in the queue, so their sounds do not fall on each other |

  | `music.ts` | The background music, "Regolith Drift": `useMusic()` in `Table.tsx` plays it for as long as a table is open, the sound is on and the music is on, and only then is it asked for, from `music/regolith-drift.mp3`. It is an `Audio` element that repeats, so the browser plays it as it arrives and keeps none of it decoded; its sound goes through the audio device, which makes it quieter than the sounds. The piece is 144 s in three parts and is quiet at its ends, so the short silence of an MP3 there is a breath and not a gap. It starts from its beginning each time. A start that the browser refuses outside a press is tried again when the audio is woken (`watchAudio`) |

  The stage serves both switches, apart: an event with a moment or a sound gets
  a place in the queue; its moment is shown if the fancy visuals are on and its
  sound is played if the sound is on, at the same time. The phone table has the
  sounds already and no moment yet, so it offers no "Fancy visuals".

  The first render and a restored history show no moment and play no sound. Switching the
  fancy visuals off, and leaving the table, end the moments that run and those
  that wait. A moment never moves, hides or covers a control for a press: nothing
  waits for one.
- The table log keeps seat-projected events in arrival order and announces new
  lines politely. A turn is one heading in place of the engine's sentence, "Turn
  21 · Ann (you)" (`turnHeading` in `src/client/words/log.ts`, which the phone
  table uses too); a watcher sees no "(you)". The log follows the newest line
  until the reader scrolls up; then the line they read stands still, also when the
  divider below moves (`useLogPlace` in `table/log-place.ts`, without the
  browser's scroll anchoring). A line cut by the top edge is hidden at the end of
  the log and fades out while you scroll. While the end is out of sight, a button
  "Newest ↓" lies over the last line in view: a press jumps to the end, the log follows
  again and has the focus. It takes no room, and it is gone at the end, so it hides no line
  for good. For a finger it is 44 px high. A `turn_started` without a numeric turn
  or seat keeps its sentence. A named card opens in the zoom view. The full stop or comma after its name lies
  inside the link, so it never stands alone on a line; the accessible name is the
  card's. A choice dialog or the
  result that arrives closes that card. A line is cut at its
  card names before the player names go in (`sentenceParts` in `words/log.ts`, for
  both tables; two cards of one name go in the order of the event), so a player named "Depot" is never a link to that card. A private `hand_seen`
  event that arrives while the table is open opens one dialog of the seen cards;
  a look already in restored history stays in the log without reopening it.
  It stays open over a choice that arrives with it, because it is shown once.
  Closing the dialog leaves its sentence in the log. A public `hand_seen`
  event has no card list or dialog.
- A divider in the log of both tables, "Since your last choice", lies before the first event
  after the last choice of yours that the server accepted (`sinceChoice` of
  `useSinceChoice`). No event says that a choice was accepted: the hook keeps the
  length of the log when a choice is sent, and uses it once the game goes on from
  that decision. A refused choice leaves the divider where it was. A refusal does
  not name its decision, but `stale_decision` only comes after the update that
  went on from it: it takes back the last choice that seemed accepted and never
  the one on its way. A refusal and an update seen at once leave no divider. There is no divider before
  your first choice, for a watcher or in another game. A dropped connection or a
  replaced history takes it away until you choose again. When the event it lies at
  is let go, it heads the log.
- The page keeps the newest 200 events of a game (`MAX_HISTORY_EVENTS`), as many as the
  server sends on a resume, for a game may go on again and again. `GameState.dropped`
  counts the older ones, so that the place of an event plus this number never changes.
- Every option is a real button whose accessible name holds the engine's label, with
  player names. Where the button shows other words than the label has, the name begins with
  those, so that a player who speaks to the browser can say what they see: "Flip
  Bea's + Cy's Stations: Target Ann: Flip Bea's Station, Cy's Station" (`nameShowing` in
  `src/client/words/names.ts`). A Station to Flip is named by all that its button shows. The game can be played with the keyboard, and tests find controls
  by role and name. Colour is never the only sign: Orb colours are named
  in labels and in the Build bar's text; a card that answers the decision
  carries a tag with the verb and the price ("Play · 2"; "✓ Build · 1" once
  chosen, "Placing" on the preview of a Build), a place is a dashed outline, and a chosen Station has a double
  border.
- Designed for a desktop window of 1280 x 720 or larger and usable down to
  1024 wide. The picture table uses the whole width of a wider window. A
  phone gets the [phone table](#phone-table) instead.
- A plain table at `?plain=1` draws the same view as text, with one button
  per option and no images. It stays as a
  debugging aid; it needs no change when the engine gains a decision kind.

### Phone table

A phone gets its own table, `src/client/phone/`, which shares the data layer
and none of the picture table's layout
([decision 0012](../decisions/0012-give-the-phone-its-own-table.md)). A whole
game is played on it by touch, held upright or on its side: every card can be
read, every decision is answered beside what it is about, a Module is placed on
the stage, and the result leads back to the lobby. The
[concept](../working/mobile-take2/concept.md) holds the reasons and the
measurements. It is tested in Chromium with touch input only: no test runs
Safari or a real phone.

| Point | Behaviour |
| --- | --- |
| Which table | `shell.ts`: the phone table for a coarse pointer in a window under 768 px wide, or at most 500 px high (a phone on its side). `?shell=phone` and `?shell=desk` override it; `?plain=1` still wins. A tablet, a narrow desktop window with a mouse and a window without `matchMedia` keep the picture table, whose files and tests do not change. `Table.tsx` chooses, with the game's id as its key: another game starts with nothing sent, no sheet open and no event seen |
| Parts | Fixed, nothing scrolls up or down: seat tabs, the stage, the prompt, the hand, the bar. On a phone on its side the tabs and stage are the left column and the prompt, hand and bar a column of 330 px at the right. Every part, sheet and reader keeps out of a notch and the home bar |
| On its side | At least 560 px wide, at most 500 px high and wider than high (`SIDE_QUERY` in `shell.ts`; a unit test holds every style sheet to the same width). An upright phone whose keyboard leaves the page wider than high is none. The stage's header is one line (name, Orbs, hand size, achievements), with "Your Base" at its right on another player's Base; there, from 740 px wide, the Orbs and the hand size keep their place before a long name and the achievements; the hand shows whole cards; the Build bar stands at the foot of the right column, just over the bar, and the dots go while it is there. A sheet fills the right column from top to bottom (`useOnSide` in `shell.ts`), with Close at the left of its title, where no button of the prompt that sends lies under it. A decision's buttons stand at the foot of the column, away from the prompt's button that opened it; "Do not Build" is pinned there under a Build's list. Under 380 px of height the Supply's cards are smaller, so that a row shows with its names. The Base stays in view beside it, so the decision's sheet has no "Hide and look at the table": Close does the same. "Leave game?" asks in the left column. In the reader Close is at the left of the name, and at the foot in one row with "Other side" |
| Seat tabs | A tab list, you first, then the seats after you. Each tab shows the name and three numbers in their badge's colour: Credits, colonists, achievements. Each number has its badge beside it, or in a narrow tab a sign of 9 px over it, the badge's own picture made simple: a coin, a person, a double helix. The room inside a tab decides (`@container` in `phone.module.css`): signs up to 65 px, and up to 95 px while any player has a count of two digits. "you" stands beside your name in a tab with more than 65 px of room, whatever marks the numbers; in a narrower one only a screen reader gets it. So no number is told apart by its colour alone. On a phone on its side under 720 px wide, five or six tabs take the whole width and the right column begins under them. A tab has no `aria-label`: its name is what it draws, with words after each number that only a screen reader gets, "Ann you 2 Credits, 9 colonists, 2 achievements, deciding". A dot marks the player who decides. While you Steal a Module, the tab of every Base that holds a candidate has a cyan edge. A tab only shows that player's Base |
| Stage | One whole Base, fitted with cells of at most 104 px, drawn with `layoutOf` and `PhoneCard`. A card that answers your decision glows: one of your Base with a box of your main action, a Module to steal, or a Station to exchange. The header names it: "Your Base" in a white frame on blue, "Cy's Base" in an orange frame on purple, with the counters against their targets, the Orbs, the achievements and the hand size. Dots under it show its place among the players; another player's stage has "Your Base" in that row. Where two goals are needed the row also says "To win: two goals at once", but for a round of one more turn each, which says there how many turns are left, and after the end. Beside either line a phone on its side under 640 px wide has no dots. A long name keeps about six letters before the counters and Orbs give way |
| Gestures | `gestures.ts` reads pointers on the stage, which has `touch-action: none`. Under 10 px and 500 ms is a tap: on a card it opens the reader on that card, with the Base as its group. Each card is also a button that the keyboard opens. A sideways drag at the fitted size turns to the next or previous player after 60 px and stops at either end. Two fingers zoom up to three times about their middle; one finger pans while zoomed; "Fit" in the header returns, in the place of the counters, the hand size and the achievements, which give way while zoomed. The fit is held while fingers are down and worked out again when they lift, however they lift, so a new view never ends a gesture and a Base that grew meanwhile is fitted again. The first finger of a touch forgets any finger whose lift the browser lost, and a lost pointer capture counts as a cancel. A new size of the stage, as on rotation, returns it to the fit. On iOS Safari a swipe that starts within about 20 px of the left edge is the browser's Back, which a page cannot prevent; the tabs do the same without it. One pinch move draws the whole table again; measured at six times slower CPU with the largest Base, frames stay at 16.7 ms, so no transform is used during the gesture |
| Prompt | `Prompt`, 58 px high whatever it holds, so the stage never changes size under it while a game runs. Your decision: a cyan edge, one line per kind ("Choose a Main Action") and how to answer ("Tap a glowing card on your Base"), with at most two buttons at its right: the options that name no card ("Go on to the Main Action", "Do not Build"), which send, and "Choose…" ("List…" for a Build and for Steal a Module), which opens the decision's sheet, or "Open Supply" for a Draft or a Resell. While you Steal a Module and the Base in view holds none, the line names the Bases that do and the button is "Go to Cy". Another player's: "Cy is choosing a Main Action" and the newest log sentence, with player names for "Player N"; a tap on it opens the Log, but for 700 ms after the prompt stops being yours it takes no press, so a second tap on a button that sent opens nothing. After the game: "The game is over", who won, "Show result", "One more turn each" after a victory, and "Back to lobby". With all three the strip is 78 px high: who won stands over a row of the buttons |
| Decisions | `decision-model.ts` reads the view: the prompt's lines, the cards that answer and where they lie (an Agent or a Discard in your hand, a Draft or a Resell in Supply, a main action's boxes on your Base, a Module to steal or a Station to exchange on another's), the choices of each card, and the options that name no card. A card answers only by the reader's button: a tap on a Module to steal opens the reader, whose button names the Module and its owner ("Steal Rover from Bea"), and its place on the Base only when that owner has two of one name. Every other kind, an exchange too, and any option whose card the table cannot show is answered in the decision's sheet; when it can show none of them the prompt says "Choose from the list". The engine's labels name every button except a Flip's Confirm, with player names for "Player N" |
| Decision's sheet | `DecisionSheet`, whose body `decision-body.ts` chooses from the view. Choose one and now or later: the card in question 130 px wide (72 or 64 on a short screen) with its printed text as real text, and a button for each option; a tap on the card reads it alone at full size. A defence: the same with the Agent in play, "Bea played Double Agent" as the title, "You are a target." beside the card's name when that is so, and "Do not defend" last, as an outline; with no Agent in play the lines and the buttons stay. An order: each card with its first block of text over its own button, and between them "Bea resolves this effect." when another player does; a card that is found nowhere leaves the line and the button. A tap on the card opens the reader over the sheet, which sends nothing, and the sheet's buttons are held under it and wait anew when it closes. On a screen under 700 px high the text is cut to two lines, so that two cards and their buttons show whole at 360x640; a card that no group of the reader holds is no button, and its text is not cut. A target: a row for each player the options name, with the three counters and the hand size beside the button; an exchange shows the Station and its name there instead of the hand size. A Flip: a switch for each Station with the side it shows and the side it turns to ("its hidden side" while this view may not know it), both in its name, and one Confirm that says what it does ("Confirm: flip Bea’s and Cy’s Stations", "Confirm: flip your Station and Bea’s", from three on their number) and sends the option with exactly that set. With one Station to choose a tap on another moves the choice; with two chosen of two the other switches are disabled; while no option fits, a disabled button says how many to choose, "Choose two Stations" and then "Choose one more Station". Only where an option Flips none does it say that you may Flip none. A switch sends nothing, and the switches keep their state while the sheet is hidden. A main action's boxes stand under the name of their card and a Build's places under the name of their Module. A new kind, Choose one and now or later without their card, and a body whose player or seats the view lacks are the plain list of options. At the foot, 16 px from any button that sends, "Hide and look at the table" closes the sheet, for a finger that came down inside its own box, and the prompt's button opens it again; "Swipe up for more" stands in that gap when the body holds more |
| A seen hand | `look.ts` finds the latest `hand_seen` event with cards. When one arrives, `SeenHand` opens by itself once, as soon as no sheet or reader is open, before the choice that comes with it, which waits in the prompt. "Bea’s hand · 3" lists the cards as they were, and a tap opens the reader on them as a group. While nothing has happened since, "Go on to your choice" at its foot leads to the decision's sheet, whose foot leads back. Events that were there when the table was first drawn open nothing |
| Build | `BuildBar` and the outlines of `Places.tsx` on the stage, over `useBuild` and `build/selection.ts`, which the desktop shares. The Modules you can Build glow in the hand; "Build this Module" in the reader, a button that sends nothing, picks one and shows your Base. The stage is fitted around the Base and every place the Module may go to, each a dashed outline the size of a cell. A tap on a place lays the Module there, glowing; a tap on another place moves it, a tap on the Module turns it. When the fit would draw a place under 44 px, the stage zooms until it is 48 px, starts with the place nearest to the middle in view, one finger pans, and it brings the whole of the Module in view. While your Base shows places, a sideways drag does not change the player; the tabs do. The Build bar lies over the prompt and the hand, which keep their room, so the stage keeps its size. It shows the Module (a tap reads it), then "Oort Dome: tap a place" and the number of places, with "drag the Base to see them all" while one is out of view, or "Oort Dome here?" with the price, the Orbs formed and "way 1 of 2". Its buttons: Back (from the turn to the places, from the places to the hand; it waits 700 ms after the bar comes, so a second tap on "Build this Module" does not undo it), Turn, "Confirm Build", which sends the engine's option for exactly that placement and is the bar's only `CommitButton`, so it waits 400 ms after each place and turn, and "List…", which opens the sheet of every option with "Do not Build" first (at the foot on a phone on its side). No other control lies within 16 px of Confirm. On another player's Base the bar says "Oort Dome: return to your Base", before a place is chosen too, Turn and Confirm are disabled and R on a keyboard turns nothing. A long Module name is cut, never the words after it. The prompt's buttons are drawn new when Back returns to it |
| Sending | Only `CommitButton` sends, through the `Sending` that `Table` gives `PhoneTable` (see [Sent once](#sent-once)); a unit test fails when another file in `phone/` calls `send`. A button carries one decision id and one option id, and a press is dropped unless your pending decision has that id and that option. For 400 ms after it is drawn, or after it starts sending another option, a button is muted and drops presses; in a sheet or the reader for 700 ms, whoever opened it and also when a new decision fills an open one. A sheet, the reader and a new decision all draw their buttons new, so a finger already on its way, or a second tap on the control that opened a sheet or the reader, lands on nothing. A press counts only when the finger came down inside the button's own box, on a part that nothing covers, not where the browser moves a near miss to the nearest button, after it was armed, moved less than 10 px and lifted on it; the keyboard presses an armed button. A press is forgotten when the button waits again, when its finger lifts or a held mouse goes outside the box, and when no click follows the lift within 500 ms; the click's own pointer id is not compared, because a browser may give it another one than the touch had. After a press every button is disabled until the next decision. While the connection is down every button, in a sheet or the reader too, is disabled and a press sends nothing and closes nothing. When the decision may be sent again, the buttons wait anew. The table's own buttons, in the prompt and the Build bar, are held while a sheet or the reader lies over them and wait anew when it closes. A choice sent from a sheet or the reader closes it |
| Rest | When your decision arrives and the table is at rest (no finger down, no sheet or reader open, and the last touch either 600 ms old or the press that sent your own choice, which `CommitButton` and `arrival.ts` know by the time stamp of its `pointerdown`), a decision of a sheet opens its sheet, Steal a Module shows the first Base that holds a candidate, and any other shows your Base. Otherwise nothing moves, the prompt pulses three times (an outline with reduced motion) and waits for a tap. `atRest` in `ui.ts` is the one place of this rule |
| Hand | `HandDock`: your cards in a row that scrolls sideways and never overlaps: the top 92 px of each card at 70 px wide, its name as text under it. A row that fits is centred; one that scrolls starts at its first card. "Swipe for more" shows when the row holds more than it shows. While cards answer your decision and none of them is in view, a button at the edge of the row, "Pick →" or "← Pick", says on which side the nearest lies; a tap on it scrolls there and sends nothing. The row never scrolls to it by itself, because a card would move under a finger. Each card is a button that opens the reader. A card that answers your decision glows and carries "Pick", in Supply too. The label of its button is the card's name; "Pick" is a status beside it, `aria-hidden`, and the name says it after the label: "Investor, Pick: answers your decision". A watcher reads "You are watching" there. A row at its first card stays there when cards come, so a new first card is not left out of view by the browser's snapping |
| Bar | `NavBar`: Supply and Discard with their counts, Log and More, four buttons of one width. The label of a button is its word; the count over it is a status, `aria-hidden`, and the name says it after the label: "Supply, 5 cards". Each opens its sheet, and none sends. For 400 ms after the reader closes the bar takes no tap, because the reader's lower Close lies over it on a phone on its side; the keyboard works |
| Log | `LogSheet`: the newest 200 sentences with player names for "Player N", oldest first, under a heading for each turn. The divider "Since your last choice" lies in it as in the desktop's log; after more than 200 events it heads the sheet. The sheet opens at the divider when more has happened since than it can show, with "↑ more above" over it, and at the newest line otherwise. From then on it follows the newest line while it is at most 20 px from its end and no finger is down. "Swipe up for more ↓" shows under it when newer lines lie below, upright too. A sentence that names a card is one button as wide as the sheet: it opens the reader on the name that was tapped, or on its first card, and a swipe turns through the others it names |
| More | `MoreSheet`, titled "Game". In its head, before Close, are the loudspeaker and the cogwheel of the desktop table (see Moments). Then: what wins, in the desktop's sentence with the badge of each number, which is the legend of the signs on narrow tabs; a row for each player with the three counters against their targets, the achievements and the hand size, "non-human" or "away" behind a name, and for you, where four Influences win, how many you hold, which no row says of another player; the Influences in this game, each a button that reads the card; the turn and the version. At its foot, always in one place: "Rules help" (the desktop's Help dialog, how to win first, over the whole screen, with buttons for a finger), "Report a problem" and "Suggest a change" with the desktop's fields, and "Leave game". The page's footer is hidden under the phone table |
| Leave | `GuardedButton` has the guard of `CommitButton` (`usePress` in `press.ts`) and waits 700 ms wherever it lies. "Leave game" at the foot of More opens a dialog at the top of the screen with "Stay", which has the focus, and "Leave game", which sends `game.leave` once; so leaving takes two presses in two places. A dropped connection holds both and lets you leave again after it. A watcher has no Leave game. After the end "Back to lobby" leaves with one press |
| Result | `ResultSheet` opens by itself once for each end, as soon as no sheet or reader is open and no seen hand waits, also when a finished game is loaded again. The title says who won; a row for each player, the winners first, shows the score and the counters, a met target with a border and "✓", the Influences that a player revealed too; the winner's Influences show as cards when they won the game. "Explore the table" closes it and the prompt opens it again. "One more turn each" and "Back to lobby" are in both, with the guard of `GuardedButton` |
| Cards | `PhoneCard` draws a card with the desktop's `Card.module.css`, from the w591 image when it is drawn wider than 120 px or in the reader and from the w240 one otherwise, which lies under the w591 one while it loads; it can also fill the width of its box. `Card.tsx` does not change. The table, the sheets and the reader have `-webkit-touch-callout: none`, card images take no pointer events and the table prevents `contextmenu`, so a long press opens no image menu. The table has `touch-action: manipulation`, so quick taps never zoom the page; the stage keeps `none` |
| Reader | `Reader`: a modal dialog over the whole screen, in a portal. One card at reading size: as wide as the screen less 24 px or half the height left by its header and its foot, 346 px at 390x844 and 242 at 360x640, from the w591 image and always upright. The header names the card, its group and its type ("Your hand · Module"), with "Text" and a round Close. Under the card "4 of 5 · swipe for the next card"; at the foot Close at the left, always in the same place, with "Other side" over it for a Station. When the card answers your decision, the buttons that send it stand at the right of Close in the engine's order, named by its labels ("Draft Asteroid Grinder", "Shackleton: Build x2, Draw"); a card that left its group has none. It opens on a card of a group: your hand, Supply, the Discard from its top card down, or a Base, Station first; or the cards a line of the Log, the result, the Influences of the game or a decision's sheet names, from which nothing answers. The browser's own scroll snapping turns through the group, one card a page, and the arrow keys do the same; the row of cards takes the focus after the header's buttons, unless it holds one card; only the cards next to the one in view load their image. "Text" shows the name, the type and the printed text as real text in place of the card. A Station of a Base has "Other side", shown when the view may know it. Both Close buttons and Escape close it, and the focus returns to the card it opened from. On a phone on its side the card stands at the left, its text beside it, and the header and buttons in a column at the right |
| Held card | The reader holds its card by instance. When an update takes the card out of its group, the reader keeps showing that card alone, says where it went ("This card is now in the Discard", or "This card has left your hand" when the view cannot see it), and never puts another card in its place. While a finger (or the mouse) is down on the cards, and until their scroll settles (`scrollend`, or 150 ms without a scroll event), the reader keeps the list as it was when the finger came down; an update meanwhile is drawn after, with the open card brought back into view or shown alone if it left |
| Sheets | `Sheet`: a bottom sheet in a portal, at most 70% of the height, with a handle, a title and a round Close. It closes by Close, a tap outside, Escape or a drag of 80 px down on the header beside Close, and is a modal dialog with the focus rules of `modal-focus.ts`. The table keeps one mounted and changes what it holds, so the focus returns to what opened the first. "↑ more above" shows under the title when rows lie above, and on a phone on its side, and in the Log held either way, "Swipe up for more ↓" when rows lie below, in a row of its own under the body, which stays as long as the body scrolls. Both take the touch: a tap on one does nothing, also where a button lies under it, and a swipe on one scrolls the body. One that opened by itself rises for 150 ms, not with reduced motion. One that opened by itself, and the Log, More and the result however they opened, takes no touch for 700 ms: its layer catches every one (`data-settling`), and a finger that came down meanwhile and lifts later does nothing either; the focus and the keyboard work. Log, More and the result do so again when the reader over them closes. While open it never gets lower, so a card in it never slides down under a finger when its content shrinks; turning the phone starts anew, and it never keeps more than 70% of the window; a foot, such as the Supply's Deck and Discard, is pinned under the body that scrolls. `CardGrid` lays cards out at least 74 px wide, four columns on a phone held upright, each with its name as text, and a tap opens the reader. Supply shows its cards, the Deck's count and the Discard's top card with its count; during your Draft or Resell its title says "pick a card to Draft" and the cards you may take glow with "Pick"; the Discard's button opens the Discard's sheet in its place. The Discard's sheet lists the pile from its top card down; a face-down Discard shows a Deck back, its count and no list; an empty one says so |
| Short screens | Under 700 px of height in portrait the stage's header is one line (name, Orbs, achievements), the row under another player's Base is 48 px, and the hand shows 62 px of each card. Under 420 px, as in half a split screen, the hand shows 31 px of each card and one line of its name without its label, the prompt is 52 px high, and "Your Base" stands in the header, so that the stage keeps about 50 to 90 px |
| Refusals | What the server refused shows for four seconds as a line at the top, over the seat tabs, because the desktop's place for it is over the bar. On a phone on its side it stays over the left column. A tap on it does nothing, and it never lies over a button that sends |
| State | `ui.ts`, a pure reducer local to the table: the seat shown, the camera, the open sheet, and the reader's group and card instance. It also names the cards of each group in the reader's order and finds the group a card lies in now. It never reaches the server |

`e2e/phone-table.spec.ts` drives the table with touch input through the
Chromium DevTools protocol (`e2e/phone/touch.ts`) against a stand-in server:
tabs, swipes, a pinch, a pan, a new view during a drag, a Base that grows
under a resting finger, and no `game.decide` from any tap, the reader and the
sheets included. `e2e/phone-read.spec.ts` opens the reader from the hand, a
Base, Supply and the Discard, swipes through a group, closes it each way with
the focus returned, shows the text view and a Station's other side, keeps a
card an update took away, shows a face-down Discard, and checks the long
press and the fit on a new size.
`e2e/phone-decide.spec.ts` answers each of the 14 kinds of
`e2e/phone/decisions.ts` by taps alone and counts one `game.decide`, taps every
tab and card of each without a send, and checks what take 1 got wrong: a Supply
card that slides under a finger, a button that appears where a finger is on
Close, the tap that opens the reader, an update of Supply under the reader, the
400 ms wait, a second tap on what opened a sheet or the reader, a second press, and rule 6 with a sheet open and a finger down.
One test presses too early in real time, with no clock held, in the prompt, a sheet and the reader.
It also follows the hand's marker to a card out of view.
`e2e/phone-choices.spec.ts` answers the bodies of the decision's sheet, a Flip of two of six
Stations and a sheet hidden and opened again among them, steals a Module on its Base, reads a seen
hand card by card, taps 4 px outside every button that sends in each body, and double-taps, at
360x640, 390x664, 390x844, 844x390 and 750x340 (`PHONES`), every control that opens a sheet or changes one. Those double taps hold the
page's own clock still (`clock` in `e2e/phone/touch.ts`), so the 60, 450 and 640 ms between two taps
are exact and take no real time.
The same file looks for anything drawn over a button that sends which lets a tap through, in every
body at three places of its scroll at four sizes, the prompt, the reader, the Build bar and Leave game with a
refusal shown, and taps across the sheet's labels: nothing is sent.
`e2e/phone-rest.spec.ts` holds rule 6 of the concept at the five sizes: a decision that
follows a choice sent from the prompt, a sheet or the reader opens by itself, one that follows any
other touch pulses, a second tap on a prompt's button opens nothing when the turn passes, and a sheet that opened by itself takes no tap at 60, 350 or 690 ms. It also
sends again after a refusal and in another game.
`e2e/phone-more.spec.ts` double-taps every control of the bar, the Log and More, leaves a game with
two presses, taps the bar where the reader closed, opens Help, reads a card from the Log, opens the Log at the divider of your last choice, checks that no opponent's Influences show before
the result, and reads, closes, reopens and leaves the result.
`e2e/phone-side.spec.ts` covers a phone on its side at 844x390 and 750x340: what lies in which
column, a double tap on each control that opens or closes a sheet or the reader over a prompt that
sends, a phone turned both ways with each sheet open, with a Module placed and with the reader's button
that sends, the Supply's names and an upright table in low windows, and that
nothing to press lies under a notch or the home bar. `phone-decide` answers the 14
kinds there too.
`e2e/phone-lobby.spec.ts` goes by touch from the Name screen through the Lobby and Waiting into a
game on the real server at the five sizes, and taps again where a game was left, 60 to 690 ms after
each way out: nothing is created, joined or changed.
`e2e/phone-game.spec.ts` plays a whole game against the real server and its built-in players by taps
alone, from the Name screen to the result and back to the lobby, at 390x664 with one of them and at
844x390 with two. `e2e/phone/play.ts` is the player: the built-in maker chooses from the view the
server sent, and the driver finds that choice on the screen in the prompt, the reader, a sheet, a
Flip's switches or the stage, so it plays whatever is dealt. The way in, the first eight decisions
and the way out run in real time; for the rest the page's clock is held and moved on by hand, with
the same waits. The test compares every `game.decide` on the socket with what was meant, once each
and in order, and wants no refusal and no page error. It stops with a failure after 150 decisions.
`e2e/phone-build.spec.ts` places a Module of a real offer: Module, place, Turn
and Confirm send one option, places and the preview send nothing, Back steps
back, the sheet with Do not Build opens at each step, a near miss, a double tap
on "Build this Module" and Confirm on another Base send nothing, and with places over
more than 11x11 cells every one is at least 44 px and comes into view by panning. The bar says to
drag the Base only while a place is out of view.
`e2e/phone-shots.spec.ts` draws your Base and an opponent's for the three
fixed games of `e2e/phone/games.ts` (early, late, six players) at 360x640,
390x664, 390x844, 844x390 and 750x340, the late game zoomed at 360x640 and
390x844, the reader on a Module, an Influence, a Station and an Agent and its
text view, Supply with 5 and 12 cards and the Discard with 40, the prompt of each kind,
the decision's sheet with 3 and 12 options and for a main action, the reader
with one, two and three buttons, a Build from the hand to Confirm with one turn
and three, with the widest offer, with three Orbs and on another Base, Supply during a Draft, a long name and the bar
after the end, each body of the decision's sheet with its longest label and six players, Steal a
Module and a seen hand, the Name, Lobby and Waiting screens, and the table, a sheet, the reader and
the lobby around a notch, into `test-results/phone-shots/`. The pictures
are evidence for a reviewer, not a baseline, and the picture run asserts nothing that another
spec does not, so `playwright test` and `npm run check` leave it out: `npm run shots` draws them
(`playwright.shots.config.ts`). `npm run shots:motion` draws what a still picture cannot show:
`e2e/motion-strips.spec.ts` holds the page's clock, steps it, sets every animation to the time of
its frame (`e2e/strip.ts`) and writes each motion as a sheet of frames to
`test-results/motion-strips/`. The games are played by the
built-in players from fixed seeds; the late game is the game of the
concept's mockups.

## Tests

Engine and protocol behaviour is written test first. The
weight is on the engine, where a test runs in milliseconds with no browser.

| Layer | Tool | What it proves |
| --- | --- | --- |
| Rule tests | Vitest | One or more tests per rule, named by rule number ("R7.9 Resell …"). Small hand-built states |
| Rulebook examples | Vitest | The pictured examples of the rulebook, the sample turn of pp. 27 to 30, examples E1 to E4 and the victory cases of section 11. `src/engine/rulebook.test.ts` holds p. 12, 18, 20, 32 and the sample turn, in tests named by printed page; `placement.test.ts` holds p. 23 and 24. A case where the engine and the book disagree is a `test.fails` named with its question number |
| Scenario replays | Vitest | Whole games as `(config, seed, choices)` files with the expected result |
| Properties | Vitest + fast-check | Random legal games for 2 to 6 seats and both options: no error; cards are conserved; Credits never negative; no two cards share a cell; every joint is legal (R5.11); the game ends, or reaches the turn limit or the step budget; replay gives the same states and events. `src/engine/properties.test.ts` plays 20 games in each of the four Influences/Kickstarter combinations with a fixed fast-check seed, checks every state a game stops in, and prints the largest `turn.work` for each configuration. Every combination verifies that all seat counts from 2 to 6 are exercised. `src/engine/extra-round.test.ts` goes on twice after the victories of 60 random games, with every mix of options and house rules, and checks with `testing/extra-round.ts`: one turn each in order, no end before the last, every card kept, no Shuttle paid twice, one count, and no view that names a hidden card |
| Termination | Vitest | The Entropic Cascade cycle ends in `step_limit` with no winner and replays to the same result; a long finite chain of forced steps (nested Entropic Cascade and Discard all) finishes below the budget; `src/server/room.test.ts` starts two rooms through one session router: building Bacon Printer with only Cascade left in hand starts the forced cycle, both seats receive `step_limit` with no winners, and a decision sent immediately afterward to the other room receives its update within one second (real elapsed time) |
| Hidden information | Vitest + fast-check | The tests in [Hidden information](#hidden-information) |
| Protocol | Vitest | Every message schema accepts its examples and rejects malformed input |
| Server | Vitest | Lobby, start, decide, errors, disconnect, takeover and resume through the in-memory `Connection`; one test over a real socket on `127.0.0.1` |
| Bots | Vitest | Built-in maker: total, deterministic, beats random. Every maker gets the seat's events: Spybot.py with the defence declined and accepted, Blood Moon, and no other seat gets the cards. Jev adapter: prompt snapshots; six-seat Flip any number and a large hand; every failure row of the table above, with a stub `fetch` and fake timers |
| Client | Vitest, Testing Library, jsdom | Each decision kind renders its options and sends the right choice, from view fixtures |
| Browser | Playwright, headless Chromium | A few whole flows against the real server with seeded bots: name, create, join from a second tab, Draft from Supply, Build by Module, place and Confirm, play to Result, reload and resume. One short flow keeps the plain table. The phone table has its own specs, most of them against a stand-in server, and one whole game by touch on the real one; see [Phone table](#phone-table). Goal for all of them: under 7 minutes |
| Accessibility | Playwright, `axe-core` | `e2e/accessibility.spec.ts` reads every kind of screen at 390 px (phone, touch), 1440 px (mouse), 1180 px (tablet, touch) and 320x256 (1280x1024 at a zoom of 400 %): name, lobby, waiting room, the table early, late, with six players and while you wait, each of the 14 decision kinds, a Build with its preview, the dialogs and sheets, on the phone also the sheets and the reader with the button that sends an answer, and the result. The plain table (`?plain=1`) is left out: it is a debugging aid. No screen may break a rule of WCAG A or AA up to 2.2, and there is no list of exceptions. It shows the screens one after the other on one page and waits until nothing moves and no button is faded. axe cannot decide the contrast of text over a gradient or a picture; `src/client/styles/tokens.test.ts` holds the light text on the dark colours |
| Assets | `assets:verify` | Images and manifest agree with `cards.json` |

`src/engine/scenarios/` pins eight complete built-in maker games: three base
games at 2, 4 and 6 seats, two with Influences, one with Kickstarter Stations,
and two with both options. Each JSON file stores the config, seed, every
choice, result, final turn number, SHA-256 of `JSON.stringify` of the final
engine state, and the victory conditions met by the winners. The test replays
the choices without consulting the maker, checks every expected field, and
prints each file's ending. A changed rule must be named in the commit that
updates a scenario. To record or update one file, run
`npm run scenario:record -- '{"seats":2,"influences":false,"kickstarter":false}' '<seed>'`.
The recorder gives each seat only its view and last 200 projected events, as
the room does, and stops at the server's 300-turn limit if no result occurs.

No test uses the network. A Vitest setup file (`test/setup.ts`) removes
`TYPESAFE_API_KEY` from the environment and replaces `fetch` and socket
connects with guards that fail the test for any host other than the local
loopback. The loopback is allowed only to reach the server under test.
That guard lives in the Vitest process. The browser tests start their own
server and browser, so they have their own: the server is started with an
empty `TYPESAFE_API_KEY`, which counts as none, and every page refuses an
HTTP request or a WebSocket to a host other than the loopback and fails its
test, and no page can register a service worker.

### The check commands

```
bash scripts/validate
npm run check
```

`scripts/validate` is the gate. It needs no browser and no network. It
prints the elapsed time of every step and the total, and stops at the first
failure. `npm run check` runs `scripts/check.sh`, which runs the gate with
`--browser`: the same steps, then the browser tests.

| Step | Command |
| --- | --- |
| Format | `prettier --check . --cache --cache-location .cache/prettier` |
| Shell | `shellcheck` on every tracked shell file |
| Lint | `biome lint .` |
| Types | `tsc -p` for each `tsconfig.json` |
| Data | `scripts/validate-cards.sh`, `npm run assets:verify` |
| Tests | `vitest run` |
| Build | `vite build` |
| Browser (`npm run check` only) | `scripts/start.sh --prepare`, then `playwright test` |

`start.sh --prepare` installs dependencies and stops, so the
`npm start` that Playwright runs never reinstalls under a running test.
`playwright.config.ts` starts the game on port 4791 with `LUNAR_SEED`,
`LUNAR_BOT_DELAY_MS=0`, `LUNAR_TAKEOVER_DELAY_MS=1000` and an empty
`TYPESAFE_API_KEY`, and uses the Chromium Playwright already has in its
cache. If that Chromium is missing the browser step fails with a message
that names it; the tests never download a browser. Install it with
`npx playwright install chromium`. Run one check at a time: the browser
tests own port 4791. In `.github/workflows/validate.yml` they run in three
parts at once (`--shard`, split by file), each with one worker and a limit of
15 minutes; the job `browser`, which the ruleset of `main` asks for, passes
only when every part has said that it passed. `.github/workflows/release.yml` runs them whole. A
probe of a wait belongs on the page's held clock (`openHeld` in
`e2e/server.ts`), not on real time. A spec that shows a scripted game opens it with the
stand-in server of that file, on the desktop table too. The specs of the phone table against
the stand-in server run as the Playwright project `quick`, whose Chromium draws
with no limit of 60 frames a second, so the taps between two checks cost less;
no wait of the table counts frames. Every other spec, the whole phone
game among them, runs as the project `real` with the browser's own frame rate. `npm run
shots` runs `e2e/phone-shots.spec.ts` alone, which draws pictures for a
reviewer. Longer random runs are `npm run soak`, outside both
commands.

The suite runs at `/`. `e2e/base-path.spec.ts` starts a second server in its
own process under `/play/lunar-base` and loads the page, its files and its
socket there. `LUNAR_BASE_PATH=/play/lunar-base npx playwright test` runs the
whole suite under that path.

`npm run soak` plays 2,000 base games through the engine, rotating through
2 to 6 seats. `npm run soak -- --influences` enables Influences for all games.
`--kickstarter` enables Kickstarter independently; combine both flags for all cards.
`--games N --seed S` changes the count and seed. It reports
endings, mean and largest turns, largest `turn.work`, and elapsed time. If a
game throws, it prints its `(config, seed, choices)` replay tuple.

## Start

```
npm start
```

`scripts/start.sh` does this:

| Step | Detail |
| --- | --- |
| Check Node | Stops with a clear message below 24.15 |
| Install | Runs `npm ci` if `node_modules` is missing or the SHA-256 of `package-lock.json` differs from the one stored in `node_modules/.lock-sha256` after the last install |
| Build | Always runs `vite build`. It takes about a second, and no freshness test can then miss an input (a nested component, `cards.json`, the Vite configuration) |
| Serve | `node src/server/main.ts`: one process, one port, client and WebSocket together |
| Tell | Prints `Lunar Base is running at http://localhost:4780`, with `<base>/` appended when the base path is not `/`, and whether Jev is on |

- Nothing else is needed: no database, no container, no print files, no
  credential. With no credential every non-human player uses the built-in
  maker.
- To play with Jev: `TYPESAFE_API_KEY=… npm start`.
- To play alone: create a game with non-human players. To play together on
  one machine: open one tab per player. To let others on the network in:
  `HOST=0.0.0.0 npm start`.
- Development: `npm run dev` runs the Vite dev server, which proxies `/ws`
  to a game server on `PORT` (default 4780). Start that server separately
  with `node src/server/main.ts`.

## Image

The `Dockerfile` builds one image, `ghcr.io/plepicgames/lunar-base`, in three
stages on one Node.js 26 base image pinned by digest.

| Stage | Does |
| --- | --- |
| `build` | `npm ci`, then `vite build` with `LUNAR_BUILD` from the build argument |
| `runtime-dependencies` | `npm ci --omit=dev` |
| `runtime` | Holds only what the server reads, and removes npm and yarn, and corepack where the base image still has it (Node.js 25 and later ship none) |

`/app` in the image holds `package.json` (for `"type": "module"`),
`node_modules` without development packages, `docs/design/cards.json`,
`src/engine`, `src/protocol`, `src/bots`, `src/server` and `dist/client`.
Tests, fixtures, `src/client` and `tools/` are not in it; `assets/` is there
only as the copy Vite put into `dist/client`. Node runs the `.ts` files by
type stripping, so there is no compile step for the server.

The contract with the Deployment in `hannosirkel/deploys`:

| Point | Image |
| --- | --- |
| User | Numeric UID and GID 10001 |
| File system | Read-only root. The server writes only below `LUNAR_LOG_DIR`; the Deployment mounts a volume at `/var/lib/lunar-base/games`, which exists in the image and belongs to 10001. There is no `/tmp` volume and the server needs none |
| Process | `node src/server/main.ts` in exec form with an empty entrypoint: Node is process 1 and handles `SIGTERM` itself, as in [Health and shutdown](#health-and-shutdown). No init wrapper, because the server starts no child process |
| Port | 4780, when `PORT` says so |
| Settings | None is baked in. `HOST`, `PORT`, `LUNAR_BASE_PATH`, `LUNAR_LOG_DIR` and the others come from the Deployment. Without `HOST=0.0.0.0` the server listens on loopback only, and without `LUNAR_LOG_DIR` it cannot write a game log in the image |
| Base path | Any: the client is built with relative addresses |
| Build | `LUNAR_BUILD` is the Git commit, set once as a build argument. The client shows it and the server writes it into each game log |
| Labels | `org.opencontainers.image.source` (links the package to this repository), `revision` (the commit) and `licenses` (`LicenseRef-Proprietary`) |

`scripts/smoke-image.sh <image> [<build>]` runs an image under that contract:
user 10001, read-only root, no capabilities, a volume at the log directory,
`LUNAR_BASE_PATH=/play/lunar-base` and no Jev key. It requires `200` from
`/play/lunar-base/healthz` and from the index, exit code 0 within 15 seconds
of `SIGTERM`, no `EROFS` or `EACCES` in the output and, when a build is named,
that build in the start lines. The `image` job of `validate.yml` runs it on
each pull request and the `build` jobs of `release.yml` and `deploy-test.yml`
on the pushed digest.

### Release

`.github/workflows/release.yml` runs on a push to `main` that changes a file
the image is built from, and on a manual run from `main`. Its `paths` list is
a superset of the allow-list in `.dockerignore`: it holds every file the build
context admits, and also `Dockerfile`, `.dockerignore`, the two release
scripts and the workflow itself, which decide how a release runs. A promotion restarts
the single replica and ends the games in progress
([decision 0005](../decisions/0005-run-one-replica-with-recreate.md)), so a
merge of documents or tests alone does not run it.

| Job | Permissions | Does |
| --- | --- | --- |
| `validate` | `contents: read` | The gate and the browser tests |
| `gate` | `contents: read` | Refuses a ref other than `main`. Reads `scripts/update-gitops-digest.sh` from the pushed commit through the API and hands it on |
| `build` | `contents: read`, `packages: write` | Builds and pushes `sha-<commit>` with provenance and an SBOM, runs the smoke script on the pushed digest, scans the digest and fails on a critical vulnerability that has a fix |
| `promote` | none; environment `live` | Mints a GitHub App token for `hannosirkel/deploys` alone, checks out only that repository, runs the guard, runs `lunar-base/tests/manifests.sh`, schema-checks the rendered overlay with a checksum-pinned `kubeconform -strict`, pushes one commit that changes one file, and revokes the token, also after a failure. The token is asked for with `contents: write` only |

`scripts/update-gitops-digest.sh <digest> <overlay>` is the guard. It accepts
`sha256:` and 64 lower-case hexadecimal digits, not all zero. The overlay must
be `lunar-base/overlays/live` or `lunar-base/overlays/test` of a clean Git
checkout. The file must hold one
`images:` block with exactly the lines `name`, `newName` and `digest` for
`ghcr.io/plepicgames/lunar-base`, followed by a top-level key. It rewrites the
`digest:` line and nothing else, and changes nothing when the digest is
already there. `test/update-gitops-digest.test.ts` covers each refusal.

The workflow-level `concurrency` group lets one release run at a time. The
promotion job holds no code of this repository except the guard, and the
build job holds no credential for `deploys`.

### Test

`.github/workflows/deploy-test.yml` promotes one pull request's head into the
test environment when the `deploy-test` label is applied
([decision 0011](../decisions/0011-add-a-test-environment.md)). Test is
`lunar-base/overlays/test` in `hannosirkel/deploys`: namespace
`lunar-base-test`, port 8142, Jev off, served at `/play/lunar-base` on the
shop's test hostname. It runs on `pull_request_target`, so it holds the base
repository's secrets while the head is untrusted.

| Job | Permissions | Does |
| --- | --- | --- |
| `gate` | `actions: read`, `contents: read`, `pull-requests: read` | Checks out nothing. Refuses a closed pull request, a base other than `main` and a head from a fork, and checks the event's SHAs against the API. Reads the guard from the `main` commit the workflow file came from (`github.sha`), not the pull request's possibly stale recorded base. Waits up to 25 minutes for `Validate` to pass on the head |
| `build` | `contents: read`, `packages: write` | Checks out the head by SHA. Builds and pushes `pr-<number>-sha-<commit>`, runs the smoke script on the pushed digest, scans it |
| `recheck` | `pull-requests: read` | Refuses if the pull request closed, its head moved or the label was removed during the build |
| `promote` | none; environment `test` | As `promote` in Release, but on the test overlay, with the commit `deploy(test): lunar-base PR #<number> <commit> <digest>` |

It shares Release's `concurrency` group, so a live and a test promotion never
write `deploys` at the same time.

## Limits and non-goals

| Not built | Why |
| --- | --- |
| Login, accounts, saved profiles | The product brief asks for no login yet |
| Games that survive a server restart | The game log makes it possible later |
| Spectators, chat, rematch button | Not asked for. The engine already takes `startingSeat` for a rematch (R3.2) |
| Timers for human players | Friends at one table. Only disconnects have a limit |
| Choices on the phone table | The phone table shows a game; the rows after P1 of the [take 2 plan](../working/mobile-take2/plan.md) let it read every card and answer every decision |
| Hidden timing | See [Hidden information](#hidden-information) |
| The all-16-Influences variant | A game uses exactly 8 Influences (Q23) |
