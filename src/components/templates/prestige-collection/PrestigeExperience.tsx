"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, animate, motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import Lenis from "lenis";
import { usePathname } from "next/navigation";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { PRESTIGE_EASE_OUT } from "./PrestigeMotion";
import styles from "./prestige-collection.module.css";
import "./prestige-motion.css";
import "./prestige-search.css";
import "./prestige-chat.css";
import "./prestige-listing.css";
import "./prestige-mobile.css";

const INTRO_KEY = "pc.intro.seen";
const INTRO_CLASS = "pc-intro";
const LOADER_ATTR = "data-prestige-loader";
const SCROLL_TOP_EVENT = "prestige:scroll-top";

export const PRESTIGE_INTRO_BOOT_SCRIPT = `try{if(!sessionStorage.getItem("${INTRO_KEY}"))document.documentElement.classList.add("${INTRO_CLASS}")}catch(e){document.documentElement.classList.add("${INTRO_CLASS}")}try{document.documentElement.style.setProperty("--pc-fixed-header",window.matchMedia("(max-width:767px)").matches?"76px":"103px")}catch(e){}`;

type SmoothApi = {
  lenis: Lenis | null;
  scrollTo: (target: string | number | HTMLElement, options?: { offset?: number; immediate?: boolean; duration?: number }) => void;
};

const SmoothContext = createContext<SmoothApi>({ lenis: null, scrollTo: () => {} });

function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function readIntroSeen() {
  try {
    return sessionStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

function nativeScrollPath(pathname: string) {
  return pathname.startsWith("/search") || pathname.startsWith("/route-planner");
}

function scrollIsBlocked() {
  return (
    document.documentElement.hasAttribute(LOADER_ATTR) ||
    document.body.style.overflow === "hidden" ||
    Boolean(document.querySelector("[role='dialog'], [aria-modal='true']"))
  );
}

export function usePrestigeSmooth() {
  return useContext(SmoothContext);
}

function PrestigeSmoothScroll({ children }: { children: ReactNode }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    // Lenis.stop() still calls preventDefault on the wheel, so a stopped
    // instance makes the trackpad do nothing. Search uses the real page scroll.
    // Phones use native scrolling. Lenis on touch fights the browser chrome
    // and makes the hero jump while the address bar expands and collapses.
    const compact = window.matchMedia("(max-width: 767px)");
    if (nativeScrollPath(pathname) || compact.matches) return undefined;

    const instance = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.5,
      allowNestedScroll: true,
      prevent: (node) =>
        Boolean(node.closest("[data-lenis-prevent], [role='dialog'], [aria-modal='true'], .maplibregl-map, .maplibregl-canvas-container")),
    });

    const ready = requestAnimationFrame(() => setLenis(instance));
    let frame = 0;
    const raf = (time: number) => {
      instance.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(ready);
      cancelAnimationFrame(frame);
      instance.destroy();
      setLenis(null);
    };
  }, [pathname]);

  useEffect(() => {
    if (!lenis) return undefined;
    const sync = () => {
      if (nativeScrollPath(pathname) || scrollIsBlocked()) lenis.stop();
      else lenis.start();
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ["style", "class"], childList: true });
    return () => observer.disconnect();
  }, [lenis, pathname]);

  const scrollTo = useCallback<SmoothApi["scrollTo"]>(
    (target, options = {}) => {
      const offset = options.offset ?? -84;
      if (lenis) {
        if (typeof target === "string") {
          const el = document.querySelector(target);
          if (el instanceof HTMLElement) lenis.scrollTo(el, { offset, duration: 1.4, ...options });
          return;
        }
        if (typeof target === "number") {
          lenis.scrollTo(target, { duration: 1.4, ...options });
          return;
        }
        lenis.scrollTo(target, { offset, duration: 1.4, ...options });
        return;
      }
      if (typeof target === "number") {
        window.scrollTo({ top: target, behavior: "smooth" });
        return;
      }
      const el = typeof target === "string" ? document.querySelector(target) : target;
      if (el instanceof HTMLElement) el.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [lenis],
  );

  useEffect(() => {
    const onTop = () => {
      if (lenis && !lenis.isStopped) lenis.scrollTo(0, { duration: 1.4 });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    };
    document.addEventListener(SCROLL_TOP_EVENT, onTop);
    return () => document.removeEventListener(SCROLL_TOP_EVENT, onTop);
  }, [lenis]);

  const value = useMemo(() => ({ lenis, scrollTo }), [lenis, scrollTo]);
  return <SmoothContext.Provider value={value}>{children}</SmoothContext.Provider>;
}

function PrestigeRouteScroll() {
  const pathname = usePathname() ?? "/";
  const { lenis } = usePrestigeSmooth();
  const first = useRef(true);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash) {
      const timer = window.setTimeout(() => {
        const el = document.getElementById(hash.slice(1));
        if (!el) return;
        if (lenis) lenis.scrollTo(el, { offset: -84, immediate: true });
        else el.scrollIntoView();
      }, 90);
      return () => window.clearTimeout(timer);
    }
    if (first.current) {
      first.current = false;
      return undefined;
    }
    if (lenis) lenis.scrollTo(0, { immediate: true });
    else window.scrollTo(0, 0);
    return undefined;
  }, [pathname, lenis]);

  return null;
}

function PrestigeScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.3 });
  return <motion.div style={{ scaleX }} className={styles.progress} aria-hidden="true" />;
}

function PrestigeCursor() {
  const [state, setState] = useState({ visible: false, label: "", active: false });
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return undefined;
    const root = document.documentElement;
    let raf = 0;
    let mouseX = 0;
    let mouseY = 0;
    let ringX = 0;
    let ringY = 0;
    let currentKey = "";
    let seen = false;
    let attached = false;

    const show = () => setState((current) => (current.visible ? current : { ...current, visible: true }));
    const onMove = (event: PointerEvent) => {
      mouseX = event.clientX;
      mouseY = event.clientY;
      if (!seen) {
        seen = true;
        ringX = mouseX;
        ringY = mouseY;
      }
      if (!attached) {
        attached = true;
        root.classList.add("prestige-cursor");
      }
      show();
      const target = event.target instanceof Element ? event.target.closest("[data-cursor]") : null;
      const key = target ? (target.getAttribute("data-cursor") ?? "") : "";
      if (key !== currentKey) {
        currentKey = key;
        setState((current) => ({ ...current, active: Boolean(key), label: key }));
      }
    };
    const onLeave = () => {
      setState((current) => ({ ...current, visible: false }));
      attached = false;
      root.classList.remove("prestige-cursor");
    };
    const onVisibility = () => {
      if (document.hidden) setState((current) => ({ ...current, visible: false }));
    };
    const loop = () => {
      ringX += (mouseX - ringX) * 0.16;
      ringY += (mouseY - ringY) * 0.16;
      if (dotRef.current) dotRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
      if (ringRef.current) ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      raf = requestAnimationFrame(loop);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      root.classList.remove("prestige-cursor");
    };
  }, []);

  return (
    <div className={styles.cursor} aria-hidden="true">
      <div ref={dotRef} className={styles.cursorDot} style={{ opacity: state.visible ? 1 : 0 }} />
      <div
        ref={ringRef}
        className={styles.cursorRing}
        style={{
          width: state.active ? 78 : 36,
          height: state.active ? 78 : 36,
          opacity: state.visible ? 1 : 0,
          backgroundColor: state.active ? "#f2eee6" : "transparent",
          borderColor: state.active ? "#f2eee6" : "rgba(242,238,230,0.35)",
        }}
      >
        <span>{state.label}</span>
      </div>
    </div>
  );
}

function PrestigeLoader({ view }: { view: PrestigeCollectionView }) {
  const isClient = useIsClient();
  const reduce = useReducedMotion();
  const { lenis } = usePrestigeSmooth();
  const [dismissed, setDismissed] = useState(false);
  const [progress, setProgress] = useState(0);
  const seen = isClient && readIntroSeen();
  const visible = isClient && !seen && !dismissed;
  const name = view.agentName || view.brandName;
  const role = [name, view.designation].filter(Boolean).join(" · ");

  useEffect(() => {
    if (!visible) return undefined;
    const duration = reduce ? 0.4 : 1.25;
    const hold = reduce ? 500 : 2050;
    const controls = animate(0, 100, {
      duration,
      ease: PRESTIGE_EASE_OUT,
      onUpdate: (value) => setProgress(Math.round(value)),
    });
    const timer = window.setTimeout(() => {
      document.documentElement.classList.remove(INTRO_CLASS);
      setDismissed(true);
      try {
        sessionStorage.setItem(INTRO_KEY, "1");
      } catch {
        /* ignore */
      }
    }, hold);
    return () => {
      controls.stop();
      window.clearTimeout(timer);
    };
  }, [visible, reduce]);

  useEffect(() => {
    const root = document.documentElement;
    if (!visible) {
      root.removeAttribute(LOADER_ATTR);
      return undefined;
    }
    root.setAttribute(LOADER_ATTR, "open");
    lenis?.stop();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      root.removeAttribute(LOADER_ATTR);
      document.body.style.overflow = previous;
      lenis?.start();
    };
  }, [visible, lenis]);

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="loader"
          data-loader
          className={styles.loader}
          initial={{ y: 0 }}
          exit={{ y: "-100%", transition: { duration: 1.05, ease: [0.76, 0, 0.24, 1] } }}
        >
          <div className={styles.loaderTop}>
            <span>{view.logoUrl ? view.brokerageName || "" : view.brandName}</span>
            {view.logoUrl ? null : view.brokerageName ? <span className={styles.loaderBroker}>{view.brokerageName}</span> : null}
          </div>
          <div className={styles.loaderCenter}>
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: PRESTIGE_EASE_OUT }}>
              {view.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={view.logoUrl} alt={view.brandName} className={styles.loaderLogo} />
              ) : (
                <strong className={styles.loaderWord}>{view.brandName}</strong>
              )}
              {view.logoUrl || !role ? null : <div className={styles.loaderRole}>{role}</div>}
              <div className={styles.loaderScript}>a rarer kind of home</div>
            </motion.div>
          </div>
          <div className={styles.loaderBottom}>
            <span className={styles.loaderBroker}>Residential & commercial</span>
            <div className={styles.loaderTrack}>
              <motion.div className={styles.loaderFill} initial={{ width: "0%" }} animate={{ width: `${progress}%` }} transition={{ ease: "linear", duration: 0.1 }} />
            </div>
            <div className={styles.loaderCount}>{String(progress).padStart(3, "0")}</div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function PrestigeMobileFabClearance() {
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(max-width: 767px)");
    const overlapsRect = (rect: DOMRect, fabRect: DOMRect) =>
      rect.width >= 1 &&
      rect.height >= 1 &&
      rect.bottom > fabRect.top &&
      rect.top < fabRect.bottom &&
      rect.right > fabRect.left &&
      rect.left < fabRect.right;

    const update = () => {
      const mobile = media.matches;
      const active = document.activeElement;
      const typing =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      const viewport = window.visualViewport;
      const keyboard = Boolean(viewport && window.innerHeight - viewport.height > 140);
      const dialog = Boolean(document.querySelector("[role='dialog'], [aria-modal='true']"));
      if (mobile && (typing || keyboard || dialog)) root.setAttribute("data-prestige-float-hold", "");
      else root.removeAttribute("data-prestige-float-hold");

      const search = pathname === "/" ? document.querySelector("main form[role='search']") : null;
      const hero = pathname === "/" ? document.querySelector("[data-prestige-hero]") : null;
      if (hero instanceof Element && hero.getBoundingClientRect().bottom <= 0) {
        root.setAttribute("data-prestige-past-hero", "");
      } else {
        root.removeAttribute("data-prestige-past-hero");
      }
      if (!mobile || !search || !hero) {
        root.style.removeProperty("--pc-float-bottom");
      } else {
        const searchRect = search.getBoundingClientRect();
        const heroRect = hero.getBoundingClientRect();
        const searchOnScreen = heroRect.bottom > 0 && searchRect.bottom > 0 && searchRect.top < window.innerHeight;
        if (searchOnScreen) {
          root.style.setProperty("--pc-float-bottom", `${Math.round(window.innerHeight - searchRect.top + 12)}px`);
        } else {
          root.style.removeProperty("--pc-float-bottom");
        }
      }

      const fab = document.querySelector("[data-prestige-fab]:not([data-listing-fab])");
      if (!mobile || !search || !fab) {
        root.removeAttribute("data-prestige-fab-clear");
        return;
      }
      const fabRect = fab.getBoundingClientRect();
      const blockers = [search, document.querySelector("[data-prestige-hero] h1"), document.querySelector("nav[data-prestige-nav]")].filter(
        (node): node is Element => node instanceof Element,
      );
      const overlaps = blockers.some((node) => overlapsRect(node.getBoundingClientRect(), fabRect));
      const portrait = document.querySelector("[data-prestige-portrait]");
      const faceCovered = portrait instanceof Element && (() => {
        const rect = portrait.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return false;
        const face = new DOMRect(rect.x, rect.y, rect.width, rect.height * 0.46);
        return overlapsRect(face, fabRect);
      })();
      if (overlaps || faceCovered) root.setAttribute("data-prestige-fab-clear", "");
      else root.removeAttribute("data-prestige-fab-clear");
    };
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const boxes = new ResizeObserver(schedule);
    const watchLayout = () => {
      for (const node of document.querySelectorAll("[data-prestige-hero], [data-prestige-portrait], main form[role='search']")) {
        boxes.observe(node);
      }
    };
    const onAssetLoad = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLImageElement && target.closest("[data-prestige-portrait]")) schedule();
    };
    update();
    watchLayout();
    const observer = new MutationObserver(() => {
      watchLayout();
      schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("load", onAssetLoad, true);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    media.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      boxes.disconnect();
      observer.disconnect();
      document.removeEventListener("load", onAssetLoad, true);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
      media.removeEventListener("change", update);
      root.removeAttribute("data-prestige-fab-clear");
      root.removeAttribute("data-prestige-float-hold");
      root.removeAttribute("data-prestige-past-hero");
      root.style.removeProperty("--pc-float-bottom");
    };
  }, [pathname]);

  return null;
}

export function PrestigeExperience({ view, children }: { view: PrestigeCollectionView; children?: ReactNode }) {
  return (
    <PrestigeSmoothScroll>
      <PrestigeMobileFabClearance />
      <PrestigeScrollProgress />
      <PrestigeCursor />
      <PrestigeLoader view={view} />
      <PrestigeRouteScroll />
      {children}
    </PrestigeSmoothScroll>
  );
}
