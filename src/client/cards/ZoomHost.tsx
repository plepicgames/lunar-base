// The one zoom view of the table (architecture, Behaviour). Whatever shows a
// card asks the host; the view is a child of the body, so no pane can clip it,
// scale it or cover it.

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MouseEvent, ReactNode, RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import { assetUrl } from "../base.ts";
import { cardTexts } from "../cards.ts";
import { useViewportClass } from "../viewport.ts";
import { DECK_BACK, cardLabel } from "./Card.tsx";
import { useModalFocus } from "./modal-focus.ts";
import { watchTouches } from "./touch.ts";
import styles from "./Zoom.module.css";

/**
 * A press on the action that starts sooner after the view opened is the second half of a double
 * tap; one that starts sooner after the action came was aimed at what was there before.
 */
const SETTLE_MS = 400;

/**
 * What opened the view. One that follows a hover is not modal and takes no
 * pointer; the others are modal, and one opened by a press has a Close button.
 */
export type OpenedBy = "hover" | "keyboard" | "press";

/** What the card's button does, offered in a view opened by a press. */
export interface ZoomAction {
  readonly label: string;
  readonly onPress: () => void;
}

interface ZoomRequest {
  readonly cardId: string;
  /** Null while nothing is shown. */
  readonly by: OpenedBy | null;
  /** Gets the focus when Escape closes a view that never had it. */
  readonly origin?: RefObject<HTMLElement | null>;
  readonly action?: ZoomAction;
}

interface Shown extends ZoomRequest {
  readonly by: OpenedBy;
  readonly owner: string;
  readonly onClose: () => void;
}

interface Host {
  readonly show: (view: Shown) => void;
  readonly hide: (owner: string) => void;
}

const HostContext = createContext<Host>({
  show: () => {
    throw new Error("A card can be zoomed only inside a ZoomHost");
  },
  hide: () => undefined,
});

const LockedContext = createContext(false);

/** Whether the screen is locked. A listener on the document hears the keys of a locked screen too. */
export function useScreenLocked(): boolean {
  return useContext(LockedContext);
}

/**
 * Calls `cancel` when the screen locks. A touch or a resting mouse that has not
 * opened a view yet is unknown to the host, and the game can be back before it does.
 */
export function useCancelOnLock(cancel: () => void): void {
  const locked = useScreenLocked();
  const cancelled = useEffectEvent(cancel);
  useLayoutEffect(() => {
    if (locked) cancelled();
  }, [locked]);
}

/**
 * Shows a card in the host's view while `by` is set. `onClose` is called when
 * the view closes for another reason than this request: Escape, Close, or a
 * view that takes its place.
 */
export function useZoomView(
  { cardId, by, origin, action }: ZoomRequest,
  onClose: () => void,
): void {
  const host = useContext(HostContext);
  const owner = useId();
  const closed = useEffectEvent(onClose);
  const acted = useEffectEvent(() => action?.onPress());
  const label = action?.label;
  // Before the browser paints: the view is drawn and has the focus in the same
  // task as the key or press that asked for it, so no key goes to the table.
  useLayoutEffect(() => {
    if (by === null) return;
    host.show({
      cardId,
      by,
      origin,
      action:
        label === undefined
          ? undefined
          : {
              label,
              onPress: () => {
                acted();
              },
            },
      owner,
      onClose: () => {
        closed();
      },
    });
    return () => {
      host.hide(owner);
    };
  }, [host, owner, cardId, by, origin, label]);
}

interface ZoomHostProps {
  readonly children?: ReactNode;
  /** The screen is locked. The view is outside it, so the host has to close it. */
  readonly locked?: boolean;
  /** The decision that is asked: the same label on the same card asks another thing in the next. */
  readonly decision?: string;
}

/** Mounted once, around the table and its dialogs. */
export function ZoomHost({ children, locked = false, decision }: ZoomHostProps) {
  const [shown, setShown] = useState<Shown | null>(null);
  // Read by the requests of one render, which come before the state is drawn.
  const current = useRef<Shown | null>(null);
  const host = useMemo(() => {
    const set = (next: Shown | null) => {
      current.current = next;
      setShown(next);
    };
    return {
      show(next: Shown) {
        const open = current.current;
        if (open !== null && open.owner !== next.owner) {
          if (next.by === "hover" && open.by !== "hover") {
            next.onClose();
            return;
          }
          open.onClose();
        }
        set(next);
      },
      hide(owner: string) {
        if (current.current?.owner === owner) set(null);
      },
      close() {
        const open = current.current;
        set(null);
        open?.onClose();
      },
    };
  }, []);

  useEffect(watchTouches, []);

  // Also a view that a held touch or a resting mouse asks for while it is locked.
  useLayoutEffect(() => {
    if (locked && shown !== null) host.close();
  }, [locked, shown, host]);

  useEffect(() => {
    if (shown === null) return;
    // On the window and before every other listener: one Escape closes the view
    // and neither the dialog under it nor a step of a Build.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (shown.by === "hover") shown.origin?.current?.focus();
      host.close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
    };
  }, [shown, host]);

  return (
    <HostContext value={host}>
      <LockedContext value={locked}>{children}</LockedContext>
      {shown !== null &&
        // Not drawn from the first moment: its focus trap would take the focus from Start again.
        !locked &&
        createPortal(
          // A view that changes hands is a new one: the focus goes back to its own origin.
          <ZoomView
            key={`${shown.owner} ${shown.by}`}
            shown={shown}
            decision={decision}
            onClose={host.close}
          />,
          document.body,
        )}
    </HostContext>
  );
}

function ZoomView({
  shown: { cardId, by, action },
  decision,
  onClose,
}: {
  readonly shown: Shown;
  readonly decision: string | undefined;
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const viewport = useViewportClass();
  const [wantsLarge, setWantsLarge] = useState(false);
  const modal = by !== "hover";
  const pressed = by === "press";
  // A wide window has no such switch, also when the view was enlarged before it was turned.
  const canEnlarge = pressed && viewport !== "wide";
  const enlarged = canEnlarge && wantsLarge;
  useModalFocus(ref, { enabled: modal, fallback: true });
  useEffect(() => {
    if (modal) ref.current?.focus();
  }, [modal]);

  const label = action?.label;
  const settlesAt = useRef(0);
  const meant = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: an action that comes or becomes another one waits again, and no press before that was meant for it
  useLayoutEffect(() => {
    settlesAt.current = performance.now() + SETTLE_MS;
    meant.current = false;
  }, [decision, cardId, label]);
  const act = (event: MouseEvent) => {
    // The keyboard's click has no `detail` and cannot hit the button by accident.
    if (event.detail > 0 && !meant.current) return;
    // Closed first: the card has the focus again when its action moves it or
    // opens a dialog, and a second press finds no button.
    flushSync(onClose);
    action?.onPress();
  };
  const closeBesideCard = (event: MouseEvent) => {
    if (event.target === ref.current || event.target === frame.current) onClose();
  };

  const image = <img className={styles.image} src={assetUrl(`cards/w591/${cardId}.webp`)} alt="" />;
  return (
    <>
      {modal && <div className={styles.outside} data-by={by} onClick={onClose} />}
      <div
        ref={ref}
        role="dialog"
        aria-modal={modal ? true : undefined}
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.zoom}
        data-by={by}
        data-viewport={viewport}
        data-enlarged={enlarged ? "" : undefined}
        onClick={modal ? closeBesideCard : undefined}
      >
        <div ref={frame} className={styles.frame}>
          {canEnlarge ? (
            <button
              type="button"
              className={styles.enlarge}
              aria-label="Card at full width"
              aria-pressed={enlarged}
              onClick={() => {
                setWantsLarge(!enlarged);
              }}
            >
              {image}
            </button>
          ) : (
            image
          )}
        </div>
        <div className={styles.side}>
          <div className={styles.text}>
            <h2 id={titleId} className={styles.name}>
              {cardLabel(cardId)}
            </h2>
            {cardId === DECK_BACK
              ? null
              : cardTexts(cardId).map((text) => (
                  <p key={text} className={styles.rules}>
                    {text}
                  </p>
                ))}
          </div>
          {pressed && (
            <div className={styles.buttons}>
              {/* First, so that it stays where it is when the action comes or goes. */}
              <button type="button" className={styles.close} onClick={onClose}>
                Close
              </button>
              {action !== undefined && (
                <button
                  type="button"
                  className={styles.action}
                  data-asks={action.label}
                  onPointerDown={() => {
                    meant.current = performance.now() >= settlesAt.current;
                  }}
                  onClick={act}
                >
                  {action.label}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
