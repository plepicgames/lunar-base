// Sparks on one canvas over the page (architecture, Moments): where coins
// arrive and where a Module lands. The canvas is drawn only while a spark
// lives, and is as inert as the layer it lies on.

const LIFE_MS = 520;
const GRAVITY = 0.0004;
/** A streak is as long as its spark flies in this time. */
const TAIL_MS = 55;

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
      // A streak along its way, not a dot: energy, not confetti.
      context.globalAlpha = 1 - age * age;
      context.strokeStyle = spark.colour;
      context.lineWidth = spark.size * (1 - age / 2);
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(spark.x, spark.y);
      context.lineTo(spark.x - spark.vx * TAIL_MS, spark.y - spark.vy * TAIL_MS);
      context.stroke();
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
        const speed = 0.12 + Math.random() * 0.2;
        live.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.03,
          born: now,
          colour,
          size: 1.2 + Math.random() * 1.4,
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
