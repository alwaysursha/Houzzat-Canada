"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { AuthOpenButton } from "@/components/auth/AuthOpenButton";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import styles from "./prestige-collection.module.css";

const NAV = [
  {
    label: "Buy",
    href: "/search?transactionType=SALE",
    items: [
      { label: "All residences", href: "/search?transactionType=SALE", meta: "Published listings" },
      { label: "New listings", href: "/search?transactionType=SALE&sort=newest", meta: "Newest first" },
      { label: "Open houses", href: "/open-houses", meta: "Scheduled visits" },
      { label: "Recently sold", href: "/search?status=SOLD&transactionType=SALE", meta: "Closed sales" },
      { label: "Commercial", href: "/search?segment=COMMERCIAL&transactionType=SALE", meta: "Business premises" },
    ],
  },
  {
    label: "Rent",
    href: "/search?transactionType=LEASE",
    items: [
      { label: "All rentals", href: "/search?transactionType=LEASE", meta: "Homes for lease" },
      { label: "Commercial lease", href: "/search?segment=COMMERCIAL&transactionType=LEASE", meta: "Premises for lease" },
    ],
  },
  {
    label: "Sell",
    href: "/home-valuation",
    items: [
      { label: "Home valuation", href: "/home-valuation", meta: "Existing estimate" },
      { label: "Seller readiness", href: "/tools/seller-readiness", meta: "Existing checklist" },
      { label: "Buyer affordability", href: "/tools/affordability", meta: "Existing calculator" },
    ],
  },
  { label: "Neighbourhoods", href: "/communities", items: [] },
  { label: "About", href: "/about", items: [] },
] as const;

export function PrestigeCollectionHeader({ view }: { view: PrestigeCollectionView }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams().toString();
  const { status } = useSession();
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [menuPath, setMenuPath] = useState(`${pathname}?${search}`);

  if (menuPath !== `${pathname}?${search}`) {
    setMenuPath(`${pathname}?${search}`);
    setOpen(false);
    setMenu(null);
  }

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSolid(window.scrollY > 40));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const name = view.agentName || view.brandName;

  return (
    <header className={solid || open ? `${styles.header} ${styles.headerSolid}` : styles.header}>
      <div className={`${styles.wrap} ${styles.bar}`}>
        <Link href="/" className={styles.brand} aria-label={`${view.brandName} home`}>
          {view.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={view.logoUrl} alt="" />
          ) : (
            <strong>{view.brandName}</strong>
          )}
          <span className={styles.brandText}>
            <strong>{name}</strong>
            <span>{view.designation || view.brokerageName || "Prestige Collection"}</span>
          </span>
        </Link>
        <nav className={styles.nav} aria-label="Primary">
          {NAV.map((link) => {
            const pathOnly = link.href.split("?")[0] ?? link.href;
            const active = pathname === pathOnly && !link.href.includes("?");
            return (
              <div
                key={link.label}
                className={styles.navItem}
                onMouseEnter={() => link.items.length > 0 && setMenu(link.label)}
                onMouseLeave={() => setMenu(null)}
              >
                <Link href={link.href} className={active ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink}>
                  {link.label}
                </Link>
                {menu === link.label && link.items.length > 0 ? (
                  <div className={styles.dropdown}>
                    <div className={styles.dropdownInner}>
                      {link.items.map((item) => (
                        <Link key={item.href} href={item.href} className={styles.dropLink} onClick={() => setMenu(null)}>
                          <span>
                            <strong>{item.label}</strong>
                            <span>{item.meta}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
        <div className={styles.tools}>
          {view.agentPhone ? <a className={styles.iconBtn} href={`tel:${view.agentPhone}`}>{view.agentPhone}</a> : null}
          <Link className={styles.iconBtn} href="/account/saved">Saved</Link>
          {status === "authenticated" ? (
            <Link className={styles.iconBtn} href="/account">Account</Link>
          ) : (
            <AuthOpenButton className={styles.iconBtn} mode="sign-in" callbackUrl="/account">Sign in</AuthOpenButton>
          )}
          <button type="button" className={styles.burger} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>
      {open ? (
        <div className={`${styles.wrap} ${styles.drawer}`}>
          {NAV.map((link) => (
            <Link key={link.label} href={link.href} onClick={() => setOpen(false)}>{link.label}</Link>
          ))}
          <Link href="/contact" onClick={() => setOpen(false)}>Contact</Link>
        </div>
      ) : null}
    </header>
  );
}
