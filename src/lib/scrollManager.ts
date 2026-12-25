const SCROLL_STORAGE_KEY = 'gf_scroll_positions_v1';
const SCROLL_STATE_KEY = '__gfScrollKey';
const MAX_SAVED_ENTRIES = 60;
const MAX_ENTRY_AGE_MS = 30 * 60 * 1000;
const RESTORE_MAX_WAIT_MS = 4000;
const RESTORE_STABLE_MS = 350;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

interface StoredScrollEntry {
  y: number;
  path: string;
  ts: number;
}

interface StoredScrollState {
  byKey: Record<string, StoredScrollEntry>;
  lastReload: StoredScrollEntry | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getCurrentRoutePath(): string {
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  return `${pathname}${window.location.search || ''}`;
}

export function isPageReload(): boolean {
  try {
    const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    if (entries && entries.length > 0) {
      return entries[0].type === 'reload';
    }
    const legacyNav = (performance as unknown as { navigation?: { type?: number } }).navigation;
    return legacyNav?.type === 1;
  } catch {
    return false;
  }
}

function generateScrollKey(): string {
  return `gf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readHistoryKey(): string | null {
  try {
    const state = window.history.state;
    if (isPlainObject(state) && typeof state[SCROLL_STATE_KEY] === 'string' && state[SCROLL_STATE_KEY]) {
      return state[SCROLL_STATE_KEY] as string;
    }
  } catch {
    // Ignore history state access errors
  }
  return null;
}

export function ensureCurrentHistoryKey(): string {
  const existing = readHistoryKey();
  if (existing) return existing;
  const nextKey = generateScrollKey();
  try {
    const current = window.history.state;
    const merged = isPlainObject(current)
      ? { ...current, [SCROLL_STATE_KEY]: nextKey }
      : { [SCROLL_STATE_KEY]: nextKey };
    window.history.replaceState(merged, '', window.location.href);
  } catch {
    // Ignore replaceState failures in restricted environments
  }
  return nextKey;
}

function readStore(): StoredScrollState {
  try {
    const raw = window.sessionStorage.getItem(SCROLL_STORAGE_KEY);
    if (!raw) return { byKey: {}, lastReload: null };
    const parsed = JSON.parse(raw) as Partial<StoredScrollState>;
    const now = Date.now();
    const byKey: Record<string, StoredScrollEntry> = {};

    if (parsed && isPlainObject(parsed.byKey)) {
      for (const [k, v] of Object.entries(parsed.byKey)) {
        if (
          v &&
          typeof v === 'object' &&
          typeof (v as StoredScrollEntry).y === 'number' &&
          Number.isFinite((v as StoredScrollEntry).y) &&
          typeof (v as StoredScrollEntry).path === 'string' &&
          typeof (v as StoredScrollEntry).ts === 'number' &&
          now - (v as StoredScrollEntry).ts <= MAX_ENTRY_AGE_MS
        ) {
          byKey[k] = {
            y: Math.max(0, Math.round((v as StoredScrollEntry).y)),
            path: (v as StoredScrollEntry).path,
            ts: (v as StoredScrollEntry).ts,
          };
        }
      }
    }

    let lastReload: StoredScrollEntry | null = null;
    const lr = parsed?.lastReload;
    if (
      lr &&
      typeof lr === 'object' &&
      typeof lr.y === 'number' &&
      Number.isFinite(lr.y) &&
      typeof lr.path === 'string' &&
      typeof lr.ts === 'number' &&
      now - lr.ts <= MAX_ENTRY_AGE_MS
    ) {
      lastReload = {
        y: Math.max(0, Math.round(lr.y)),
        path: lr.path,
        ts: lr.ts,
      };
    }

    return { byKey, lastReload };
  } catch {
    return { byKey: {}, lastReload: null };
  }
}

function writeStore(store: StoredScrollState): void {
  try {
    // Prune oldest entries if store exceeds bound
    const entries = Object.entries(store.byKey);
    if (entries.length > MAX_SAVED_ENTRIES) {
      entries.sort((a, b) => b[1].ts - a[1].ts);
      store.byKey = Object.fromEntries(entries.slice(0, MAX_SAVED_ENTRIES));
    }
    window.sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota or iframe restrictions
  }
}

function jumpScrollInstant(y: number): void {
  try {
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, y);
  }
}

function smoothScrollTop(): void {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  } catch {
    window.scrollTo(0, 0);
  }
}

/**
 * Single centralized scroll & history restoration manager for the entire SPA.
 * - Tracks vertical scroll position per history entry key in sessionStorage.
 * - Restores exact position on page reload (F5 / Ctrl+R) and browser Back/Forward.
 * - Handles async API content, dynamic images, web fonts, and ResizeObserver shifts.
 * - Starts new forward navigations at top (or at the target #hash anchor when present).
 * - Immediately yields to any manual user interaction or BackToTopButton click.
 */
export function createScrollManager() {
  let activeKey = ensureCurrentHistoryKey();
  let activePath = getCurrentRoutePath();
  let isRestoring = false;
  let suppressSavingUntil = 0;
  let cancelActiveJob: (() => void) | null = null;
  let saveTimer: number | null = null;
  let initialized = false;

  const persist = (key: string, path: string, y: number, updateLastReload: boolean) => {
    const clampedY = Math.max(0, Math.round(Number.isFinite(y) ? y : 0));
    const entry: StoredScrollEntry = { y: clampedY, path, ts: Date.now() };
    const store = readStore();
    store.byKey[key] = entry;
    if (updateLastReload) {
      store.lastReload = entry;
    }
    writeStore(store);
  };

  const getSavedPosition = (key: string, path: string, allowReloadFallback: boolean): number | null => {
    const store = readStore();
    const byKeyEntry = store.byKey[key];
    if (byKeyEntry && byKeyEntry.path === path) {
      return byKeyEntry.y;
    }
    if (allowReloadFallback && store.lastReload && store.lastReload.path === path) {
      return store.lastReload.y;
    }
    return null;
  };

  const saveNow = (updateLastReload = true, useCachedPath = false) => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (isRestoring || Date.now() < suppressSavingUntil) return;
    if (!useCachedPath) {
      activePath = getCurrentRoutePath();
    }
    persist(activeKey, activePath, window.scrollY, updateLastReload);
  };

  const scheduleSave = () => {
    if (isRestoring || Date.now() < suppressSavingUntil) return;
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      if (!isRestoring && Date.now() >= suppressSavingUntil) {
        activePath = getCurrentRoutePath();
        persist(activeKey, activePath, window.scrollY, true);
      }
    }, 100);
  };

  const cancelJob = () => {
    if (cancelActiveJob) {
      cancelActiveJob();
      cancelActiveJob = null;
    }
  };

  const runProgressiveTask = (
    expectedPath: string,
    applyStep: () => { done: boolean },
    maxWaitMs = RESTORE_MAX_WAIT_MS
  ) => {
    cancelJob();
    isRestoring = true;

    let finished = false;
    let rafId: number | null = null;
    let stableTimer: number | null = null;
    let maxTimer: number | null = null;
    let lastScrollHeight = 0;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    const attachedImgs = new WeakSet<HTMLImageElement>();
    const imgCleanups: Array<() => void> = [];

    const finish = () => {
      if (finished) return;
      finished = true;
      isRestoring = false;
      if (cancelActiveJob === finish) cancelActiveJob = null;

      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (stableTimer !== null) window.clearTimeout(stableTimer);
      if (maxTimer !== null) window.clearTimeout(maxTimer);
      if (resizeObserver) resizeObserver.disconnect();
      if (mutationObserver) mutationObserver.disconnect();
      for (const off of imgCleanups) off();
      window.removeEventListener('wheel', finish);
      window.removeEventListener('touchstart', finish);
      window.removeEventListener('pointerdown', finish);
      window.removeEventListener('keydown', onKeyDown);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key)) {
        finish();
      }
    };

    const bindNewImages = () => {
      const imgs = document.querySelectorAll('img');
      imgs.forEach((img) => {
        if (attachedImgs.has(img) || img.complete) return;
        attachedImgs.add(img);
        const onImgDone = () => scheduleStep();
        img.addEventListener('load', onImgDone, { once: true });
        img.addEventListener('error', onImgDone, { once: true });
        imgCleanups.push(() => {
          img.removeEventListener('load', onImgDone);
          img.removeEventListener('error', onImgDone);
        });
      });
    };

    const executeStep = () => {
      if (finished || getCurrentRoutePath() !== expectedPath) {
        finish();
        return;
      }
      bindNewImages();
      const { done } = applyStep();
      const currentHeight = document.documentElement.scrollHeight;

      if (currentHeight !== lastScrollHeight) {
        lastScrollHeight = currentHeight;
        if (stableTimer !== null) {
          window.clearTimeout(stableTimer);
          stableTimer = null;
        }
      }

      if (done && stableTimer === null) {
        stableTimer = window.setTimeout(finish, RESTORE_STABLE_MS);
      } else if (!done && stableTimer !== null) {
        window.clearTimeout(stableTimer);
        stableTimer = null;
      }
    };

    const scheduleStep = () => {
      if (finished) return;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(executeStep);
    };

    cancelActiveJob = finish;

    window.addEventListener('wheel', finish, { passive: true, once: true });
    window.addEventListener('touchstart', finish, { passive: true, once: true });
    window.addEventListener('pointerdown', finish, { passive: true, once: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleStep);
      resizeObserver.observe(document.documentElement);
      if (document.body) resizeObserver.observe(document.body);
    }

    if (typeof MutationObserver !== 'undefined') {
      const rootEl = document.getElementById('root') || document.body;
      if (rootEl) {
        mutationObserver = new MutationObserver(scheduleStep);
        mutationObserver.observe(rootEl, { childList: true, subtree: true });
      }
    }

    if (typeof document.fonts?.ready?.then === 'function') {
      document.fonts.ready.then(scheduleStep).catch(() => {});
    }

    scheduleStep();
    maxTimer = window.setTimeout(finish, maxWaitMs);
  };

  const restoreScrollTo = (targetY: number, expectedPath: string) => {
    if (targetY <= 0) {
      cancelJob();
      jumpScrollInstant(0);
      return;
    }
    runProgressiveTask(expectedPath, () => {
      const maxScrollable = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const desiredY = Math.min(targetY, maxScrollable);
      jumpScrollInstant(desiredY);
      const reachedTarget =
        maxScrollable >= targetY - 2 && Math.abs(window.scrollY - targetY) <= 4;
      return { done: reachedTarget };
    });
  };

  const scrollToHash = (hash: string, expectedPath: string, smooth: boolean) => {
    const id = decodeURIComponent(hash.replace(/^#/, ''));
    if (!id) return false;
    runProgressiveTask(expectedPath, () => {
      const el = document.getElementById(id);
      if (!el) return { done: false };
      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: smooth && !prefersReduced ? 'smooth' : 'auto',
        block: 'start',
      });
      return { done: true };
    });
    return true;
  };

  const handlePageHide = () => {
    saveNow(true);
  };

  const init = () => {
    if (initialized) return () => {};
    initialized = true;

    try {
      window.history.scrollRestoration = 'manual';
    } catch {
      // Ignore if unsupported
    }

    activeKey = ensureCurrentHistoryKey();
    activePath = getCurrentRoutePath();

    const reloaded = isPageReload();
    const savedY = getSavedPosition(activeKey, activePath, reloaded);

    if (reloaded && savedY !== null && savedY > 0) {
      restoreScrollTo(savedY, activePath);
    } else if (window.location.hash) {
      scrollToHash(window.location.hash, activePath, false);
    } else if (savedY !== null && savedY > 0) {
      restoreScrollTo(savedY, activePath);
    }

    window.addEventListener('scroll', scheduleSave, { passive: true });
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      initialized = false;
      if (saveTimer !== null) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
      }
      cancelJob();
      window.removeEventListener('scroll', scheduleSave);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  };

  const handlePushNavigate = (to: string) => {
    // Save outgoing entry position BEFORE switching URL / history state
    saveNow(false);
    cancelJob();

    const nextKey = generateScrollKey();
    try {
      window.history.pushState({ [SCROLL_STATE_KEY]: nextKey }, '', to);
    } catch {
      window.history.pushState({}, '', to);
    }

    activeKey = readHistoryKey() || nextKey;
    activePath = getCurrentRoutePath();
    persist(activeKey, activePath, 0, true);

    const hashIdx = to.indexOf('#');
    if (hashIdx !== -1 && hashIdx < to.length - 1) {
      const hash = to.slice(hashIdx);
      suppressSavingUntil = Date.now() + 250;
      scrollToHash(hash, activePath, true);
      return;
    }

    // Suppress saving intermediate scrollY values while smooth-scrolling to top
    suppressSavingUntil = Date.now() + 700;
    smoothScrollTop();
  };

  const handlePopState = () => {
    // Outgoing entry is still activeKey/activePath while history.state and location already moved
    saveNow(false, true);
    cancelJob();
    suppressSavingUntil = 0;

    activeKey = ensureCurrentHistoryKey();
    activePath = getCurrentRoutePath();

    const savedY = getSavedPosition(activeKey, activePath, false);
    if (savedY !== null && savedY > 0) {
      restoreScrollTo(savedY, activePath);
    } else if (window.location.hash) {
      scrollToHash(window.location.hash, activePath, false);
    } else {
      jumpScrollInstant(0);
      persist(activeKey, activePath, 0, true);
    }
  };

  return {
    init,
    handlePushNavigate,
    handlePopState,
  };
}
