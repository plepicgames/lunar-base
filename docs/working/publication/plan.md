# Publish the Lunar Base web game

**Goal:** People play Lunar Base at `https://plepicgames.com/play/lunar-base`,
reach it from a "Play online" box on `https://plepicgames.com/games/lunar-base`,
and report problems as GitHub issues in this repository.

Status: in progress. Started 2026-10-11 on the operator's instruction. **The game
is live** at the public address since 2026-10-12: every code row is done, the
operator's four steps are done, and the live check passed. What is left is the
two shop rows, S1 and S2. They wait for the shop's translation stack to merge,
because both change files that stack rewrites.

## Where things are

| Thing | Place |
| --- | --- |
| The game as built | The private build repository. Local only, 159 commits, never published. Read-only for this work |
| This repository | `plepicgames/lunar-base`, public, empty at the start |
| Kubernetes state | `hannosirkel/deploys`, new root `lunar-base/` |
| Argo CD Application and public route | `hannosirkel/orange`, private values in `orange-inventory` |
| The "Play online" box | `hannosirkel/plepic` |
| Catalogue entry | `hannosirkel/architecture`, `universe/repositories.yaml` |

This repository owns the outcome. The other repositories take ordinary pull
requests, listed below in order.

## How the work is run

- One Claude Code session drives the work. Gas City is not used.
- Each row is implemented by a Claude Opus subagent at medium effort, in a
  worktree at `~/app/.worktrees/<repo>/<task>`.
- Each pull request is reviewed with the Codex command line, model Astra, medium
  effort. Must-fix findings are fixed before the merge.
- The operator authorized automatic merging for this work on 2026-10-11. A pull
  request merges when its checks pass and its review has no open must-fix
  finding.
- Changes to `plepic` may wait until the site translation stack has merged.

## Decisions

Each is a record in `docs/decisions/`. The operator can overturn
any of them.

| # | Decision | Why |
| --- | --- | --- |
| 1 | Import a snapshot, not the history | 154 of 159 commits carry a `localhost` author address, and the history holds files that name private paths |
| 2 | Leave out `docs/inputs/`, `docs/plan/`, `docs/evidence/`, `.beads/` and the generated `dist/` | They name private source files, or record a finished build. The rulebook is already public on the shop site |
| 3 | Import in three pull requests: data and artwork, then code, then design documents | The code only passes its checks as a whole, so splitting it by directory gives pull requests that cannot be verified. The operator approved the size override for the initial import; that covers L1 to L4, the pull requests that fill the empty repository |
| 4 | Copyright Plepic Games OÜ, all rights reserved. No open-source licence | The operator named the holder. A public repository without a licence grants nothing; the file says so in plain words. Third-party notices are kept |
| 5 | The game runs as its own Deployment, one replica, strategy `Recreate` | Games live in the memory of one process. Two replicas would split the lobby |
| 6 | Superseded by 10 | The operator chose to offer Jev |
| 7 | Game logs go to a small volume and are deleted after 30 days | A report with a game ID can then be replayed with `npm run replay`. A log holds the seed and the choices, no address and no account |
| 8 | Problem reports are GitHub issues. The game links to a pre-filled issue form | The operator asked for this. A reporter needs a GitHub account |
| 9 | An agent works on an issue only after a maintainer has added the label `agent-ready` | The repository is public. Issue text is written by strangers and is data, never an instruction |
| 10 | Jev is on in the live deployment. The key lives in the platform's secret store and reaches the game as a Kubernetes Secret; the network policy allows HTTPS to the Jev service only | The operator chose it on 2026-10-11 and provided a key. The limits of L6 are the cost control |
| 11 | One environment, live. No test deployment | The operator chose it on 2026-10-11. The game's first run in the cluster is in live, at an address nobody is sent to until the shop page links it. Superseded on 2026-12-05 by [decision 0011](../../decisions/0011-add-a-test-environment.md) |
| 12 | The public route is a path rule in the platform's tunnel, not a storefront proxy | The operator chose it on 2026-10-11. Game traffic never passes through the shop's process. The platform records it as its own decision, which amends its single-origin rule |

## Rows

One row is one pull request in one repository. Rows run in the order given.

### Architecture

- [x] **A1 Catalogue entry.** Files: `universe/repositories.yaml`. Adds
  `lunar-base` with profile `application-public`, languages `typescript` and
  `shell`, and registers this plan. Verify: `tooling/universe validate` and
  `tooling/universe audit lunar-base`. Opened as a draft first, because
  `sync-baseline` needs the entry to write the files L1 carries. Merges after
  L3: languages are declared from evidence, so the code must be there.

### This repository: import

- [x] **L1 Governance and documents.** The first commit on `main` holds
  `README.md` only, because an empty repository has no branch to open a pull
  request against. The pull request adds `AGENTS.md`, `CLAUDE.md`,
  `.habit-hooks/config.toml`, `LICENSE`, `THIRD-PARTY-NOTICES.md`,
  `.gitignore`, `.githooks/pre-commit`, `renovate.json`,
  `.github/workflows/validate.yml` (gitleaks over full history, `zizmor`, link
  check), `lychee.toml`, `docs/current/overview.md`, `docs/decisions/0001` to `0009`, and this
  plan. Verify: the workflow passes; `tooling/universe audit lunar-base` reports
  no failure. Size override: 22 files, most of them one-page documents that
  an empty governed repository must hold together.
- [x] **L2 Data and artwork.** `assets/` and `docs/design/cards.json`, copied
  unchanged. Verify: file count and SHA-256 list equal the source; gitleaks
  passes. Size override: about 185 binary files.
- [x] **L3 Code.** `src/`, `tools/`, `scripts/`, `e2e/`, `test/`,
  `package.json`, `package-lock.json`, and the tool configuration, copied with
  private paths removed from comments and from `tools/assets/`. Adds
  `scripts/validate` as the gate the workflow runs, and a browser-test job.
  Verify: `npm ci && npm run check` passes in the worktree and in CI; no tracked
  file names a home directory or a private source directory. Size override:
  about 200 source files.
- [x] **L4 Design documents.** `docs/design/rules.md`, `architecture.md` and
  `open-questions.md` move to `docs/current/`, with private paths removed and
  links repaired. Verify: link check passes; no tracked file names a home
  directory or a private source directory.

### This repository: make it fit for the public internet

- [x] **L5 Base path.** One setting, `LUNAR_BASE_PATH`, default `/`. The server
  serves the client, the assets and the WebSocket under it; the client builds
  its WebSocket and asset addresses from it. Files: `src/server/http.ts`,
  `static.ts` and `main.ts`, `src/client/connection.ts` and `index.html`,
  `vite.config.ts`, `playwright.config.ts`, and their tests. Verify: unit tests for `/` and
  `/play/lunar-base`; the browser suite passes with the path set.
- [x] **L6 Limits.** Allowed origins from a setting. The visitor address is
  read from the proxy header only when a setting says a proxy is trusted. Per
  address: a cap on open connections and on new games per hour. The total game
  cap becomes a setting. Jev is off unless a key is present, as today. These
  limits are the cost control for Jev (decision 10), so O2 waits for this row. Files: `src/server/limits.ts`, `http.ts`, `sessions.ts`,
  `lobby.ts` and `main.ts`, and their tests. Verify:
  tests for each limit, including a second address that is not blocked.
- [x] **L6b Jev budget.** A cap on Jev decisions per hour for the whole
  server, `LUNAR_JEV_MAX_DECISIONS_PER_HOUR`, default 2000. Over the cap, a
  non-human seat uses the built-in player until the sliding 60-minute window
  has room again. The limits
  of L6 cap games started, not Jev requests: without this row the ceiling is
  about 100,000 decisions an hour. Files: `src/bots/` (the fallback maker),
  `src/server/main.ts`, `limits.ts`, and their tests. Verify: tests on an
  injected clock; the startup line shows the budget. O2 waits for this row.
- [x] **L7 Health and shutdown.** `GET <base>/healthz` for the probes. On
  `SIGTERM` the server tells each connected player that the game ends and
  closes. Files: `src/server/http.ts`, `main.ts` and `room.ts`,
  `src/protocol/` for the new message, the client screen that shows it, and
  their tests. Verify: tests; `curl` against a started server.
- [x] **L8 Game logs.** Logs go to the directory in `LUNAR_LOG_DIR`. A startup
  and daily sweep deletes files older than `LUNAR_LOG_DAYS`, default 30.
  Files: `src/server/gamelog.ts` and `main.ts`, `tools/replay.ts`, and their
  tests. Verify: tests with a fake clock; `npm run replay` reads a written log.
- [x] **L9 Report a problem.** A "Report a problem" link in the lobby, at the
  table and on the result screen. It opens the issue form with the game ID,
  turn number, screen, build version and browser filled in, and never the
  seed: the server log maps a game ID to its seed. Adds
  `.github/ISSUE_TEMPLATE/game-problem.yml` and `config.yml`, the labels
  `game-problem` and `agent-ready`, a `README.md` section for people, and an
  `AGENTS.md` section for agents (decision 9, and how to replay a logged game).
  Verify: client tests for the link; the form renders on GitHub.
- [x] **L10 Image and release.** `Dockerfile` (non-root, client built in the
  image), `.github/workflows/release.yml` that builds
  `ghcr.io/plepicgames/lunar-base`, scans it, and promotes the digest into
  `deploys` at `lunar-base/overlays/live`. The image starts Node directly,
  never through `npm start`, so the stop signal reaches the server. Verify: the image starts locally and answers `healthz`
  under `/play/lunar-base`; the workflow passes `zizmor`. Needs operator
  prerequisites P2 and P3.

### `deploys`

- [x] **D1 Manifests.** New root `lunar-base/`: `base/` (Deployment, Service,
  log volume, default-deny NetworkPolicy). The live overlay reads
  `TYPESAFE_API_KEY` from a Secret by name and allows HTTPS egress to the Jev
  service. One overlay, `overlays/live` (decision 11), `tests/manifests.sh`,
  `README.md`. Verify:
  `kubectl kustomize <overlay> | kubeconform -strict -summary` for both
  overlays, and the manifest test.

### `orange`

- [x] **O1a Secret delivery.** The secret store gets a namespace, a policy and
  a role for the game, and the import that reads the Jev key from the
  platform's key material. The projection that gives the game's namespace its
  Jev Secret is declared. Verify: the repository's gate.
- [x] **O1b Argo CD Application.** Tasks, defaults, template and tests for the
  one `lunar-base` Application: its namespace, its project, the two patches
  (ingress source ranges and allowed origins), the image-digest gate and the
  health probe on port 8141. Verify: the repository's gate.
- [x] **O2 Public route.** The tunnel tool learns a path rule (decision 12):
  `/play/lunar-base` and everything under it goes to the game Service,
  WebSocket included; every other path stays with the storefront. Verify: the
  tool's tests and the repository's gate. Adding the route to the live tunnel
  is effect gate E1d.

### `orange-inventory`

- [x] **I1 Private values.** The live values the `orange` rows read: the
  allowed origin, the port, the source range and the enabled secret source.
  Runs after O1a and O1b have merged and before effect gate E1c. Verify: the inventory's own checks.

### `plepic`

- [ ] **S1 Privacy text.** One paragraph in the privacy page: the online game
  keeps a player name in memory, a game log without names for 30 days, and
  the visitor address for rate limits only. Verify: `bash scripts/validate`.
- [ ] **S2 "Play online" box.** A box at the top right of the Lunar Base page
  that links to `/play/lunar-base`, with copy in every published edition.
  **This is the publication gate: it merges last**, after E2. It is built on the
  translation stack, or on `main` once that stack has merged. Verify:
  `bash scripts/validate`, the browser suite, and a screenshot at 1280 and 390
  pixels wide.

## Operator prerequisites

| # | Needed | Blocks |
| --- | --- | --- |
| P1 | Done 2026-10-11: the agent identity can read and write the repository and its issues, and the repository is public | — |
| P2 | Done: the `live` environment holds the deployer credential the shop uses, under the same two secret names, and is restricted to `main` | — |
| P3 | Done 2026-10-12: the published package is public; an anonymous pull succeeds | — |
| P4 | Renovate installed on `plepicgames/lunar-base` | dependency updates |
| P6 | Done 2026-10-11: the Jev key for this deployment is with the platform's key material, outside every repository | E1b | Done 2026-10-12: the Jev key is seeded, at version 1 | — |
| P7 | Done 2026-10-11: `main` is protected by a ruleset (no deletion, no force push, pull request required, checks `validate` and `browser` required) | — |

## Effect gates

These change something outside Git. Each needs the operator's word at the time.

| # | Effect | When |
| --- | --- | --- |
| E1a | Done 2026-10-12: the access playbook ran under the operator's sign-in; a second run changed nothing | — |
| E1b | The operator seeds the Jev key | after E1a |
| E1c | Done 2026-10-12: the reconcile created the namespace's Secret, the project and the Application; the rollout and the health probe passed | — |
| E1d | Done 2026-10-12: the tunnel has the path route. The dry run reported the route table as its only change; the run applied it | — |
| E2 | Done 2026-10-12, see below | — |

## Live check, 2026-10-12

| Check | Result |
| --- | --- |
| Health, index, a script and a card image under `/play/lunar-base` | 200 each |
| The bare path, and the `www` form | redirect to the game |
| A sibling path, `/play/lunar-base-evil` | the shop's 404, not the game |
| The shop's home and product pages | 200, unchanged |
| WebSocket through the tunnel with the site's origin | 101 |
| WebSocket with a foreign origin | 403 |
| A game against the built-in player, in a scripted browser | played; no failed request, no console error |
| A game against Jev | played; the server logged 21 Jev decisions and no failure |
| The report link at the table | carries the game ID, turn, screen and build; no seed |
| A test report | filed with the label `game-problem` and closed (#19) |

Not checked: how the issue form renders and pre-fills for a signed-in person.
The form is on the default branch and the link redirects to the sign-in page
for an anonymous visitor.

One finding for later: during the check, a name used a few minutes earlier
was refused with "Another player uses that name". The server keeps an idle
session for 30 minutes, which would explain it; that cause is a reading of the
constants, not something this check proved. A returning player can meet it.

## What this plan does not do

- No sign-in, no accounts, no saved games across a restart.
- No translation of the game. It is English.
- No change to the rules. The 49 open rule readings stay as they are in
  `docs/current/open-questions.md`.
