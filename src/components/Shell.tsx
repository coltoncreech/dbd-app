"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Me = {
  user: { name: string; email: string; isDemo: boolean };
  smsMode: string;
  calendarMode: string;
  settings: { timezone: string };
};

const NAV = [
  { href: "/", label: "Today" },
  { href: "/clients", label: "Clients" },
  { href: "/book", label: "Book" },
  { href: "/money", label: "Money" },
  { href: "/more", label: "More" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<Me>("/api/auth/me").then(setMe).catch(() => undefined);
  }, [pathname]);

  return (
    <>
      <div className="app-shell">
        <header className="spread" style={{ marginBottom: 16 }}>
          <div>
            <div className="display" style={{ fontSize: 28, lineHeight: 1 }}>
              Done by Darcee
            </div>
            <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              {me?.user.isDemo ? "Demo studio · sample data" : me?.user.name || "Studio"}
            </div>
          </div>
          <Link href="/week" className="btn btn-secondary" style={{ minHeight: 44 }}>
            Week
          </Link>
        </header>
        {me?.user.isDemo ? (
          <div className="banner banner-sample">
            Sample data is loaded so you can try booking, checkout, and P&amp;L before real clients are imported.
          </div>
        ) : null}
        {me && (me.calendarMode === "dry-run" || me.smsMode === "dry-run") ? (
          <div className="banner banner-dry">
            {me.calendarMode === "dry-run" ? "Calendar dry-run: appointments stay in the app until Google is connected. " : ""}
            {me.smsMode === "dry-run" ? "SMS dry-run: texts are logged, not sent, until Twilio is connected." : ""}
          </div>
        ) : null}
        {children}
      </div>
      <nav className="bottom-nav">
        {NAV.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/" || pathname.startsWith("/appointments") || pathname === "/week"
              : pathname.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} className={active ? "active" : ""}>
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
