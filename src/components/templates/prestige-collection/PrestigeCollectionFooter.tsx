import Link from "next/link";
import { formatPhoneDisplay } from "@/lib/phone/format";
import {
  HOUZZATPRO_PLATFORM_URL,
  POWERED_BY_HOUZZATPRO_LABEL,
} from "@/lib/tenancy/platform-footer";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import styles from "./prestige-collection.module.css";

const COLUMNS = [
  {
    title: "Buy",
    links: [
      { label: "All residences", href: "/search?transactionType=SALE" },
      { label: "New listings", href: "/search?transactionType=SALE&sort=newest" },
      { label: "Open houses", href: "/open-houses" },
      { label: "Recently sold", href: "/search?status=SOLD&transactionType=SALE" },
    ],
  },
  {
    title: "Rent",
    links: [
      { label: "Homes for lease", href: "/search?transactionType=LEASE" },
      { label: "Commercial", href: "/search?segment=COMMERCIAL&transactionType=SALE" },
    ],
  },
  {
    title: "Sell",
    links: [
      { label: "Home valuation", href: "/home-valuation" },
      { label: "Seller readiness", href: "/tools/seller-readiness" },
      { label: "Buyer affordability", href: "/tools/affordability" },
    ],
  },
  {
    title: "Studio",
    links: [
      { label: "About", href: "/about" },
      { label: "Neighbourhoods", href: "/communities" },
      { label: "Contact", href: "/contact" },
      { label: "Saved searches", href: "/account/searches" },
    ],
  },
] as const;

export function PrestigeCollectionFooter({ view }: { view: PrestigeCollectionView }) {
  const name = view.agentName || view.brandName;
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footerTop}>
          <div>
            {view.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={view.logoUrl} alt="" className={styles.footerLogo} />
            ) : (
              <p className={styles.kicker}>{view.brandName}</p>
            )}
            <p className={styles.title}>A rarer kind of home. <em className={styles.serif}>A quieter way to find it.</em></p>
            <p className={styles.muted}>{name}{view.designation ? ` · ${view.designation}` : ""}{view.brokerageName ? ` · ${view.brokerageName}` : ""}</p>
            {view.brokerageAddress ? (
              <p className={styles.footerAddress}>
                {view.brokerageAddress}
                {view.brokeragePhone ? (
                  <>
                    {"\n"}
                    <a href={`tel:${view.brokeragePhone}`}>{formatPhoneDisplay(view.brokeragePhone)}</a>
                  </>
                ) : null}
              </p>
            ) : null}
            <div className={styles.actions}>
              {view.agentPhone ? <a className={styles.linkLine} href={`tel:${view.agentPhone}`}>{formatPhoneDisplay(view.agentPhone)}</a> : null}
              {view.email ? <a className={styles.linkLine} href={`mailto:${view.email}`}>{view.email}</a> : null}
            </div>
          </div>
          <div className={styles.panel}>
            <p className={styles.kicker}>The private list</p>
            <p>New listings and open houses use the existing saved-search and email tools.</p>
            <div className={styles.actions}>
              <Link className={styles.button} href="/account/searches">Saved searches</Link>
              <Link className={styles.buttonGhost} href="/preferences/email">Email preferences</Link>
            </div>
          </div>
        </div>
        <div className={styles.columns}>
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h3>{column.title}</h3>
              {column.links.map((link) => (
                <Link key={link.href} href={link.href}>{link.label}</Link>
              ))}
            </div>
          ))}
        </div>
        <div className={styles.legal}>
          <span>Listings appear when an authorized feed is connected.</span>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href={HOUZZATPRO_PLATFORM_URL} rel="noopener noreferrer">
            {POWERED_BY_HOUZZATPRO_LABEL}
          </a>
        </div>
      </div>
    </footer>
  );
}
