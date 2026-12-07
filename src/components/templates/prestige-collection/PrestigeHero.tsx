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
  const overlay = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 0.72]);
  const name = view.agentName || view.brandName;
  const areas = view.serviceAreas;

  return (
    <section ref={ref} className={styles.hero}>
      <motion.div className={styles.heroMotion} style={{ y: imageY }}>
        {/* Licensed atmosphere. Not a listing and not a subscriber portrait. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${ASSET}/hero-estate.jpg`} alt="" className={styles.heroMedia} fetchPriority="high" />
      </motion.div>
      <motion.div className={styles.heroShade} style={{ opacity: overlay }} />
      <div className={`${styles.wrap} ${styles.heroGrid}`}>
        <div>
          <motion.p className={styles.eyebrow} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.5 }}>
            <span className={styles.rule} />
            <span>{view.brandName}</span>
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
            <div className={styles.emptyPortrait}>Portrait is added from the workspace profile.</div>
          )}
          <figcaption className={styles.caption}>
            <span>{name}</span>
            <span>{view.designation || "Profile"}</span>
          </figcaption>
        </motion.figure>
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.7 }}>
          <p className={styles.lede}>
            {view.bio || "Search published listings, request a viewing, and reach this team through the same website."}
          </p>
          <div className={styles.actions}>
            <Link className={styles.button} href="/search?transactionType=SALE">Explore residences</Link>
            <Link className={styles.linkLine} href="/home-valuation">What is my home worth?</Link>
          </div>
        </motion.div>
        <motion.div className={styles.span} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.85, ease: PRESTIGE_EASE_OUT }}>
          <PrestigeHeroSearch />
          <motion.div className={styles.meta} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.05 }}>
            <p><span>Representation</span><strong>{view.designation || "Residential and commercial"}</strong></p>
            <p><span>Territory</span><strong>{areas[0] || view.brokerageName || view.brandName}</strong></p>
            <p><span>Access</span><strong>By appointment</strong></p>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
