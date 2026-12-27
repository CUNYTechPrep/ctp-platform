import { useLayoutEffect, type RefObject } from "react";

const GAP = 4;
const EDGE = 8;

/**
 * Shows an element on top of the whole page, below a field or above it, wherever there's more room. A window
 * with a scrollbar can't cut it off. It stays where it is in the page's code, so the keyboard, a screen reader
 * and a dialog around it see no difference. The element needs popover="manual".
 */
export function useOverPage(field: RefObject<HTMLElement | null>, over: RefObject<HTMLElement | null>, { open, most, least }: { open: boolean; /** The biggest height. */ most: number; /** It's as wide as the field, and at least this. */ least: number }) {
  // After each render too, because the list gets shorter while they type.
  useLayoutEffect(() => {
    if (!open || !field.current || !over.current) return;
    const [box, list] = [field.current, over.current];
    if (!list.matches(":popover-open")) list.showPopover();
    let last = "";
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const at = box.getBoundingClientRect();
      // What you can see: on a phone the keyboard takes a part of the window.
      const seen = window.visualViewport;
      const [top, height, across] = [seen?.offsetTop ?? 0, seen?.height ?? window.innerHeight, document.documentElement.clientWidth];
      const now = [at.left, at.top, at.width, at.height, top, height, across].join();
      if (now === last) return;
      last = now;

      const width = Math.min(Math.max(at.width, least), across - 2 * EDGE);
      list.style.width = `${width}px`;
      list.style.left = `${Math.max(EDGE, Math.min(at.left, across - EDGE - width))}px`;
      const below = top + height - at.bottom - GAP - EDGE;
      const above = at.top - top - GAP - EDGE;
      const wanted = Math.min(most, list.scrollHeight + list.offsetHeight - list.clientHeight);
      const isBelow = below >= wanted || below >= above;
      list.style.maxHeight = `${Math.max(0, Math.min(most, isBelow ? below : above))}px`;
      list.style.top = isBelow ? `${at.bottom + GAP}px` : `${at.top - GAP - list.offsetHeight}px`;
    };
    place();
    // On every frame, because the field also moves with a scroll or while its window slides in.
    return () => cancelAnimationFrame(frame);
  });
}
