// Every event that has a moment, for both tables.

import { CREDITS } from "./credits.ts";
import { LANDING } from "./landing.ts";
import { RHYTHM } from "./rhythm.ts";
import { SETPIECES } from "./setpieces.ts";
import { joined, type Cast } from "./stage.ts";

export const CAST: Cast = joined(RHYTHM, CREDITS, LANDING, SETPIECES);
