"use client";
import { useEffect, useRef } from "react";
import { profileTypes } from "@/features/core/domain";
import type { Run } from "@/features/core/ui-types";
export function ProfileTypes({ roles, run }: { roles: string[]; run: Run }) {
  return (
    <>
      <div className="list-row">
        <div>
          <strong>Member</strong>
          <p className="fine">
            Everyone starts here: browse, connect, apply and send inquiries.
          </p>
        </div>
        <span className="badge">Always on</span>
      </div>
      {profileTypes.map((t) => {
        const on = roles.includes(t.role);
        return (
          <div className="list-row" key={t.role}>
            <div>
              <strong>{t.label}</strong>
              <p className="fine">{t.text}</p>
            </div>
            <button
              type="button"
              className={"button " + (on ? "" : "secondary")}
              aria-pressed={on}
              aria-label={t.label}
              onClick={() => {
                if (
                  !on ||
                  window.confirm(
                    `Turn off ${t.label}? Your published listings of this type will be hidden until you turn it on again.`,
                  )
                )
                  void run("profile-type", { role: t.role, enabled: !on });
              }}
            >
              {on ? "On ✓" : "Turn on"}
            </button>
          </div>
        );
      })}
      <div className="list-row">
        <div>
          <strong>Agent</strong>
          <p className="fine">
            Represents yacht and aircraft listings and receives their private
            inquiries. An administrator approves agents.
          </p>
        </div>
        <span className="badge">
          {roles.includes("AGENT") ? "Approved" : "By approval"}
        </span>
      </div>
    </>
  );
}
// Shown once, straight after onboarding.
export function ProfileTypeDialog({
  roles,
  run,
  done,
}: {
  roles: string[];
  run: Run;
  done: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const mine = profileTypes.filter((t) => roles.includes(t.role));
  return (
    <dialog
      ref={dialog}
      className="profile-type-dialog"
      aria-labelledby="profile-type-title"
      onClose={done}
    >
      <h2 id="profile-type-title">
        You joined as a {mine.map((t) => t.label).join(", ") || "Member"}
      </h2>
      <p className="muted">
        Your profile type decides what you can do on Netcozy. Turn on any that
        fit you. You can change this later under Profile & goals.
      </p>
      <ProfileTypes roles={roles} run={run} />
      <button
        type="button"
        className="button"
        onClick={() => dialog.current?.close()}
      >
        Continue →
      </button>
    </dialog>
  );
}
