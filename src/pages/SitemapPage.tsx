import { useEffect, useMemo, useState } from 'react';
import { isEligiblePublishedArticle } from '../../shared/homeArticles.ts';
import type { Article, Book, Category, SiteSettings } from '../../shared/types.ts';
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
  'Encontre todas as páginas, livros, artigos e categorias de Glaucia Freitas em um só lugar. Explore os conteúdos sobre bem-estar, saúde emocional e desenvolvimento pessoal.';
const SITEMAP_SEO_KEYWORDS =
  'mapa do site Glaucia Freitas, mapa do site, artigos de Glaucia Freitas, livros de Glaucia Freitas, categorias de artigos, conteúdos sobre bem-estar, artigos sobre desenvolvimento pessoal';

const MAIN_PAGES = [
  { label: 'Início', path: '/' },
  { label: 'Sobre Glaucia Freitas', path: '/sobre-glaucia-freitas' },
  { label: 'Livros', path: '/livros' },
  { label: 'Artigos e reflexões', path: '/artigos' },
] as const;

const LINK_CLASS =
  'font-sans text-base leading-[1.6] text-[#54205F] underline underline-offset-[3px] decoration-[#78A928] hover:text-[#41174A] hover:decoration-[#54205F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors';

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

export function SitemapPage({ settings, categories, books, onNavigate }: SitemapPageProps) {
  const [articles, setArticles] = useState<Article[]>(getInitialPublishedArticles);
  const [liveCategories, setLiveCategories] = useState<Category[]>(categories);

  useEffect(() => {
    setLiveCategories(categories);
  }, [categories]);

  useEffect(() => {
    let active = true;
    api
      .getArticles()
      .then((res) => {
        if (!active) return;
        setArticles(res.articles);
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

  const jsonLd = useMemo(() => {
    const base = settings.canonical_url.replace(/\/+$/, '');
    const pageUrl = `${base}/mapa-do-site`;
    const allItems: Array<{ name: string; url: string }> = [
      ...MAIN_PAGES.map((p) => ({ name: p.label, url: `${base}${p.path}` })),
      ...orderedCategories.map((c) => ({
        name: c.name,
        url: `${base}/categorias/${encodeURIComponent(c.slug)}`,
      })),
      ...articles.map((a) => ({
        name: a.title,
        url: `${base}/artigos/${encodeURIComponent(a.slug)}`,
      })),
      ...publishedBooks.map((b) => ({
        name: b.title,
        url: `${base}/livros/${encodeURIComponent(b.slug)}`,
      })),
    ];

    return [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Mapa do Site',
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
        name: 'Mapa do Site — Glaucia Freitas',
        url: pageUrl,
        numberOfItems: allItems.length,
        itemListElement: allItems.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.name,
          url: item.url,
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
      <section className="py-16 lg:py-20 bg-[#F0E2F1] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[960px] px-5 sm:px-8 text-left">
          <nav aria-label="Caminho de navegação" className="text-xs text-[#5E5C63] mb-6">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="hover:text-[#54205F] transition-colors"
            >
              Início
            </a>
            <span className="mx-2 text-[#78A928]" aria-hidden="true">
              /
            </span>
            <span className="text-[#54205F] font-medium">Mapa do Site</span>
          </nav>

          <h1 className="font-serif text-[clamp(2.1rem,4vw,3.1rem)] font-medium leading-[1.15] text-[#54205F]">
            Mapa do Site
          </h1>
          <p className="mt-4 font-sans text-base sm:text-lg leading-[1.78] text-[#303033] max-w-[65ch]">
            Encontre facilmente os livros, artigos e conteúdos publicados por Glaucia Freitas.
            Este mapa reúne as principais páginas do site e organiza os conteúdos por categorias,
            facilitando a navegação e a descoberta de novos assuntos.
          </p>
        </div>
      </section>

      <section className="py-16 lg:py-20 bg-[#FFFFFF]">
        <div className="mx-auto max-w-[960px] px-5 sm:px-8 space-y-12 text-left">
          <div>
            <h2 className="font-serif text-[clamp(1.45rem,2.4vw,1.9rem)] font-medium leading-[1.25] text-[#54205F] pb-3 border-b border-[#E0CCE3]">
              Páginas principais
            </h2>
            <ul className="mt-5 space-y-3">
              {MAIN_PAGES.map((page) => (
                <li key={page.path}>
                  <a
                    href={page.path}
                    onClick={(e) => handleLink(e, page.path)}
                    className={LINK_CLASS}
                  >
                    {page.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-serif text-[clamp(1.45rem,2.4vw,1.9rem)] font-medium leading-[1.25] text-[#54205F] pb-3 border-b border-[#E0CCE3]">
              Categorias
            </h2>
            <ul className="mt-5 space-y-3">
              {orderedCategories.map((cat) => (
                <li key={cat.id}>
                  <a
                    href={`/categorias/${encodeURIComponent(cat.slug)}`}
                    onClick={(e) => handleLink(e, `/categorias/${encodeURIComponent(cat.slug)}`)}
                    className={LINK_CLASS}
                  >
                    {cat.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-serif text-[clamp(1.45rem,2.4vw,1.9rem)] font-medium leading-[1.25] text-[#54205F] pb-3 border-b border-[#E0CCE3]">
              Artigos publicados
            </h2>
            {articles.length === 0 ? (
              <p className="mt-5 font-sans text-base text-[#5E5C63]">
                Nenhum artigo publicado no momento.
              </p>
            ) : (
              <ul className="mt-5 space-y-3">
                {articles.map((article) => (
                  <li key={article.id}>
                    <a
                      href={`/artigos/${encodeURIComponent(article.slug)}`}
                      onClick={(e) =>
                        handleLink(e, `/artigos/${encodeURIComponent(article.slug)}`)
                      }
                      className={LINK_CLASS}
                    >
                      {article.title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2 className="font-serif text-[clamp(1.45rem,2.4vw,1.9rem)] font-medium leading-[1.25] text-[#54205F] pb-3 border-b border-[#E0CCE3]">
              Livros de Glaucia Freitas
            </h2>
            {publishedBooks.length === 0 ? (
              <p className="mt-5 font-sans text-base text-[#5E5C63]">
                Nenhum livro publicado no momento.
              </p>
            ) : (
              <ul className="mt-5 space-y-3">
                {publishedBooks.map((book) => (
                  <li key={book.id}>
                    <a
                      href={`/livros/${encodeURIComponent(book.slug)}`}
                      onClick={(e) => handleLink(e, `/livros/${encodeURIComponent(book.slug)}`)}
                      className={LINK_CLASS}
                    >
                      {book.title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
