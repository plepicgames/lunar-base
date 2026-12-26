// The table with the keyboard only: the steps that more than one spec takes.

import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

/** Presses Tab until `target` has the focus. */
export async function tabTo(target: Locator): Promise<void> {
  for (let press = 0; press < 80; press += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await target.page().keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Picks the Depot of a Build and its place 1,0 with Tab and Enter. The preview has the focus. */
export async function placeDepot(page: Page): Promise<Locator> {
  const base = page.getByRole("region", { name: "Base" });
  await tabTo(page.getByRole("button", { name: "Build Depot" }));
  await page.keyboard.press("Enter");
  await expect(base.getByRole("button", { name: "Place Depot at 1,-1" })).toBeFocused();
  await tabTo(page.getByRole("button", { name: "Place Depot at 1,0" }));
  await page.keyboard.press("Enter");
  const preview = base.getByRole("button", { name: "Placing: Turn Depot" });
  await expect(preview).toBeFocused();
  return preview;
}
