import { ArrowRight, BookOpen, FileText, Home, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isEligiblePublishedArticle } from '../../shared/homeArticles.ts';
import type { Article, Category, SiteSettings } from '../../shared/types.ts';
import { INITIAL_ARTICLES } from '../data/articles.ts';
import { INITIAL_CATEGORIES } from '../data/categories.ts';
import { api } from '../lib/api.ts';
import { usePageSeo } from '../lib/seo.ts';

interface NotFoundPageProps {
  settings: SiteSettings;
  onNavigate: (path: string) => void;
}

const NOT_FOUND_SEO_TITLE = 'Página não encontrada | Glaucia Freitas';
const NOT_FOUND_SEO_DESCRIPTION =
  'A página que você procura não foi encontrada. Explore os livros, artigos e conteúdos de Glaucia Freitas.';
const RECOMMENDED_HISTORY_KEY = 'gf_404_recommended_ids';

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-–—_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function getComboKey(ids: string[]): string {
  return [...ids].sort().join('|');
}

function readPreviousRecommendedIds(): string[] {
  try {
    const raw = window.sessionStorage.getItem(RECOMMENDED_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function savePreviousRecommendedIds(ids: string[]): void {
  try {
    window.sessionStorage.setItem(RECOMMENDED_HISTORY_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function selectRecommendedArticles(articles: Article[], previousIds: string[]): Article[] {
  if (articles.length <= 3) {
    return shuffleArray(articles);
  }

  const prevKey = previousIds.length === 3 ? getComboKey(previousIds) : '';
  const maxAttempts = 12;

  let best: Article[] = [];

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const byCategory = new Map<string, Article[]>();
    for (const article of articles) {
      const key = article.category_id || '__none__';
      const bucket = byCategory.get(key) || [];
      bucket.push(article);
      byCategory.set(key, bucket);
    }

    const categoryKeys = shuffleArray([...byCategory.keys()]);
    const picked: Article[] = [];
    const pickedIds = new Set<string>();

    // Pass 1: one article per distinct category
    for (const catKey of categoryKeys) {
      if (picked.length >= 3) break;
      const bucket = shuffleArray(byCategory.get(catKey) || []);
      if (bucket[0]) {
        picked.push(bucket[0]);
        pickedIds.add(bucket[0].id);
      }
    }

    // Pass 2: fill remaining slots if fewer than 3 categories exist
    if (picked.length < 3) {
      const remaining = shuffleArray(articles.filter((a) => !pickedIds.has(a.id)));
      for (const article of remaining) {
        if (picked.length >= 3) break;
        picked.push(article);
        pickedIds.add(article.id);
      }
    }

    best = picked;
    if (!prevKey || getComboKey(picked.map((a) => a.id)) !== prevKey) {
      return picked;
    }
  }

  return best;
}

function getInitialEligibleArticles(): Article[] {
  const now = Date.now();
  return INITIAL_ARTICLES.filter((a) => isEligiblePublishedArticle(a, now));
}

export function NotFoundPage({ settings, onNavigate }: NotFoundPageProps) {
  const [articles, setArticles] = useState<Article[]>(getInitialEligibleArticles);
  const [categories, setCategories] = useState<Category[]>(() =>
    [...INITIAL_CATEGORIES].sort((a, b) => a.display_order - b.display_order)
  );
  const [searchInput, setSearchInput] = useState('');
  const [recommended, setRecommended] = useState<Article[]>(() => {
    const initial = getInitialEligibleArticles();
    const prevIds = typeof window !== 'undefined' ? readPreviousRecommendedIds() : [];
    const picked = selectRecommendedArticles(initial, prevIds);
    if (typeof window !== 'undefined' && picked.length > 0) {
      savePreviousRecommendedIds(picked.map((a) => a.id));
    }
    return picked;
  });
  const hasSyncedLiveRef = useRef(false);

  usePageSeo({
    title: NOT_FOUND_SEO_TITLE,
    description: NOT_FOUND_SEO_DESCRIPTION,
    path: typeof window !== 'undefined' ? window.location.pathname : '/404',
    canonicalBase: settings.canonical_url,
    ogType: 'website',
    ogTitle: NOT_FOUND_SEO_TITLE,
    ogDescription: NOT_FOUND_SEO_DESCRIPTION,
    ogSiteName: 'Glaucia Freitas',
    ogLocale: 'pt_BR',
    noindex: true,
    omitCanonical: true,
    jsonLd: [],
  });

  useEffect(() => {
    let active = true;
    api
      .getArticles()
      .then((res) => {
        if (!active) return;
        const now = Date.now();
        const eligible = res.articles.filter((a) => isEligiblePublishedArticle(a, now));
        setArticles(eligible);
        if (res.categories.length > 0) {
          setCategories([...res.categories].sort((a, b) => a.display_order - b.display_order));
        }
        if (!hasSyncedLiveRef.current) {
          hasSyncedLiveRef.current = true;
          const liveIds = new Set(eligible.map((a) => a.id));
          setRecommended((current) => {
            const stillValid = current.filter((a) => liveIds.has(a.id));
            if (stillValid.length === current.length && (current.length === 3 || eligible.length <= 3)) {
              // Update objects with latest server data while avoiding visual flicker
              const byId = new Map(eligible.map((a) => [a.id, a]));
              return current.map((a) => byId.get(a.id) || a);
            }
            const picked = selectRecommendedArticles(eligible, readPreviousRecommendedIds());
            if (picked.length > 0) {
              savePreviousRecommendedIds(picked.map((a) => a.id));
            }
            return picked;
          });
        }
      })
      .catch(() => {
        // Keep eligible bundled articles if request fails
      });
    return () => {
      active = false;
    };
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  const indexedArticles = useMemo(() => {
    return articles.map((article) => {
      const cat = categoryMap.get(article.category_id);
      const haystack = normalizeSearchText(
        [
          article.title,
          article.subtitle || '',
          cat?.name || '',
          cat?.slug || '',
          article.excerpt || '',
          ...(article.keywords || []),
          stripHtmlTags(article.content || ''),
        ].join(' ')
      );
      return {
        article,
        categoryName: cat?.name || 'Reflexões',
        haystack,
      };
    });
  }, [articles, categoryMap]);

  const trimmedQuery = searchInput.trim();
  const normalizedQuery = normalizeSearchText(trimmedQuery);

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];
    const tokens = normalizedQuery.split(' ').filter(Boolean);
    return indexedArticles.filter(({ haystack }) => {
      if (haystack.includes(normalizedQuery)) return true;
      return tokens.every((token) => haystack.includes(token));
    });
  }, [indexedArticles, normalizedQuery]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="bg-[#FFF9EF] min-h-[70vh]">
      {/* Hero 404 */}
      <section className="py-16 sm:py-20 lg:py-24 bg-[#F0E2F1] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[720px] px-5 sm:px-8 text-center">
          <p
            className="font-serif text-[clamp(4.25rem,11vw,7rem)] font-medium leading-none tracking-tight text-[#54205F] tabular-nums"
            aria-hidden="true"
          >
            404
          </p>
          <h1 className="mt-5 font-serif text-[clamp(2rem,4vw,3rem)] font-medium leading-[1.15] text-[#54205F]">
            Parece que este caminho mudou...
          </h1>
          <div className="mx-auto my-6 h-px w-16 bg-[#78A928]" aria-hidden="true" />
          <p className="mx-auto max-w-[58ch] font-sans text-base sm:text-lg leading-[1.75] text-[#303033]">
            A página que você procura não foi encontrada. Mas ainda há muitos caminhos para
            descobrir por aqui.
          </p>
        </div>
      </section>

      {/* Main paths */}
      <section className="py-14 sm:py-16 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[960px] px-5 sm:px-8">
          <h2 className="font-serif text-[clamp(1.5rem,2.6vw,2rem)] font-medium leading-[1.25] text-[#54205F] text-center">
            Por onde você gostaria de começar?
          </h2>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="group flex items-center justify-center gap-3 rounded-[4px] bg-[#54205F] px-6 py-4 text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors min-h-[54px]"
            >
              <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Voltar ao início</span>
            </a>
            <a
              href="/livros"
              onClick={(e) => handleLink(e, '/livros')}
              className="group flex items-center justify-center gap-3 rounded-[4px] border border-[#78A928] bg-[#FFFFFF] px-6 py-4 text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors min-h-[54px]"
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Conhecer os livros</span>
            </a>
            <a
              href="/artigos"
              onClick={(e) => handleLink(e, '/artigos')}
              className="group flex items-center justify-center gap-3 rounded-[4px] border border-[#54205F]/35 bg-[#FFFFFF] px-6 py-4 text-sm font-medium text-[#54205F] hover:border-[#54205F] hover:bg-[#F0E2F1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors min-h-[54px]"
            >
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Explorar os artigos</span>
            </a>
          </div>
        </div>
      </section>

      {/* Search */}
      <section className="py-14 sm:py-16 bg-[#FFF9EF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[760px] px-5 sm:px-8">
          <div className="text-center">
            <h2 className="font-serif text-[clamp(1.5rem,2.6vw,2rem)] font-medium leading-[1.25] text-[#54205F]">
              O que você gostaria de encontrar?
            </h2>
            <p className="mt-3 mx-auto max-w-[56ch] font-sans text-base leading-[1.7] text-[#303033]">
              Pesquise assuntos e descubra artigos que podem ajudar você a encontrar novas
              perspectivas.
            </p>
          </div>

          <form
            role="search"
            onSubmit={(e) => e.preventDefault()}
            className="mt-8 relative"
          >
            <label htmlFor="not-found-article-search" className="sr-only">
              Pesquisar artigos por assunto ou palavra-chave
            </label>
            <Search
              className="w-5 h-5 text-[#5E5C63] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="not-found-article-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Digite um assunto ou palavra-chave..."
              autoComplete="off"
              className="w-full rounded-[4px] border border-[#E0CCE3] bg-[#FFFFFF] pl-12 pr-12 py-3.5 font-sans text-base text-[#303033] placeholder:text-[#76737C] focus:border-[#54205F] focus:outline-none focus:ring-2 focus:ring-[#54205F]/20 transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Limpar pesquisa"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-[4px] text-[#5E5C63] hover:text-[#54205F] hover:bg-[#F0E2F1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </form>

          {trimmedQuery && (
            <div className="mt-6 text-left" aria-live="polite">
              {searchResults.length > 0 ? (
                <ul className="divide-y divide-[#E0CCE3] rounded-[4px] border border-[#E0CCE3] bg-[#FFFFFF]">
                  {searchResults.map(({ article, categoryName }) => (
                    <li key={article.id}>
                      <a
                        href={`/artigos/${encodeURIComponent(article.slug)}`}
                        onClick={(e) =>
                          handleLink(e, `/artigos/${encodeURIComponent(article.slug)}`)
                        }
                        className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4 hover:bg-[#FFF9EF] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#54205F] transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="block font-sans text-xs font-medium tracking-[0.04em] text-[#557A19]">
                            {categoryName}
                          </span>
                          <span className="mt-0.5 block font-serif text-lg font-medium leading-[1.35] text-[#54205F] group-hover:underline underline-offset-[3px] decoration-[#78A928]">
                            {article.title}
                          </span>
                        </div>
                        <ArrowRight
                          className="w-4 h-4 shrink-0 text-[#54205F] hidden sm:block transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-[4px] border border-[#E0CCE3] bg-[#FFFFFF] px-6 py-7 text-center">
                  <p className="font-sans text-base leading-[1.7] text-[#303033]">
                    Não encontramos artigos para essa pesquisa. Experimente utilizar outras
                    palavras ou explore todos os conteúdos disponíveis.
                  </p>
                  <a
                    href="/artigos"
                    onClick={(e) => handleLink(e, '/artigos')}
                    className="mt-4 inline-flex items-center gap-2 font-sans text-sm font-medium text-[#54205F] underline underline-offset-[3px] decoration-[#78A928] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                  >
                    <span>Ver todos os artigos</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Recommended articles */}
      {recommended.length > 0 && (
        <section className="py-14 sm:py-16 bg-[#FFFFFF] border-b border-[#E0CCE3]">
          <div className="mx-auto max-w-[1080px] px-5 sm:px-8">
            <h2 className="font-serif text-[clamp(1.5rem,2.6vw,2rem)] font-medium leading-[1.25] text-[#54205F] text-center">
              Talvez você também goste
            </h2>
            <div
              className={`mt-9 grid gap-6 ${
                recommended.length === 1
                  ? 'grid-cols-1 max-w-[520px] mx-auto'
                  : recommended.length === 2
                    ? 'grid-cols-1 md:grid-cols-2 max-w-[780px] mx-auto'
                    : 'grid-cols-1 md:grid-cols-3'
              }`}
            >
              {recommended.map((article) => {
                const catName = categoryMap.get(article.category_id)?.name || 'Reflexões';
                const href = `/artigos/${encodeURIComponent(article.slug)}`;
                return (
                  <article
                    key={article.id}
                    className="flex flex-col rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF] p-6 text-left"
                  >
                    <p className="font-sans text-xs font-medium tracking-[0.04em] text-[#557A19]">
                      {catName}
                    </p>
                    <h3 className="mt-2 font-serif text-xl font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href={href}
                        onClick={(e) => handleLink(e, href)}
                        className="hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                      >
                        {article.title}
                      </a>
                    </h3>
                    <p className="mt-3 font-sans text-sm leading-[1.68] text-[#303033] flex-1">
                      {article.excerpt}
                    </p>
                    <a
                      href={href}
                      onClick={(e) => handleLink(e, href)}
                      className="mt-5 inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors self-start"
                    >
                      <span>Continuar lendo</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Sitemap link */}
      <section className="py-14 sm:py-16 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[720px] px-5 sm:px-8 text-center">
          <h2 className="font-serif text-[clamp(1.45rem,2.4vw,1.9rem)] font-medium leading-[1.25] text-[#54205F]">
            Quer explorar outros conteúdos?
          </h2>
          <p className="mt-3 mx-auto max-w-[56ch] font-sans text-base leading-[1.7] text-[#303033]">
            Consulte o mapa do site e encontre todas as páginas, categorias, livros e artigos
            publicados por Glaucia Freitas.
          </p>
          <a
            href="/mapa-do-site"
            onClick={(e) => handleLink(e, '/mapa-do-site')}
            className="mt-5 inline-flex items-center gap-2 font-sans text-base font-medium text-[#54205F] underline underline-offset-[3px] decoration-[#78A928] hover:text-[#41174A] hover:decoration-[#54205F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
          >
            <span>Ver todos os conteúdos</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </a>

          <p className="mt-14 pt-8 border-t border-[#E0CCE3] font-serif italic text-base sm:text-lg leading-[1.7] text-[#5E5C63]">
            &ldquo;Nem todo caminho leva ao destino esperado. Mas sempre é possível encontrar uma
            nova direção.&rdquo;
          </p>
        </div>
      </section>
    </div>
  );
}
