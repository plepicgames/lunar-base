import { devices, type PlaywrightTestOptions } from "@playwright/test";
import type { ViewportClass } from "../../src/client/viewport.ts";

export interface Device {
  readonly name: string;
  readonly class: ViewportClass;
  readonly options: Partial<Pick<PlaywrightTestOptions, "deviceScaleFactor" | "userAgent">> & {
    readonly viewport: { readonly width: number; readonly height: number };
    readonly isMobile: boolean;
    readonly hasTouch: boolean;
  };
}

const PHONE = devices["Pixel 7"].userAgent;
const TABLET = devices["Galaxy Tab S4"].userAgent;

function touch(
  width: number,
  height: number,
  deviceClass: ViewportClass,
  deviceScaleFactor: number,
  userAgent: string,
): Device {
  return {
    name: `${String(width)}x${String(height)}`,
    class: deviceClass,
    options: {
      viewport: { width, height },
      deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent,
    },
  };
}

/** The tablet on its side: as wide as a desktop window, pressed by a finger. */
export const TABLET_ON_ITS_SIDE: Device = touch(1024, 768, "wide", 2, TABLET);

export const DEVICES: readonly Device[] = [
  touch(360, 640, "compact", 3, PHONE),
  touch(375, 667, "compact", 2, PHONE),
  touch(390, 844, "compact", 3, PHONE),
  touch(412, 915, "compact", 2.625, PHONE),
  touch(844, 390, "short", 3, PHONE),
  touch(667, 375, "short", 2, PHONE),
  touch(568, 320, "short", 2, PHONE),
  touch(960, 600, "short", 2, TABLET),
  touch(768, 1024, "medium", 2, TABLET),
  touch(640, 900, "medium", 2, TABLET),
  {
    name: "1280x800",
    class: "wide",
    options: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  },
];
