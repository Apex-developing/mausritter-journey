import { useEffect, useRef } from 'react';

/**
 * Один набір жестів для дотику і миші на Pointer Events (SPEC 6.2):
 *  - короткий дотик            → tap
 *  - затискання ≥ 450 мс без руху або правий клік → menu
 *  - затискання ≥ 200 мс і рух → drag (миша — одразу після руху)
 *  - рух раніше за 200 мс      → нічого (палець просто ковзнув)
 */

export const MOVE_TOLERANCE_PX = 8;
export const DRAG_DELAY_MS = 200;
export const MENU_DELAY_MS = 450;

export type GestureDecision = 'pending' | 'tap' | 'menu' | 'drag' | 'cancel';

/**
 * Чиста функція рішення — легко тестувати й налаштовувати.
 * `phase`: 'move' — палець рухається, 'timer' — спрацював таймер, 'up' — відпустили.
 */
export function decideGesture(
  phase: 'move' | 'timer' | 'up',
  elapsedMs: number,
  distancePx: number,
  pointerType: string,
): GestureDecision {
  const moved = distancePx > MOVE_TOLERANCE_PX;
  const dragDelay = pointerType === 'mouse' ? 0 : DRAG_DELAY_MS;
  if (phase === 'move') {
    if (!moved) return 'pending';
    return elapsedMs >= dragDelay ? 'drag' : 'cancel';
  }
  if (phase === 'timer') return moved ? 'pending' : 'menu';
  // phase === 'up'
  return !moved && elapsedMs < MENU_DELAY_MS ? 'tap' : 'cancel';
}

export interface DragPoint {
  x: number;
  y: number;
  /** Зсув точки захоплення від лівого верхнього кута елемента. */
  offsetX: number;
  offsetY: number;
}

export interface GestureHandlers {
  onTap?: () => void;
  onMenu?: () => void;
  onDragStart?: (p: DragPoint) => void;
  onDragMove?: (p: DragPoint) => void;
  onDragEnd?: (p: DragPoint) => void;
  onDragCancel?: () => void;
  /** Зворотний зв'язок «зараз буде меню» — для анімації натискання. */
  onPressChange?: (pressed: boolean) => void;
}

export function useGesture(handlers: GestureHandlers) {
  const h = useRef(handlers);
  useEffect(() => {
    h.current = handlers;
  });

  const st = useRef<{
    id: number;
    x0: number;
    y0: number;
    t0: number;
    offX: number;
    offY: number;
    type: string;
    mode: 'pending' | 'drag' | 'done';
    timer: number;
  } | null>(null);

  const clear = () => {
    if (st.current) window.clearTimeout(st.current.timer);
    h.current.onPressChange?.(false);
    st.current = null;
  };

  const point = (e: PointerEvent | React.PointerEvent): DragPoint => ({
    x: e.clientX,
    y: e.clientY,
    offsetX: st.current?.offX ?? 0,
    offsetY: st.current?.offY ?? 0,
  });

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button === 2) return; // правий клік обробляє onContextMenu
    if (st.current) return; // другий палець ігноруємо
    const rect = e.currentTarget.getBoundingClientRect();
    try {
      // Захоплення: рух і відпускання приходять сюди, навіть коли палець пішов за межі картки.
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* синтетичні події в тестах не мають активного вказівника */
    }
    const s = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      t0: performance.now(),
      offX: e.clientX - rect.left,
      offY: e.clientY - rect.top,
      type: e.pointerType,
      mode: 'pending' as const,
      timer: 0,
    };
    s.timer = window.setTimeout(() => {
      const cur = st.current;
      if (!cur || cur.mode !== 'pending') return;
      if (decideGesture('timer', MENU_DELAY_MS, 0, cur.type) === 'menu') {
        cur.mode = 'done';
        h.current.onPressChange?.(false);
        h.current.onMenu?.();
      }
    }, MENU_DELAY_MS);
    st.current = { ...s };
    h.current.onPressChange?.(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    if (s.mode === 'drag') {
      h.current.onDragMove?.(point(e));
      return;
    }
    if (s.mode !== 'pending') return;
    const dist = Math.hypot(e.clientX - s.x0, e.clientY - s.y0);
    const d = decideGesture('move', performance.now() - s.t0, dist, s.type);
    if (d === 'drag' && h.current.onDragStart) {
      s.mode = 'drag';
      window.clearTimeout(s.timer);
      h.current.onPressChange?.(false);
      h.current.onDragStart(point(e));
    } else if (d === 'cancel') {
      clear();
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    if (s.mode === 'drag') {
      h.current.onDragEnd?.(point(e));
    } else if (s.mode === 'pending') {
      const dist = Math.hypot(e.clientX - s.x0, e.clientY - s.y0);
      if (decideGesture('up', performance.now() - s.t0, dist, s.type) === 'tap') h.current.onTap?.();
    }
    clear();
  };

  const onPointerCancel = () => {
    if (st.current?.mode === 'drag') h.current.onDragCancel?.();
    clear();
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (st.current?.mode === 'drag') return;
    clear();
    h.current.onMenu?.();
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onContextMenu };
}
