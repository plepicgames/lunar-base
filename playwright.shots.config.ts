import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

// `npm run shots` draws the phone table's pictures for a reviewer, and `npm run shots:desk` the
// desktop table's. It asserts nothing that the
// behaviour specs do not, so the check leaves it out.
export default defineConfig({
  ...base,
  projects: [
    { name: "shots", testMatch: "phone-shots.spec.ts" },
    { name: "desk", testMatch: "desk-shots.spec.ts" },
  ],
  // One test draws dozens of screens and waits for each to settle.
  timeout: 120_000,
});
