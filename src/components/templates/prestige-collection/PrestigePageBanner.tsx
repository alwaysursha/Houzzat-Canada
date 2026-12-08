"use client";

import { usePathname } from "next/navigation";
import { SplitWords } from "./PrestigeMotion";
import styles from "./prestige-collection.module.css";

const ASSET = "/templates/prestige-collection";

const PAGES = [
  { test: (path: string) => path.startsWith("/search"), eyebrow: "The collection", title: "Search", accent: "the residences.", image: "toronto-01.jpg" },
  { test: (path: string) => path.startsWith("/contact"), eyebrow: "Begin quietly", title: "A conversation,", accent: "without obligation.", image: "living-02.jpg" },
  { test: (path: string) => path.startsWith("/about"), eyebrow: "The representative", title: "A quieter kind", accent: "of representation.", image: "residence-03.jpg" },
  { test: (path: string) => path.startsWith("/communities") || path.startsWith("/neighbourhood"), eyebrow: "Know the ground", title: "Neighbourhoods", accent: "worth a visit.", image: "toronto-02.jpg" },
  { test: (path: string) => path.startsWith("/home-valuation"), eyebrow: "For sellers", title: "Home", accent: "valuation.", image: "residence-08.jpg" },
  { test: (path: string) => path.startsWith("/tools/affordability"), eyebrow: "For buyers", title: "Buyer", accent: "affordability.", image: "living-06.jpg" },
  { test: (path: string) => path.startsWith("/tools/seller-readiness"), eyebrow: "For sellers", title: "Seller", accent: "readiness.", image: "living-03.jpg" },
  { test: (path: string) => path.startsWith("/open-houses"), eyebrow: "Visit", title: "Open", accent: "houses.", image: "living-04.jpg" },
  { test: (path: string) => path.startsWith("/pre-construction"), eyebrow: "Projects", title: "Preconstruction", accent: "available here.", image: "residence-12.jpg" },
  { test: (path: string) => path.startsWith("/blog"), eyebrow: "Notes", title: "Journal", accent: "from the team.", image: "toronto-03.jpg" },
  { test: (path: string) => path.startsWith("/account"), eyebrow: "Your account", title: "Saved", accent: "and private.", image: "living-09.jpg" },
] as const;

export function PrestigePageBanner({ framed = false }: { framed?: boolean }) {
  const pathname = usePathname() ?? "/";
  if (pathname === "/") return null;
  const page = PAGES.find((entry) => entry.test(pathname));
  if (!page) return null;
  return (
    <header className={framed ? `${styles.banner} ${styles.bannerCard}` : styles.banner}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${ASSET}/${page.image}`} alt="" />
      <div className={styles.wrap}>
        <p className={styles.kicker}>{page.eyebrow}</p>
        <h1 className={styles.title}>
          <SplitWords text={page.title} /> <em className={styles.serif}><SplitWords text={page.accent} delay={0.1} /></em>
        </h1>
      </div>
    </header>
  );
}
