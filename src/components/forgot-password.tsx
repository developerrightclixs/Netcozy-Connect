"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthLayout } from "./auth-layout";
import { useReady } from "./use-ready";
export function ForgotPassword() {
  const router = useRouter(),
    ready = useReady();
  const [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [codeStep, setCodeStep] = useState(false),
    [linked, setLinked] = useState(false),
    [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    // The emailed button carries the code after "#", which browsers never send
    // to a server. Opening it changes nothing until a new password is saved.
    const read = () => {
      const [, address, digits] =
        /^#email=([^&]+)&code=([0-9]{6,10})$/.exec(window.location.hash) ?? [];
      if (!address) return;
      window.history.replaceState(null, "", window.location.pathname);
      try {
        setEmail(decodeURIComponent(address));
      } catch {
        return;
      }
      setCode(digits);
      setCodeStep(true);
      setLinked(true);
      setError("");
      setMessage("");
    };
    const timer = setTimeout(read);
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", read);
    };
  }, []);
  async function send(action: "forgot" | "reset", data: object) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Please try again.");
      if (action === "reset") return router.replace("/dashboard");
      setMessage(result.message);
      setCode("");
      setCodeStep(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect.");
      // Show the code field again so a new code can be entered.
      setLinked(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthLayout>
      <p className="eyebrow">ACCOUNT RECOVERY</p>
      <h1>{codeStep ? "Choose a new password" : "Forgot your password?"}</h1>
      <p className="muted">
        {linked
          ? "Your code is already filled in. Your other devices will be signed out."
          : codeStep
            ? "Enter the newest code from your email and your new password. Your other devices will be signed out."
            : "Enter your email address and we will send you a code to reset it."}
      </p>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice success" role="status">
          {message}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!codeStep) return void send("forgot", { email });
          const fields = new FormData(e.currentTarget),
            password = fields.get("password");
          if (password !== fields.get("confirmation"))
            return setError("Passwords do not match.");
          void send("reset", { email, token: code, password });
        }}
      >
        {linked ? (
          <p className="notice reset-account">
            Resetting the password for <strong>{email}</strong>
          </p>
        ) : (
          <label>
            Email address
            <input
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {codeStep && (
          <>
            {!linked && (
              <label>
                Reset code
                <input
                  autoComplete="one-time-code"
                  required
                  minLength={6}
                  maxLength={10}
                  inputMode="numeric"
                  pattern="[0-9]{6,10}"
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim())}
                />
              </label>
            )}
            <label>
              New password
              <input
                name="password"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                placeholder="At least 12 characters"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirmation"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={visible}
                onChange={(e) => setVisible(e.target.checked)}
              />
              Show passwords
            </label>
          </>
        )}
        <button className="button full" disabled={!ready || busy}>
          {busy
            ? "Please wait…"
            : codeStep
              ? "Save new password"
              : "Send reset code"}
        </button>
      </form>
      <div className="reset-actions">
        <Link href="/login">← Back to sign in</Link>
        <button
          type="button"
          className="text-button"
          disabled={!ready || busy || (codeStep && !email)}
          onClick={() => {
            if (codeStep) return void send("forgot", { email });
            setError("");
            setCodeStep(true);
          }}
        >
          {codeStep ? "Send a new code" : "I already have a code"}
        </button>
      </div>
    </AuthLayout>
  );
}
