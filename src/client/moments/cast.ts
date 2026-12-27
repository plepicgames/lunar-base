// Every event that has a moment, for both tables.

import { CREDITS } from "./credits.ts";
import { LANDING } from "./landing.ts";
import type { Cast } from "./stage.ts";

export const CAST: Cast = { ...CREDITS, ...LANDING };
