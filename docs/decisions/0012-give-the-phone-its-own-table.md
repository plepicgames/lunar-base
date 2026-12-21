# 0012. Give the phone its own table

- **Date:** 2026-12-20
- **Status:** accepted
- **Supersedes:** the rejected take 1 of the phone layout, kept on the branch
  `mobile/take1-reference`

## Context and problem statement

The game could not be played on a phone. Take 1 squeezed the desktop table
into tabs behind one shared set of components and style sheets that forked on
a viewport class. It touched about 90 files, passed hundreds of geometry
tests, and on a real phone the operator could not see the Base, change
between Bases, or read the hand. It also sent a choice when a card slid under
a finger. The [take 2 concept](../working/mobile-take2/concept.md) measured
what fits on a phone and starts again.

## Considered options

- One table whose CSS and components fork on a viewport class (take 1).
- A second table component for phones that shares the data layer.
- A separate application or route for phones.

## Decision

Chose a second table. `src/client/phone/shell.ts` picks it for a coarse
pointer in a window under 768 px wide or at most 500 px high; `?shell=phone`
and `?shell=desk` override that. A narrow desktop window with a mouse keeps
the desktop table, as it had before. `Table.tsx` draws `PhoneTable` then, and the picture table
otherwise. The phone table imports the shared data layer (`connection.ts`,
`Card`, `cards.ts`, `layoutOf`, `card-options.ts`, the Build reducer, the
dialogs), and nothing in `table/` or `cards/` imports from `phone/` but
`Table.tsx`, which chooses the table.

On the phone table only a labelled button sends a choice. A card, a cell, a
tab, a place or a player only selects or opens.

## Rationale

The desktop table and its browser tests stay as they are, so no phone change
can break them. One connection, one lobby and one build stay enough, which a
separate application would not keep. The rule on sending makes the take 1
accident impossible by construction rather than by care.

## Consequences

- Two tables draw the same view; a new decision kind needs its prompt line and
  its sheet on the phone as well as its control on the desktop.
- The phone table has no card motion; a pulse marks what is new.
- A tablet keeps the desktop table.
- Each row of the take 2 plan is accepted by a reviewer who looks at pictures
  of the screen beside the mockups, not by geometry tests alone.
