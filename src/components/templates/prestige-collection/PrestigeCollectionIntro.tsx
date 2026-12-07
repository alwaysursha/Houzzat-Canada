"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./prestige-collection.module.css";

const INTRO_KEY = "pc.intro.seen";

function introSnapshot() {
  try {
    return sessionStorage.getItem(INTRO_KEY) ? "seen" : "new";
  } catch {
    return "seen";
  }
}

export function PrestigeCollectionIntro({ brandName }: { brandName: string }) {
  const intro = useSyncExternalStore(() => () => {}, introSnapshot, () => "seen");
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (intro !== "new" || finished) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      setFinished(true);
      try {
        sessionStorage.setItem(INTRO_KEY, "1");
      } catch {
        /* ignore */
      }
    }, reduce ? 400 : 1600);
    return () => window.clearTimeout(timer);
  }, [intro, finished]);

  if (intro !== "new" || finished) return null;
  return (
    <div className={styles.intro} role="status" aria-label={`Opening ${brandName}`}>
      <div>
        <p className={styles.kicker}>{brandName}</p>
        <p className={styles.title}>A rarer <em className={styles.serif}>kind of home.</em></p>
        <div className={styles.introBar}><span /></div>
      </div>
    </div>
  );
}
