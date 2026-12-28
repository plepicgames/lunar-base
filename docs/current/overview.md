# Overview

This repository holds the online Lunar Base card game: one TypeScript code
base on Node.js 24.15 or newer, with its card data and artwork. A pure rules
engine decides everything. A small WebSocket server owns the games and sends
each player only what that player may see. A React client draws the table
from that view: a picture table for a desktop window or a tablet, and a table
of its own for a phone, held upright or on its side. Games live in the memory
of one process.

| Document | Holds |
| --- | --- |
| [`rules.md`](./rules.md) | The rules the engine implements, with rule numbers |
| [`architecture.md`](./architecture.md) | The engine, the protocol, the server, the non-human players, the client and the tests |
| [`open-questions.md`](./open-questions.md) | The points where the rulebook is unclear, and the reading chosen |

The repository builds the game's container image and promotes its digest
into the live environment, and a pull request labelled `deploy-test` into the
test environment; see [Image](./architecture.md#image). The
[plan](../working/publication/plan.md) lists the work that remains.

## Problem reports and suggestions

Problem reports and suggested changes are GitHub issues in this repository
([decision 0008](../decisions/0008-take-problem-reports-as-github-issues.md)).
The player chooses between two links, and each link opens its own issue form.
The form sets the label, and the label is the class of the issue:
`game-problem` is a bug, `feature-request` is a feature. A maintainer may
change the label at triage; see [`AGENTS.md`](../../AGENTS.md).

| Part | Does |
| --- | --- |
| `src/client/ReportLink.tsx` | Shows "Report a problem", "Suggest a change" and "Version …" in the footer of every screen. Each link opens its issue form in a new tab. In a narrow footer the version takes a second line |
| `src/client/report.ts` | Builds both links: `reportUrl(facts, kind)`, where `kind` is `problem` or `idea` and no other template name can reach the link. It fills the fields `game-id`, `turn`, `screen`, `build` and `browser`, the same for both. Every value is percent-encoded, and the user agent is cut so the link stays below 2,000 characters |
| `.github/ISSUE_TEMPLATE/game-problem.yml` | The form "Report a problem in the online game". It asks what happened and what the player expected. It adds the label `game-problem` and the title prefix `[game] ` |
| `.github/ISSUE_TEMPLATE/feature-request.yml` | The form "Suggest a change to the online game". It asks what the game should do and why. It adds the label `feature-request` and the title prefix `[idea] ` |
| Both forms | Hold the five fields above under the same `id`s, and a required check that the text holds no personal data |
| `.github/ISSUE_TEMPLATE/config.yml` | Allows blank issues. Sends questions about buying the board game to Plepic Games support |

- The game ID and the turn number are public: `game.update` carries both to
  every seat. Outside a game the links leave both out. `screen` is `name`,
  `lobby`, `waiting`, `table` or `result`.
- Neither link holds the seed, a hand, a session token or a player's name.
- The version is the value of `LUNAR_BUILD` when the client is built, or
  `dev`. The server writes its own `LUNAR_BUILD` in each game log's first
  line and in its startup output.
- A maintainer finds the game's log by its ID and replays it; see
  [`AGENTS.md`](../../AGENTS.md). The server deletes a log 30 days after its
  last write, or after `LUNAR_LOG_DAYS` days
  ([decision 0007](../decisions/0007-keep-game-logs-for-30-days.md)).

## Layout

| Path | Holds |
| --- | --- |
| `src/engine/` | The rules: state, setup, actions, resolution, victory with the [house rules](./rules.md#15-house-rules), one more turn each after it, per-seat views |
| `src/protocol/` | Message schemas (`zod`), view and event types, protocol version |
| `src/bots/` | The `DecisionMaker` interface, the built-in player, the Jev adapter |
| `src/server/` | HTTP, WebSocket, sessions, lobby, game rooms, game log |
| `src/client/` | The React application. `table/` is the picture table, `phone/` the [phone table](./architecture.md#phone-table), `words/` what both say, `moments/` the effects that show events on both |
| `tools/` | Image, sound and music pipeline, replay, soak run, scenario recorder, Jev probe |
| `assets/` | Derived images and their manifests |
| `docs/design/cards.json` | The card catalogue. The engine and the client load it |
| `e2e/` | Playwright browser tests |
| `test/` | Test setup: no network beyond the loopback address, no Jev key |
| `scripts/` | `validate` (the gate), `check.sh`, `start.sh`, `validate-cards.sh`, `smoke-image.sh` (runs a built image as the cluster will), `update-gitops-digest.sh` (the promotion guard) |
| `Dockerfile`, `.dockerignore` | The container image and the files it is built from |

Test files live next to the code as `*.test.ts` and `*.test.tsx`.

## Import boundaries

| Directory | May import | Must not use |
| --- | --- | --- |
| `src/engine` | Its own files and `docs/design/cards.json` | Anything else: no Node, DOM, timers, network, `Math.random`, `Date` |
| `src/protocol` | `src/engine` (types), `zod` | Node, DOM |
| `src/bots` | `src/engine`, `src/protocol`, `@typesafe-ai/sdk`, `zod` | `src/server`, `src/client`, DOM |
| `src/server` | `src/engine`, `src/protocol`, `src/bots`, Node, `ws`, `sirv` | `src/client` |
| `src/client` | `src/protocol`, React, CSS, `docs/design/cards.json` | `src/engine` code, `src/server`, `src/bots`, Node |

The boundaries are enforced twice, and both are part of the gate: each
directory has its own `tsconfig.json`, and Biome `noRestrictedImports`
applies per directory (`biome.jsonc`).

Node runs the `.ts` files directly by type stripping. That sets the code
style: no `enum`, no parameter properties, no namespaces, `import type` for
types, and relative imports that end in `.ts`.

## Commands

| Command | Does |
| --- | --- |
| `npm ci` | Installs the locked dependencies |
| `bash scripts/validate` | The gate: format check, `shellcheck`, lint, types, card data and image manifests, unit and integration tests, client build. No browser, no network |
| `npm run check` | The gate, then the Playwright browser tests |
| `npm run shots` | Draws the phone table's pictures for a reviewer into `test-results/phone-shots/`. Not part of the check |
| `npm run shots:desk` | Draws and measures the desktop table at eight window sizes, and draws the game at four sizes of a zoomed window, into `test-results/desk-shots/`. Not part of the check |
| `npm start` | Installs if needed, builds the client, serves the game on port 4780 |

A running server answers `GET <base>/healthz` with `200`, and with `503`
while it shuts down. `SIGTERM` or `SIGINT` stops it: each player is told that
the server restarts, and the process exits with code 0 within 10 seconds. A
second signal during that time exits at once with code 1; see
[`architecture.md`](./architecture.md#health-and-shutdown).

The print files the images were made from are not in this repository. The
image build commands read their location from the environment; see
[`README.md`](../../README.md#rebuild-the-images).

## Checks and governance

| Path | Holds |
| --- | --- |
| `.github/ISSUE_TEMPLATE/` | The two issue forms and their contact link |
| `.github/workflows/validate.yml` | `scripts/validate`, the browser tests, an image build and smoke run, secret scan over full history, workflow lint, link check |
| `.github/workflows/release.yml` | On a merge to `main` that changes the image: build, publish, scan and promote the digest into `hannosirkel/deploys` |
| `.githooks/pre-commit` | Secret scan of staged changes |
| `.gitleaks.toml` | The default secret rules, with two fixed test values allowed |
| `renovate.json` | Dependency updates from the shared preset |
| `README.md` | Ownership, visibility, commands, settings |
| `AGENTS.md`, `CLAUDE.md`, `.habit-hooks/config.toml` | Rules and generated coaching configuration for agents |
| `LICENSE`, `THIRD-PARTY-NOTICES.md` | Copyright and third-party licences |
| `docs/decisions/` | Decisions 0001 to 0013 |
| `docs/working/publication/plan.md` | The plan to publish the game |
| `docs/working/mobile-take2/` | The concept, mockups and plan of the phone table |
| `docs/working/desktop-from-phone/` | The plan of what the desktop table took from the phone, and what is left |
| `docs/working/visuals/plan.md` | The plan of motion, sound and the scene behind the table |
