import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

// `npm run shots` draws the phone table's pictures for a reviewer. It asserts nothing that the
// behaviour specs do not, so the check leaves it out.
export default defineConfig({
  ...base,
  projects: [{ name: "shots", testMatch: "phone-shots.spec.ts" }],
  // One test draws a dozen screens and waits for each to settle.
  timeout: 60_000,
});
