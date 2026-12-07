"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { AuthOpenButton } from "@/components/auth/AuthOpenButton";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import styles from "./prestige-collection.module.css";

const LINKS = [
  { href: "/search?transactionType=SALE", label: "Buy", match: "sale" },
  { href: "/search?transactionType=LEASE", label: "Rent", match: "lease" },
  { href: "/search?status=SOLD&transactionType=SALE", label: "Sold", match: "sold" },
  { href: "/home-valuation", label: "Value", match: "value" },
  { href: "/contact", label: "Contact", match: "contact" },
] as const;

function current(pathname: string, search: string, match: (typeof LINKS)[number]["match"]) {
  if (match === "value") return pathname.startsWith("/home-valuation");
  if (match === "contact") return pathname.startsWith("/contact");
  if (!pathname.startsWith("/search")) return false;
  const params = new URLSearchParams(search);
  if (match === "sold") return params.get("status") === "SOLD";
  if (match === "lease") return params.get("transactionType") === "LEASE";
  return params.get("status") !== "SOLD" && params.get("transactionType") !== "LEASE";
}

export function PrestigeCollectionHeader({ view }: { view: PrestigeCollectionView }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams().toString();
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const { status } = useSession();

  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    const frame = window.requestAnimationFrame(onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const links = (
    <>
      {LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={current(pathname, search, link.match) ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </>
  );

  return (
    <header className={`${styles.header} ${solid || open ? styles.headerSolid : ""}`}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} aria-label={`${view.brandName} home`}>
          {view.logoUrl ? (
            // Workspace logo is an existing tenant asset, not a generated mark.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={view.logoUrl} alt="" className={styles.logo} />
          ) : (
            <span className={styles.wordmark}>{view.brandName}</span>
          )}
          <span className={styles.brandMeta}>
            <span className={styles.kicker}>{view.brandName}</span>
            {view.brokerageName ? <span className={styles.kicker}>{view.brokerageName}</span> : null}
          </span>
        </Link>
        <nav className={styles.nav} aria-label="Primary">
          {links}
        </nav>
        <div className={styles.account}>
          {status === "authenticated" ? (
            <Link href="/account">Account</Link>
          ) : (
            <>
              <AuthOpenButton mode="sign-in">Log in</AuthOpenButton>
              <AuthOpenButton mode="sign-up">Register</AuthOpenButton>
            </>
          )}
        </div>
        <button
          type="button"
          className={styles.menuButton}
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open ? (
        <div className={styles.drawer}>
          <nav className={styles.menuLink} aria-label="Mobile">
            {links}
          </nav>
          {status === "authenticated" ? (
            <Link href="/account">Account</Link>
          ) : (
            <AuthOpenButton mode="sign-in">Log in</AuthOpenButton>
          )}
        </div>
      ) : null}
    </header>
  );
}
