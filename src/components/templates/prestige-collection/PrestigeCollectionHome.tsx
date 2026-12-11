import Link from "next/link";
import { formatPhoneDisplay } from "@/lib/phone/format";
import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { PrestigeCollectionRails } from "./PrestigeCollectionRails";
import { PrestigeHero } from "./PrestigeHero";
import { Reveal, SplitWords } from "./PrestigeMotion";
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
      <PrestigeHero view={view} />
      <Marquee areas={areas} />
      <PrestigeCollectionRails>
      <Reveal as="section" className={styles.section}>
        <div className={`${styles.wrap} ${styles.split}`} id="about">
          <div>
            <p className={styles.script}>{name}</p>
            <p className={styles.eyebrow}>
              <span className={styles.rule} />
              <span>{view.designation || view.brandName}</span>
              {view.brokerageName ? <span>{view.brokerageName}</span> : null}
            </p>
            <figure className={styles.portrait}>
              {view.portraitUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={view.portraitUrl} alt="" />
              ) : (
                <div className={styles.emptyPortrait} aria-hidden="true" />
              )}
            </figure>
          </div>
          <div>
            <p className={styles.indexRow}><span className={styles.kicker}>01</span><span className={styles.rule} /><span className={styles.label}>The representative</span></p>
            <h2 className={styles.title}>
              <SplitWords text="Considered representation," /> <em className={styles.serif}><SplitWords text="from first brief to keys." delay={0.12} /></em>
            </h2>
            {view.bio ? <p className={styles.lede}>{view.bio}</p> : null}
            <div className={styles.actions}>
              <Link className={styles.buttonGhost} href="/about">About {name}</Link>
              {view.agentPhone ? <a className={styles.linkLine} href={`tel:${formatPhoneDisplay(view.agentPhone)}`}>{formatPhoneDisplay(view.agentPhone)}</a> : null}
            </div>
          </div>
        </div>
      </Reveal>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <Section index="03" eyebrow="Browse with intent" title="Six ways" accent="to begin." />
          <div className={`${styles.grid} ${styles.cards}`}>
            {COLLECTIONS.map((item, index) => (
              <Reveal key={item.href} delay={index * 0.05}>
              <Link href={item.href} className={styles.mediaCard} data-cursor="open">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${ASSET}/${item.image}`} alt="" />
                <span className={styles.mediaShade} />
                <span className={styles.mediaBody}>
                  <span className={styles.kicker}>{item.index}</span>
                  <h3>{item.label}</h3>
                  <p>{item.copy}</p>
                </span>
              </Link>
              </Reveal>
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
                <Reveal key={area} delay={index * 0.05}>
                <Link className={styles.mediaCard} data-cursor="open" href={`/search?q=${encodeURIComponent(area)}&transactionType=SALE`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${ASSET}/${AREA_IMAGES[index % AREA_IMAGES.length]}`} alt="" />
                  <span className={styles.mediaShade} />
                  <span className={styles.mediaBody}>
                    <span className={styles.kicker}>0{index + 1}</span>
                    <h3>{area}</h3>
                  </span>
                </Link>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>
      </PrestigeCollectionRails>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <Section index="06" eyebrow="For sellers" title="Before the sign" accent="goes up." />
          <div className={`${styles.grid} ${styles.tools}`}>
            {TOOLS.map((tool, index) => (
              <Reveal key={tool.href} delay={index * 0.05}>
              <Link href={tool.href} className={styles.tool}>
                <div>
                  <span className={styles.kicker}>{tool.index}</span>
                  <h3>{tool.title}</h3>
                  <p className={styles.muted}>{tool.copy}</p>
                </div>
                <span className={styles.label}>{tool.meta}</span>
              </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.process}`}>
          <div>
            <p className={styles.indexRow}><span className={styles.kicker}>07</span><span className={styles.rule} /><span className={styles.label}>The process</span></p>
            <h2 className={styles.title}>
              <SplitWords text="Four movements," /> <em className={styles.serif}><SplitWords text="one clear outcome." delay={0.12} /></em>
            </h2>
          </div>
          <ol>
            {STEPS.map((step, index) => (
              <Reveal key={step.index} as="li" delay={index * 0.05} className={styles.step}>
                <span className={styles.kicker}>{step.index}</span>
                <h3>{step.title}</h3>
                <p className={styles.muted}>{step.copy}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <Reveal as="section" className={styles.cta}>
        <div className={`${styles.wrap} ${styles.ctaGrid}`}>
          <div>
            <p className={styles.kicker}>Begin quietly</p>
            <h2 className={styles.title}>
              <SplitWords text="Let's find" /> <em className={styles.serif}><SplitWords text="the one." delay={0.12} /></em>
            </h2>
            <p className={styles.lede}>Whether you are beginning a search, considering a sale or simply want a clear read on the market, the first conversation is straightforward and without obligation.</p>
            <div className={styles.actions}>
              <Link className={styles.button} href="/contact">Book a private call</Link>
              {view.agentPhone ? <a className={styles.linkLine} href={`tel:${formatPhoneDisplay(view.agentPhone)}`}>{formatPhoneDisplay(view.agentPhone)}</a> : null}
            </div>
          </div>
          <div className={styles.panel}>
            <p className={styles.kicker}>Direct</p>
            {view.agentPhone ? <a className={styles.price} href={`tel:${formatPhoneDisplay(view.agentPhone)}`}>{formatPhoneDisplay(view.agentPhone)}</a> : <p className={styles.muted}>A phone number appears when it is saved on the workspace.</p>}
            {view.email ? <p className={styles.muted}>{view.email}</p> : null}
            {view.brokerageName ? <p className={styles.muted}>{view.brokerageName}</p> : null}
            <Link className={styles.linkLine} href="/home-valuation">Request a valuation</Link>
          </div>
        </div>
      </Reveal>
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
        <h2 className={styles.title}>
          <SplitWords text={title} /> <em className={styles.serif}><SplitWords text={accent} delay={0.12} /></em>
        </h2>
      </div>
      {href && aside ? <Link className={styles.linkLine} href={href}>{aside}</Link> : null}
    </div>
  );
}

function Marquee({ areas }: { areas: string[] }) {
  const specialities = ["Residential", "Commercial", "Leased", "Sold", "Private appointments", "By referral"];
  return (
    <section className={styles.marquee} aria-label="Service areas and specialities">
      {areas.length > 0 ? <MarqueeRow items={areas} /> : null}
      <MarqueeRow items={specialities} reverse={areas.length > 0} />
    </section>
  );
}

function MarqueeRow({ items, reverse = false }: { items: string[]; reverse?: boolean }) {
  const row = [...items, ...items];
  return (
    <div className={reverse ? `${styles.marqueeTrack} ${styles.marqueeReverse}` : styles.marqueeTrack} aria-hidden="true">
      {row.map((item, index) => (
        <span key={`${item}-${index}`}>{item}<i /></span>
      ))}
    </div>
  );
}
