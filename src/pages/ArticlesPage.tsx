import { ArrowRight, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Article, Category, SiteSettings } from '../../shared/types.ts';
import { estimateReadingMinutes, formatDatePtBr } from '../../shared/types.ts';
import { SafeImage } from '../components/SafeImage.tsx';
import { api } from '../lib/api.ts';
import { usePageSeo } from '../lib/seo.ts';

interface ArticlesPageProps {
  settings: SiteSettings;
  initialCategorySlug: string;
  onNavigate: (path: string) => void;
}

const ARTICLES_SEO_TITLE = 'Artigos sobre Bem-Estar, Saúde Emocional e Autoconhecimento';
const ARTICLES_SEO_DESCRIPTION =
  'Leia artigos sobre hábitos saudáveis, emagrecimento consciente, ansiedade, saúde emocional, bem-estar e autoconhecimento. Encontre reflexões e orientações para o dia a dia.';
const ARTICLES_SEO_KEYWORDS =
  'artigos sobre bem-estar, artigos sobre desenvolvimento pessoal, artigos sobre saúde emocional, artigos sobre autoconhecimento, hábitos saudáveis, emagrecimento consciente, qualidade de vida, equilíbrio emocional, bem-estar e saúde';

const ARTICLE_IMAGE_ALT_FALLBACKS: Record<string, string> = {
  'como-desenvolver-autoconhecimento-fazer-escolhas':
    'Imagem ilustrativa sobre autoconhecimento e reflexão pessoal',
  'como-construir-habitos-saudaveis-sem-obrigacao':
    'Imagem ilustrativa sobre hábitos saudáveis e qualidade de vida',
  'pequenas-pausas-para-desacelerar-a-mente':
    'Imagem ilustrativa sobre tranquilidade e cuidado emocional',
  'cinco-pilares-vida-equilibrada':
    'Imagem ilustrativa sobre equilíbrio e bem-estar integral',
};

const ARTICLES_CATEGORY_OVERVIEW = [
  {
    name: 'Emagrecimento e Hábitos Saudáveis',
    slug: 'emagrecimento-e-habitos-saudaveis',
    description:
      'Conteúdos sobre alimentação equilibrada, construção de hábitos sustentáveis e emagrecimento consciente. Reflexões e orientações para desenvolver uma rotina de cuidados mais consistente, respeitando as necessidades e a realidade de cada pessoa.',
  },
  {
    name: 'Ansiedade e Saúde Emocional',
    slug: 'ansiedade-e-saude-emocional',
    description:
      'Artigos sobre compreensão das emoções, ansiedade, estresse e cuidado emocional. Conteúdos que ajudam a refletir sobre os desafios cotidianos e a desenvolver uma relação mais consciente com os próprios sentimentos.',
  },
  {
    name: 'Bem-Estar e Qualidade de Vida',
    slug: 'bem-estar-e-qualidade-de-vida',
    description:
      'Reflexões sobre descanso, organização da rotina, equilíbrio entre diferentes áreas da vida e escolhas que podem contribuir para uma experiência cotidiana com mais bem-estar e qualidade de vida.',
  },
  {
    name: 'Autoconhecimento e Desenvolvimento Pessoal',
    slug: 'autoconhecimento-e-desenvolvimento-pessoal',
    description:
      'Conteúdos sobre valores pessoais, padrões de comportamento, propósito, autonomia e crescimento pessoal. Artigos que incentivam a reflexão e ajudam a desenvolver escolhas mais alinhadas com as necessidades e os objetivos individuais.',
  },
] as const;

export function ArticlesPage({
  settings,
  initialCategorySlug,
  onNavigate,
}: ArticlesPageProps) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [allPublishedArticles, setAllPublishedArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState(initialCategorySlug);
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setActiveCategory(initialCategorySlug);
  }, [initialCategorySlug]);

  // Keep full published article list for dynamic ItemList JSON-LD regardless of active filter
  useEffect(() => {
    let active = true;
    api
      .getArticles()
      .then((res) => {
        if (!active) return;
        setAllPublishedArticles(res.articles);
        if (categories.length === 0) {
          setCategories(res.categories);
        }
      })
      .catch(() => {
        // Listing fetch handles UI state
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getArticles({ categoria: activeCategory || undefined, busca: query || undefined })
      .then((res) => {
        if (!active) return;
        setArticles(res.articles);
        setCategories(res.categories);
        if (!activeCategory && !query) {
          setAllPublishedArticles(res.articles);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCategory, query]);

  const jsonLd = useMemo(() => {
    const base = settings.canonical_url.replace(/\/+$/, '');
    const pageUrl = `${base}/artigos`;
    const listSource = allPublishedArticles.length > 0 ? allPublishedArticles : articles;
    const blocks: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Artigos e reflexões',
        description: ARTICLES_SEO_DESCRIPTION,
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
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: 'Artigos', item: pageUrl },
        ],
      },
    ];

    if (listSource.length > 0) {
      blocks.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Artigos e reflexões',
        url: pageUrl,
        numberOfItems: listSource.length,
        itemListElement: listSource.map((article, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: article.title,
          url: `${base}/artigos/${article.slug}`,
        })),
      });
    }

    return blocks;
  }, [allPublishedArticles, articles, settings.canonical_url]);

  usePageSeo({
    title: ARTICLES_SEO_TITLE,
    description: ARTICLES_SEO_DESCRIPTION,
    keywords: ARTICLES_SEO_KEYWORDS,
    path: '/artigos',
    canonicalBase: settings.canonical_url,
    ogType: 'website',
    ogTitle: ARTICLES_SEO_TITLE,
    ogDescription: ARTICLES_SEO_DESCRIPTION,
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

  const selectCategory = (slug: string) => {
    setActiveCategory(slug);
    const nextUrl = slug ? `/artigos?categoria=${encodeURIComponent(slug)}` : '/artigos';
    window.history.replaceState(window.history.state, '', nextUrl);
  };

  const getCategoryName = (categoryId: string) =>
    categories.find((c) => c.id === categoryId)?.name || 'Reflexões';

  const getArticleImageAlt = (article: Article) =>
    article.featured_image_alt?.trim() ||
    ARTICLE_IMAGE_ALT_FALLBACKS[article.slug] ||
    `Imagem ilustrativa sobre ${article.title}`;

  return (
    <div className="bg-[#FFF9EF] min-h-[70vh]">
      <section className="py-16 lg:py-20 bg-[#F0E2F1] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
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
            <span className="text-[#54205F] font-medium">Artigos</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="max-w-2xl text-left">
              <h1 className="font-serif text-[clamp(2.1rem,4vw,3.1rem)] font-medium leading-[1.15] text-[#54205F]">
                Artigos e reflexões
              </h1>
              <p className="mt-4 font-sans text-base sm:text-lg leading-[1.75] text-[#303033]">
                Conteúdos informativos sobre hábitos saudáveis, equilíbrio emocional,
                bem-estar e autoconhecimento.
              </p>
              <p className="mt-4 font-sans text-base leading-[1.78] text-[#303033]">
                Nesta página, você encontra artigos sobre saúde emocional, emagrecimento
                consciente, qualidade de vida e desenvolvimento pessoal. Os conteúdos abordam
                questões presentes na vida cotidiana, como a construção de hábitos saudáveis, a
                compreensão das emoções, o autoconhecimento e a busca por uma rotina mais
                equilibrada.
              </p>
              <p className="mt-4 font-sans text-base leading-[1.78] text-[#303033]">
                Cada artigo apresenta informações, reflexões e orientações acessíveis para quem
                deseja compreender melhor determinados comportamentos, ampliar suas perspectivas
                e desenvolver escolhas mais conscientes. Os temas são organizados por categorias
                para facilitar a navegação e ajudar você a encontrar conteúdos relacionados aos
                seus interesses e às suas necessidades.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setQuery(searchInput.trim());
              }}
              className="w-full lg:w-80 flex items-center border border-[#E0CCE3] bg-[#FFFFFF] rounded-[4px] overflow-hidden focus-within:border-[#54205F]"
            >
              <label htmlFor="busca-artigos" className="sr-only">
                Pesquisar artigos
              </label>
              <input
                id="busca-artigos"
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setQuery('');
                }}
                placeholder="Buscar artigos..."
                className="flex-1 bg-transparent px-4 py-2.5 text-sm text-[#303033] placeholder:text-[#5E5C63] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Pesquisar"
                className="px-3.5 py-2.5 text-[#54205F] hover:bg-[#F0E2F1] transition-colors"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Interactive category filter controls */}
          <div className="mt-10 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => selectCategory('')}
              className={`px-4 py-2 text-sm rounded-[4px] transition-colors whitespace-nowrap shrink-0 ${
                activeCategory === ''
                  ? 'bg-[#54205F] text-[#FFFFFF] font-medium'
                  : 'bg-[#FFFFFF] text-[#303033] hover:border-[#78A928] border border-[#E0CCE3]'
              }`}
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => selectCategory(cat.slug)}
                className={`px-4 py-2 text-sm rounded-[4px] transition-colors whitespace-nowrap shrink-0 ${
                  activeCategory === cat.slug
                    ? 'bg-[#54205F] text-[#FFFFFF] font-medium'
                    : 'bg-[#FFFFFF] text-[#303033] hover:border-[#78A928] border border-[#E0CCE3]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Discreet overview of the four editorial categories */}
      <section className="py-12 lg:py-14 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8 text-left">
          <div className="max-w-2xl">
            <h2 className="font-serif text-[clamp(1.5rem,2.4vw,1.95rem)] font-medium leading-[1.22] text-[#54205F]">
              Explore os temas dos artigos
            </h2>
            <p className="mt-3 font-sans text-sm sm:text-base leading-[1.72] text-[#303033]">
              Os artigos estão organizados em quatro áreas temáticas para facilitar a descoberta
              de conteúdos relacionados aos diferentes aspectos do bem-estar e do desenvolvimento
              pessoal.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
            {ARTICLES_CATEGORY_OVERVIEW.map((cat) => (
              <div key={cat.slug} className="pt-4 border-t border-[#E0CCE3]">
                <h3 className="font-serif text-base sm:text-[17px] font-medium leading-[1.3] text-[#54205F]">
                  <a
                    href={`/categorias/${cat.slug}`}
                    onClick={(e) => handleLink(e, `/categorias/${cat.slug}`)}
                    className="underline underline-offset-[3px] decoration-[#78A928] hover:text-[#41174A] hover:decoration-[#54205F] transition-colors"
                  >
                    {cat.name}
                  </a>
                </h3>
                <p className="mt-2 font-sans text-sm leading-[1.68] text-[#5E5C63]">
                  {cat.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 lg:py-20 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <h2 className="sr-only">Artigos publicados</h2>
          {loading ? (
            <p className="text-sm text-[#5E5C63] py-12 text-left">Carregando artigos...</p>
          ) : articles.length === 0 ? (
            <div className="py-16 text-left max-w-md">
              <p className="font-serif text-xl text-[#54205F]">
                Nenhum artigo encontrado.
              </p>
              <p className="mt-2 text-sm text-[#5E5C63]">
                Tente limpar a busca ou selecionar outra categoria.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setQuery('');
                  selectCategory('');
                }}
                className="mt-6 rounded-[4px] border border-[#78A928] px-5 py-2.5 text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF] transition-colors"
              >
                Ver todos os artigos
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
              {articles.map((article) => (
                <article key={article.id} className="group flex flex-col">
                  <a
                    href={`/artigos/${article.slug}`}
                    onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                    className="block aspect-[4/3] overflow-hidden rounded-[6px] bg-[#F0E2F1] border border-[#E0CCE3]/60"
                  >
                    <SafeImage
                      src={article.featured_image_url}
                      alt={getArticleImageAlt(article)}
                      fallbackLabel={article.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </a>

                  <div className="mt-5 flex flex-col flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5E5C63]">
                      <span className="text-[#557A19] font-medium">
                        {getCategoryName(article.category_id)}
                      </span>
                      {article.published_at && (
                        <>
                          <span aria-hidden="true">·</span>
                          <time dateTime={article.published_at}>
                            {formatDatePtBr(article.published_at)}
                          </time>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{estimateReadingMinutes(article.content)} min</span>
                    </div>

                    <h3 className="mt-2.5 font-serif text-xl sm:text-[22px] font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href={`/artigos/${article.slug}`}
                        onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                        className="hover:text-[#41174A] transition-colors"
                      >
                        {article.title}
                      </a>
                    </h3>

                    <p className="mt-2.5 font-sans text-sm leading-[1.7] text-[#303033] flex-1">
                      {article.excerpt}
                    </p>

                    <div className="mt-5 pt-4 border-t border-[#E0CCE3]">
                      <a
                        href={`/artigos/${article.slug}`}
                        onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                        className="inline-flex items-center gap-2 text-sm font-medium text-[#54205F] hover:text-[#41174A] transition-colors"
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

          {/* Discreet editorial block linking articles to books */}
          <div className="mt-20 pt-12 border-t border-[#E0CCE3] max-w-2xl text-left">
            <h2 className="font-serif text-[clamp(1.5rem,2.4vw,1.95rem)] font-medium leading-[1.22] text-[#54205F]">
              Conheça também os livros de Glaucia Freitas
            </h2>
            <p className="mt-3.5 font-sans text-base leading-[1.78] text-[#303033]">
              Os livros ampliam algumas das reflexões presentes nos artigos e exploram temas como
              emagrecimento consciente, saúde emocional e bem-estar integrativo. Conheça as obras
              e descubra novas perspectivas para aprofundar esses assuntos.
            </p>
            <div className="mt-6">
              <a
                href="/livros"
                onClick={(e) => handleLink(e, '/livros')}
                className="inline-flex items-center gap-2 rounded-[4px] bg-[#54205F] px-6 py-3 text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] transition-colors"
              >
                Conheça os livros
                <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
