import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

/** A finger has to move this far (px) before a touch counts as dragging rather than a tap. */
const DRAG_START_PX = 8;

/** The drop target under a point: the nearest element with `data-drop`, or null. */
function dropTargetAt(x: number, y: number): string | null {
  if (typeof document.elementFromPoint !== 'function') return null;
  const el = document.elementFromPoint(x, y);
  return el?.closest('[data-drop]')?.getAttribute('data-drop') ?? null;
}

/**
 * A thing the child can drag onto a drop target (an element with `data-drop`), or tap and then tap the
 * target: small fingers often cannot drag, and taps also work from the keyboard.
 */
export function Draggable({
  label,
  className = '',
  selected = false,
  onDrop,
  onTap,
  children,
}: {
  label: string;
  className?: string;
  selected?: boolean;
  /** dropped after dragging: the `data-drop` value under the finger, or null when dropped elsewhere */
  onDrop: (target: string | null) => void;
  onTap: () => void;
  children: ReactNode;
}) {
  const [offset, setOffset] = useState<[number, number] | null>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);

  function down(e: ReactPointerEvent<HTMLButtonElement>) {
    start.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function move(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    s.moved = true;
    setOffset([dx, dy]);
  }

  function up(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current;
    start.current = null;
    setOffset(null);
    if (!s?.moved) return;
    skipClick.current = true;
    onDrop(dropTargetAt(e.clientX, e.clientY));
  }

  function cancel() {
    start.current = null;
    setOffset(null);
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      className={`little-drag ${className}${offset ? ' is-dragging' : ''}${selected ? ' is-selected' : ''}`}
      style={offset ? { transform: `translate(${offset[0]}px, ${offset[1]}px)` } : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onClick={() => {
        if (skipClick.current) {
          skipClick.current = false;
          return;
        }
        onTap();
      }}
    >
      {children}
    </button>
  );
}
