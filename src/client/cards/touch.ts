// The touch that is on the screen (architecture, Reading and pressing a card). It is kept here and
// not by each card: the table can change under a finger, and the card that takes the place of the
// pressed one has seen no press.

/** How far from a control, in px, a finger can land and the browser still presses it. */
const FINGER_REACH = 22;

interface Control {
  readonly element: Element;
  /** The instance of a card on the table: it is the same card in another element. */
  readonly instance: string | undefined;
  /** What the element shows or asks now: one element can show the next card, or ask the next thing. */
  readonly shows: string | undefined;
}

function controlOf(target: Element): Control | null {
  const card = target.closest<HTMLElement>("[data-card]");
  const element = card ?? target.closest<HTMLElement>("button");
  if (element === null) return null;
  return {
    element,
    instance: card?.dataset.card,
    shows: element.dataset.zoomCard ?? element.closest<HTMLElement>("[data-asks]")?.dataset.asks,
  };
}

function isSame(one: Control, other: Control): boolean {
  if (one.instance !== undefined) return one.instance === other.instance;
  return one.element === other.element && one.shows === other.shows;
}

/** The controls a finger at this point can mean: the one under it or, beside all, those in reach. */
function meantAt({ target, clientX, clientY }: PointerEvent): readonly Control[] {
  const pressed = controlOf(target as Element);
  if (pressed !== null) return [pressed];
  return [...document.querySelectorAll("[data-card], button")].flatMap((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const across = Math.max(left - clientX, clientX - right);
    const down = Math.max(top - clientY, clientY - bottom);
    const near = controlOf(element);
    return near !== null && Math.max(across, down) <= FINGER_REACH ? [near] : [];
  });
}

/** What the latest press could mean when a finger made it; null for a mouse, a pen or a key. */
let meant: readonly Control[] | null = null;

function onPointerDown(event: PointerEvent) {
  meant = event.pointerType === "touch" ? meantAt(event) : null;
}

function onKeyDown() {
  meant = null;
}

function isMeant(target: EventTarget | null): boolean {
  const clicked = controlOf(target as Element);
  return clicked !== null && meant !== null && meant.some((control) => isSame(control, clicked));
}

/** What made a click: undefined in an older Safari, empty for a key, a script or a screen reader. */
function pointerOf(click: MouseEvent): string | undefined {
  return (click as Partial<PointerEvent>).pointerType;
}

function onClick(event: MouseEvent) {
  if (event.detail === 0 || meant === null) return;
  if ((pointerOf(event) ?? "touch") !== "touch") return;
  if (controlOf(event.target as Element) === null || isMeant(event.target)) return;
  event.stopPropagation();
  event.preventDefault();
}

/** Whether a finger made this click. Where the click does not say, the latest press does. */
export function isTouch(click: MouseEvent): boolean {
  const pointer = pointerOf(click);
  return pointer ? pointer === "touch" : isMeant(click.target);
}

/**
 * Drops each click of a touch that ends on another control than it began on. It listens on the
 * window, before every control.
 */
export function watchTouches(): () => void {
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("click", onClick, true);
  return () => {
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("click", onClick, true);
    meant = null;
  };
}
