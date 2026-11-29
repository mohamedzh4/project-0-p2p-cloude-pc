import { routeHref } from "../router";
import { PixelIcon } from "./PixelIcon";

/**
 * The Blue Sky mark. With `back`, a thin chevron sits in front of it and the
 * whole mark reads as "back to the home page" (login, sign-up, dashboard).
 */
export function Brand({ back = false }: { back?: boolean }) {
  return (
    <a
      className={back ? "brand back-home" : "brand"}
      href={routeHref("home")}
      aria-label={back ? "Back to Blue Sky home" : undefined}
    >
      {back ? (
        <svg className="back-chevron" width="12" height="22" viewBox="0 0 12 22" fill="none" aria-hidden="true">
          <path d="M10 2 2 11l8 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
      <PixelIcon name="cloud" size={22} />
      <span>Blue Sky</span>
    </a>
  );
}
