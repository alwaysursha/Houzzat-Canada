"use client";

import { useRef, useSyncExternalStore } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import Link from "next/link";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { HeroLine, PRESTIGE_EASE_OUT } from "./PrestigeMotion";
import { PrestigeHeroSearch } from "./PrestigeHeroSearch";
import styles from "./prestige-collection.module.css";

const ASSET = "/templates/prestige-collection";

function useCompactViewport() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia("(max-width: 767px)");
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
}

export function PrestigeHero({ view }: { view: PrestigeCollectionView }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const compact = useCompactViewport();
  const still = reduce || compact;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", still ? "0%" : "12%"]);
  const overlay = useTransform(scrollYProgress, [0, 1], [still ? 1 : 0.42, still ? 1 : 0.72]);
  const name = view.agentName || view.brandName;
  return (
    <section ref={ref} className={styles.hero} data-prestige-hero="">
      <motion.div className={styles.heroMotion} style={{ y: imageY }}>
        {/* Licensed atmosphere. Not a listing and not a subscriber portrait. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${ASSET}/hero-estate.jpg`} alt="" className={styles.heroMedia} fetchPriority="high" />
      </motion.div>
      <motion.div className={styles.heroShade} style={{ opacity: overlay }} />
      <div className={styles.heroSide} />
      <div className={`${styles.wrap} ${styles.heroFrame}`}>
        <div className={styles.heroStack}>
        <div className={styles.heroBody}>
        <div className={styles.heroGrid}>
        <div className={styles.heroCopy}>
          <motion.p className={styles.eyebrow} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.5 }}>
            <span className={styles.rule} />
            <span>{view.territory}</span>
            {view.brokerageName ? <span className={styles.eyebrowMeta}>{view.brokerageName}</span> : null}
          </motion.p>
          <h1 className={`${styles.display} ${styles.heroTitle}`}>
            <HeroLine delay={0.15}>A rarer</HeroLine>
            <HeroLine delay={0.28}>
              <em className={styles.serif}>kind of home.</em>
            </HeroLine>
          </h1>
        </div>
        <motion.figure
          data-prestige-portrait=""
          className={styles.portrait}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.65, ease: PRESTIGE_EASE_OUT }}
        >
          {view.portraitUrl || view.portraitMobileUrl ? (
            <>
              {view.portraitUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.portraitPhoto} src={view.portraitUrl} alt={view.portraitMobileUrl ? "" : name} />
              ) : null}
              {view.portraitMobileUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.portraitCutout} src={view.portraitMobileUrl} alt={name} />
              ) : null}
            </>
          ) : (
            <div className={styles.emptyPortrait} aria-hidden="true" />
          )}
          <figcaption className={styles.caption}>
            <span>{name}</span>
            <span>{view.designation || view.brokerageName || ""}</span>
            {view.designation && view.brokerageName ? (
              <span className={styles.captionBroker}>{view.brokerageName}</span>
            ) : null}
          </figcaption>
        </motion.figure>
        <motion.div className={styles.heroLede} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.7 }}>
          <p className={styles.lede}>
            Residential and commercial real estate across {view.territory} — represented with discretion, prepared with intent, and paced around your life.
          </p>
          <p className={styles.ledeMobile}>
            <span>Exceptional homes.</span>
            <span>Personal guidance.</span>
            {view.territory ? <span>{view.territory}.</span> : null}
          </p>
          <div className={styles.actions} data-prestige-hero-actions="">
            <Link className={styles.button} href="/search?transactionType=SALE">
              Explore residences
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12 12 4M6 4h6v6" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
            </Link>
            <Link className={styles.linkLine} href="/home-valuation">What is my home worth?</Link>
          </div>
        </motion.div>
        <motion.div className={styles.searchBlock} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.85, ease: PRESTIGE_EASE_OUT }}>
          <div className={styles.searchLabel}>
            <span>Search the collection</span>
            <span>City · neighbourhood · address · description</span>
          </div>
          <PrestigeHeroSearch territory={view.territory} suggestions={view.suggestedSearches} />
          <motion.div className={styles.meta} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.05 }}>
            <p><span>Representation</span><strong>Residential & commercial</strong></p>
            <p><span>Territory</span><strong>{view.territory}</strong></p>
            <p><span>Access</span><strong>By private appointment</strong></p>
          </motion.div>
        </motion.div>
        </div>
        </div>
        </div>
      </div>
    </section>
  );
}
