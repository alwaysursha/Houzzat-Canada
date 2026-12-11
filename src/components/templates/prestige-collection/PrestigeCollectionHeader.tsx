"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AuthOpenButton } from "@/components/auth/AuthOpenButton";
import { formatPhoneDisplay } from "@/lib/phone/format";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { Magnetic, PRESTIGE_EASE_OUT } from "./PrestigeMotion";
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
  const headerRef = useRef<HTMLElement>(null);
  const [solid, setSolid] = useState(false);
  const interior = pathname !== "/";
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [menuPath, setMenuPath] = useState(`${pathname}?${search}`);
  const closeTimer = useRef(0);

  if (menuPath !== `${pathname}?${search}`) {
    setMenuPath(`${pathname}?${search}`);
    setOpen(false);
    setMenu(null);
  }

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return undefined;
    const apply = () => {
      const height = Math.ceil(header.getBoundingClientRect().height);
      document.documentElement.style.setProperty("--pc-fixed-header", `${height}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--pc-fixed-header");
    };
  }, []);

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
  const openMenu = (label: string) => {
    window.clearTimeout(closeTimer.current);
    setMenu(label);
  };
  const scheduleClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMenu(null), 140);
  };

  return (
    <>
    <motion.header
      ref={headerRef}
      initial={{ y: -70, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.9, delay: 0.15, ease: PRESTIGE_EASE_OUT }}
      className={solid || open || interior ? `${styles.header} ${styles.headerSolid}` : styles.header}
    >
      <div className={`${styles.wrap} ${styles.bar}`}>
        <Link
          href="/"
          className={styles.brand}
          aria-label={`${view.brandName} home`}
          onClick={() => {
            if (pathname === "/") document.dispatchEvent(new Event("prestige:scroll-top"));
            setOpen(false);
          }}
        >
          {view.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={view.logoUrl}
              alt=""
              className={view.headerWordmark ? styles.brandWordmark : undefined}
            />
          ) : (
            <>
              <strong>{view.brandName}</strong>
              <span className={styles.brandText}>
                <strong>{name}</strong>
                <span>{view.designation || view.brokerageName || "Prestige Collection"}</span>
              </span>
            </>
          )}
        </Link>
        <nav className={styles.nav} aria-label="Primary">
          {NAV.map((link) => {
            const pathOnly = link.href.split("?")[0] ?? link.href;
            const active = pathname === pathOnly && !link.href.includes("?");
            return (
              <div
                key={link.label}
                className={styles.navItem}
                onMouseEnter={() => link.items.length > 0 && openMenu(link.label)}
                onMouseLeave={() => link.items.length > 0 && scheduleClose()}
              >
                <Link href={link.href} className={active ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink}>
                  {link.label}
                  {link.items.length > 0 ? (
                    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4.5 6 8l4-3.5" fill="none" stroke="currentColor" strokeWidth="1" /></svg>
                  ) : null}
                </Link>
                <AnimatePresence>
                  {menu === link.label && link.items.length > 0 ? (
                    <motion.div
                      key={`${link.label}-menu`}
                      className={styles.dropdown}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.28, ease: PRESTIGE_EASE_OUT }}
                    >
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
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>
        <div className={styles.tools}>
          {view.agentPhone ? (
            <Magnetic strength={0.12}>
              <a className={styles.phoneLink} href={`tel:${view.agentPhone}`}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h2.2l1 2.4-1.3 1a9 9 0 0 0 4.2 4.2l1-1.3 2.4 1V12a1 1 0 0 1-1 1A11.5 11.5 0 0 1 2 3.5a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" strokeWidth="1" /></svg>
                {formatPhoneDisplay(view.agentPhone)}
              </a>
            </Magnetic>
          ) : null}
          <Link className={styles.iconBtn} href="/account/saved" aria-label="Saved properties">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13.2 2.6 8.1A3.2 3.2 0 0 1 8 4.2a3.2 3.2 0 0 1 5.4 3.9L8 13.2Z" fill="none" stroke="currentColor" strokeWidth="1.1" /></svg>
          </Link>
          {status === "authenticated" ? (
            <Link className={styles.iconBtn} href="/account">Account</Link>
          ) : (
            <AuthOpenButton className={styles.iconBtn} mode="sign-in" callbackUrl="/account">Sign in</AuthOpenButton>
          )}
          <Magnetic strength={0.22}>
            <Link className={styles.call} href="/contact">
              Book a call
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12 12 4M6 4h6v6" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
            </Link>
          </Magnetic>
          <button type="button" className={styles.burger} aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((value) => !value)}>
            {open ? (
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 3.2 12.8 12.8M12.8 3.2 3.2 12.8" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
            ) : (
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.25h11M2.5 8h11M2.5 11.75h11" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
            )}
          </button>
        </div>
      </div>
    </motion.header>
    <AnimatePresence>
      {open ? (
        <motion.div
          key="mobile-menu"
          className={styles.menu}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4 }}
          data-lenis-prevent
        >
          <div className={styles.menuScroll}>
            {NAV.map((link, index) => (
              <motion.div
                key={link.label}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ delay: 0.06 + index * 0.05, duration: 0.55, ease: PRESTIGE_EASE_OUT }}
                className={styles.menuItem}
              >
                <Link href={link.href} onClick={() => setOpen(false)}>
                  <span>0{index + 1}</span>
                  {link.label}
                </Link>
              </motion.div>
            ))}
            <Link className={styles.button} href="/contact" onClick={() => setOpen(false)}>Book a call</Link>
            {view.agentPhone ? <a className={styles.menuPhone} href={`tel:${view.agentPhone}`}>{formatPhoneDisplay(view.agentPhone)}</a> : null}
            {name ? <p className={styles.script}>{name}</p> : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
    </>
  );
}
