import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Compass,
  FileText,
  Heart,
  Home,
  Leaf,
  Search,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isEligiblePublishedArticle } from '../../shared/homeArticles.ts';
import type { Article, Book, Category, SiteSettings } from '../../shared/types.ts';
import { estimateReadingMinutes, formatDatePtBr } from '../../shared/types.ts';
import { BookCover } from '../components/BookCover.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { INITIAL_ARTICLES } from '../data/articles.ts';
import { api } from '../lib/api.ts';
import { usePageSeo } from '../lib/seo.ts';

interface SitemapPageProps {
  settings: SiteSettings;
  categories: Category[];
  books: Book[];
  onNavigate: (path: string) => void;
}

const SITEMAP_SEO_TITLE = 'Mapa do Site | Livros, Artigos e Categorias — Glaucia Freitas';
const SITEMAP_SEO_DESCRIPTION =
  'Encontre todas as páginas, livros, artigos e categorias de Glaucia Freitas em um só lugar. Explore conteúdos sobre bem-estar, saúde emocional e desenvolvimento pessoal.';
const SITEMAP_SEO_KEYWORDS =
  'mapa do site Glaucia Freitas, livros de Glaucia Freitas, artigos sobre bem-estar, artigos sobre saúde emocional, artigos sobre autoconhecimento, emagrecimento consciente, hábitos saudáveis, desenvolvimento pessoal, qualidade de vida';

const MAIN_PAGES = [
  {
    label: 'Início',
    path: '/',
    description:
      'Conheça o universo de Glaucia Freitas e descubra livros e conteúdos sobre bem-estar e desenvolvimento pessoal.',
    icon: Home,
  },
  {
    label: 'Sobre Glaucia Freitas',
    path: '/sobre-glaucia-freitas',
    description:
      'Conheça a autora, sua trajetória, sua proposta editorial e os temas que orientam seu trabalho.',
    icon: User,
  },
  {
    label: 'Livros',
    path: '/livros',
    description:
      'Conheça as obras de Glaucia Freitas sobre emagrecimento consciente, saúde emocional e bem-estar integrativo.',
    icon: BookOpen,
  },
  {
    label: 'Artigos e reflexões',
    path: '/artigos',
    description:
      'Explore conteúdos informativos sobre hábitos saudáveis, equilíbrio emocional, qualidade de vida e autoconhecimento.',
    icon: FileText,
  },
] as const;

const INSTITUTIONAL_PAGES = [
  { label: 'Contato', path: '/contato' },
  { label: 'Política de privacidade', path: '/politica-de-privacidade' },
  { label: 'Termos de uso', path: '/termos-de-uso' },
] as const;

const CATEGORY_DIRECTORY_DESCRIPTIONS: Record<string, string> = {
  'emagrecimento-e-habitos-saudaveis':
    'Conteúdos sobre alimentação equilibrada, emagrecimento consciente e construção de hábitos sustentáveis para uma rotina mais saudável.',
  'ansiedade-e-saude-emocional':
    'Reflexões sobre ansiedade, emoções, sobrecarga mental e práticas de cuidado emocional no cotidiano.',
  'bem-estar-e-qualidade-de-vida':
    'Ideias sobre equilíbrio, propósito, presença, descanso e escolhas que contribuem para uma vida com mais qualidade.',
  'autoconhecimento-e-desenvolvimento-pessoal':
    'Conteúdos para compreender comportamentos, reconhecer valores pessoais e desenvolver escolhas mais conscientes.',
};

const BOOK_DIRECTORY_DESCRIPTIONS: Record<string, string> = {
  'emagreca-de-uma-vez-por-todas':
    'Uma abordagem sobre emagrecimento consciente, alimentação e construção de hábitos saudáveis, com foco em mudanças possíveis e sustentáveis.',
  'acalme-a-ansiedade':
    'Uma obra sobre saúde emocional, compreensão da ansiedade e desenvolvimento de recursos para lidar com situações desafiadoras do cotidiano.',
  'bem-estar-integrativo':
    'Uma perspectiva integrada sobre propósito, conexão, presença, ritmo e ambiente, explorando diferentes dimensões do bem-estar.',
};

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'emagrecimento-e-habitos-saudaveis':
      return Leaf;
    case 'ansiedade-e-saude-emocional':
      return Heart;
    case 'bem-estar-e-qualidade-de-vida':
      return Sun;
    case 'autoconhecimento-e-desenvolvimento-pessoal':
      return Compass;
    default:
      return Bookmark;
  }
}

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

function getInitialPublishedArticles(): Article[] {
  const now = Date.now();
  return [...INITIAL_ARTICLES]
    .filter((a) => isEligiblePublishedArticle(a, now))
    .sort((a, b) => {
      const ta = new Date(a.published_at || a.created_at).getTime();
      const tb = new Date(b.published_at || b.created_at).getTime();
      return tb - ta;
    });
}

type SearchResultType = 'Artigo' | 'Livro' | 'Categoria' | 'Página';

interface SearchEntry {
  id: string;
  type: SearchResultType;
  title: string;
  href: string;
  haystack: string;
}

export function SitemapPage({ settings, categories, books, onNavigate }: SitemapPageProps) {
  const [articles, setArticles] = useState<Article[]>(getInitialPublishedArticles);
  const [liveCategories, setLiveCategories] = useState<Category[]>(categories);
  const [searchInput, setSearchInput] = useState('');

  useEffect(() => {
    setLiveCategories(categories);
  }, [categories]);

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
          setLiveCategories(res.categories);
        }
      })
      .catch(() => {
        // Keep bundled eligible published articles on transient failure
      });
    return () => {
      active = false;
    };
  }, []);

  const orderedCategories = useMemo(
    () => [...liveCategories].sort((a, b) => a.display_order - b.display_order),
    [liveCategories]
  );

  const publishedBooks = useMemo(
    () =>
      [...books]
        .filter((b) => b.status === 'published' && b.slug.trim())
        .sort((a, b) => a.display_order - b.display_order),
    [books]
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, Category>();
    orderedCategories.forEach((cat) => map.set(cat.id, cat));
    return map;
  }, [orderedCategories]);

  const articlesByCategory = useMemo(() => {
    const grouped = new Map<string, Article[]>();
    for (const cat of orderedCategories) {
      grouped.set(cat.id, []);
    }
    for (const article of articles) {
      const list = grouped.get(article.category_id);
      if (list) {
        list.push(article);
      } else {
        grouped.set(article.category_id, [article]);
      }
    }
    return grouped;
  }, [articles, orderedCategories]);

  const searchIndex = useMemo<SearchEntry[]>(() => {
    const entries: SearchEntry[] = [];

    for (const page of MAIN_PAGES) {
      entries.push({
        id: `page-${page.path}`,
        type: 'Página',
        title: page.label,
        href: page.path,
        haystack: normalizeSearchText(`${page.label} ${page.description} ${page.path}`),
      });
    }

    for (const page of INSTITUTIONAL_PAGES) {
      entries.push({
        id: `inst-${page.path}`,
        type: 'Página',
        title: page.label,
        href: page.path,
        haystack: normalizeSearchText(`${page.label} ${page.path}`),
      });
    }

    for (const cat of orderedCategories) {
      const desc = CATEGORY_DIRECTORY_DESCRIPTIONS[cat.slug] || cat.description;
      entries.push({
        id: `cat-${cat.id}`,
        type: 'Categoria',
        title: cat.name,
        href: `/categorias/${encodeURIComponent(cat.slug)}`,
        haystack: normalizeSearchText(`${cat.name} ${desc} ${cat.slug}`),
      });
    }

    for (const book of publishedBooks) {
      const dirDesc = BOOK_DIRECTORY_DESCRIPTIONS[book.slug] || book.short_description;
      entries.push({
        id: `book-${book.id}`,
        type: 'Livro',
        title: book.title,
        href: `/livros/${encodeURIComponent(book.slug)}`,
        haystack: normalizeSearchText(
          [
            book.title,
            book.subtitle,
            book.category,
            dirDesc,
            book.short_description,
            book.commercial_description,
            ...(book.themes || []),
          ].join(' ')
        ),
      });
    }

    for (const article of articles) {
      const cat = categoryById.get(article.category_id);
      entries.push({
        id: `art-${article.id}`,
        type: 'Artigo',
        title: article.title,
        href: `/artigos/${encodeURIComponent(article.slug)}`,
        haystack: normalizeSearchText(
          [
            article.title,
            article.subtitle || '',
            cat?.name || '',
            cat?.slug || '',
            article.excerpt || '',
            ...(article.keywords || []),
            stripHtmlTags(article.content || ''),
          ].join(' ')
        ),
      });
    }

    return entries;
  }, [articles, categoryById, orderedCategories, publishedBooks]);

  const trimmedQuery = searchInput.trim();
  const normalizedQuery = normalizeSearchText(trimmedQuery);

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];
    const tokens = normalizedQuery.split(' ').filter(Boolean);
    return searchIndex.filter(
      (entry) =>
        entry.haystack.includes(normalizedQuery) ||
        tokens.every((token) => entry.haystack.includes(token))
    );
  }, [normalizedQuery, searchIndex]);

  const jsonLd = useMemo(() => {
    const base = settings.canonical_url.replace(/\/+$/, '');
    const pageUrl = `${base}/mapa-do-site`;
    const blocks: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Mapa do Site: Livros, Artigos e Categorias',
        description: SITEMAP_SEO_DESCRIPTION,
        url: pageUrl,
        inLanguage: 'pt-BR',
        author: {
          '@type': 'Person',
          name: 'Glaucia Freitas',
          url: `${base}/sobre-glaucia-freitas`,
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Páginas principais',
        url: pageUrl,
        numberOfItems: MAIN_PAGES.length,
        itemListElement: MAIN_PAGES.map((p, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: p.label,
          url: `${base}${p.path}`,
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Categorias',
        url: pageUrl,
        numberOfItems: orderedCategories.length,
        itemListElement: orderedCategories.map((c, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: c.name,
          url: `${base}/categorias/${encodeURIComponent(c.slug)}`,
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: 'Mapa do Site', item: pageUrl },
        ],
      },
    ];

    if (articles.length > 0) {
      blocks.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Artigos e reflexões',
        url: pageUrl,
        numberOfItems: articles.length,
        itemListElement: articles.map((a, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: a.title,
          url: `${base}/artigos/${encodeURIComponent(a.slug)}`,
        })),
      });
    }

    if (publishedBooks.length > 0) {
      blocks.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Livros de Glaucia Freitas',
        url: pageUrl,
        numberOfItems: publishedBooks.length,
        itemListElement: publishedBooks.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: b.title,
          url: `${base}/livros/${encodeURIComponent(b.slug)}`,
        })),
      });
    }

    return blocks;
  }, [articles, orderedCategories, publishedBooks, settings.canonical_url]);

  usePageSeo({
    title: SITEMAP_SEO_TITLE,
    description: SITEMAP_SEO_DESCRIPTION,
    keywords: SITEMAP_SEO_KEYWORDS,
    path: '/mapa-do-site',
    canonicalBase: settings.canonical_url,
    ogType: 'website',
    ogTitle: SITEMAP_SEO_TITLE,
    ogDescription: SITEMAP_SEO_DESCRIPTION,
    ogSiteName: 'Glaucia Freitas',
    ogLocale: 'pt_BR',
    author: 'Glaucia Freitas',
    jsonLd,
  });

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="bg-[#FFF9EF] min-h-[70vh]">
      {/* 1 & 2. Breadcrumb, H1 and Introduction */}
      <section className="py-16 lg:py-20 bg-[#F0E2F1] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <nav aria-label="Caminho de navegação" className="text-xs text-[#5E5C63] mb-6">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="hover:text-[#54205F] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
            >
              Início
            </a>
            <span className="mx-2 text-[#78A928]" aria-hidden="true">
              /
            </span>
            <span className="text-[#54205F] font-medium">Mapa do Site</span>
          </nav>

          <h1 className="font-serif text-[clamp(2rem,4vw,3.1rem)] font-medium leading-[1.15] text-[#54205F] max-w-[22ch]">
            Mapa do Site: Livros, Artigos e Categorias
          </h1>
          <p className="mt-5 font-sans text-base sm:text-lg leading-[1.78] text-[#303033] max-w-[68ch]">
            Explore o universo de Glaucia Freitas e encontre livros, artigos e conteúdos sobre
            bem-estar, saúde emocional, hábitos saudáveis e desenvolvimento pessoal. Navegue pelas
            categorias, descubra novas perspectivas e encontre os assuntos que mais despertam seu
            interesse.
          </p>
        </div>
      </section>

      {/* 3. Content Search */}
      <section className="py-12 sm:py-14 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <div className="max-w-[720px]">
            <h2 className="font-serif text-[clamp(1.45rem,2.4vw,1.9rem)] font-medium leading-[1.25] text-[#54205F]">
              O que você gostaria de encontrar?
            </h2>
            <p className="mt-2.5 font-sans text-base leading-[1.68] text-[#303033]">
              Pesquise por um assunto, livro ou artigo e encontre rapidamente o conteúdo que
              procura.
            </p>

            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="mt-6 relative"
            >
              <label htmlFor="sitemap-content-search" className="sr-only">
                Pesquisar conteúdos por assunto, livro ou palavra-chave
              </label>
              <Search
                className="w-5 h-5 text-[#5E5C63] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="sitemap-content-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Digite um assunto, livro ou palavra-chave..."
                autoComplete="off"
                className="w-full rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF] pl-12 pr-12 py-3.5 font-sans text-base text-[#303033] placeholder:text-[#76737C] focus:border-[#54205F] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#54205F]/20 transition-colors"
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
              <div className="mt-5" aria-live="polite">
                {searchResults.length > 0 ? (
                  <ul className="divide-y divide-[#E0CCE3] rounded-[4px] border border-[#E0CCE3] bg-[#FFFFFF]">
                    {searchResults.map((entry) => (
                      <li key={entry.id}>
                        <a
                          href={entry.href}
                          onClick={(e) => handleLink(e, entry.href)}
                          className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4 hover:bg-[#FFF9EF] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#54205F] transition-colors"
                        >
                          <div className="min-w-0">
                            <span className="block font-sans text-xs font-medium tracking-[0.04em] text-[#557A19]">
                              {entry.type}
                            </span>
                            <span className="mt-0.5 block font-serif text-lg font-medium leading-[1.35] text-[#54205F] group-hover:underline underline-offset-[3px] decoration-[#78A928]">
                              {entry.title}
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
                  <div className="rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF] px-5 py-5">
                    <p className="font-sans text-base leading-[1.68] text-[#303033]">
                      Não encontramos conteúdos para essa pesquisa. Experimente utilizar outras
                      palavras ou explore as categorias disponíveis.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Main Pages */}
      <section className="py-14 lg:py-16 bg-[#FFF9EF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <h2 className="font-serif text-[clamp(1.55rem,2.6vw,2.1rem)] font-medium leading-[1.25] text-[#54205F]">
            Explore o site
          </h2>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {MAIN_PAGES.map((page) => {
              const Icon = page.icon;
              return (
                <a
                  key={page.path}
                  href={page.path}
                  onClick={(e) => handleLink(e, page.path)}
                  className="group flex flex-col h-full rounded-[4px] border border-[#E0CCE3] bg-[#FFFFFF] p-6 hover:border-[#54205F]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#F0E2F1] text-[#54205F]">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-serif text-xl font-medium leading-[1.3] text-[#54205F] group-hover:underline underline-offset-[3px] decoration-[#78A928]">
                    {page.label}
                  </h3>
                  <p className="mt-2.5 font-sans text-sm leading-[1.68] text-[#303033] flex-1">
                    {page.description}
                  </p>
                  <span className="mt-5 inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F]">
                    <span>Acessar página</span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Categories */}
      <section className="py-14 lg:py-16 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <h2 className="font-serif text-[clamp(1.55rem,2.6vw,2.1rem)] font-medium leading-[1.25] text-[#54205F]">
            Explore os conteúdos por categoria
          </h2>
          <p className="mt-3 font-sans text-base leading-[1.72] text-[#303033] max-w-[66ch]">
            Os conteúdos estão organizados em categorias para facilitar a descoberta de assuntos
            relacionados aos seus interesses e às diferentes dimensões do bem-estar.
          </p>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
            {orderedCategories.map((cat) => {
              const Icon = getCategoryIcon(cat.slug);
              const count = (articlesByCategory.get(cat.id) || []).length;
              const countLabel =
                count === 0
                  ? 'Nenhum artigo publicado no momento'
                  : count === 1
                    ? '1 artigo publicado'
                    : `${count} artigos publicados`;
              const description = CATEGORY_DIRECTORY_DESCRIPTIONS[cat.slug] || cat.description;
              const href = `/categorias/${encodeURIComponent(cat.slug)}`;

              return (
                <a
                  key={cat.id}
                  href={href}
                  onClick={(e) => handleLink(e, href)}
                  className="group flex flex-col h-full rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF] p-6 sm:p-7 hover:border-[#54205F]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] bg-[#F0E2F1] text-[#54205F]">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="font-sans text-xs font-medium text-[#557A19]">
                      {countLabel}
                    </span>
                  </div>
                  <h3 className="mt-4 font-serif text-xl font-medium leading-[1.3] text-[#54205F] group-hover:underline underline-offset-[3px] decoration-[#78A928]">
                    {cat.name}
                  </h3>
                  <p className="mt-2.5 font-sans text-sm leading-[1.7] text-[#303033] flex-1">
                    {description}
                  </p>
                  <span className="mt-5 inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F]">
                    <span>Explorar categoria</span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Published Articles grouped by category */}
      <section className="py-14 lg:py-16 bg-[#FFF9EF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <h2 className="font-serif text-[clamp(1.55rem,2.6vw,2.1rem)] font-medium leading-[1.25] text-[#54205F]">
            Artigos e reflexões
          </h2>
          <p className="mt-3 font-sans text-base leading-[1.72] text-[#303033] max-w-[68ch]">
            Descubra artigos sobre saúde emocional, emagrecimento consciente, hábitos saudáveis,
            bem-estar e autoconhecimento. Cada publicação apresenta informações e reflexões para
            ampliar perspectivas e incentivar escolhas mais conscientes no dia a dia.
          </p>

          <div className="mt-10 space-y-10">
            {orderedCategories.map((cat) => {
              const groupArticles = articlesByCategory.get(cat.id) || [];
              const catHref = `/categorias/${encodeURIComponent(cat.slug)}`;

              return (
                <div key={cat.id}>
                  <h3 className="font-serif text-[clamp(1.25rem,2vw,1.6rem)] font-medium leading-[1.3] text-[#54205F] pb-2.5 border-b border-[#E0CCE3]">
                    <a
                      href={catHref}
                      onClick={(e) => handleLink(e, catHref)}
                      className="hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                    >
                      {cat.name}
                    </a>
                  </h3>

                  {groupArticles.length === 0 ? (
                    <p className="mt-4 font-sans text-sm text-[#5E5C63]">
                      Nenhum artigo publicado nesta categoria no momento.
                    </p>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-4">
                      {groupArticles.map((article) => {
                        const articleHref = `/artigos/${encodeURIComponent(article.slug)}`;
                        const publishedDate = article.published_at || article.created_at;
                        const readingMinutes = article.content
                          ? estimateReadingMinutes(article.content)
                          : null;

                        return (
                          <article
                            key={article.id}
                            className="flex flex-col sm:flex-row gap-5 rounded-[4px] border border-[#E0CCE3] bg-[#FFFFFF] p-5"
                          >
                            {article.featured_image_url && (
                              <a
                                href={articleHref}
                                onClick={(e) => handleLink(e, articleHref)}
                                className="block sm:w-44 md:w-52 shrink-0 overflow-hidden rounded-[4px] bg-[#F0E2F1] aspect-[16/10] sm:aspect-[4/3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                                aria-label={`Ler artigo: ${article.title}`}
                              >
                                <SafeImage
                                  src={article.featured_image_url}
                                  alt={article.featured_image_alt || article.title}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              </a>
                            )}

                            <div className="flex flex-col flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-xs text-[#5E5C63]">
                                {publishedDate && (
                                  <time dateTime={publishedDate}>
                                    {formatDatePtBr(publishedDate)}
                                  </time>
                                )}
                                {readingMinutes && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{readingMinutes} min de leitura</span>
                                  </>
                                )}
                              </div>

                              <h4 className="mt-2 font-serif text-xl font-medium leading-[1.3] text-[#54205F]">
                                <a
                                  href={articleHref}
                                  onClick={(e) => handleLink(e, articleHref)}
                                  className="hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                                >
                                  {article.title}
                                </a>
                              </h4>

                              {article.excerpt && (
                                <p className="mt-2.5 font-sans text-sm leading-[1.68] text-[#303033] max-w-[68ch]">
                                  {article.excerpt}
                                </p>
                              )}

                              <a
                                href={articleHref}
                                onClick={(e) => handleLink(e, articleHref)}
                                className="mt-4 inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors self-start"
                              >
                                <span>Continuar lendo</span>
                                <ArrowRight className="w-4 h-4" aria-hidden="true" />
                              </a>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-10">
            <a
              href="/artigos"
              onClick={(e) => handleLink(e, '/artigos')}
              className="inline-flex items-center gap-2 rounded-[4px] border border-[#78A928] bg-[#FFFFFF] px-6 py-3 font-sans text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
            >
              <span>Ver todos os artigos</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* 7. Books */}
      <section className="py-14 lg:py-16 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <h2 className="font-serif text-[clamp(1.55rem,2.6vw,2.1rem)] font-medium leading-[1.25] text-[#54205F]">
            Livros de Glaucia Freitas
          </h2>
          <p className="mt-3 font-sans text-base leading-[1.72] text-[#303033] max-w-[66ch]">
            Conheça livros que abordam diferentes dimensões do cuidado pessoal, reunindo reflexões
            e ferramentas sobre emagrecimento consciente, saúde emocional e bem-estar integrativo.
          </p>

          {publishedBooks.length === 0 ? (
            <p className="mt-6 font-sans text-base text-[#5E5C63]">
              Nenhum livro publicado no momento.
            </p>
          ) : (
            <div className="mt-9 grid grid-cols-1 md:grid-cols-3 gap-6">
              {publishedBooks.map((book) => {
                const bookHref = `/livros/${encodeURIComponent(book.slug)}`;
                const description =
                  BOOK_DIRECTORY_DESCRIPTIONS[book.slug] || book.short_description;

                return (
                  <article
                    key={book.id}
                    className="flex flex-col rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF] p-6"
                  >
                    <a
                      href={bookHref}
                      onClick={(e) => handleLink(e, bookHref)}
                      className="block w-full max-w-[190px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                      aria-label={`Conhecer o livro ${book.title}`}
                    >
                      <BookCover book={book} size="card" />
                    </a>

                    <h3 className="mt-5 font-serif text-xl font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href={bookHref}
                        onClick={(e) => handleLink(e, bookHref)}
                        className="hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                      >
                        {book.title}
                      </a>
                    </h3>

                    <p className="mt-2.5 font-sans text-sm leading-[1.68] text-[#303033] flex-1">
                      {description}
                    </p>

                    <a
                      href={bookHref}
                      onClick={(e) => handleLink(e, bookHref)}
                      className="mt-5 inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors self-start"
                    >
                      <span>Ver detalhes do livro</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </article>
                );
              })}
            </div>
          )}

          <div className="mt-10">
            <a
              href="/livros"
              onClick={(e) => handleLink(e, '/livros')}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#54205F] px-6 py-3 font-sans text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
            >
              <span>Conheça todos os livros</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* 8. Complementary Navigation */}
      <section className="py-12 lg:py-14 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-8 text-left">
          <h2 className="font-serif text-[clamp(1.35rem,2vw,1.65rem)] font-medium leading-[1.25] text-[#54205F]">
            Outras informações
          </h2>
          <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
            {INSTITUTIONAL_PAGES.map((page) => (
              <li key={page.path}>
                <a
                  href={page.path}
                  onClick={(e) => handleLink(e, page.path)}
                  className="font-sans text-sm font-medium text-[#54205F] underline underline-offset-[3px] decoration-[#78A928] hover:text-[#41174A] hover:decoration-[#54205F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                >
                  {page.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
