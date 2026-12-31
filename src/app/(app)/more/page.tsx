"use client";

import Link from "next/link";
import { api } from "@/lib/client";

const LINKS = [
  { href: "/services", label: "Services library" },
  { href: "/messages", label: "Message log" },
  { href: "/import", label: "Import CSVs" },
  { href: "/settings", label: "Settings" },
  { href: "/week", label: "Week agenda" },
];

export default function MorePage() {
  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        More
      </h1>
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} className="card" style={{ textDecoration: "none", color: "inherit", fontWeight: 800 }}>
          {link.label}
        </Link>
      ))}
      <button
        className="btn btn-ghost"
        onClick={async () => {
          await api("/api/sync", { method: "POST" });
          window.location.reload();
        }}
      >
        Sync calendar, Square, and reminders
      </button>
      <button
        className="btn btn-secondary"
        onClick={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          window.location.href = "/login";
        }}
      >
        Sign out
      </button>
    </div>
  );
}
