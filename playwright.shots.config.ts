import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

// `npm run shots` draws the phone table's pictures for a reviewer. It asserts nothing that the
// behaviour specs do not, so the check leaves it out.
export default defineConfig({ ...base, testIgnore: [], testMatch: "phone-shots.spec.ts" });
