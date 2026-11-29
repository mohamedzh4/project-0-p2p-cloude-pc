import { AuthForm } from "../components/AuthForm";
import { PixelIcon } from "../components/PixelIcon";
import { routeHref } from "../router";
import type { AuthMode } from "../types";

interface AuthPageProps {
  mode: AuthMode;
  busy: boolean;
  email: string;
  password: string;
  error: string | null;
  reason: string | null;
  onMode: (mode: AuthMode) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onSubmit: () => void;
}

export function AuthPage(props: AuthPageProps) {
  return (
    <div className="auth">
      <aside className="auth-art">
        <img src="/img/hero-create-crop.webp" alt="" width={776} height={528} />
        <div className="auth-art-copy">
          <p className="auth-quote">A render farm, a game rig, a quiet place to code. Borrowed for the evening.</p>
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-top">
          <a className="brand back-home" href={routeHref("home")} aria-label="Back to Blue Sky home">
            <svg className="back-chevron" width="12" height="22" viewBox="0 0 12 22" fill="none" aria-hidden="true">
              <path d="M10 2 2 11l8 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <PixelIcon name="cloud" size={22} />
            <span>Blue Sky</span>
          </a>
        </div>
        <AuthForm {...props} />
        <p className="auth-foot">Your sign-in lasts until you close this tab.</p>
      </main>
    </div>
  );
}
