import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { HomeArticleCardPayload } from '../shared/homeArticles.ts';
import {
  getArticleComboKey,
  selectHomeFeaturedArticles,
} from '../shared/homeArticles.ts';
import type { Article, Book, Category, SiteSettings } from '../shared/types.ts';
import { Layout } from './components/Layout.tsx';
import { api } from './lib/api.ts';
import { createScrollManager } from './lib/scrollManager.ts';
import { INITIAL_ARTICLES } from './data/articles.ts';
import { INITIAL_BOOKS } from './data/books.ts';
import { INITIAL_CATEGORIES } from './data/categories.ts';
import { INITIAL_SITE_SETTINGS } from './data/site.ts';
import { HomePage } from './pages/HomePage.tsx';

const AboutPage = lazy(() =>
  import('./pages/AboutPage.tsx').then((m) => ({ default: m.AboutPage }))
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage.tsx').then((m) => ({ default: m.AdminPage }))
);
const ArticleDetailPage = lazy(() =>
  import('./pages/ArticleDetailPage.tsx').then((m) => ({ default: m.ArticleDetailPage }))
);
const ArticlesPage = lazy(() =>
  import('./pages/ArticlesPage.tsx').then((m) => ({ default: m.ArticlesPage }))
);
const BookDetailPage = lazy(() =>
  import('./pages/BookDetailPage.tsx').then((m) => ({ default: m.BookDetailPage }))
);
const BooksPage = lazy(() =>
  import('./pages/BooksPage.tsx').then((m) => ({ default: m.BooksPage }))
);
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage.tsx').then((m) => ({ default: m.CategoriesPage }))
);
const CategoryDetailPage = lazy(() =>
  import('./pages/CategoryDetailPage.tsx').then((m) => ({ default: m.CategoryDetailPage }))
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage.tsx').then((m) => ({ default: m.ContactPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/LegalPages.tsx').then((m) => ({ default: m.PrivacyPage }))
);
const TermsPage = lazy(() =>
  import('./pages/LegalPages.tsx').then((m) => ({ default: m.TermsPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage.tsx').then((m) => ({ default: m.NotFoundPage }))
);
const SitemapPage = lazy(() =>
  import('./pages/SitemapPage.tsx').then((m) => ({ default: m.SitemapPage }))
);

const HOME_ARTICLES_HISTORY_KEY = 'gf_home_articles_last_ids';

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

function normalizeLocation(): { pathname: string; search: string } {
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  return { pathname, search: window.location.search || '' };
}

export default function App() {
  const [loc, setLoc] = useState(normalizeLocation);
  const scrollManagerRef = useRef<ReturnType<typeof createScrollManager> | null>(null);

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

  // Single centralized global scroll restoration manager for all routes
  useEffect(() => {
    const manager = createScrollManager();
    scrollManagerRef.current = manager;
    const cleanup = manager.init();

    const onPop = () => {
      manager.handlePopState();
      setLoc(normalizeLocation());
    };
    window.addEventListener('popstate', onPop);

    return () => {
      window.removeEventListener('popstate', onPop);
      cleanup();
      scrollManagerRef.current = null;
    };
  }, []);

  const navigate = useCallback((to: string) => {
    if (to.startsWith('http://') || to.startsWith('https://')) {
      return;
    }
    if (scrollManagerRef.current) {
      scrollManagerRef.current.handlePushNavigate(to);
    } else {
      window.history.pushState({}, '', to);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setLoc(normalizeLocation());
  }, []);

  const { pathname, search } = loc;

  // Protected admin shell renders without public header/footer
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#FFF9EF]" aria-hidden="true" />}>
        <AdminPage onNavigate={navigate} onSiteDataChanged={() => void loadSite(true)} />
      </Suspense>
    );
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
        books={books}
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
  } else if (pathname === '/mapa-do-site') {
    pageContent = (
      <SitemapPage
        settings={settings}
        categories={categories}
        books={books}
        onNavigate={navigate}
      />
    );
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
      <Suspense fallback={<div className="min-h-[60vh] bg-[#FFF9EF]" aria-hidden="true" />}>
        {pageContent}
      </Suspense>
    </Layout>
  );
}
