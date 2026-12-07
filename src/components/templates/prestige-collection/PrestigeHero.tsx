"use client";

import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import Link from "next/link";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { HeroLine, PRESTIGE_EASE_OUT } from "./PrestigeMotion";
import { PrestigeHeroSearch } from "./PrestigeHeroSearch";
import styles from "./prestige-collection.module.css";

const ASSET = "/templates/prestige-collection";

export function PrestigeHero({ view }: { view: PrestigeCollectionView }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "12%"]);
  const overlay = useTransform(scrollYProgress, [0, 1], [reduce ? 1 : 0.42, reduce ? 1 : 0.72]);
  const name = view.agentName || view.brandName;
  const areas = view.serviceAreas;
  const territory = areas.length > 0 ? areas.slice(0, 3).join(", ") : "the communities this team serves";

  return (
    <section ref={ref} className={styles.hero}>
      <motion.div className={styles.heroMotion} style={{ y: imageY }}>
        {/* Licensed atmosphere. Not a listing and not a subscriber portrait. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${ASSET}/hero-estate.jpg`} alt="" className={styles.heroMedia} fetchPriority="high" />
      </motion.div>
      <motion.div className={styles.heroShade} style={{ opacity: overlay }} />
      <div className={styles.heroSide} />
      <div className={`${styles.wrap} ${styles.heroGrid}`}>
        <div className={styles.heroCopy}>
          <motion.p className={styles.eyebrow} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.5 }}>
            <span className={styles.rule} />
            <span>{areas[0] || view.brandName}</span>
            {view.brokerageName ? <span>{view.brokerageName}</span> : null}
          </motion.p>
          <h1 className={styles.display}>
            <HeroLine delay={0.15}>A rarer</HeroLine>
            <HeroLine delay={0.28}>
              <em className={styles.serif}>kind of home.</em>
            </HeroLine>
          </h1>
        </div>
        <motion.figure
          className={styles.portrait}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.65, ease: PRESTIGE_EASE_OUT }}
        >
          {view.portraitUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={view.portraitUrl} alt={name} />
          ) : (
            <div className={styles.emptyPortrait} aria-hidden="true" />
          )}
          <figcaption className={styles.caption}>
            <span>{name}</span>
            <span>{view.designation || view.brokerageName || ""}</span>
          </figcaption>
        </motion.figure>
        <motion.div className={styles.heroLede} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.7 }}>
          <p className={styles.lede}>
            Residential and commercial real estate across {territory} — represented with discretion, prepared with intent, and paced around your life.
          </p>
          <div className={styles.actions}>
            <Link className={styles.button} href="/search?transactionType=SALE">
              Explore residences
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12 12 4M6 4h6v6" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
            </Link>
            <Link className={styles.linkLine} href="/home-valuation">What is my home worth?</Link>
          </div>
        </motion.div>
        <motion.div className={styles.span} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.85, ease: PRESTIGE_EASE_OUT }}>
          <div className={styles.searchLabel}>
            <span>Search the collection</span>
            <span>City · neighbourhood · address · description</span>
          </div>
          <PrestigeHeroSearch suggestions={areas} />
          <motion.div className={styles.meta} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.05 }}>
            <p><span>Representation</span><strong>Residential & commercial</strong></p>
            <p><span>Territory</span><strong>{territory}</strong></p>
            <p><span>Access</span><strong>By private appointment</strong></p>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
