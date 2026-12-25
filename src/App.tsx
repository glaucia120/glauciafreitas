import { useCallback, useEffect, useRef, useState } from 'react';
import type { HomeArticleCardPayload } from '../shared/homeArticles.ts';
import {
  getArticleComboKey,
  selectHomeFeaturedArticles,
} from '../shared/homeArticles.ts';
import type { Article, Book, Category, SiteSettings } from '../shared/types.ts';
import { Layout } from './components/Layout.tsx';
import { api } from './lib/api.ts';
import { INITIAL_ARTICLES } from './data/articles.ts';
import { INITIAL_BOOKS } from './data/books.ts';
import { INITIAL_CATEGORIES } from './data/categories.ts';
import { INITIAL_SITE_SETTINGS } from './data/site.ts';
import { AboutPage } from './pages/AboutPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { ArticleDetailPage } from './pages/ArticleDetailPage.tsx';
import { ArticlesPage } from './pages/ArticlesPage.tsx';
import { BookDetailPage } from './pages/BookDetailPage.tsx';
import { BooksPage } from './pages/BooksPage.tsx';
import { CategoriesPage } from './pages/CategoriesPage.tsx';
import { CategoryDetailPage } from './pages/CategoryDetailPage.tsx';
import { ContactPage } from './pages/ContactPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { NotFoundPage, PrivacyPage, TermsPage } from './pages/LegalPages.tsx';

const HOME_ARTICLES_HISTORY_KEY = 'gf_home_articles_last_ids';
const HOME_SCROLL_STORAGE_KEY = 'gf_home_scroll_position';
const SCROLL_RESTORE_MAX_AGE_MS = 5 * 60 * 1000;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

interface SavedScrollPosition {
  y: number;
  path: string;
  ts: number;
}

function readSsrHomeArticles(): Article[] | null {
  try {
    const el = document.getElementById('gf-home-articles');
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent) as HomeArticleCardPayload[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed.map((item) => ({
      ...item,
      content: '',
      seo_title: '',
      seo_description: '',
      keywords: [],
    }));
  } catch {
    return null;
  }
}

function readPreviousHomeIds(): string[] {
  try {
    const raw = window.sessionStorage.getItem(HOME_ARTICLES_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function savePreviousHomeIds(ids: string[]): void {
  try {
    window.sessionStorage.setItem(HOME_ARTICLES_HISTORY_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

function isPageReload(): boolean {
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

function readSavedHomeScroll(): SavedScrollPosition | null {
  try {
    const raw = window.sessionStorage.getItem(HOME_SCROLL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedScrollPosition>;
    if (
      typeof parsed?.y !== 'number' ||
      !Number.isFinite(parsed.y) ||
      parsed.y <= 0 ||
      parsed.path !== '/' ||
      typeof parsed.ts !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.ts > SCROLL_RESTORE_MAX_AGE_MS) {
      return null;
    }
    return { y: Math.max(0, Math.round(parsed.y)), path: parsed.path, ts: parsed.ts };
  } catch {
    return null;
  }
}

function saveHomeScroll(y: number): void {
  try {
    if (y > 0) {
      const payload: SavedScrollPosition = { y: Math.round(y), path: '/', ts: Date.now() };
      window.sessionStorage.setItem(HOME_SCROLL_STORAGE_KEY, JSON.stringify(payload));
    } else {
      window.sessionStorage.removeItem(HOME_SCROLL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

function clearSavedHomeScroll(): void {
  try {
    window.sessionStorage.removeItem(HOME_SCROLL_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

function jumpScrollInstant(y: number): void {
  try {
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, y);
  }
}

function normalizeLocation(): { pathname: string; search: string } {
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  return { pathname, search: window.location.search || '' };
}

export default function App() {
  const [loc, setLoc] = useState(normalizeLocation);
  const currentPathRef = useRef(loc.pathname);
  currentPathRef.current = loc.pathname;

  const isRestoringScrollRef = useRef(false);
  const cancelScrollRestoreRef = useRef<(() => void) | null>(null);

  const [settings, setSettings] = useState<SiteSettings>(INITIAL_SITE_SETTINGS);
  const [books, setBooks] = useState<Book[]>(() =>
    [...INITIAL_BOOKS]
      .filter((b) => b.status === 'published')
      .sort((a, b) => a.display_order - b.display_order)
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    [...INITIAL_CATEGORIES].sort((a, b) => a.display_order - b.display_order)
  );

  // Lock the Home selection to once per page load (avoids flashing or re-shuffling on re-renders)
  const homeSelectionLockedRef = useRef(false);
  const previousHomeIdsRef = useRef<string[]>([]);

  const [recentArticles, setRecentArticles] = useState<Article[]>(() => {
    const previousIds = readPreviousHomeIds();
    previousHomeIdsRef.current = previousIds;
    const prevKey = previousIds.length === 3 ? getArticleComboKey(previousIds) : '';

    const ssrArticles = readSsrHomeArticles();
    if (ssrArticles) {
      const ssrKey =
        ssrArticles.length === 3 ? getArticleComboKey(ssrArticles.map((a) => a.id)) : '';
      // Accept SSR selection unless it repeated the exact previous combo seen in this tab
      if (!prevKey || ssrKey !== prevKey) {
        homeSelectionLockedRef.current = true;
        savePreviousHomeIds(ssrArticles.map((a) => a.id));
        return ssrArticles;
      }
      // If SSR repeated the previous combo (e.g., server restart or multi-tab), pick a fresh combo
      const sortedCats = [...INITIAL_CATEGORIES].sort((a, b) => a.display_order - b.display_order);
      const selected = selectHomeFeaturedArticles(INITIAL_ARTICLES, sortedCats, {
        previousIds,
      });
      if (selected.length > 0) {
        savePreviousHomeIds(selected.map((a) => a.id));
      }
      homeSelectionLockedRef.current = false;
      return selected;
    }

    const sortedCats = [...INITIAL_CATEGORIES].sort((a, b) => a.display_order - b.display_order);
    const selected = selectHomeFeaturedArticles(INITIAL_ARTICLES, sortedCats, {
      previousIds,
    });
    if (selected.length > 0) {
      savePreviousHomeIds(selected.map((a) => a.id));
    }
    homeSelectionLockedRef.current = true;
    return selected;
  });

  const loadSite = useCallback(async (forceRefreshArticles = false) => {
    try {
      const data = await api.getSite();
      setSettings(data.settings);
      setBooks(data.books);
      setCategories(data.categories);

      if (forceRefreshArticles || !homeSelectionLockedRef.current) {
        const prevIds = previousHomeIdsRef.current;
        const prevKey = prevIds.length === 3 ? getArticleComboKey(prevIds) : '';
        const serverKey =
          data.recentArticles.length === 3
            ? getArticleComboKey(data.recentArticles.map((a) => a.id))
            : '';

        if (forceRefreshArticles || !prevKey || serverKey !== prevKey) {
          setRecentArticles(data.recentArticles);
          if (data.recentArticles.length > 0) {
            savePreviousHomeIds(data.recentArticles.map((a) => a.id));
            previousHomeIdsRef.current = data.recentArticles.map((a) => a.id);
          }
          homeSelectionLockedRef.current = true;
        } else {
          // Ensure we do not loop or re-pick again during this load
          homeSelectionLockedRef.current = true;
        }
      }
    } catch {
      // Initial local/SSR selection remains visible
    }
  }, []);

  useEffect(() => {
    void loadSite();
  }, [loadSite]);

  // Restore scroll position on Home reload (F5 / Ctrl+R) and persist reading position on Home
  useEffect(() => {
    const initialPath = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    const saved = readSavedHomeScroll();
    const shouldRestore = initialPath === '/' && isPageReload() && saved !== null;

    let saveTimer: number | null = null;
    const scheduleSaveScroll = () => {
      if (isRestoringScrollRef.current || currentPathRef.current !== '/') return;
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        saveTimer = null;
        if (!isRestoringScrollRef.current && currentPathRef.current === '/') {
          saveHomeScroll(window.scrollY);
        }
      }, 120);
    };

    const handlePageHide = () => {
      if (saveTimer !== null) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (!isRestoringScrollRef.current && currentPathRef.current === '/') {
        saveHomeScroll(window.scrollY);
      }
    };

    window.addEventListener('scroll', scheduleSaveScroll, { passive: true });
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    let cleanupRestore = () => {};

    if (shouldRestore && saved) {
      const targetY = saved.y;
      const previousScrollRestoration = window.history.scrollRestoration;
      try {
        window.history.scrollRestoration = 'manual';
      } catch {
        // Ignore if unsupported
      }
      isRestoringScrollRef.current = true;

      let finished = false;
      let rafId: number | null = null;
      let stableTimer: number | null = null;
      let maxTimer: number | null = null;
      let lastScrollHeight = 0;
      const imageCleanups: Array<() => void> = [];
      let resizeObserver: ResizeObserver | null = null;

      const finishRestore = () => {
        if (finished) return;
        finished = true;
        isRestoringScrollRef.current = false;
        cancelScrollRestoreRef.current = null;
        clearSavedHomeScroll();

        if (rafId !== null) window.cancelAnimationFrame(rafId);
        if (stableTimer !== null) window.clearTimeout(stableTimer);
        if (maxTimer !== null) window.clearTimeout(maxTimer);
        if (resizeObserver) resizeObserver.disconnect();
        for (const off of imageCleanups) off();
        window.removeEventListener('wheel', finishRestore);
        window.removeEventListener('touchstart', finishRestore);
        window.removeEventListener('pointerdown', finishRestore);
        window.removeEventListener('keydown', onKeyDown);

        try {
          window.history.scrollRestoration = previousScrollRestoration || 'auto';
        } catch {
          // Ignore if unsupported
        }
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (SCROLL_KEYS.has(e.key)) {
          finishRestore();
        }
      };

      const applyRestore = () => {
        if (finished || currentPathRef.current !== '/') {
          finishRestore();
          return;
        }
        const maxScrollable = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const desiredY = Math.min(targetY, maxScrollable);
        jumpScrollInstant(desiredY);

        const reachedTarget = maxScrollable >= targetY - 2 && Math.abs(window.scrollY - targetY) <= 4;
        const currentHeight = document.documentElement.scrollHeight;
        if (currentHeight !== lastScrollHeight) {
          lastScrollHeight = currentHeight;
          if (stableTimer !== null) window.clearTimeout(stableTimer);
          if (reachedTarget) {
            stableTimer = window.setTimeout(finishRestore, 280);
          }
        } else if (reachedTarget && stableTimer === null) {
          stableTimer = window.setTimeout(finishRestore, 280);
        }
      };

      const scheduleApply = () => {
        if (finished) return;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(applyRestore);
      };

      cancelScrollRestoreRef.current = finishRestore;
      cleanupRestore = finishRestore;

      // Cancel immediately on any manual user interaction (including clicking BackToTopButton)
      window.addEventListener('wheel', finishRestore, { passive: true, once: true });
      window.addEventListener('touchstart', finishRestore, { passive: true, once: true });
      window.addEventListener('pointerdown', finishRestore, { passive: true, once: true });
      window.addEventListener('keydown', onKeyDown, { passive: true });

      // Watch layout changes as React mounts and images load
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(scheduleApply);
        resizeObserver.observe(document.documentElement);
        if (document.body) resizeObserver.observe(document.body);
      }

      const imgs = document.querySelectorAll('img');
      imgs.forEach((img) => {
        if (!img.complete) {
          const onImgDone = () => scheduleApply();
          img.addEventListener('load', onImgDone, { once: true });
          img.addEventListener('error', onImgDone, { once: true });
          imageCleanups.push(() => {
            img.removeEventListener('load', onImgDone);
            img.removeEventListener('error', onImgDone);
          });
        }
      });

      // Perform initial restore and bounded retries for slow assets
      scheduleApply();
      maxTimer = window.setTimeout(finishRestore, 2500);
    } else if (saved) {
      // Not a reload on Home: discard stale temporary scroll position
      clearSavedHomeScroll();
    }

    return () => {
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      window.removeEventListener('scroll', scheduleSaveScroll);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      cleanupRestore();
    };
  }, []);

  useEffect(() => {
    const onPop = () => {
      cancelScrollRestoreRef.current?.();
      clearSavedHomeScroll();
      setLoc(normalizeLocation());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string) => {
    if (to.startsWith('http://') || to.startsWith('https://')) {
      return;
    }
    cancelScrollRestoreRef.current?.();
    clearSavedHomeScroll();
    window.history.pushState({}, '', to);
    setLoc(normalizeLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const { pathname, search } = loc;

  // Protected admin shell renders without public header/footer
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <AdminPage onNavigate={navigate} onSiteDataChanged={() => void loadSite(true)} />;
  }

  let pageContent: React.ReactNode;
  if (pathname === '/') {
    pageContent = (
      <HomePage
        settings={settings}
        books={books}
        categories={categories}
        recentArticles={recentArticles}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/livros') {
    pageContent = <BooksPage settings={settings} books={books} onNavigate={navigate} />;
  } else if (pathname.startsWith('/livros/')) {
    const slug = decodeURIComponent(pathname.slice('/livros/'.length));
    pageContent = <BookDetailPage slug={slug} settings={settings} onNavigate={navigate} />;
  } else if (pathname === '/categorias') {
    pageContent = (
      <CategoriesPage
        settings={settings}
        categories={categories}
        articles={recentArticles}
        onNavigate={navigate}
      />
    );
  } else if (pathname.startsWith('/categorias/')) {
    const slug = decodeURIComponent(pathname.slice('/categorias/'.length));
    pageContent = (
      <CategoryDetailPage
        slug={slug}
        settings={settings}
        categories={categories}
        books={books}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/sobre-glaucia-freitas') {
    pageContent = <AboutPage settings={settings} onNavigate={navigate} />;
  } else if (pathname === '/artigos') {
    const params = new URLSearchParams(search);
    pageContent = (
      <ArticlesPage
        settings={settings}
        initialCategorySlug={params.get('categoria') || ''}
        onNavigate={navigate}
      />
    );
  } else if (pathname.startsWith('/artigos/')) {
    const slug = decodeURIComponent(pathname.slice('/artigos/'.length));
    pageContent = (
      <ArticleDetailPage slug={slug} settings={settings} onNavigate={navigate} />
    );
  } else if (pathname === '/contato') {
    pageContent = <ContactPage settings={settings} onNavigate={navigate} />;
  } else if (pathname === '/politica-de-privacidade') {
    pageContent = <PrivacyPage settings={settings} onNavigate={navigate} />;
  } else if (pathname === '/termos-de-uso') {
    pageContent = <TermsPage settings={settings} onNavigate={navigate} />;
  } else {
    pageContent = <NotFoundPage settings={settings} onNavigate={navigate} />;
  }

  return (
    <Layout
      currentPath={pathname}
      onNavigate={navigate}
      settings={settings}
      books={books}
    >
      {pageContent}
    </Layout>
  );
}
