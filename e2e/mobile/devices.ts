import { devices, type PlaywrightTestOptions } from "@playwright/test";

/** The viewport classes of decision 0012. */
export type ViewportClass = "compact" | "short" | "medium" | "wide";

export interface Device {
  /** The viewport, as the findings and the matrix of docs/working/mobile/plan.md name it. */
  readonly name: string;
  readonly class: ViewportClass;
  /** For `test.use`: the context every page of the device's tests is opened in. */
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

/** The seven viewports of the matrix: four phones, a phone on its side, a tablet, a desktop. */
export const DEVICES: readonly Device[] = [
  touch(360, 640, "compact", 3, PHONE),
  touch(375, 667, "compact", 2, PHONE),
  touch(390, 844, "compact", 3, PHONE),
  touch(412, 915, "compact", 2.625, PHONE),
  touch(844, 390, "short", 3, PHONE),
  touch(768, 1024, "medium", 2, TABLET),
  {
    name: "1280x800",
    class: "wide",
    options: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  },
];
