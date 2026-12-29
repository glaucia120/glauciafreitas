import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isEligiblePublishedArticle } from '../../shared/homeArticles.ts';
import type { Article, Book, Category, SiteSettings } from '../../shared/types.ts';
import { estimateReadingMinutes, formatDatePtBr } from '../../shared/types.ts';
import { BookCover } from '../components/BookCover.tsx';
import { BotanicalDivider } from '../components/BotanicalDivider.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { INITIAL_ARTICLES } from '../data/articles.ts';
import { api } from '../lib/api.ts';
import { usePageSeo } from '../lib/seo.ts';

interface CategoriesPageProps {
  settings: SiteSettings;
  categories: Category[];
  books: Book[];
  articles: Article[];
  onNavigate: (path: string) => void;
}

const CATEGORIES_SEO_TITLE = 'Categorias de Conteúdo | Bem-Estar e Desenvolvimento Pessoal';
const CATEGORIES_SEO_DESCRIPTION =
  'Explore categorias sobre emagrecimento saudável, ansiedade, saúde emocional, bem-estar, qualidade de vida e autoconhecimento. Encontre artigos e reflexões de Glaucia Freitas.';
const CATEGORIES_SEO_KEYWORDS =
  'categorias de desenvolvimento pessoal, artigos sobre bem-estar, emagrecimento e hábitos saudáveis, ansiedade e saúde emocional, qualidade de vida, autoconhecimento, desenvolvimento pessoal, hábitos saudáveis, bem-estar integrativo';

const CATEGORY_EDITORIAL_DESCRIPTIONS: Record<string, string> = {
  'emagrecimento-e-habitos-saudaveis':
    'Conteúdos sobre alimentação equilibrada, emagrecimento consciente e construção de hábitos sustentáveis para uma rotina mais saudável.',
  'ansiedade-e-saude-emocional':
    'Reflexões sobre ansiedade, emoções, sobrecarga mental e práticas de cuidado emocional no cotidiano.',
  'bem-estar-e-qualidade-de-vida':
    'Ideias sobre equilíbrio, propósito, presença, descanso e escolhas que contribuem para uma vida com mais qualidade.',
  'autoconhecimento-e-desenvolvimento-pessoal':
    'Conteúdos para compreender comportamentos, reconhecer valores pessoais e desenvolver escolhas mais conscientes.',
};

const KNOWN_IMAGE_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '/src/assets/images/category_healthy_habits_1798147553737.jpg': { width: 1200, height: 896 },
  '/src/assets/images/category_emotional_health_1798147554056.jpg': { width: 1200, height: 896 },
  '/src/assets/images/category_holistic_wellbeing_1798147554480.jpg': { width: 1200, height: 896 },
  '/src/assets/images/category_self_knowledge_1798147555421.jpg': { width: 1200, height: 896 },
  '/src/assets/images/article_autoconhecimento_escolhas_1798198376334.jpg': {
    width: 1200,
    height: 896,
  },
  '/src/assets/images/article_prato_equilibrado_1798317088189.jpg': { width: 1376, height: 768 },
  '/src/assets/images/article_pensamentos_negativos_1798460502136.jpg': {
    width: 1200,
    height: 896,
  },
  '/src/assets/images/article_higiene_sono_1798460909055.jpg': {
    width: 1200,
    height: 896,
  },
  '/src/assets/images/article_talentos_clean_1798461302006.jpg': {
    width: 1200,
    height: 896,
  },
  '/src/assets/images/medo_do_futuro_1798570344073.jpg': {
    width: 1376,
    height: 768,
  },
};

const MAX_ARTICLES_PER_GROUP = 6;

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

function formatArticleCountLabel(count: number): string {
  if (count === 0) return 'Nenhum artigo publicado no momento';
  if (count === 1) return '1 artigo publicado';
  return `${count} artigos publicados`;
}

export function CategoriesPage({
  settings,
  categories,
  books,
  onNavigate,
}: CategoriesPageProps) {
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
        const now = Date.now();
        const eligible = res.articles
          .filter((a) => isEligiblePublishedArticle(a, now))
          .sort((a, b) => {
            const ta = new Date(a.published_at || a.created_at).getTime();
            const tb = new Date(b.published_at || b.created_at).getTime();
            return tb - ta;
          });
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

  const jsonLd = useMemo(() => {
    const base = settings.canonical_url.replace(/\/+$/, '');
    const pageUrl = `${base}/categorias`;
    const blocks: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: CATEGORIES_SEO_TITLE,
        description: CATEGORIES_SEO_DESCRIPTION,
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
        name: 'Categorias de conteúdo',
        url: pageUrl,
        numberOfItems: orderedCategories.length,
        itemListElement: orderedCategories.map((cat, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: cat.name,
          description: CATEGORY_EDITORIAL_DESCRIPTIONS[cat.slug] || cat.description,
          url: `${base}/categorias/${encodeURIComponent(cat.slug)}`,
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: 'Categorias', item: pageUrl },
        ],
      },
    ];

    if (publishedBooks.length > 0) {
      blocks.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Livros de Glaucia Freitas',
        url: pageUrl,
        numberOfItems: publishedBooks.length,
        itemListElement: publishedBooks.map((book, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: book.title,
          url: `${base}/livros/${encodeURIComponent(book.slug)}`,
        })),
      });
    }

    return blocks;
  }, [orderedCategories, publishedBooks, settings.canonical_url]);

  usePageSeo({
    title: CATEGORIES_SEO_TITLE,
    description: CATEGORIES_SEO_DESCRIPTION,
    keywords: CATEGORIES_SEO_KEYWORDS,
    path: '/categorias',
    canonicalBase: settings.canonical_url,
    ogType: 'website',
    ogTitle: CATEGORIES_SEO_TITLE,
    ogDescription: CATEGORIES_SEO_DESCRIPTION,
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
    <div className="bg-[#FFF9EF] min-h-[70vh] text-left">
      {/* 2. Apresentação Editorial */}
      <section className="py-16 lg:py-24 bg-[#F0E2F1] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <nav aria-label="Caminho de navegação" className="text-xs text-[#5E5C63] mb-6">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="hover:text-[#54205F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
            >
              Início
            </a>
            <span className="mx-2 text-[#78A928]" aria-hidden="true">
              /
            </span>
            <span className="text-[#54205F] font-medium">Categorias</span>
          </nav>

          <div className="max-w-[68ch]">
            <h1 className="font-serif text-[clamp(2.05rem,4vw,3.15rem)] font-medium leading-[1.15] text-[#54205F]">
              Explore os temas e encontre conteúdos para sua jornada
            </h1>
            <div className="mt-5 space-y-4 font-sans text-base sm:text-lg leading-[1.78] text-[#303033]">
              <p>
                Cada pessoa vive momentos diferentes e encontra suas próprias perguntas ao longo da
                vida. Por isso, os conteúdos de Glaucia Freitas estão organizados em categorias que
                abordam diferentes aspectos do desenvolvimento pessoal, do bem-estar e da qualidade
                de vida.
              </p>
              <p>
                Aqui você pode explorar reflexões sobre hábitos saudáveis, saúde emocional,
                autoconhecimento e equilíbrio, encontrando artigos que ajudam a ampliar perspectivas
                e compreender melhor questões presentes no cotidiano.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Explore as quatro categorias */}
      <section className="py-16 lg:py-24 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="max-w-2xl mb-12">
            <h2 className="font-serif text-[clamp(1.75rem,3vw,2.45rem)] font-medium leading-[1.2] text-[#54205F]">
              Explore os temas e descubra novas perspectivas
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
            {orderedCategories.map((cat, index) => {
              const catArticles = articlesByCategory.get(cat.id) || [];
              const total = catArticles.length;
              const catHref = `/categorias/${encodeURIComponent(cat.slug)}`;
              const description = CATEGORY_EDITORIAL_DESCRIPTIONS[cat.slug] || cat.description;
              const dims = KNOWN_IMAGE_DIMENSIONS[cat.image_url];

              return (
                <article
                  key={cat.id}
                  className="group overflow-hidden rounded-[6px] bg-[#FFF9EF] border border-[#E0CCE3] flex flex-col hover:border-[#78A928] motion-safe:transition-colors motion-safe:duration-200"
                >
                  <a
                    href={catHref}
                    onClick={(e) => handleLink(e, catHref)}
                    className="block aspect-[16/10] overflow-hidden bg-[#F0E2F1] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#54205F]"
                    aria-label={`Explorar categoria ${cat.name}`}
                  >
                    <SafeImage
                      src={cat.image_url}
                      alt={cat.name}
                      fallbackLabel={cat.name}
                      loading={index < 2 ? 'eager' : 'lazy'}
                      decoding="async"
                      width={dims?.width}
                      height={dims?.height}
                      className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.03]"
                    />
                  </a>

                  <div className="p-6 sm:p-7 flex flex-col flex-1">
                    <p className="font-sans text-xs text-[#557A19] font-medium tabular-nums">
                      {formatArticleCountLabel(total)}
                    </p>
                    <h3 className="mt-2 font-serif text-2xl font-medium leading-[1.25] text-[#54205F]">
                      <a
                        href={catHref}
                        onClick={(e) => handleLink(e, catHref)}
                        className="hover:text-[#41174A] hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                      >
                        {cat.name}
                      </a>
                    </h3>
                    <p className="mt-3 font-sans text-sm sm:text-[15px] leading-[1.75] text-[#303033] flex-1">
                      {description}
                    </p>
                    <div className="mt-6 pt-4 border-t border-[#E0CCE3]">
                      <a
                        href={catHref}
                        onClick={(e) => handleLink(e, catHref)}
                        className="inline-flex items-center gap-2 py-1 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                      >
                        <span>Explorar categoria</span>
                        <ArrowRight
                          className="w-4 h-4 text-[#78A928] motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Descubra os artigos por categoria */}
      <section className="py-16 lg:py-24 bg-[#FFF9EF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="max-w-2xl mb-14">
            <h2 className="font-serif text-[clamp(1.75rem,3vw,2.45rem)] font-medium leading-[1.2] text-[#54205F]">
              Descubra os artigos por categoria
            </h2>
          </div>

          <div className="space-y-16">
            {orderedCategories.map((cat) => {
              const allCatArticles = articlesByCategory.get(cat.id) || [];
              const visibleArticles = allCatArticles.slice(0, MAX_ARTICLES_PER_GROUP);
              const hasMore = allCatArticles.length > MAX_ARTICLES_PER_GROUP;
              const catHref = `/categorias/${encodeURIComponent(cat.slug)}`;
              const description = CATEGORY_EDITORIAL_DESCRIPTIONS[cat.slug] || cat.description;

              return (
                <div
                  key={cat.id}
                  className="pt-10 first:pt-0 border-t border-[#E0CCE3] first:border-t-0"
                >
                  <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
                    <div className="max-w-2xl">
                      <h3 className="font-serif text-[clamp(1.35rem,2.2vw,1.8rem)] font-medium leading-[1.25] text-[#54205F]">
                        <a
                          href={catHref}
                          onClick={(e) => handleLink(e, catHref)}
                          className="hover:text-[#41174A] hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                        >
                          {cat.name}
                        </a>
                      </h3>
                      <p className="mt-2 font-sans text-sm sm:text-[15px] leading-[1.7] text-[#5E5C63]">
                        {description}
                      </p>
                    </div>
                    {allCatArticles.length > 0 && (
                      <a
                        href={catHref}
                        onClick={(e) => handleLink(e, catHref)}
                        className="inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] whitespace-nowrap shrink-0 transition-colors"
                      >
                        <span>{hasMore ? 'Ver todos nesta categoria' : 'Explorar categoria'}</span>
                        <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  {allCatArticles.length === 0 ? (
                    <div className="rounded-[6px] border border-[#E0CCE3] bg-[#FFFFFF] px-6 py-5 max-w-xl">
                      <p className="font-sans text-sm leading-[1.68] text-[#5E5C63]">
                        Nenhum artigo publicado nesta categoria no momento.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7">
                      {visibleArticles.map((article) => {
                        const articleHref = `/artigos/${encodeURIComponent(article.slug)}`;
                        const publishedDate = article.published_at || article.created_at;
                        const readingMinutes = article.content
                          ? estimateReadingMinutes(article.content)
                          : null;
                        const artDims = KNOWN_IMAGE_DIMENSIONS[article.featured_image_url];

                        return (
                          <article
                            key={article.id}
                            className="group flex flex-col overflow-hidden rounded-[6px] bg-[#FFFFFF] border border-[#E0CCE3] hover:border-[#78A928] motion-safe:transition-colors motion-safe:duration-200"
                          >
                            {article.featured_image_url && (
                              <a
                                href={articleHref}
                                onClick={(e) => handleLink(e, articleHref)}
                                className="block aspect-[4/3] overflow-hidden bg-[#F0E2F1] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#54205F]"
                                aria-label={`Ler artigo: ${article.title}`}
                              >
                                <SafeImage
                                  src={article.featured_image_url}
                                  alt={article.featured_image_alt || article.title}
                                  fallbackLabel={article.title}
                                  loading="lazy"
                                  decoding="async"
                                  width={artDims?.width}
                                  height={artDims?.height}
                                  className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.03]"
                                />
                              </a>
                            )}

                            <div className="p-5 flex flex-col flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-xs text-[#5E5C63]">
                                {publishedDate && (
                                  <time dateTime={publishedDate}>
                                    {formatDatePtBr(publishedDate)}
                                  </time>
                                )}
                                {publishedDate && readingMinutes && (
                                  <span aria-hidden="true">·</span>
                                )}
                                {readingMinutes && <span>{readingMinutes} min de leitura</span>}
                              </div>

                              <h4 className="mt-2.5 font-serif text-lg sm:text-[19px] font-medium leading-[1.32] text-[#54205F]">
                                <a
                                  href={articleHref}
                                  onClick={(e) => handleLink(e, articleHref)}
                                  className="hover:text-[#41174A] hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                                >
                                  {article.title}
                                </a>
                              </h4>

                              {article.excerpt && (
                                <p className="mt-2 font-sans text-sm leading-[1.68] text-[#303033] flex-1">
                                  {article.excerpt}
                                </p>
                              )}

                              <div className="mt-5 pt-3.5 border-t border-[#E0CCE3]">
                                <a
                                  href={articleHref}
                                  onClick={(e) => handleLink(e, articleHref)}
                                  className="inline-flex items-center gap-1.5 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                                >
                                  <span>Ler artigo</span>
                                  <ArrowRight
                                    className="w-4 h-4 text-[#78A928] motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                                    aria-hidden="true"
                                  />
                                </a>
                              </div>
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
        </div>
      </section>

      {/* 5. Seção Editorial — Uma visão integrada do bem-estar */}
      <section className="py-16 lg:py-24 bg-[#F0E2F1] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[820px] px-5 sm:px-8">
          <div className="rounded-[6px] bg-[#FFFFFF] border border-[#E0CCE3] border-l-4 border-l-[#78A928] p-7 sm:p-10 lg:p-12">
            <h2 className="font-serif text-[clamp(1.65rem,2.8vw,2.25rem)] font-medium leading-[1.22] text-[#54205F]">
              Diferentes caminhos para uma vida mais consciente
            </h2>
            <BotanicalDivider className="my-6" />
            <div className="space-y-4 font-sans text-base sm:text-[17px] leading-[1.82] text-[#303033]">
              <p>
                O bem-estar envolve diferentes dimensões da experiência humana. Os hábitos que
                construímos, a maneira como lidamos com nossas emoções, as escolhas que fazemos e a
                compreensão que desenvolvemos sobre nós mesmos estão relacionados.
              </p>
              <p>
                Por isso, explorar diferentes temas pode ampliar nossa percepção sobre a própria
                vida. Um conteúdo sobre hábitos saudáveis pode despertar novas reflexões sobre
                autocuidado. Uma leitura sobre saúde emocional pode ajudar a compreender
                comportamentos e reconhecer necessidades pessoais. Da mesma forma, o autoconhecimento
                pode contribuir para escolhas mais conscientes e uma relação mais equilibrada com o
                cotidiano.
              </p>
              <p>
                As quatro categorias se complementam e oferecem diferentes perspectivas para quem
                deseja aprender, refletir e desenvolver mudanças possíveis dentro da própria
                realidade.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Continue sua leitura com os livros */}
      <section className="py-16 lg:py-24 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <h2 className="font-serif text-[clamp(1.75rem,3vw,2.4rem)] font-medium leading-[1.2] text-[#54205F]">
                Aprofunde seus conhecimentos com os livros de Glaucia Freitas
              </h2>
              <p className="mt-4 font-sans text-base leading-[1.75] text-[#303033]">
                Além dos artigos, os livros de Glaucia Freitas exploram temas relacionados ao
                emagrecimento consciente, à saúde emocional e ao bem-estar integrativo. Cada obra
                oferece uma perspectiva própria sobre questões importantes da vida cotidiana e
                amplia as reflexões sobre hábitos, emoções e desenvolvimento pessoal.
              </p>
            </div>
            <a
              href="/livros"
              onClick={(e) => handleLink(e, '/livros')}
              className="inline-flex items-center gap-2 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Conheça todos os livros</span>
              <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
            </a>
          </div>

          {publishedBooks.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10">
              {publishedBooks.map((book) => {
                const bookHref = `/livros/${encodeURIComponent(book.slug)}`;
                return (
                  <article
                    key={book.id}
                    className="group flex flex-col rounded-[6px] border border-[#E0CCE3] bg-[#FFF9EF] p-6 sm:p-7 hover:border-[#78A928] motion-safe:transition-colors motion-safe:duration-200"
                  >
                    <a
                      href={bookHref}
                      onClick={(e) => handleLink(e, bookHref)}
                      className="block max-w-[220px] w-full mx-auto md:mx-0 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F]"
                      aria-label={`Conhecer o livro ${book.title}`}
                    >
                      <BookCover book={book} size="card" />
                    </a>

                    <h3 className="mt-6 font-serif text-xl font-medium leading-[1.3] text-[#54205F] flex-1">
                      <a
                        href={bookHref}
                        onClick={(e) => handleLink(e, bookHref)}
                        className="hover:text-[#41174A] hover:underline underline-offset-[3px] decoration-[#78A928] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                      >
                        {book.title}
                      </a>
                    </h3>

                    <div className="mt-5 pt-4 border-t border-[#E0CCE3]">
                      <a
                        href={bookHref}
                        onClick={(e) => handleLink(e, bookHref)}
                        className="inline-flex items-center gap-2 font-sans text-sm font-medium text-[#54205F] hover:text-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
                      >
                        <span>Ver página do livro</span>
                        <ArrowRight
                          className="w-4 h-4 text-[#78A928] motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="mt-10 md:hidden">
            <a
              href="/livros"
              onClick={(e) => handleLink(e, '/livros')}
              className="inline-flex items-center justify-center gap-2 rounded-[4px] bg-[#54205F] px-6 py-3 font-sans text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54205F] transition-colors"
            >
              <span>Conheça todos os livros</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* 7. Encerramento e navegação */}
      <section className="py-14 lg:py-16 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[780px] px-5 sm:px-8 text-left">
          <p className="font-sans text-base sm:text-[17px] leading-[1.78] text-[#303033]">
            Continue explorando os artigos e descubra novas perspectivas sobre os temas que fazem
            parte da sua vida.
          </p>
          <div className="mt-6">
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
    </div>
  );
}
