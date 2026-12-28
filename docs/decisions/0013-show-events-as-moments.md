# 0013. Show events as moments, with sound and a scene

- **Date:** 2026-12-27
- **Status:** accepted

## Context and problem statement

The table is correct and quiet. A card slides to its new place in 250 ms on
the desktop; on the phone nothing moves. A steal, a blocked action and a win
look much alike, and the game makes no sound. The operator wants the game to
impress at first sight, without any change to the rules or to how it is
played.

The server already sends each seat about 25 kinds of event, split by what that
seat may see. They say who did what to whom.

## Considered options

- **Moments on the present tables.** Each event gets a staged effect on the
  DOM that is there: depth, arcs, particles on one overlay canvas, sound.
- **A scene behind the tables.** A WebGL moon behind the cards, which stay DOM.
- **A 3D table.** The cards become objects in a WebGL scene with a camera.

## Decision

Chose the first two, in that order, and sound with the first
([plan](../working/visuals/plan.md)).

- Every effect starts from an event of the player's own seat and shows what
  that event says. The first render and a restored history show none.
- No effect blocks input or moves a control.
- Three switches of the browser rule them. "Sound" is off at first and rules
  all sound. "Fancy visuals" and "Background music" are on at first. With the
  visuals and the sound off the game is as it was before. The operator chose
  these defaults on 2026-12-27, after a first round on test with both off.
  `prefers-reduced-motion` keeps the visuals off.
- The switches are on the table and not in the lobby: a loudspeaker for the
  sound, and a cogwheel for the other two.
- Sounds are CC0 samples, each named in `THIRD-PARTY-NOTICES.md`. The music is
  made for the game by `tools/assets/music.ts`, from its own code alone.
- The scene is drawn with three.js, loaded only when the scene is on. A still
  picture stands in where WebGL or the frame rate fails.

## Rationale

The moments carry most of what a player notices, and they work on both tables
with no new dependency. The scene adds the place without touching a card. A 3D
table would replace both tables, take the DOM away from screen readers and the
browser tests, and risk the phone again
([decision 0012](./0012-give-the-phone-its-own-table.md)); the card art is
already the strongest picture, and depth adds little to it.

Samples sound fuller than synthesised tones, and CC0 needs no permission.
three.js is the most used library of its kind; it is large, so it is loaded
apart from the game.

## Consequences

- The client gains `src/client/moments/`, which both tables read.
- The image gains sound files, and later textures and one more script chunk.
- Motion cannot be shown in a still picture, so a pull request shows a frame
  strip of each new motion.
- The scene's library and the samples' sources become dependencies to keep.

## Later

On 2026-12-28 the operator left the scene out. A scene of the Moon drawn with
three.js and then a chart of moving contour lines were both tried on test, and
neither was kept. The moments and the sound stand as decided; the tables keep
their still picture, and three.js is no dependency
([plan](../working/visuals/plan.md), slice 3).
