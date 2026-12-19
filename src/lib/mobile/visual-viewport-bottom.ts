/**
 * Mobile browser chrome (URL bar, gesture/system inset) can cover
 * `position: fixed; bottom: 0` without changing layout CSS pixels.
 * These helpers keep bottom chrome on the visible screen.
 */

const BROWSER_CHROME_INSET_MAX_PX = 160;

export function visualViewportBottom(): number {
  const viewport = window.visualViewport;
  if (!viewport) return window.innerHeight;
  return viewport.offsetTop + viewport.height;
}

/** Gap between the layout viewport bottom and the visible screen bottom. */
export function visualViewportBottomInset(): number {
  const inset = window.innerHeight - visualViewportBottom();
  if (!Number.isFinite(inset) || inset < 1) return 0;
  // A large shrink is the on-screen keyboard, not browser chrome.
  if (inset > BROWSER_CHROME_INSET_MAX_PX) return 0;
  return Math.round(inset);
}

export function mobileBottomNavElement(): HTMLElement | null {
  const menus = document.querySelectorAll<HTMLElement>(
    'nav[aria-label="Mobile"]',
  );
  for (const menu of menus) {
    if (menu.closest("header")) continue;
    const style = getComputedStyle(menu);
    if (
      style.position === "fixed" &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    ) {
      return menu;
    }
  }
  return null;
}

/**
 * The consumer tab bar, only when a visitor can actually see and tap it.
 * A bar that is covered by browser chrome or sitting off the visual screen
 * does not count.
 */
export function visibleMobileBottomNavRect(): DOMRect | null {
  const menu = mobileBottomNavElement();
  if (!menu) return null;
  const rect = menu.getBoundingClientRect();
  const visualBottom = visualViewportBottom();
  const visualTop = window.visualViewport?.offsetTop ?? 0;
  const shown =
    Math.min(rect.bottom, visualBottom) - Math.max(rect.top, visualTop);
  if (rect.height < 8 || shown < 24) return null;
  return rect;
}
