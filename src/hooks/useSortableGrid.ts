import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export function arrayMove<T>(list: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

interface UseSortableGridOptions<T extends { id: string }> {
  items: readonly T[];
  enabled: boolean;
  getLabel: (item: T) => string;
  onReorder: (nextItems: T[], previousItems: T[]) => void | Promise<void>;
}

interface PendingDrag {
  id: string;
  label: string;
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  active: boolean;
  handleEl: HTMLButtonElement | null;
}

const DRAG_THRESHOLD_PX = 4;
const EDGE_SCROLL_ZONE_PX = 72;
const EDGE_SCROLL_MAX_SPEED = 14;
const GAP_HIT_PADDING_PX = 16;

function positionPreview(el: HTMLDivElement | null, x: number, y: number): void {
  if (!el) return;
  el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -140%)`;
}

function findTargetSortableId(
  container: HTMLElement | null,
  clientX: number,
  clientY: number,
  activeId: string,
): string | null {
  if (!container) return null;

  if (typeof document.elementsFromPoint === 'function') {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const node of stack) {
      if (!(node instanceof Element)) continue;
      const itemEl = node.closest('[data-sortable-id]');
      if (itemEl && itemEl.parentElement === container) {
        const candidate = itemEl.getAttribute('data-sortable-id');
        if (!candidate) continue;
        return candidate === activeId ? null : candidate;
      }
      if (itemEl && container.contains(itemEl)) {
        // Ensure nested sortable containers (if any) belong to this container
        let parent = itemEl.parentElement;
        let isDirectGroup = true;
        while (parent && parent !== container) {
          if (parent.hasAttribute('data-sortable-container')) {
            isDirectGroup = false;
            break;
          }
          parent = parent.parentElement;
        }
        if (isDirectGroup) {
          const candidate = itemEl.getAttribute('data-sortable-id');
          if (candidate) {
            return candidate === activeId ? null : candidate;
          }
        }
      }
    }
  }

  // Fallback for pointer resting inside the grid gap between cards
  const containerRect = container.getBoundingClientRect();
  const insideContainer =
    clientX >= containerRect.left - GAP_HIT_PADDING_PX &&
    clientX <= containerRect.right + GAP_HIT_PADDING_PX &&
    clientY >= containerRect.top - GAP_HIT_PADDING_PX &&
    clientY <= containerRect.bottom + GAP_HIT_PADDING_PX;
  if (!insideContainer) return null;

  let closestId: string | null = null;
  let closestDistSq = Number.POSITIVE_INFINITY;
  const children = container.querySelectorAll<HTMLElement>(':scope > [data-sortable-id]');
  for (const child of children) {
    const rect = child.getBoundingClientRect();
    const clampedX = Math.max(rect.left, Math.min(clientX, rect.right));
    const clampedY = Math.max(rect.top, Math.min(clientY, rect.bottom));
    const distSq = (clientX - clampedX) ** 2 + (clientY - clampedY) ** 2;
    if (distSq < closestDistSq) {
      closestDistSq = distSq;
      closestId = child.getAttribute('data-sortable-id');
    }
  }

  if (!closestId || closestId === activeId) return null;
  return closestId;
}

export function useSortableGrid<T extends { id: string }>({
  items,
  enabled,
  getLabel,
  onReorder,
}: UseSortableGridOptions<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef(items);
  const enabledRef = useRef(enabled);
  const onReorderRef = useRef(onReorder);
  const pendingRef = useRef<PendingDrag | null>(null);
  const overIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const prevBodyUserSelectRef = useRef<string>('');
  const prevBodyCursorRef = useRef<string>('');
  const listenersCleanupRef = useRef<(() => void) | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);

  useEffect(() => {
    itemsRef.current = items;
    enabledRef.current = enabled;
    onReorderRef.current = onReorder;
  }, [items, enabled, onReorder]);

  const setOverSafe = useCallback((nextId: string | null) => {
    if (overIdRef.current !== nextId) {
      overIdRef.current = nextId;
      setOverId(nextId);
    }
  }, []);

  const cleanupDrag = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (listenersCleanupRef.current) {
      listenersCleanupRef.current();
      listenersCleanupRef.current = null;
    }
    const pending = pendingRef.current;
    if (pending?.active) {
      document.body.style.userSelect = prevBodyUserSelectRef.current;
      document.body.style.cursor = prevBodyCursorRef.current;
    }
    if (pending?.handleEl) {
      try {
        if (pending.handleEl.hasPointerCapture(pending.pointerId)) {
          pending.handleEl.releasePointerCapture(pending.pointerId);
        }
      } catch {
        // Ignore if capture was already released
      }
    }
    pendingRef.current = null;
    overIdRef.current = null;
    setActiveId(null);
    setOverId(null);
    setActiveLabel(null);
  }, []);

  useEffect(() => {
    return () => {
      cleanupDrag();
    };
  }, [cleanupDrag]);

  useEffect(() => {
    if (!enabled && pendingRef.current) {
      cleanupDrag();
    }
  }, [enabled, cleanupDrag]);

  useLayoutEffect(() => {
    if (activeId && pendingRef.current?.active) {
      positionPreview(previewRef.current, pendingRef.current.lastX, pendingRef.current.lastY);
    }
  }, [activeId]);

  const startAutoScrollLoop = useCallback(() => {
    const tick = () => {
      const pending = pendingRef.current;
      if (!pending || !pending.active) {
        rafRef.current = null;
        return;
      }

      let deltaY = 0;
      if (pending.lastY < EDGE_SCROLL_ZONE_PX) {
        const ratio = (EDGE_SCROLL_ZONE_PX - pending.lastY) / EDGE_SCROLL_ZONE_PX;
        deltaY = -Math.ceil(ratio * EDGE_SCROLL_MAX_SPEED);
      } else if (pending.lastY > window.innerHeight - EDGE_SCROLL_ZONE_PX) {
        const ratio =
          (pending.lastY - (window.innerHeight - EDGE_SCROLL_ZONE_PX)) / EDGE_SCROLL_ZONE_PX;
        deltaY = Math.ceil(ratio * EDGE_SCROLL_MAX_SPEED);
      }

      if (deltaY !== 0) {
        window.scrollBy(0, deltaY);
        const nextOver = findTargetSortableId(
          containerRef.current,
          pending.lastX,
          pending.lastY,
          pending.id,
        );
        setOverSafe(nextOver);
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(tick);
    }
  }, [setOverSafe]);

  const getHandleProps = useCallback(
    (item: T, index: number) => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (!enabledRef.current || itemsRef.current.length <= 1) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        e.stopPropagation();
        e.preventDefault();
        cleanupDrag();

        const handleEl = e.currentTarget;
        try {
          handleEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore on browsers that decline capture on detached or synthetic pointers
        }

        pendingRef.current = {
          id: item.id,
          label: getLabel(item),
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          active: false,
          handleEl,
        };

        const handlePointerMove = (moveEvent: PointerEvent) => {
          const pending = pendingRef.current;
          if (!pending || moveEvent.pointerId !== pending.pointerId) return;

          pending.lastX = moveEvent.clientX;
          pending.lastY = moveEvent.clientY;

          if (!pending.active) {
            const distance = Math.hypot(
              moveEvent.clientX - pending.startX,
              moveEvent.clientY - pending.startY,
            );
            if (distance < DRAG_THRESHOLD_PX) return;

            pending.active = true;
            prevBodyUserSelectRef.current = document.body.style.userSelect;
            prevBodyCursorRef.current = document.body.style.cursor;
            document.body.style.userSelect = 'none';
            document.body.style.cursor = 'grabbing';
            setActiveId(pending.id);
            setActiveLabel(pending.label);
            startAutoScrollLoop();
          }

          positionPreview(previewRef.current, moveEvent.clientX, moveEvent.clientY);
          const nextOver = findTargetSortableId(
            containerRef.current,
            moveEvent.clientX,
            moveEvent.clientY,
            pending.id,
          );
          setOverSafe(nextOver);
        };

        const handlePointerUp = (upEvent: PointerEvent) => {
          const pending = pendingRef.current;
          if (!pending || upEvent.pointerId !== pending.pointerId) return;

          const wasActive = pending.active;
          const draggedId = pending.id;
          const targetId = overIdRef.current;
          cleanupDrag();

          if (!wasActive || !targetId || targetId === draggedId) return;
          const current = itemsRef.current;
          const fromIdx = current.findIndex((entry) => entry.id === draggedId);
          const toIdx = current.findIndex((entry) => entry.id === targetId);
          if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

          void onReorderRef.current(arrayMove(current, fromIdx, toIdx), [...current]);
        };

        const handlePointerCancel = (cancelEvent: PointerEvent) => {
          const pending = pendingRef.current;
          if (!pending || cancelEvent.pointerId !== pending.pointerId) return;
          cleanupDrag();
        };

        const handleKeyDown = (keyEvent: KeyboardEvent) => {
          if (keyEvent.key === 'Escape') {
            cleanupDrag();
          }
        };

        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        window.addEventListener('pointerup', handlePointerUp);
        window.addEventListener('pointercancel', handlePointerCancel);
        window.addEventListener('keydown', handleKeyDown);

        listenersCleanupRef.current = () => {
          window.removeEventListener('pointermove', handlePointerMove);
          window.removeEventListener('pointerup', handlePointerUp);
          window.removeEventListener('pointercancel', handlePointerCancel);
          window.removeEventListener('keydown', handleKeyDown);
        };
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
        if (!enabledRef.current || itemsRef.current.length <= 1) return;
        const current = itemsRef.current;
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          if (index <= 0) return;
          e.preventDefault();
          void onReorderRef.current(arrayMove(current, index, index - 1), [...current]);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          if (index >= current.length - 1) return;
          e.preventDefault();
          void onReorderRef.current(arrayMove(current, index, index + 1), [...current]);
        }
      },
    }),
    [cleanupDrag, getLabel, setOverSafe, startAutoScrollLoop],
  );

  const getItemProps = useCallback(
    (id: string) => ({
      'data-sortable-id': id,
    }),
    [],
  );

  return {
    containerRef,
    previewRef,
    activeId,
    overId,
    activeLabel,
    getItemProps,
    getHandleProps,
  };
}
