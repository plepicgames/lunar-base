# 0011. Add a test environment

- **Date:** 2026-12-05
- **Status:** accepted
- **Supersedes:** row 11 of the [publication plan](../working/publication/plan.md), "One environment, live"

## Context and problem statement

The game went live with one environment by the operator's choice of
2026-10-11. Every change is now seen by players for the first time in live,
and every release ends the live games in progress. The shop, Servitium and
Lousy Deal each have a test environment that a pull request reaches by a
`deploy-test` label. The operator wants the same for the game.

## Considered options

- Keep one environment and test changes locally only.
- A test environment on the shop's test hostname, promoted from a pull request
  by the `deploy-test` label, as the other applications do.

## Decision

Chose the test environment. A pull request labelled `deploy-test` is built,
smoke-tested, scanned and promoted into `lunar-base/overlays/test` in
`hannosirkel/deploys` by `.github/workflows/deploy-test.yml`. Test is served at
`https://test.plepicgames.com/play/lunar-base/`. Jev stays off in test, as
decision 0010 says.

## Rationale

It is the pattern the operator already runs and audits for three
applications: the same three-job split, the same deployer app, the same digest
guard. Test on the shop's test hostname keeps the game on the same origin as
the shop page that links it, as in live.

## Consequences

- Test has its own namespace (`lunar-base-test`), port (8142), Argo CD
  Application and tunnel path route, all in `hannosirkel/deploys` and
  `hannosirkel/orange`.
- The digest guard accepts `lunar-base/overlays/test` as well as live. The test
  workflow reads it from the `main` commit its own file came from, never from
  the pull request.
- A test promotion restarts the test replica and ends the test games in
  progress. It never touches live.
- The operator creates the `deploy-test` label and a `test` GitHub Environment
  holding the deployer app's two secrets, as `live` does.
