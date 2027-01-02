"use client";

import { useEffect, useState } from "react";

export default function LoginPage() {
  const [status, setStatus] = useState<{ googleConfigured: boolean; demoAvailable: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("error");
    if (code === "allowlist") setError("That Google account is not on the allowlist.");
    else if (code) setError("Google sign-in did not finish. Try again.");
    fetch("/api/auth/status", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("status");
        return r.json();
      })
      .then(setStatus)
      .catch(() => setError("Could not check sign-in. Reload this page."));
  }, []);

  async function demo() {
    setBusy(true);
    const response = await fetch("/api/auth/demo", { method: "POST" });
    if (response.ok) window.location.href = "/";
    else {
      setBusy(false);
      setError("Demo sign-in is unavailable.");
    }
  }

  return (
    <main className="app-shell" style={{ paddingBottom: 32, display: "flex", flexDirection: "column", justifyContent: "center", minHeight: "100dvh" }}>
      <div className="card stack" style={{ padding: 24 }}>
        <div className="display" style={{ fontSize: 36, lineHeight: 1.05 }}>
          Done by Darcee
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Scheduling, client texts, checkout, and books for the studio. Everything stays behind sign-in.
        </p>
        {error ? <div className="banner banner-dry">{error}</div> : null}
        {status?.googleConfigured ? (
          <a
            className="btn"
            href="/api/auth/google"
            onClick={(event) => {
              event.preventDefault();
              window.location.assign(`/api/auth/google?t=${Date.now()}`);
            }}
          >
            Continue with Google
          </a>
        ) : status && !status.googleConfigured ? (
          <>
            <div className="banner banner-dry">
              Google sign-in is not configured yet. Use demo access to explore the sample studio. Add Google OAuth and the allowlist before importing real client data.
            </div>
            <button className="btn" onClick={demo} disabled={busy}>
              {busy ? "Opening studio…" : "Enter demo studio"}
            </button>
          </>
        ) : null}
      </div>
    </main>
  );
}
