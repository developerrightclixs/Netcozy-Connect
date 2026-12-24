"use client";
import { useEffect, useState } from "react";
import { deviceName } from "@/features/auth/device";
type Login = {
  id: string;
  name: string | null;
  method: string;
  device: string;
  created_at: string;
  current: boolean;
};
const methods: Record<string, string> = {
  PASSWORD: "Password",
  EMAIL_CODE: "Email code",
  PASSWORD_RESET: "Password reset",
  LINKEDIN: "LinkedIn",
};
export function LoginHistory({ everyone = false }: { everyone?: boolean }) {
  const [logins, setLogins] = useState<Login[] | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/logins" + (everyone ? "?everyone" : ""), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setLogins(body);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [everyone]);
  const shown = (logins ?? []).filter((l) =>
    (l.name || "New member").toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section className="panel" aria-label="Login history">
      <h2>
        {everyone ? "Login history (latest 200)" : "Your recent sign-ins"}
      </h2>
      <p className="muted">
        {everyone
          ? "Successful sign-ins by every member. Failed attempts are not listed."
          : "If you do not recognise one, reset your password. That signs out every other device."}
      </p>
      {everyone && (
        <label>
          Find a member
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {logins && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {everyone && <th>Member</th>}
                <th>Time</th>
                <th>Signed in with</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.id}>
                  {everyone && <td>{l.name || "New member"}</td>}
                  <td>{new Date(l.created_at).toLocaleString()}</td>
                  <td>{methods[l.method]}</td>
                  <td>
                    {deviceName(l.device)}
                    {l.current && " (this device)"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <p className="muted">No sign-ins to show yet.</p>}
        </div>
      )}
    </section>
  );
}
