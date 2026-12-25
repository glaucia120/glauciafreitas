import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_EDITORIAL_CONTENT } from '../../shared/categoryEditorial.ts';
import type { Article, Book, Category, SiteSettings } from '../../shared/types.ts';
import { estimateReadingMinutes, formatDatePtBr } from '../../shared/types.ts';
import { BookCover } from '../components/BookCover.tsx';
import { BotanicalDivider } from '../components/BotanicalDivider.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { api } from '../lib/api.ts';
import { usePageSeo } from '../lib/seo.ts';

interface CategoryDetailPageProps {
  slug: string;
  settings: SiteSettings;
  categories: Category[];
  books: Book[];
  onNavigate: (path: string) => void;
}

export function CategoryDetailPage({
  slug,
  settings,
  categories,
  books,
  onNavigate,
}: CategoryDetailPageProps) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>(categories);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setAllCategories(categories);
  }, [categories]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getArticles({ categoria: slug })
      .then((res) => {
        if (!active) return;
        setArticles(res.articles);
        setAllCategories(res.categories);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const category = useMemo(
    () => allCategories.find((c) => c.slug === slug) || null,
    [allCategories, slug]
  );

  const editorial = useMemo(
    () => (category ? CATEGORY_EDITORIAL_CONTENT[category.slug] || null : null),
    [category]
  );

  const otherCategories = useMemo(
    () => allCategories.filter((c) => c.slug !== slug),
    [allCategories, slug]
  );

  const orderedBooks = useMemo(() => {
    if (!editorial?.book_order_slugs || editorial.book_order_slugs.length === 0) {
      return books.slice(0, 3);
    }
    const order = editorial.book_order_slugs;
    return [...books]
      .sort((a, b) => {
        const ia = order.indexOf(a.slug);
        const ib = order.indexOf(b.slug);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      })
      .slice(0, 3);
  }, [books, editorial]);

  const displayImageUrl = editorial?.exclusive_image_url || category?.image_url || '';
  const displayImageAlt = editorial?.exclusive_image_alt || category?.name || '';

  const jsonLd = useMemo(() => {
    if (!category) return undefined;
    const base = settings.canonical_url.replace(/\/+$/, '');
    const seoDesc = editorial?.seo_description || category.description;
    const absImage = displayImageUrl.startsWith('http')
      ? displayImageUrl
      : displayImageUrl
        ? `${base}${displayImageUrl.startsWith('/') ? '' : '/'}${displayImageUrl}`
        : undefined;
    const blocks: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: category.name,
        description: seoDesc,
        url: `${base}/categorias/${category.slug}`,
        image: absImage,
        inLanguage: 'pt-BR',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: 'Categorias', item: `${base}/categorias` },
          {
            '@type': 'ListItem',
            position: 3,
            name: category.name,
            item: `${base}/categorias/${category.slug}`,
          },
        ],
      },
    ];
    if (editorial && articles.length > 0) {
      blocks.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Artigos em ${category.name}`,
        itemListElement: articles.map((art, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: art.title,
          description: art.excerpt,
          url: `${base}/artigos/${art.slug}`,
        })),
      });
    }
    return blocks;
  }, [category, editorial, articles, displayImageUrl, settings.canonical_url]);

  usePageSeo({
    title: editorial?.seo_title
      ? editorial.seo_title
      : category
        ? `${category.name} | Categorias | Glaucia Freitas`
        : 'Categoria | Glaucia Freitas',
    description:
      editorial?.seo_description || category?.description || settings.seo_default_description,
    path: `/categorias/${slug}`,
    canonicalBase: settings.canonical_url,
    ogType: 'website',
    ogTitle: editorial?.seo_title
      ? editorial.seo_title
      : category
        ? `${category.name} | Categorias | Glaucia Freitas`
        : undefined,
    ogDescription: editorial?.seo_description || category?.description,
    ogSiteName: 'Glaucia Freitas',
    ogLocale: 'pt_BR',
    keywords: editorial ? editorial.keywords.join(', ') : undefined,
    ogImage: displayImageUrl || undefined,
    noindex: !loading && !category,
    jsonLd,
  });

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  // Delegate internal links inside editorial HTML to SPA navigation cleanly
  const handleProseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement | null)?.closest('a');
    if (!target) return;
    const href = target.getAttribute('href');
    if (!href || !href.startsWith('/')) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(href);
  };

  if (!loading && !category) {
    return (
      <div className="mx-auto max-w-[700px] px-5 sm:px-8 py-24 text-left">
        <h1 className="font-serif text-3xl font-medium text-[#54205F]">
          Categoria não encontrada
        </h1>
        <p className="mt-4 text-base text-[#303033]">
          A categoria solicitada não está disponível.
        </p>
        <a
          href="/categorias"
          onClick={(e) => handleLink(e, '/categorias')}
          className="mt-8 inline-flex items-center gap-2 rounded-[4px] bg-[#54205F] px-6 py-3 text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] transition-colors"
        >
          Ver todas as categorias
        </a>
      </div>
    );
  }

  return (
    <div className="bg-[#FFF9EF] min-h-[70vh] text-left">
      <section className="bg-[#FFFFFF] border-b border-[#E0CCE3] py-14 lg:py-20">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <nav aria-label="Caminho de navegação" className="text-xs text-[#5E5C63] mb-8 text-left">
            <a href="/" onClick={(e) => handleLink(e, '/')} className="hover:text-[#54205F]">
              Início
            </a>
            <span className="mx-2 text-[#78A928]" aria-hidden="true">
              /
            </span>
            <a
              href="/categorias"
              onClick={(e) => handleLink(e, '/categorias')}
              className="hover:text-[#54205F]"
            >
              Categorias
            </a>
            <span className="mx-2 text-[#78A928]" aria-hidden="true">
              /
            </span>
            <span className="text-[#54205F] font-medium">{category?.name || '...'}</span>
          </nav>

          {category && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              <div className="lg:col-span-7 text-left">
                <p className="text-xs text-[#557A19] font-medium tracking-[0.03em]">
                  Categoria
                </p>
                <h1 className="mt-2 font-serif text-[clamp(2rem,3.8vw,3.1rem)] font-medium leading-[1.15] text-[#54205F]">
                  {category.name}
                </h1>
                <p className="mt-5 font-sans text-base sm:text-lg leading-[1.78] text-[#303033] max-w-[58ch]">
                  {editorial?.subtitle || category.description}
                </p>
                <div className="mt-7">
                  <a
                    href="/categorias"
                    onClick={(e) => handleLink(e, '/categorias')}
                    className="inline-flex items-center gap-2 text-sm text-[#303033] hover:text-[#54205F] transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
                    Todas as categorias
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="aspect-[4/3] overflow-hidden rounded-[6px] bg-[#F0E2F1] border border-[#E0CCE3]">
                  <SafeImage
                    src={displayImageUrl}
                    alt={displayImageAlt}
                    fallbackLabel={category.name}
                    loading="eager"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Editorial body for optimized category pages (before article listing) */}
      {editorial && (
        <section className="py-14 lg:py-20 bg-[#FFF9EF] border-b border-[#E0CCE3]">
          <div className="mx-auto max-w-[780px] px-5 sm:px-8 text-left">
            <div
              className="editorial-prose text-left"
              onClick={handleProseClick}
              dangerouslySetInnerHTML={{ __html: editorial.content_html }}
            />
          </div>
        </section>
      )}

      <section className="py-16 lg:py-20 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <h2 className="font-serif text-2xl sm:text-[28px] font-medium text-[#54205F] mb-10 text-left">
            Artigos nesta categoria
          </h2>

          {loading ? (
            <p className="text-sm text-[#5E5C63] py-10 text-left">Carregando artigos...</p>
          ) : articles.length === 0 ? (
            <div className="bg-[#FFFFFF] border border-[#E0CCE3] rounded-[6px] p-10 text-left max-w-xl">
              <p className="font-serif text-xl text-[#54205F]">
                Novos artigos estão a caminho.
              </p>
              <p className="mt-2 text-sm text-[#303033]">
                Ainda não há publicações nesta categoria. Enquanto isso, explore os livros ou
                outros temas do blog.
              </p>
              <div className="mt-6 flex flex-wrap justify-start gap-3">
                <a
                  href="/artigos"
                  onClick={(e) => handleLink(e, '/artigos')}
                  className="rounded-[4px] bg-[#54205F] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A]"
                >
                  Ver todos os artigos
                </a>
                <a
                  href="/livros"
                  onClick={(e) => handleLink(e, '/livros')}
                  className="rounded-[4px] border border-[#78A928] px-5 py-2.5 text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF]"
                >
                  Conheça os livros
                </a>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
              {articles.map((article) => (
                <article key={article.id} className="group flex flex-col text-left">
                  <a
                    href={`/artigos/${article.slug}`}
                    onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                    className="block aspect-[4/3] overflow-hidden rounded-[6px] bg-[#F0E2F1] border border-[#E0CCE3]/60"
                  >
                    <SafeImage
                      src={article.featured_image_url}
                      alt={article.featured_image_alt || article.title}
                      fallbackLabel={article.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </a>
                  <div className="mt-5 flex flex-col flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5E5C63]">
                      {article.published_at && (
                        <>
                          <time dateTime={article.published_at}>
                            {formatDatePtBr(article.published_at)}
                          </time>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{estimateReadingMinutes(article.content)} min</span>
                    </div>
                    <h3 className="mt-2 font-serif text-xl font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href={`/artigos/${article.slug}`}
                        onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                        className="hover:text-[#41174A] transition-colors"
                      >
                        {article.title}
                      </a>
                    </h3>
                    <p className="mt-2.5 text-sm leading-[1.7] text-[#303033] flex-1">
                      {article.excerpt}
                    </p>
                    <div className="mt-5 pt-4 border-t border-[#E0CCE3]">
                      <a
                        href={`/artigos/${article.slug}`}
                        onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                        className="inline-flex items-center gap-2 text-sm font-medium text-[#54205F] hover:text-[#41174A]"
                      >
                        Continuar lendo
                        <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* For non-editorial categories, keep original order: Other categories inside this section */}
          {!editorial && otherCategories.length > 0 && (
            <div className="mt-20 pt-14 border-t border-[#E0CCE3]">
              <h2 className="font-serif text-2xl font-medium text-[#54205F] mb-8 text-left">
                Outras categorias
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {otherCategories.map((c) => (
                  <a
                    key={c.id}
                    href={`/categorias/${c.slug}`}
                    onClick={(e) => handleLink(e, `/categorias/${c.slug}`)}
                    className="group bg-[#FFFFFF] border border-[#E0CCE3] rounded-[6px] p-5 hover:border-[#78A928] transition-colors text-left"
                  >
                    <h3 className="font-serif text-lg font-medium text-[#54205F] group-hover:text-[#41174A]">
                      {c.name}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#5E5C63]">
                      {c.description}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Books CTA */}
      {books.length > 0 && (
        <section className="py-16 bg-[#F0E2F1] border-t border-[#E0CCE3]">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8 text-left">
            <BotanicalDivider className="mb-10" />
            <h2 className="font-serif text-2xl font-medium text-[#54205F] text-left mb-10">
              {editorial?.books_heading || 'Livros de Glaucia Freitas'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-4xl">
              {orderedBooks.map((b) => (
                <a
                  key={b.id}
                  href={`/livros/${b.slug}`}
                  onClick={(e) => handleLink(e, `/livros/${b.slug}`)}
                  className="group flex flex-col items-start text-left"
                >
                  <div className="w-36 transition-transform duration-300 group-hover:-translate-y-1">
                    <BookCover book={b} size="small" />
                  </div>
                  <h3 className="mt-4 font-serif text-base font-medium text-[#54205F] group-hover:text-[#41174A]">
                    {b.title}
                  </h3>
                </a>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* For editorial category pages, place "Outras categorias" after the Books section (per Section 6 order) */}
      {editorial && otherCategories.length > 0 && (
        <section className="py-16 bg-[#FFFFFF] border-t border-[#E0CCE3]">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8 text-left">
            <h2 className="font-serif text-2xl font-medium text-[#54205F] mb-8 text-left">
              Outras categorias
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {otherCategories.map((c) => (
                <a
                  key={c.id}
                  href={`/categorias/${c.slug}`}
                  onClick={(e) => handleLink(e, `/categorias/${c.slug}`)}
                  className="group bg-[#FFF9EF] border border-[#E0CCE3] rounded-[6px] p-5 hover:border-[#78A928] transition-colors text-left"
                >
                  <h3 className="font-serif text-lg font-medium text-[#54205F] group-hover:text-[#41174A]">
                    {c.name}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#5E5C63]">
                    {c.description}
                  </p>
                </a>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
