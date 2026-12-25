import { useCallback, useEffect, useRef, useState } from 'react';
import type { HomeArticleCardPayload } from '../shared/homeArticles.ts';
import {
  resolveThirdSlotPreference,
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

const HOME_ARTICLES_HISTORY_KEY = 'gf_home_articles_last';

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

function readPreviousHomeSlugs(): string[] {
  try {
    const raw = window.localStorage.getItem(HOME_ARTICLES_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

function savePreviousHomeSlugs(slugs: string[]): void {
  try {
    window.localStorage.setItem(HOME_ARTICLES_HISTORY_KEY, JSON.stringify(slugs));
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
  const [settings, setSettings] = useState<SiteSettings>(INITIAL_SITE_SETTINGS);
  const [books, setBooks] = useState<Book[]>(() =>
    [...INITIAL_BOOKS]
      .filter((b) => b.status === 'published')
      .sort((a, b) => a.display_order - b.display_order)
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    [...INITIAL_CATEGORIES].sort((a, b) => a.display_order - b.display_order)
  );
  const hasSsrHomeArticlesRef = useRef(false);
  const [recentArticles, setRecentArticles] = useState<Article[]>(() => {
    const ssrArticles = readSsrHomeArticles();
    if (ssrArticles) {
      hasSsrHomeArticlesRef.current = true;
      savePreviousHomeSlugs(ssrArticles.map((a) => a.slug));
      return ssrArticles;
    }
    const previousSlugs = readPreviousHomeSlugs();
    const sortedCats = [...INITIAL_CATEGORIES].sort((a, b) => a.display_order - b.display_order);
    const thirdSlotPreference = resolveThirdSlotPreference(
      previousSlugs,
      INITIAL_ARTICLES,
      sortedCats
    );
    const selected = selectHomeFeaturedArticles(INITIAL_ARTICLES, sortedCats, {
      previousSlugs,
      thirdSlotPreference,
    });
    if (selected.length > 0) {
      savePreviousHomeSlugs(selected.map((a) => a.slug));
    }
    return selected;
  });

  const loadSite = useCallback(async (forceRefreshArticles = false) => {
    try {
      const data = await api.getSite();
      setSettings(data.settings);
      setBooks(data.books);
      setCategories(data.categories);
      if (forceRefreshArticles || !hasSsrHomeArticlesRef.current) {
        setRecentArticles(data.recentArticles);
        if (data.recentArticles.length > 0) {
          savePreviousHomeSlugs(data.recentArticles.map((a) => a.slug));
        }
      }
    } catch {
      // Initial local/SSR selection remains visible
    }
  }, []);

  useEffect(() => {
    void loadSite();
  }, [loadSite]);

  useEffect(() => {
    const onPop = () => {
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
