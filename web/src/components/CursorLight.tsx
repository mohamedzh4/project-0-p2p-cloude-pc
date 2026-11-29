import { useEffect, useRef } from "react";

/**
 * A soft light that follows the mouse on every page. It is one fixed layer
 * over the whole site that never takes clicks; it eases toward the pointer
 * and fades out when the pointer leaves the window. Off for touch screens.
 */
export function CursorLight() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = { x: window.innerWidth / 2, y: window.innerHeight / 3 };
    const pos = { ...target };
    let frame = 0;
    let moving = false;

    const paint = () => {
      el.style.setProperty("--light-x", `${pos.x}px`);
      el.style.setProperty("--light-y", `${pos.y}px`);
    };

    const step = () => {
      pos.x += (target.x - pos.x) * 0.14;
      pos.y += (target.y - pos.y) * 0.14;
      paint();
      if (Math.abs(target.x - pos.x) + Math.abs(target.y - pos.y) > 0.5) {
        frame = requestAnimationFrame(step);
      } else {
        moving = false;
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      target.x = event.clientX;
      target.y = event.clientY;
      el.dataset.on = "true";
      if (reduce) {
        pos.x = target.x;
        pos.y = target.y;
        paint();
      } else if (!moving) {
        moving = true;
        frame = requestAnimationFrame(step);
      }
    };
    // Leaving the window is a mouseout with nothing to go to.
    const onOut = (event: MouseEvent) => {
      if (!event.relatedTarget) el.dataset.on = "false";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseout", onOut);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onOut);
    };
  }, []);

  return <div ref={ref} className="cursor-light" data-on="false" aria-hidden="true" />;
}
