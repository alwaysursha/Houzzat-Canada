import Link from "next/link";
import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { PrestigeCollectionRails } from "./PrestigeCollectionRails";
import styles from "./prestige-collection.module.css";

const CATEGORIES = [
  { href: "/search?transactionType=SALE", label: "For sale", copy: "Homes currently offered." },
  { href: "/search?transactionType=LEASE", label: "For lease", copy: "Rentals from the connected feed." },
  { href: "/open-houses", label: "Open houses", copy: "Scheduled visits on published listings." },
  { href: "/pre-construction", label: "Preconstruction", copy: "Projects available to this workspace." },
] as const;

const SELLER = [
  { href: "/home-valuation", label: "Estimated value" },
  { href: "/tools/seller-readiness", label: "Seller readiness" },
  { href: "/tools/affordability", label: "Affordability" },
  { href: "/route-planner", label: "Route planner" },
] as const;

export function PrestigeCollectionHome({
  brand,
}: {
  brand: MarketingPresentationBrand;
}) {
  const view = resolvePrestigeCollectionView(brand);
  const areas = view.serviceAreas;

  return (
    <div className={styles.home} data-site-template="prestige-collection-one">
      <section className={styles.hero}>
        {/* Atmosphere only. Not a listing and not a subscriber portrait. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/templates/prestige-collection/hero.jpg"
          alt=""
          className={styles.heroMedia}
          fetchPriority="high"
        />
        <div className={styles.heroShade} />
        <div className={`${styles.wrap} ${styles.heroGrid}`}>
          <div>
            <p className={styles.eyebrow}>
              <span className={styles.rule} />
              <span>{view.brandName}</span>
              {view.brokerageName ? <span>{view.brokerageName}</span> : null}
            </p>
            <h1 className={styles.display}>
              A rarer
              <br />
              <em>kind of home.</em>
            </h1>
            <p className={styles.lede}>
              {view.bio ||
                "Search published listings, request a viewing, and reach this team through the same website."}
            </p>
            <form className={styles.search} action="/search">
              <input
                name="q"
                aria-label="Search properties"
                placeholder="City, neighbourhood, or address"
                autoComplete="off"
              />
              <input type="hidden" name="transactionType" value="SALE" />
              <button className={styles.button} type="submit">
                Search
              </button>
            </form>
            <div className={styles.actions}>
              <Link className={styles.buttonGhost} href="/search?transactionType=LEASE">
                For lease
              </Link>
              <Link className={styles.buttonGhost} href="/search?status=SOLD&transactionType=SALE">
                Sold
              </Link>
              <Link className={styles.buttonGhost} href="/search?view=map">
                Map
              </Link>
            </div>
          </div>
          <figure className={styles.portrait}>
            {view.portraitUrl ? (
              // Tenant portrait comes from professional identity, never a bundled default.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={view.portraitUrl} alt={view.agentName || view.brandName} />
            ) : (
              <div className={styles.emptyPortrait}>Portrait is added from the workspace profile.</div>
            )}
            <figcaption>
              <span>{view.agentName || view.brandName}</span>
              <span>{view.designation || "Profile"}</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {areas.length > 0 ? (
        <div className={styles.marquee} aria-label="Service areas">
          <div className={styles.marqueeTrack}>
            {[...areas, ...areas].map((area, index) => (
              <span key={`${area}-${index}`}>{area}</span>
            ))}
          </div>
        </div>
      ) : null}

      <PrestigeCollectionRails />

      <section className={styles.section} aria-labelledby="pc-categories">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>Browse</p>
              <h2 id="pc-categories">Property categories</h2>
            </div>
          </div>
          <div className={`${styles.grid} ${styles.tools}`}>
            {CATEGORIES.map((item) => (
              <Link key={item.href} href={item.href} className={styles.tool}>
                <p className={styles.kicker}>{item.label}</p>
                <p className={styles.muted}>{item.copy}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} id="pc-agent" aria-labelledby="pc-agent-title">
        <div className={styles.wrap}>
          <p className={styles.script}>Introduction</p>
          <h2 id="pc-agent-title">{view.agentName || view.brandName}</h2>
          <p className={styles.lede}>
            {view.bio || "A biography appears when it is saved on the workspace profile."}
          </p>
          <div className={styles.actions}>
            {view.agentPhone ? (
              <a className={styles.button} href={`tel:${view.agentPhone}`}>
                {view.agentPhone}
              </a>
            ) : null}
            <Link className={styles.buttonGhost} href="/contact">
              Contact
            </Link>
            <Link className={styles.buttonGhost} href="/about">
              About
            </Link>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="pc-areas">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>Territory</p>
              <h2 id="pc-areas">Neighbourhoods</h2>
            </div>
          </div>
          {areas.length === 0 ? (
            <p className={styles.muted}>
              Communities appear when this workspace publishes its service areas.
            </p>
          ) : (
            <div className={styles.grid}>
              {areas.map((area) => (
                <Link
                  key={area}
                  className={styles.area}
                  href={`/search?q=${encodeURIComponent(area)}&transactionType=SALE`}
                >
                  {area}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="pc-seller">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>For owners</p>
              <h2 id="pc-seller">Seller tools</h2>
            </div>
          </div>
          <div className={`${styles.grid} ${styles.tools}`}>
            {SELLER.map((item) => (
              <Link key={item.href} href={item.href} className={styles.tool}>
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {view.members.length > 0 ? (
        <section className={styles.section} aria-labelledby="pc-team">
          <div className={styles.wrap}>
            <p className={styles.kicker}>The team</p>
            <h2 id="pc-team">People</h2>
            <div className={styles.grid}>
              {view.members.map((member) => (
                <article key={member.id} className={styles.member}>
                  <p>{member.name}</p>
                  {member.designation ? <p className={styles.muted}>{member.designation}</p> : null}
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="pc-contact">
        <div className={styles.wrap}>
          <p className={styles.script}>Say hello</p>
          <h2 id="pc-contact">Contact {view.brandName}</h2>
          <p className={styles.lede}>
            Viewing requests, property questions, and seller appointments use the existing
            contact and chat tools.
          </p>
          <div className={styles.actions}>
            <Link className={styles.button} href="/contact">
              Contact the team
            </Link>
            {view.email ? (
              <a className={styles.buttonGhost} href={`mailto:${view.email}`}>
                {view.email}
              </a>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
