"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useCallback, useSyncExternalStore } from "react";
import { isAdmin } from "@/features/core/domain";
import type { WorkspaceData, Run } from "@/features/core/ui-types";
import { Overview } from "./workspace-overview";
import { ProfileGoals } from "./workspace-profile";
import { Matches, Outreach } from "./workspace-matches";
import { Pipeline, Settings } from "./workspace-settings";
import { Admin } from "./workspace-admin";
import { PropertyWorkspace } from "./property-workspace";
import { Brand, NavIcon } from "./brand";
import { WorkspaceLoader } from "./workspace-loader";
import { ModuleWorkspace } from "./module-workspace";
import { StudioWorkspace } from "./studio-workspace";
import { Credits } from "./credits";
import { Analytics } from "./analytics";
import { StudyDirectory } from "./study-directory";
import { usePresence } from "./use-presence";
const nav = [
  ["dashboard", "Overview", "◈"],
  ["onboarding", "Profile & goals", "◎"],
  ["matches", "Discover matches", "✧"],
  ["outreach", "Outreach drafts", "↗"],
  ["pipeline", "My pipeline", "▤"],
  ["properties", "Properties & forms", "⌂"],
  ["talent", "Talent & testers", ""],
  ["marketplace", "Yachts & vehicles", ""],
  ["events", "Events & tickets", ""],
  ["li3k-studio", "LI3K Studio", ""],
  ["studies", "Clinical studies", ""],
  ["credits", "Credits & referrals", ""],
  ["analytics", "Analytics", ""],
  ["settings", "Privacy & settings", "⚙"],
];
const sidebarPreference = "netcozy-sidebar-collapsed";
let sidebarFallback = false;
function subscribeToSidebar(onChange: () => void) {
  window.addEventListener(sidebarPreference, onChange);
  return () => window.removeEventListener(sidebarPreference, onChange);
}
function readSidebarPreference() {
  try {
    return window.sessionStorage.getItem(sidebarPreference) === "true";
  } catch {
    return sidebarFallback;
  }
}
export function Workspace({ section }: { section: string }) {
  const router = useRouter();
  usePresence();
  const sidebarCollapsed = useSyncExternalStore(
    subscribeToSidebar,
    readSidebarPreference,
    () => false,
  );
  const sidebarAction = sidebarCollapsed
    ? "Expand sidebar"
    : "Collapse sidebar";
  const [data, setData] = useState<WorkspaceData | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const endpoint =
    section === "admin" ? "/api/core" : "/api/core?view=workspace";
  const load = useCallback(async () => {
    const r = await fetch(endpoint, { cache: "no-store" });
    if (r.status === 401) {
      router.replace("/login");
      return;
    }
    const body = await r.json();
    if (!r.ok) throw new Error(body.error ?? "Unable to load your workspace.");
    setError("");
    setData(body);
  }, [router, endpoint]);
  useEffect(() => {
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) {
          router.replace("/login");
          return;
        }
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Unable to load workspace.");
        if (active) {
          setError("");
          setData(body);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [router, endpoint]);
  const run: Run = async (action, input) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/core", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data: input }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Unable to save.");
      await load();
      setMessage("Saved successfully.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  async function logout() {
    setBusy(true);
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      if (!r.ok) throw new Error("Unable to sign out.");
      router.replace("/login");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const name = data?.profile?.display_name || "Your workspace";
  return (
    <div className="app-shell" data-sidebar-collapsed={sidebarCollapsed}>
      <a className="skip" href="#workspace-main">
        Skip to content
      </a>
      <aside className="sidebar" id="workspace-sidebar">
        <div className="sidebar-header">
          <Brand />
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={sidebarAction}
            title={sidebarAction}
            aria-expanded={!sidebarCollapsed}
            aria-controls="workspace-sidebar"
            onClick={() => {
              sidebarFallback = !sidebarCollapsed;
              try {
                window.sessionStorage.setItem(
                  sidebarPreference,
                  String(sidebarFallback),
                );
              } catch {
                // The current page can still toggle when storage is unavailable.
              }
              window.dispatchEvent(new Event(sidebarPreference));
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </button>
        </div>
        <p className="nav-label">YOUR WORKSPACE</p>
        <nav aria-label="Workspace">
          {nav.map(([path, label]) => (
            <Link
              key={path}
              href={"/" + path}
              aria-current={section === path ? "page" : undefined}
              aria-label={label}
              title={sidebarCollapsed ? label : undefined}
              className={section === path ? "active" : ""}
            >
              <NavIcon name={path} />
              <span className="sidebar-link-label">{label}</span>
            </Link>
          ))}
          {data && isAdmin(data.roles) && (
            <Link
              href="/admin"
              className={section === "admin" ? "active" : ""}
              aria-current={section === "admin" ? "page" : undefined}
              aria-label="Administration"
              title={sidebarCollapsed ? "Administration" : undefined}
            >
              <NavIcon name="admin" />
              <span className="sidebar-link-label">Administration</span>
            </Link>
          )}
        </nav>
        <div className="sidebar-note">
          <span>✧</span>
          <strong>Connections with purpose</strong>
          <p>Focus on the people and opportunities that fit your goals.</p>
        </div>
        <div className="sidebar-user">
          <div className="avatar">{name[0]?.toUpperCase()}</div>
          <div>
            <strong>{name}</strong>
            <small>{data?.roles.join(" · ") ?? "Member workspace"}</small>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <span>
            Workspace{" "}
            <span className="muted">/ {section.replace("-", " ")}</span>
          </span>
          <div className="row">
            <span className="environment-dot">Development</span>
            <button
              className="text-button"
              onClick={() => void logout()}
              disabled={busy}
            >
              Sign out →
            </button>
          </div>
        </header>
        <main id="workspace-main" className="workspace-main">
          <div className="page-heading">
            <div>
              <p className="eyebrow">MAKE EVERY CONNECTION COUNT</p>
              <h1>
                {section === "dashboard"
                  ? "Welcome" +
                    (data?.profile?.display_name
                      ? ", " + data.profile.display_name.split(" ")[0]
                      : "") +
                    "."
                  : (nav.find((n) => n[0] === section)?.[1] ??
                    "Administration")}
              </h1>
              <p className="muted">
                {section === "dashboard"
                  ? "A little clarity. The right people. Your next step."
                  : "A focused space for your next meaningful connection."}
              </p>
            </div>
            <span className="pill">
              {section === "properties"
                ? "REAL ESTATE · PREVIEW"
                : "WORKSPACE · PREVIEW"}
            </span>
          </div>
          {error && (
            <div className="notice error" role="alert">
              {error}{" "}
              {!data && (
                <button
                  className="text-button"
                  onClick={() => void load().catch((e) => setError(e.message))}
                >
                  Try again
                </button>
              )}
            </div>
          )}
          {message && (
            <div className="notice success" role="status">
              {message}
            </div>
          )}
          {!data && !error && <WorkspaceLoader />}
          {data && (
            <fieldset
              className="workspace-fields"
              disabled={busy}
              aria-busy={busy}
            >
              {section === "dashboard" ? (
                <Overview data={data} />
              ) : section === "onboarding" ? (
                <ProfileGoals data={data} run={run} />
              ) : section === "matches" ? (
                <Matches data={data} run={run} />
              ) : section === "outreach" ? (
                <Outreach data={data} run={run} />
              ) : section === "pipeline" ? (
                <Pipeline data={data} run={run} />
              ) : section === "properties" ? (
                <PropertyWorkspace />
              ) : ["talent", "marketplace", "events"].includes(section) ? (
                <ModuleWorkspace key={section} section={section} />
              ) : section === "li3k-studio" ? (
                <StudioWorkspace />
              ) : section === "studies" ? (
                <StudyDirectory />
              ) : section === "credits" ? (
                <Credits />
              ) : section === "analytics" ? (
                <Analytics admin={isAdmin(data.roles)} />
              ) : section === "settings" ? (
                <Settings data={data} run={run} />
              ) : (
                <Admin data={data} run={run} />
              )}
            </fieldset>
          )}
        </main>
        <footer className="workspace-footer">
          Built around relevance. Powered by your choices.
        </footer>
      </div>
    </div>
  );
}
