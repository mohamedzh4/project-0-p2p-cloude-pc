import { useEffect, useRef } from "react";

import { mountSmookCursor, type SmookOptions } from "./smookCursorEngine";

/**
 * smook-cursor for React: coloured ink in water, stirred by the pointer.
 *
 * scope "parent": the ink fills this component's parent element and follows
 * the pointer over it (the parent should be positioned, with isolation).
 * scope "window": a fixed layer behind the whole page that follows the
 * pointer everywhere; content with its own background covers it.
 *
 * The engine (smookCursorEngine.ts) creates the canvas itself; this component
 * only marks where it goes.
 */
interface SmookCursorProps extends Omit<SmookOptions, "className"> {
  scope?: "parent" | "window";
}

export function SmookCursor({ scope = "parent", ...options }: SmookCursorProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const key = JSON.stringify(options);

  useEffect(() => {
    const target = scope === "window" ? window : ref.current?.parentElement;
    if (!target) return;
    return mountSmookCursor(target, {
      ...options,
      className: scope === "window" ? "smook smook-window" : "smook",
    });
    // Options are compared by value so an inline object doesn't remount it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, key]);

  return <span ref={ref} hidden />;
}
