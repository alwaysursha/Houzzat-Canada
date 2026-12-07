import Link from "next/link";
import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { PrestigeCollectionRails } from "./PrestigeCollectionRails";
import { PrestigeHeroSearch } from "./PrestigeHeroSearch";
import styles from "./prestige-collection.module.css";

const ASSET = "/templates/prestige-collection";

const COLLECTIONS = [
  { href: "/search?transactionType=SALE&sort=newest", label: "New listings", index: "01", image: "residence-01.jpg", copy: "The newest published listings from the connected feed." },
  { href: "/open-houses", label: "Open houses", index: "02", image: "living-04.jpg", copy: "Scheduled visits on published listings." },
  { href: "/search?status=SOLD&transactionType=SALE", label: "Recently sold", index: "03", image: "residence-10.jpg", copy: "Closed sales when an authorized feed provides them." },
  { href: "/search?transactionType=LEASE", label: "For lease", index: "04", image: "living-05.jpg", copy: "Rentals from the connected feed." },
  { href: "/search?segment=COMMERCIAL&transactionType=SALE", label: "Commercial", index: "05", image: "office-02.jpg", copy: "Business premises published to this workspace." },
  { href: "/search?transactionType=SALE&segment=RESIDENTIAL", label: "Residential", index: "06", image: "residence-05.jpg", copy: "Houses, towns, and condominiums currently offered." },
] as const;

const TOOLS = [
  { href: "/home-valuation", index: "01", title: "Home valuation", copy: "An estimate from the existing valuation tool and comparable sales.", meta: "Existing valuation" },
  { href: "/tools/seller-readiness", index: "02", title: "Seller readiness", copy: "The existing checklist for preparing a property.", meta: "Existing checklist" },
  { href: "/tools/affordability", index: "03", title: "Buyer affordability", copy: "The existing calculator for a monthly payment.", meta: "Existing calculator" },
] as const;

const STEPS = [
  { index: "01", title: "Listen", copy: "The brief comes first: what the next home needs to do, and what it must not." },
  { index: "02", title: "Position", copy: "Pricing, preparation, and presentation built around the property itself." },
  { index: "03", title: "Negotiate", copy: "Each offer read closely, with the terms kept visible." },
  { index: "04", title: "Close", copy: "Lawyers, lenders, inspections, and keys coordinated through to completion." },
] as const;

const AREA_IMAGES = ["toronto-01.jpg", "toronto-02.jpg", "toronto-03.jpg", "residence-06.jpg", "residence-07.jpg", "living-01.jpg", "living-08.jpg", "residence-11.jpg"] as const;

export function PrestigeCollectionHome({ brand }: { brand: MarketingPresentationBrand }) {
  const view = resolvePrestigeCollectionView(brand);
  const name = view.agentName || view.brandName;
  const areas = view.serviceAreas;

  return (
    <div className={styles.home} data-site-template="prestige-collection-one">
      <section className={styles.hero}>
        {/* Licensed atmosphere. Not a listing and not a subscriber portrait. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${ASSET}/hero-estate.jpg`} alt="" className={styles.heroMedia} fetchPriority="high" />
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
              <em className={styles.serif}>kind of home.</em>
            </h1>
          </div>
          <figure className={styles.portrait}>
            {view.portraitUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={view.portraitUrl} alt={name} />
            ) : (
              <div className={styles.emptyPortrait}>Portrait is added from the workspace profile.</div>
            )}
            <figcaption className={styles.caption}>
              <span>{name}</span>
              <span>{view.designation || "Profile"}</span>
            </figcaption>
          </figure>
          <div>
            <p className={styles.lede}>
              {view.bio || "Search published listings, request a viewing, and reach this team through the same website."}
            </p>
            <div className={styles.actions}>
              <Link className={styles.button} href="/search?transactionType=SALE">Explore residences</Link>
              <Link className={styles.linkLine} href="/home-valuation">What is my home worth?</Link>
            </div>
          </div>
          <div className={styles.span}>
          <PrestigeHeroSearch />
          <div className={styles.meta}>
            <p><span>Representation</span><strong>{view.designation || "Residential and commercial"}</strong></p>
            <p><span>Territory</span><strong>{areas[0] || view.brokerageName || view.brandName}</strong></p>
            <p><span>Access</span><strong>By appointment</strong></p>
          </div>
          </div>
        </div>
      </section>

      <Marquee areas={areas} />
      <PrestigeCollectionRails />

      <section className={styles.section} id="about">
        <div className={`${styles.wrap} ${styles.split}`}>
          <div>
            <p className={styles.script}>{name}</p>
            <p className={styles.eyebrow}>
              <span className={styles.rule} />
              <span>{view.designation || "Profile"}</span>
              {view.brokerageName ? <span>{view.brokerageName}</span> : null}
            </p>
            <figure className={styles.portrait}>
              {view.portraitUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={view.portraitUrl} alt="" />
              ) : (
                <div className={styles.emptyPortrait}>Portrait is added from the workspace profile.</div>
              )}
            </figure>
          </div>
          <div>
            <p className={styles.indexRow}><span className={styles.kicker}>01</span><span className={styles.rule} /><span className={styles.label}>The representative</span></p>
            <h2 className={styles.title}>Considered representation, <em className={styles.serif}>from first brief to keys.</em></h2>
            <p className={styles.lede}>{view.bio || "A biography appears when it is saved on the workspace profile."}</p>
            <div className={styles.actions}>
              <Link className={styles.buttonGhost} href="/about">About {name}</Link>
              {view.agentPhone ? <a className={styles.linkLine} href={`tel:${view.agentPhone}`}>{view.agentPhone}</a> : null}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <Section index="03" eyebrow="Browse with intent" title="Six ways" accent="to begin." />
          <div className={`${styles.grid} ${styles.cards}`}>
            {COLLECTIONS.map((item) => (
              <Link key={item.href} href={item.href} className={styles.mediaCard}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${ASSET}/${item.image}`} alt="" />
                <span className={styles.mediaShade} />
                <span className={styles.mediaBody}>
                  <span className={styles.kicker}>{item.index}</span>
                  <h3>{item.label}</h3>
                  <p>{item.copy}</p>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <Section index="04" eyebrow="Know the ground" title="Find your place" accent="in the territory." href="/communities" aside="All neighbourhoods" />
          {areas.length === 0 ? (
            <p className={styles.muted}>Communities appear when this workspace publishes its service areas.</p>
          ) : (
            <div className={`${styles.grid} ${styles.areas}`}>
              {areas.slice(0, 8).map((area, index) => (
                <Link key={area} className={styles.mediaCard} href={`/search?q=${encodeURIComponent(area)}&transactionType=SALE`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${ASSET}/${AREA_IMAGES[index % AREA_IMAGES.length]}`} alt="" />
                  <span className={styles.mediaShade} />
                  <span className={styles.mediaBody}>
                    <span className={styles.kicker}>0{index + 1}</span>
                    <h3>{area}</h3>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <Section index="06" eyebrow="For sellers" title="Before the sign" accent="goes up." />
          <div className={`${styles.grid} ${styles.tools}`}>
            {TOOLS.map((tool) => (
              <Link key={tool.href} href={tool.href} className={styles.tool}>
                <div>
                  <span className={styles.kicker}>{tool.index}</span>
                  <h3>{tool.title}</h3>
                  <p className={styles.muted}>{tool.copy}</p>
                </div>
                <span className={styles.label}>{tool.meta}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.process}`}>
          <div>
            <p className={styles.indexRow}><span className={styles.kicker}>07</span><span className={styles.rule} /><span className={styles.label}>The process</span></p>
            <h2 className={styles.title}>Four movements, <em className={styles.serif}>one clear outcome.</em></h2>
          </div>
          <ol>
            {STEPS.map((step) => (
              <li key={step.index} className={styles.step}>
                <span className={styles.kicker}>{step.index}</span>
                <h3>{step.title}</h3>
                <p className={styles.muted}>{step.copy}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={styles.cta}>
        <div className={`${styles.wrap} ${styles.ctaGrid}`}>
          <div>
            <p className={styles.kicker}>Begin quietly</p>
            <h2 className={styles.title}>Let&apos;s find <em className={styles.serif}>the one.</em></h2>
            <p className={styles.lede}>A search, a sale, or a question uses the existing contact and chat tools.</p>
            <div className={styles.actions}>
              <Link className={styles.button} href="/contact">Book a private call</Link>
              {view.agentPhone ? <a className={styles.linkLine} href={`tel:${view.agentPhone}`}>{view.agentPhone}</a> : null}
            </div>
          </div>
          <div className={styles.panel}>
            <p className={styles.kicker}>Direct</p>
            {view.agentPhone ? <a className={styles.price} href={`tel:${view.agentPhone}`}>{view.agentPhone}</a> : <p className={styles.muted}>A phone number appears when it is saved on the workspace.</p>}
            {view.email ? <p className={styles.muted}>{view.email}</p> : null}
            {view.brokerageName ? <p className={styles.muted}>{view.brokerageName}</p> : null}
            <Link className={styles.linkLine} href="/home-valuation">Request a valuation</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

function Section({
  index,
  eyebrow,
  title,
  accent,
  href,
  aside,
}: {
  index: string;
  eyebrow: string;
  title: string;
  accent: string;
  href?: string;
  aside?: string;
}) {
  return (
    <div className={styles.sectionHead}>
      <div>
        <p className={styles.indexRow}><span className={styles.kicker}>{index}</span><span className={styles.rule} /><span className={styles.label}>{eyebrow}</span></p>
        <h2 className={styles.title}>{title} <em className={styles.serif}>{accent}</em></h2>
      </div>
      {href && aside ? <Link className={styles.linkLine} href={href}>{aside}</Link> : null}
    </div>
  );
}

function Marquee({ areas }: { areas: string[] }) {
  const items = areas.length > 0 ? areas : ["Residential", "Commercial", "For lease", "Sold", "Private appointments"];
  const row = [...items, ...items];
  return (
    <div className={styles.marquee} aria-label="Service areas">
      <div className={styles.marqueeTrack}>
        {row.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}
      </div>
    </div>
  );
}
