import Link from "next/link";
import { Brand } from "./brand";
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-layout">
      <div className="auth-aside">
        <Brand href="/" />
        <p className="eyebrow">MORE RELEVANCE. REAL CONNECTIONS.</p>
        <h1>Your next opportunity starts with the right people.</h1>
        <p>
          A focused workspace for your goals, introductions and relationships.
        </p>
        <div className="auth-note">
          One account. Multiple goals. You stay in control.
        </div>
      </div>
      <main className="auth-main">
        <div className="auth-mobile-brand">
          <Brand href="/" />
        </div>
        <Link className="back" href="/">
          ← Back to Netcozy
        </Link>
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}
