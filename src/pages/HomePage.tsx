import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { CATEGORY_EDITORIAL_CONTENT } from '../../shared/categoryEditorial.ts';
import type { Article, Book, Category, SiteSettings } from '../../shared/types.ts';
import { formatDatePtBr } from '../../shared/types.ts';
import { BookCover } from '../components/BookCover.tsx';
import { BotanicalDivider } from '../components/BotanicalDivider.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { usePageSeo } from '../lib/seo.ts';

interface HomePageProps {
  settings: SiteSettings;
  books: Book[];
  categories: Category[];
  recentArticles: Article[];
  onNavigate: (path: string) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_mountains_nature_1798147553005.jpg';

const HOME_BOOK_DESCRIPTIONS: Record<string, string[]> = {
  'emagreca-de-uma-vez-por-todas': [
    'O emagrecimento envolve muito mais do que seguir uma dieta por determinado período. Compreender os hábitos alimentares, reconhecer comportamentos, organizar a rotina e desenvolver escolhas sustentáveis são aspectos importantes de uma relação mais consciente com a alimentação.',
    'Este livro apresenta uma abordagem realista sobre o processo de emagrecimento, com atenção à construção de hábitos saudáveis e à importância de respeitar os próprios limites. Uma leitura para quem deseja compreender melhor o assunto e buscar mudanças possíveis, sem depender de medidas radicais ou cobranças excessivas.',
  ],
  'acalme-a-ansiedade': [
    'A ansiedade pode influenciar pensamentos, emoções, decisões e atividades cotidianas. Compreender como ela se manifesta e reconhecer os fatores que afetam o equilíbrio emocional são passos importantes para lidar melhor com os momentos de preocupação e tensão.',
    'Este livro reúne reflexões e orientações práticas para ajudar o leitor a observar suas emoções, compreender situações do cotidiano e conhecer possibilidades de cuidado emocional. O conteúdo oferece informações de caráter educativo e não substitui avaliação ou acompanhamento de profissionais de saúde.',
  ],
  'bem-estar-integrativo': [
    'Uma vida com mais equilíbrio envolve diferentes dimensões que se influenciam mutuamente. Propósito, conexão, presença, ritmo e ambiente são os cinco pilares apresentados nesta obra para refletir sobre escolhas, relações, rotina e qualidade de vida.',
    'O livro propõe uma visão integrada do bem-estar e apresenta um plano de 21 dias de integração, com possibilidades de reflexão e pequenas ações para aproximar o conhecimento da experiência cotidiana.',
  ],
};

const HOME_CATEGORY_COPY: Record<string, { description: string; ctaLabel: string }> = {
  'emagrecimento-e-habitos-saudaveis': {
    description:
      'Alimentação equilibrada, emagrecimento consciente e construção de hábitos sustentáveis são alguns dos temas desta categoria. Encontre reflexões e orientações sobre organização alimentar, escolhas cotidianas, constância e cuidados com a saúde, sem depender de soluções radicais ou cobranças excessivas.',
    ctaLabel: 'Explorar Emagrecimento e Hábitos Saudáveis',
  },
  'ansiedade-e-saude-emocional': {
    description:
      'Compreender as emoções é parte importante do cuidado pessoal. Nesta categoria, você encontra conteúdos sobre ansiedade, preocupações, sobrecarga emocional, reconhecimento dos próprios limites e estratégias cotidianas que podem contribuir para uma relação mais consciente com os sentimentos.',
    ctaLabel: 'Explorar Ansiedade e Saúde Emocional',
  },
  'bem-estar-e-qualidade-de-vida': {
    description:
      'O bem-estar está relacionado à maneira como vivemos, descansamos, organizamos nosso tempo e cuidamos dos ambientes e relacionamentos. Esta categoria reúne conteúdos sobre qualidade de vida, equilíbrio entre responsabilidades e descanso, presença, propósito e escolhas que contribuem para uma rotina mais satisfatória.',
    ctaLabel: 'Explorar Bem-Estar e Qualidade de Vida',
  },
  'autoconhecimento-e-desenvolvimento-pessoal': {
    description:
      'Conhecer os próprios valores, identificar padrões de comportamento e compreender o que orienta nossas decisões são aspectos importantes do desenvolvimento pessoal. Aqui você encontra artigos sobre autoconhecimento, inteligência emocional, escolhas conscientes, habilidades pessoais e possibilidades de crescimento ao longo da vida.',
    ctaLabel: 'Explorar Autoconhecimento e Desenvolvimento Pessoal',
  },
};

const HOME_SEO_TITLE = 'Glaucia Freitas | Livros sobre Bem-Estar e Autoconhecimento';
const HOME_SEO_DESCRIPTION =
  'Conheça os livros e artigos de Glaucia Freitas sobre bem-estar, saúde emocional, hábitos saudáveis e desenvolvimento pessoal. Encontre conhecimento e inspiração para sua vida.';
const HOME_SEO_KEYWORDS =
  'Glaucia Freitas, livros sobre bem-estar, livros de desenvolvimento pessoal, autoconhecimento, saúde emocional, qualidade de vida, hábitos saudáveis, equilíbrio emocional, desenvolvimento pessoal, emagrecimento consciente, bem-estar integral';

export function HomePage({
  settings,
  books,
  categories,
  recentArticles,
  onNavigate,
}: HomePageProps) {
  const jsonLd = useMemo(
    () => [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: settings.brand_name,
        url: settings.canonical_url,
        description: HOME_SEO_DESCRIPTION,
        inLanguage: 'pt-BR',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: 'Glaucia Freitas',
        url: `${settings.canonical_url.replace(/\/+$/, '')}/sobre-glaucia-freitas`,
        description: settings.institutional_description,
      },
    ],
    [settings]
  );

  usePageSeo({
    title: HOME_SEO_TITLE,
    description: HOME_SEO_DESCRIPTION,
    path: '/',
    canonicalBase: settings.canonical_url,
    ogType: 'website',
    ogTitle: HOME_SEO_TITLE,
    ogDescription: HOME_SEO_DESCRIPTION,
    ogSiteName: 'Glaucia Freitas',
    ogLocale: 'pt_BR',
    author: 'Glaucia Freitas',
    keywords: HOME_SEO_KEYWORDS,
    ogImage: settings.default_og_image_url || HERO_IMAGE,
    jsonLd,
  });

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const getCategoryName = (categoryId: string) =>
    categories.find((c) => c.id === categoryId)?.name || 'Reflexões';

  const authorParagraphs = [
    'Glaucia Freitas é autora de livros dedicados ao desenvolvimento pessoal, ao bem-estar e à qualidade de vida. Suas publicações exploram temas que fazem parte da experiência cotidiana, como emagrecimento consciente, saúde emocional, autoconhecimento, hábitos e construção de uma vida com mais propósito.',
    'Seu trabalho editorial busca aproximar o conhecimento do dia a dia, apresentando assuntos importantes em uma linguagem acessível e organizada. A proposta é estimular a reflexão e oferecer ao leitor novas perspectivas para compreender suas escolhas, reconhecer necessidades e desenvolver atitudes mais conscientes.',
    'Além dos livros, o site reúne artigos informativos organizados por temas. Essa combinação permite explorar diferentes assuntos, aprofundar conhecimentos e encontrar conteúdos relacionados a necessidades específicas.',
  ];

  return (
    <div>
      {/* Seção 1 — Hero */}
      <section className="relative w-full min-h-[78vh] lg:min-h-[82vh] flex items-center overflow-hidden bg-[#3B1543]">
        <SafeImage
          src={HERO_IMAGE}
          alt="Paisagem serena de montanhas e vegetação sob a luz suave da manhã"
          loading="eager"
          fetchPriority="high"
          decoding="sync"
          width={1376}
          height={768}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#2E1135]/88 via-[#3B1543]/68 to-[#2E1135]/35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#2E1135]/65 via-transparent to-[#2E1135]/20"
        />

        <div className="relative z-10 mx-auto w-full max-w-[1200px] px-5 sm:px-8 py-24 lg:py-32">
          <div className="max-w-2xl text-left">
            <h1 className="font-serif text-[clamp(2.35rem,4.6vw,3.9rem)] font-medium leading-[1.12] tracking-[-0.015em] text-[#FFF9EF]">
              Cuidar de si é o começo de uma vida melhor.
            </h1>
            <p className="mt-6 font-sans text-base sm:text-lg leading-[1.7] text-[#F0E2F1] max-w-[54ch]">
              Livros e reflexões sobre bem-estar, autoconhecimento e desenvolvimento pessoal
              para inspirar escolhas mais conscientes e uma vida com mais equilíbrio.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <a
                href="/livros"
                onClick={(e) => handleLink(e, '/livros')}
                className="inline-flex items-center justify-center rounded-[4px] bg-[#54205F] border border-[#FFF9EF]/25 px-7 py-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] transition-colors whitespace-nowrap shrink-0 text-left"
              >
                Conheça os livros
              </a>
              <a
                href="/sobre-glaucia-freitas"
                onClick={(e) => handleLink(e, '/sobre-glaucia-freitas')}
                className="inline-flex items-center justify-center rounded-[4px] bg-[#78A928] px-7 py-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-[#557A19] transition-colors whitespace-nowrap shrink-0 text-left"
              >
                Sobre a autora
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Nova Seção — Apresentação Editorial abaixo do Hero */}
      <section className="py-16 lg:py-24 bg-[#FFFFFF] border-b border-[#E0CCE3]">
        <div className="mx-auto max-w-[780px] px-5 sm:px-8 text-left">
          <h2 className="font-serif text-[clamp(1.85rem,3vw,2.5rem)] font-medium leading-[1.2] text-[#54205F]">
            Livros e artigos sobre bem-estar, autoconhecimento e desenvolvimento pessoal
          </h2>
          <BotanicalDivider className="my-7" />
          <div className="space-y-5 font-sans text-base sm:text-[17px] leading-[1.82] text-[#303033]">
            <p>
              Conhecimento, reflexão e pequenas mudanças podem abrir novos caminhos para quem deseja
              compreender melhor suas emoções, desenvolver hábitos saudáveis e fazer escolhas mais
              conscientes.
            </p>
            <p>
              No site de Glaucia Freitas, você encontra livros e conteúdos informativos sobre saúde
              emocional, emagrecimento consciente, qualidade de vida e desenvolvimento pessoal. São
              diferentes perspectivas sobre temas que fazem parte da vida cotidiana, com explicações
              acessíveis e orientações que ajudam a transformar conhecimento em atitudes possíveis.
            </p>
          </div>
        </div>
      </section>

      {/* Seção 2 — Apresentação */}
      <section className="py-20 lg:py-28 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[780px] px-5 sm:px-8 text-left">
          <p className="font-sans text-xs sm:text-[13px] font-medium uppercase tracking-[0.12em] text-[#557A19]">
            Uma jornada de conhecimento e transformação
          </p>
          <h2 className="mt-3 font-serif text-[clamp(1.85rem,3vw,2.5rem)] font-medium leading-[1.2] text-[#54205F]">
            Conhecimento para compreender melhor a vida e fazer escolhas conscientes
          </h2>
          <BotanicalDivider className="my-7" />
          <div className="space-y-5 font-sans text-base sm:text-[17px] leading-[1.82] text-[#303033]">
            <p>
              O bem-estar não depende de uma única mudança. Ele envolve a maneira como cuidamos do
              corpo, lidamos com as emoções, organizamos nossa rotina, construímos relacionamentos
              e estabelecemos prioridades.
            </p>
            <p>
              Por isso, os livros e artigos de Glaucia Freitas abordam diferentes dimensões da
              experiência humana. Cada conteúdo parte de um tema específico e procura apresentar
              informações, reflexões e possibilidades práticas para quem deseja compreender melhor
              determinado aspecto da própria vida.
            </p>
            <p>
              A proposta é oferecer conhecimento de maneira clara e acessível, sem transformar o
              desenvolvimento pessoal em uma lista de obrigações ou apresentar soluções simplistas
              para questões que exigem atenção e continuidade.
            </p>
            <p>
              Você pode encontrar conteúdos sobre alimentação equilibrada, construção de hábitos,
              ansiedade, autoconhecimento, propósito, equilíbrio emocional e qualidade de vida. São
              assuntos diferentes, mas que se relacionam na busca por uma rotina mais consciente e
              uma relação mais saudável consigo mesmo.
            </p>
          </div>
        </div>
      </section>

      {/* Seção 3 — Destaque dos Livros */}
      <section className="py-20 lg:py-24 bg-[#FFFFFF] border-y border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5 mb-14">
            <div className="max-w-2xl">
              <h2 className="font-serif text-[clamp(1.8rem,3vw,2.4rem)] font-medium leading-[1.2] text-[#54205F]">
                Livros para diferentes momentos da sua jornada
              </h2>
              <p className="mt-4 font-sans text-base leading-[1.72] text-[#303033]">
                Cada livro aborda uma necessidade específica e oferece uma oportunidade de
                aprofundar conhecimentos sobre saúde, bem-estar e desenvolvimento pessoal. Conheça
                as publicações e escolha a leitura mais relacionada ao momento que você está
                vivendo.
              </p>
            </div>
            <a
              href="/livros"
              onClick={(e) => handleLink(e, '/livros')}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#54205F] hover:text-[#41174A] transition-colors whitespace-nowrap shrink-0"
            >
              Ver catálogo completo
              <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12">
            {books.slice(0, 3).map((book) => {
              const paragraphs = HOME_BOOK_DESCRIPTIONS[book.slug] || [book.short_description];
              return (
                <article key={book.id} className="group flex flex-col">
                  <a
                    href={`/livros/${book.slug}`}
                    onClick={(e) => handleLink(e, `/livros/${book.slug}`)}
                    className="block max-w-[290px] w-full mx-auto md:mx-0 transition-transform duration-300 group-hover:-translate-y-1"
                  >
                    <BookCover book={book} size="card" />
                  </a>

                  <div className="mt-7 flex flex-col flex-1">
                    <p className="font-sans text-xs text-[#557A19] font-medium tracking-[0.02em]">
                      {book.category}
                    </p>
                    <h3 className="mt-2 font-serif text-xl sm:text-[22px] font-medium leading-[1.28] text-[#54205F]">
                      <a
                        href={`/livros/${book.slug}`}
                        onClick={(e) => handleLink(e, `/livros/${book.slug}`)}
                        className="hover:text-[#41174A] transition-colors"
                      >
                        {book.title}
                      </a>
                    </h3>
                    <p className="mt-2 font-serif italic text-[15px] leading-snug text-[#5E5C63]">
                      {book.subtitle}
                    </p>
                    <div className="mt-3.5 space-y-3 font-sans text-sm leading-[1.7] text-[#303033] flex-1">
                      {paragraphs.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                    </div>
                    <div className="mt-6 pt-4 border-t border-[#E0CCE3]">
                      <a
                        href={`/livros/${book.slug}`}
                        onClick={(e) => handleLink(e, `/livros/${book.slug}`)}
                        className="inline-flex items-center gap-2 text-sm font-medium text-[#54205F] hover:text-[#41174A] transition-colors"
                      >
                        Conheça o livro
                        <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Seção 4 — Sobre a Autora */}
      <section className="py-20 lg:py-28 bg-[#FFF9EF]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          {settings.author_photo_url ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
              <div className="lg:col-span-5">
                <div className="overflow-hidden rounded-[6px] bg-[#F0E2F1] aspect-[3/4] lg:aspect-auto lg:h-full max-h-[520px] shadow-[0_12px_30px_-18px_rgba(84,32,95,0.22)]">
                  <SafeImage
                    src={settings.author_photo_url}
                    alt="Fotografia da autora Glaucia Freitas"
                    fallbackLabel="Glaucia Freitas"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-col justify-center">
                <p className="font-sans text-xs sm:text-[13px] font-medium uppercase tracking-[0.12em] text-[#557A19]">
                  Conheça Glaucia Freitas
                </p>
                <h2 className="mt-3 font-serif text-[clamp(1.85rem,3vw,2.6rem)] font-medium leading-[1.18] text-[#54205F]">
                  Livros e conteúdos dedicados ao conhecimento, ao bem-estar e ao desenvolvimento
                  pessoal
                </h2>
                <div className="mt-6 space-y-4 font-sans text-base sm:text-[17px] leading-[1.82] text-[#303033] max-w-[60ch]">
                  {authorParagraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
                <div className="mt-9">
                  <a
                    href="/sobre-glaucia-freitas"
                    onClick={(e) => handleLink(e, '/sobre-glaucia-freitas')}
                    className="inline-flex items-center justify-center rounded-[4px] border border-[#78A928] px-6 py-3 text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0"
                  >
                    Saiba mais sobre a autora
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-[780px] text-left">
              <p className="font-sans text-xs sm:text-[13px] font-medium uppercase tracking-[0.12em] text-[#557A19]">
                Conheça Glaucia Freitas
              </p>
              <h2 className="mt-3 font-serif text-[clamp(1.85rem,3vw,2.6rem)] font-medium leading-[1.18] text-[#54205F]">
                Livros e conteúdos dedicados ao conhecimento, ao bem-estar e ao desenvolvimento
                pessoal
              </h2>
              <BotanicalDivider className="my-7" />
              <div className="space-y-4 font-sans text-base sm:text-[17px] leading-[1.82] text-[#303033]">
                {authorParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
              <div className="mt-9">
                <a
                  href="/sobre-glaucia-freitas"
                  onClick={(e) => handleLink(e, '/sobre-glaucia-freitas')}
                  className="inline-flex items-center justify-center rounded-[4px] border border-[#78A928] px-6 py-3 text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0"
                >
                  Saiba mais sobre a autora
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Seção 5 — Categorias de Conteúdo */}
      <section className="py-20 lg:py-24 bg-[#F0E2F1] border-y border-[#E0CCE3]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5 mb-12">
            <div className="max-w-2xl">
              <p className="font-sans text-xs sm:text-[13px] font-medium uppercase tracking-[0.12em] text-[#557A19]">
                Temas para leitura e reflexão
              </p>
              <h2 className="mt-3 font-serif text-[clamp(1.75rem,2.8vw,2.35rem)] font-medium leading-[1.2] text-[#54205F]">
                Explore conteúdos sobre saúde, emoções, hábitos e desenvolvimento pessoal
              </h2>
              <p className="mt-4 font-sans text-base leading-[1.7] text-[#303033]">
                Cada pessoa vive desafios diferentes e pode procurar informações por motivos
                distintos. Algumas desejam melhorar a alimentação e construir hábitos mais
                saudáveis. Outras procuram compreender suas emoções, encontrar maneiras de lidar com
                preocupações ou desenvolver mais autoconhecimento.
              </p>
              <p className="mt-3 font-sans text-base leading-[1.7] text-[#303033]">
                Para facilitar essa busca, os conteúdos do site estão organizados em quatro
                categorias editoriais. Cada uma reúne artigos relacionados a um campo específico,
                permitindo explorar assuntos de maneira mais direcionada.
              </p>
            </div>
            <a
              href="/categorias"
              onClick={(e) => handleLink(e, '/categorias')}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#54205F] hover:text-[#41174A] transition-colors whitespace-nowrap shrink-0"
            >
              Ver todas as categorias
              <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-7">
            {categories.map((cat) => {
              const copy = HOME_CATEGORY_COPY[cat.slug];
              const categoryImage =
                CATEGORY_EDITORIAL_CONTENT[cat.slug]?.exclusive_image_url || cat.image_url;
              return (
                <a
                  key={cat.id}
                  href={`/categorias/${encodeURIComponent(cat.slug)}`}
                  onClick={(e) =>
                    handleLink(e, `/categorias/${encodeURIComponent(cat.slug)}`)
                  }
                  className="group flex flex-col overflow-hidden rounded-[6px] bg-[#FFFFFF] border border-[#E0CCE3] transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#78A928]"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#F0E2F1]">
                    <SafeImage
                      src={categoryImage}
                      alt={cat.name}
                      fallbackLabel={cat.name}
                      decoding="async"
                      width={1200}
                      height={896}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-5 flex flex-col flex-1">
                    <h3 className="font-serif text-lg font-medium leading-[1.3] text-[#54205F] group-hover:text-[#41174A] transition-colors">
                      {cat.name}
                    </h3>
                    <p className="mt-2 font-sans text-sm leading-[1.65] text-[#5E5C63] flex-1">
                      {copy?.description || cat.description}
                    </p>
                    <span className="mt-5 pt-3 border-t border-[#E0CCE3] inline-flex items-start justify-between gap-2 text-sm font-medium leading-snug text-[#54205F] group-hover:text-[#41174A] transition-colors">
                      <span>{copy?.ctaLabel || `Explorar ${cat.name}`}</span>
                      <ArrowRight
                        className="w-4 h-4 mt-0.5 shrink-0 text-[#78A928]"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Seção 6 — Artigos Recentes */}
      <section className="py-20 lg:py-28 bg-[#FFFFFF]">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5 mb-12">
            <div className="max-w-2xl">
              <p className="font-sans text-xs sm:text-[13px] font-medium uppercase tracking-[0.12em] text-[#557A19]">
                Artigos recentes
              </p>
              <h2 className="mt-3 font-serif text-[clamp(1.75rem,2.8vw,2.35rem)] font-medium leading-[1.2] text-[#54205F]">
                Ideias e informações para aplicar à vida cotidiana
              </h2>
              <p className="mt-4 font-sans text-base leading-[1.7] text-[#303033]">
                Além dos livros, o site publica artigos sobre temas relacionados à saúde, ao
                bem-estar e ao desenvolvimento pessoal. São conteúdos elaborados para esclarecer
                dúvidas, aprofundar assuntos específicos e apresentar caminhos de reflexão que
                possam fazer sentido na rotina.
              </p>
              <p className="mt-3 font-sans text-base leading-[1.7] text-[#303033]">
                Explore as publicações mais recentes e encontre informações sobre hábitos
                saudáveis, equilíbrio emocional, autoconhecimento e qualidade de vida.
              </p>
            </div>
            <a
              href="/artigos"
              onClick={(e) => handleLink(e, '/artigos')}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#54205F] hover:text-[#41174A] transition-colors whitespace-nowrap shrink-0"
            >
              Todos os artigos
              <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
            </a>
          </div>

          {recentArticles.length === 0 ? (
            <p className="font-sans text-base text-[#5E5C63] py-10 border-t border-[#E0CCE3]">
              Novos artigos estão sendo preparados e serão publicados em breve.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-9 lg:gap-10">
              {recentArticles.map((article) => (
                <article key={article.id} className="group flex flex-col">
                  <a
                    href={`/artigos/${article.slug}`}
                    onClick={(e) => handleLink(e, `/artigos/${article.slug}`)}
                    className="block aspect-[4/3] overflow-hidden rounded-[6px] bg-[#F0E2F1] border border-[#E0CCE3]/60"
                  >
                    <SafeImage
                      src={article.featured_image_url}
                      alt={article.featured_image_alt || article.title}
                      fallbackLabel={article.title}
                      decoding="async"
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
                    </div>
                    <h3 className="mt-2.5 font-serif text-xl font-medium leading-[1.3] text-[#54205F]">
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
        </div>
      </section>

      {/* Seção 7 — Chamada Final */}
      <section className="py-20 lg:py-24 bg-[#54205F] text-[#FFF9EF] border-t-2 border-[#78A928]">
        <div className="mx-auto max-w-[760px] px-5 sm:px-8 text-left">
          <p className="font-sans text-xs sm:text-[13px] font-medium uppercase tracking-[0.12em] text-[#DCEBBE]">
            Encontre inspiração para sua próxima leitura
          </p>
          <h2 className="mt-3 font-serif text-[clamp(1.85rem,3vw,2.6rem)] font-medium leading-[1.18] text-[#FFF9EF]">
            Um novo conhecimento pode começar com uma boa leitura
          </h2>
          <div className="mt-6 space-y-4 font-sans text-base sm:text-[17px] leading-[1.78] text-[#F0E2F1] max-w-[60ch]">
            <p>
              Ler sobre saúde, bem-estar e desenvolvimento pessoal pode ajudar a ampliar
              perspectivas, compreender situações cotidianas e conhecer diferentes maneiras de lidar
              com desafios.
            </p>
            <p>
              Seja para refletir sobre a alimentação, compreender melhor as emoções, desenvolver o
              autoconhecimento ou buscar uma visão mais integrada da qualidade de vida, existe um
              conteúdo que pode contribuir para sua jornada de aprendizado.
            </p>
            <p>
              Explore os livros de Glaucia Freitas e descubra leituras que abordam diferentes
              aspectos do cuidado pessoal e da construção de uma vida mais consciente.
            </p>
          </div>
          <div className="mt-9">
            <a
              href="/livros"
              onClick={(e) => handleLink(e, '/livros')}
              className="inline-flex items-center justify-center rounded-[4px] bg-[#78A928] px-8 py-3.5 text-sm font-medium text-[#FFFFFF] hover:bg-[#557A19] transition-colors whitespace-nowrap shrink-0"
            >
              Explorar todos os livros
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
