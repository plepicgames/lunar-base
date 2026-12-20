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
import type { ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { assetUrl } from "../base.ts";
import { cardTexts } from "../cards.ts";
import { useViewportClass } from "../viewport.ts";
import { DECK_BACK, cardLabel } from "./Card.tsx";
import { useModalFocus } from "./modal-focus.ts";
import styles from "./Zoom.module.css";

/**
 * What opened the view. One that follows a hover is not modal and takes no
 * pointer; one opened by a press has a Close button.
 */
export type OpenedBy = "hover" | "keyboard" | "press";

interface ZoomRequest {
  readonly cardId: string;
  /** Null while nothing is shown. */
  readonly by: OpenedBy | null;
  /** Gets the focus when Escape closes a view that never had it. */
  readonly origin?: RefObject<HTMLElement | null>;
  /** A selector for where the focus goes on close when its origin is gone. */
  readonly returnTo?: string;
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

/**
 * Shows a card in the host's view while `by` is set. `onClose` is called when
 * the view closes for another reason than this request: Escape, Close, or a
 * view that takes its place.
 */
export function useZoomView(
  { cardId, by, origin, returnTo }: ZoomRequest,
  onClose: () => void,
): void {
  const host = useContext(HostContext);
  const owner = useId();
  const closed = useEffectEvent(onClose);
  // Before the browser paints: the view is drawn and has the focus in the same
  // task as the key or press that asked for it, so no key goes to the table.
  useLayoutEffect(() => {
    if (by === null) return;
    host.show({
      cardId,
      by,
      origin,
      returnTo,
      owner,
      onClose: () => {
        closed();
      },
    });
    return () => {
      host.hide(owner);
    };
  }, [host, owner, cardId, by, origin, returnTo]);
}

/** Mounted once, around the table and its dialogs. */
export function ZoomHost({ children }: { readonly children?: ReactNode }) {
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
      {children}
      {shown !== null &&
        createPortal(
          // A view that changes hands is a new one: the focus goes back to its own origin.
          <ZoomView key={`${shown.owner} ${shown.by}`} shown={shown} onClose={host.close} />,
          document.body,
        )}
    </HostContext>
  );
}

function ZoomView({
  shown: { cardId, by, returnTo },
  onClose,
}: {
  readonly shown: Shown;
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const viewport = useViewportClass();
  const [enlarged, setEnlarged] = useState(false);
  const modal = by !== "hover";
  const pressed = by === "press";
  useModalFocus(ref, { enabled: modal, fallback: returnTo });
  useEffect(() => {
    if (modal) ref.current?.focus();
  }, [modal]);

  const image = <img className={styles.image} src={assetUrl(`cards/w591/${cardId}.webp`)} alt="" />;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal={modal ? true : undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      className={pressed ? `${styles.zoom} ${styles.pressed}` : styles.zoom}
      data-viewport={viewport}
      data-enlarged={enlarged ? "" : undefined}
    >
      <div className={styles.frame}>
        {pressed && viewport !== "wide" ? (
          <button
            type="button"
            className={styles.enlarge}
            aria-label="Card at full width"
            aria-pressed={enlarged}
            onClick={() => {
              setEnlarged(!enlarged);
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
          <button type="button" className={styles.close} onClick={onClose}>
            Close
          </button>
        )}
      </div>
    </div>
  );
}
