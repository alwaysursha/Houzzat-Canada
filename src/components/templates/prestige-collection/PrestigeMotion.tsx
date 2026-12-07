"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";

export const PRESTIGE_EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const PRESTIGE_EASE_REVEAL = [0.16, 1, 0.3, 1] as const;

type RevealTag = "div" | "li" | "section";

export function Reveal({
  children,
  delay = 0,
  y = 30,
  once = true,
  className = "",
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  once?: boolean;
  className?: string;
  as?: RevealTag;
}) {
  const reduce = useReducedMotion();
  const motionProps = {
    className,
    initial: reduce ? false : { opacity: 0, y },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once, margin: "-12% 0px -8% 0px" },
    transition: { duration: 0.95, delay, ease: PRESTIGE_EASE_OUT },
  };

  switch (as) {
    case "div":
      return <motion.div {...motionProps}>{children}</motion.div>;
    case "li":
      return <motion.li {...motionProps}>{children}</motion.li>;
    case "section":
      return <motion.section {...motionProps}>{children}</motion.section>;
    default: {
      const unreachable: never = as;
      return unreachable;
    }
  }
}

export function SplitWords({
  text,
  className = "",
  delay = 0,
  stagger = 0.05,
  once = true,
}: {
  text: string;
  className?: string;
  delay?: number;
  stagger?: number;
  once?: boolean;
}) {
  const reduce = useReducedMotion();
  const words = text.split(" ");

  if (reduce) return <span className={className}>{text}</span>;

  return (
    <motion.span
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once, margin: "-10% 0px -10% 0px" }}
      variants={{ show: { transition: { staggerChildren: stagger, delayChildren: delay } } }}
      aria-label={text}
    >
      {words.map((word, index) => (
        <span key={`${word}-${index}`} className="inline-block overflow-hidden pb-[0.09em] -mb-[0.09em] align-bottom">
          <motion.span
            className="inline-block will-change-transform"
            variants={{
              hidden: { y: "115%", rotate: 2 },
              show: { y: 0, rotate: 0, transition: { duration: 1, ease: PRESTIGE_EASE_REVEAL } },
            }}
          >
            {word}
            {index < words.length - 1 ? "\u00A0" : ""}
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}

export function HeroLine({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <span className="block overflow-hidden pb-[0.07em] -mb-[0.07em]">
      <motion.span
        className={`block will-change-transform ${className}`}
        initial={reduce ? false : { y: "118%" }}
        animate={{ y: 0 }}
        transition={{ duration: 1.25, delay, ease: PRESTIGE_EASE_REVEAL }}
      >
        {children}
      </motion.span>
    </span>
  );
}

export function Magnetic({
  children,
  strength = 0.22,
  className = "",
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    if (reduce || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = (event.clientX - (rect.left + rect.width / 2)) * strength;
    const y = (event.clientY - (rect.top + rect.height / 2)) * strength;
    ref.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  const handleLeave = () => {
    if (ref.current) ref.current.style.transform = "translate3d(0, 0, 0)";
  };

  return (
    <div ref={ref} onMouseMove={handleMove} onMouseLeave={handleLeave} className={`inline-block transition-transform duration-500 ease-out ${className}`}>
      {children}
    </div>
  );
}

export function Counter({
  value,
  suffix = "",
  decimals = 0,
  className = "",
}: {
  value: number;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView || reduce) return undefined;
    const controls = animate(0, value, {
      duration: 1.8,
      ease: PRESTIGE_EASE_REVEAL,
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [inView, value, reduce]);

  const current = reduce ? value : display;
  const formatted = decimals > 0 ? Number(current).toFixed(decimals) : Math.round(current).toLocaleString("en-CA");

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {formatted}
      {suffix ? <span className="ml-2 font-mono text-[9px] tracking-[0.18em] text-[#c9a86a]">{suffix}</span> : null}
    </span>
  );
}
