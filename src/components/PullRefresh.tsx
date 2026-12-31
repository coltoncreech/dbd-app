"use client";

import { useRef, useState } from "react";

export function PullRefresh({
  onRefresh,
  children,
}: {
  onRefresh: () => Promise<void>;
  children: React.ReactNode;
}) {
  const startY = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (busy) return;
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
      setPull(0);
    }
  }

  return (
    <div
      onTouchStart={(event) => {
        if (window.scrollY <= 0) startY.current = event.touches[0]?.clientY ?? null;
      }}
      onTouchMove={(event) => {
        if (startY.current == null || busy) return;
        const delta = (event.touches[0]?.clientY ?? startY.current) - startY.current;
        if (delta > 0 && window.scrollY <= 0) setPull(Math.min(delta, 80));
      }}
      onTouchEnd={() => {
        startY.current = null;
        if (pull > 56) void refresh();
        else setPull(0);
      }}
    >
      <div className="spread" style={{ marginBottom: 8 }}>
        <span className="muted" style={{ fontSize: 13 }}>
          {busy ? "Refreshing calendar and Square…" : pull > 56 ? "Release to refresh" : "Pull down to refresh"}
        </span>
        <button className="btn btn-ghost" style={{ minHeight: 40 }} onClick={() => void refresh()} disabled={busy}>
          Refresh
        </button>
      </div>
      {children}
    </div>
  );
}
