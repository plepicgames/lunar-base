// Sparks on one canvas over the page (architecture, Moments): where coins
// arrive and where a Module lands. The canvas is drawn only while a spark
// lives, and is as inert as the layer it lies on.

const LIFE_MS = 520;
const GRAVITY = 0.0009;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly born: number;
  readonly colour: string;
  readonly size: number;
}

export interface Sparks {
  /** `count` sparks of `colour` fly out from the point, in the window's pixels. */
  readonly burst: (x: number, y: number, colour: string, count: number) => void;
  readonly stop: () => void;
}

/** The sparks of one stage. `layer` gives the element the canvas lies on, when the first is asked for. */
export function sparksOn(layer: () => HTMLElement): Sparks {
  let canvas: HTMLCanvasElement | null = null;
  let frame = 0;
  let last = 0;
  const live: Spark[] = [];

  const draw = (now: number) => {
    const context = canvas?.getContext("2d");
    if (canvas === null || context === null || context === undefined) return;
    const passed = Math.min(50, now - last);
    last = now;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (let at = live.length - 1; at >= 0; at -= 1) {
      const spark = live[at];
      if (spark === undefined) continue;
      const age = (now - spark.born) / LIFE_MS;
      if (age >= 1) {
        live.splice(at, 1);
        continue;
      }
      spark.vy += GRAVITY * passed;
      spark.x += spark.vx * passed;
      spark.y += spark.vy * passed;
      context.globalAlpha = 1 - age * age;
      context.fillStyle = spark.colour;
      context.beginPath();
      context.arc(spark.x, spark.y, spark.size * (1 - age / 2), 0, Math.PI * 2);
      context.fill();
    }
    frame = live.length > 0 ? window.requestAnimationFrame(draw) : 0;
    if (frame === 0) {
      canvas.remove();
      canvas = null;
    }
  };

  return {
    burst: (x, y, colour, count) => {
      if (canvas === null) {
        canvas = document.createElement("canvas");
        canvas.dataset["sparks"] = "";
        const scale = window.devicePixelRatio || 1;
        canvas.width = window.innerWidth * scale;
        canvas.height = window.innerHeight * scale;
        Object.assign(canvas.style, {
          position: "absolute",
          inset: "0",
          width: "100%",
          height: "100%",
        });
        canvas.getContext("2d")?.scale(scale, scale);
        layer().append(canvas);
      }
      const now = performance.now();
      for (let one = 0; one < count; one += 1) {
        // Evenly around, each a little off, so that a burst is round and not a wheel.
        const angle = ((one + Math.random() * 0.8) / count) * Math.PI * 2;
        const speed = 0.08 + Math.random() * 0.14;
        live.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.06,
          born: now,
          colour,
          size: 1.5 + Math.random() * 2,
        });
      }
      if (frame === 0) {
        last = now;
        frame = window.requestAnimationFrame(draw);
      }
    },
    stop: () => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      live.length = 0;
      canvas?.remove();
      canvas = null;
    },
  };
}
