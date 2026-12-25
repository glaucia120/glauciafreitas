import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import type { SiteSettings } from '../../shared/types.ts';
import { BotanicalDivider } from '../components/BotanicalDivider.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { usePageSeo } from '../lib/seo.ts';

interface AboutPageProps {
  settings: SiteSettings;
  onNavigate: (path: string) => void;
}

const ABOUT_SEO_TITLE = 'Sobre Glaucia Freitas | Escritora e Desenvolvimento Pessoal';
const ABOUT_SEO_DESCRIPTION =
  'Conheça Glaucia Freitas, escritora e pesquisadora independente. Descubra seus livros e artigos sobre bem-estar, saúde emocional e desenvolvimento pessoal.';
const ABOUT_SEO_KEYWORDS =
  'Glaucia Freitas, escritora de desenvolvimento pessoal, livros de Glaucia Freitas, pesquisadora independente, livros sobre bem-estar, saúde emocional, autoconhecimento, bem-estar integrativo, qualidade de vida';
const AUTHOR_PROFILE_DESCRIPTION =
  'Glaucia Freitas é escritora e pesquisadora independente, dedicada a temas relacionados ao desenvolvimento pessoal, ao bem-estar, à saúde emocional e à qualidade de vida.';

const BOOK_LINK_CLASS =
  'underline underline-offset-[3px] decoration-[#78A928] hover:text-[#41174A] hover:decoration-[#54205F] transition-colors';

export function AboutPage({ settings, onNavigate }: AboutPageProps) {
  const jsonLd = useMemo(() => {
    const base = settings.canonical_url.replace(/\/+$/, '');
    const pageUrl = `${base}/sobre-glaucia-freitas`;
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        name: 'Sobre Glaucia Freitas',
        description: ABOUT_SEO_DESCRIPTION,
        url: pageUrl,
        inLanguage: 'pt-BR',
        mainEntity: {
          '@type': 'Person',
          name: 'Glaucia Freitas',
          url: `${base}/`,
          description: AUTHOR_PROFILE_DESCRIPTION,
          sameAs: [
            'https://saudesemcomplicar.blogspot.com/',
            'https://www.instagram.com/glauciafreitas120/',
            'https://glauciafreitas.taplink.bio/',
          ],
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Sobre a autora',
            item: pageUrl,
          },
        ],
      },
    ];
  }, [settings.canonical_url]);

  usePageSeo({
    title: ABOUT_SEO_TITLE,
    description: ABOUT_SEO_DESCRIPTION,
    keywords: ABOUT_SEO_KEYWORDS,
    path: '/sobre-glaucia-freitas',
    canonicalBase: settings.canonical_url,
    ogType: 'profile',
    ogTitle: ABOUT_SEO_TITLE,
    ogDescription: ABOUT_SEO_DESCRIPTION,
    ogSiteName: 'Glaucia Freitas',
    ogLocale: 'pt_BR',
    author: 'Glaucia Freitas',
    ogImage: settings.author_photo_url,
    jsonLd,
  });

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="bg-[#FFF9EF]">
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
          <nav aria-label="Caminho de navegação" className="text-xs text-[#5E5C63] mb-10">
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
            <span className="text-[#54205F] font-medium">Sobre a autora</span>
          </nav>

          <div
            className={
              settings.author_photo_url
                ? 'grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start'
                : 'max-w-[740px]'
            }
          >
            {settings.author_photo_url && (
              <div className="lg:col-span-5">
                <div className="overflow-hidden rounded-[6px] bg-[#F0E2F1] aspect-[3/4] shadow-[0_14px_34px_-18px_rgba(84,32,95,0.22)]">
                  <SafeImage
                    src={settings.author_photo_url}
                    alt="Fotografia oficial de Glaucia Freitas"
                    fallbackLabel="Glaucia Freitas"
                    loading="eager"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            )}

            <div className={settings.author_photo_url ? 'lg:col-span-7 text-left' : 'text-left'}>
              <h1 className="font-serif text-[clamp(2.15rem,4vw,3.2rem)] font-medium leading-[1.14] text-[#54205F]">
                Sobre Glaucia Freitas
              </h1>

              <div className="mt-8 space-y-6 font-sans text-base sm:text-[17px] leading-[1.85] text-[#303033] max-w-[65ch]">
                <p>
                  Glaucia Freitas é escritora e pesquisadora independente, dedicada a temas
                  relacionados ao desenvolvimento pessoal, ao bem-estar, à saúde emocional e à
                  qualidade de vida. Seu trabalho nasceu de uma busca pessoal por compreender
                  melhor os desafios da vida cotidiana e descobrir como o conhecimento pode ajudar
                  a construir escolhas mais conscientes e uma relação mais equilibrada consigo
                  mesma.
                </p>
                <p>
                  Ao longo de sua trajetória, Glaucia percebeu que questões como alimentação,
                  emoções, hábitos, pensamentos e qualidade de vida não podem ser compreendidas de
                  maneira isolada. Cuidar do corpo sem considerar a mente, ou buscar equilíbrio
                  emocional sem observar os hábitos e as condições da rotina, pode deixar de lado
                  aspectos importantes da experiência humana.
                </p>
                <p>
                  Essa percepção despertou seu interesse por estudar a relação entre mente, corpo e
                  comportamento. Por meio de leituras, pesquisas independentes e do contato com
                  conhecimentos desenvolvidos por profissionais e pesquisadores de diferentes áreas,
                  passou a reunir ideias, perspectivas e orientações que pudessem ser compreendidas
                  e aplicadas à realidade cotidiana.
                </p>
                <p>
                  Glaucia não é médica, nutricionista, psicóloga ou psiquiatra. Sua atuação como
                  autora e pesquisadora independente não tem a finalidade de substituir o trabalho
                  desses profissionais. Sua proposta é organizar e apresentar conhecimentos de
                  maneira acessível, com responsabilidade, sensibilidade e atenção às necessidades
                  de quem busca compreender melhor a si mesmo e encontrar caminhos possíveis para
                  cuidar da própria vida.
                </p>

                <h2 className="pt-4 font-serif text-[clamp(1.5rem,2.5vw,1.95rem)] font-medium leading-[1.25] text-[#54205F]">
                  Uma escrita que conecta conhecimento e experiência
                </h2>
                <p>
                  A escrita de Glaucia Freitas parte de uma ideia central: mudanças consistentes
                  não precisam nascer de cobranças excessivas, fórmulas prontas ou transformações
                  radicais. Muitas vezes, começam com uma pergunta diferente, uma nova compreensão
                  sobre determinado comportamento ou uma pequena escolha que passa a fazer sentido
                  dentro da realidade de cada pessoa.
                </p>
                <p>
                  Por isso, seus livros procuram aproximar conhecimento e experiência cotidiana. Em
                  vez de apresentar soluções universais, suas publicações convidam o leitor a
                  observar hábitos, reconhecer emoções, questionar padrões e refletir sobre atitudes
                  que podem contribuir para uma vida mais consciente.
                </p>
                <p>
                  A linguagem é acessível e o conteúdo busca oferecer perspectivas práticas, sem
                  prometer resultados imediatos ou ignorar que cada pessoa possui uma história,
                  condições e necessidades próprias.
                </p>

                <h2 className="pt-4 font-serif text-[clamp(1.5rem,2.5vw,1.95rem)] font-medium leading-[1.25] text-[#54205F]">
                  Três livros, uma visão integrada
                </h2>
                <p>
                  As publicações de Glaucia Freitas abordam diferentes dimensões do cuidado
                  pessoal. Embora cada livro tenha um tema central, as obras se conectam por uma
                  mesma ideia: o bem-estar envolve a maneira como pensamos, sentimos, nos
                  alimentamos, organizamos nossa rotina e nos relacionamos com o mundo.
                </p>

                <div className="space-y-6 pt-1">
                  <div>
                    <h3 className="font-serif text-[clamp(1.2rem,2vw,1.45rem)] font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href="/livros/emagreca-de-uma-vez-por-todas"
                        onClick={(e) => handleLink(e, '/livros/emagreca-de-uma-vez-por-todas')}
                        className={BOOK_LINK_CLASS}
                      >
                        Emagreça de uma Vez por Todas
                      </a>
                    </h3>
                    <p className="mt-2.5">
                      A primeira obra aborda o emagrecimento a partir de uma perspectiva que vai
                      além das dietas e das restrições alimentares. O livro explora a relação
                      entre mente, hábitos e alimentação, incentivando uma abordagem mais
                      consciente, gradual e livre de culpa. A proposta é compreender melhor os
                      comportamentos envolvidos no processo de emagrecimento e valorizar mudanças
                      sustentáveis.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-serif text-[clamp(1.2rem,2vw,1.45rem)] font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href="/livros/acalme-a-ansiedade"
                        onClick={(e) => handleLink(e, '/livros/acalme-a-ansiedade')}
                        className={BOOK_LINK_CLASS}
                      >
                        Acalme a Ansiedade
                      </a>
                    </h3>
                    <p className="mt-2.5">
                      A segunda obra amplia essa reflexão para a saúde emocional. O livro reúne
                      explicações, reflexões e ferramentas práticas para ajudar o leitor a
                      compreender melhor a ansiedade, observar seus pensamentos e desenvolver
                      recursos para lidar com situações desafiadoras do cotidiano. A abordagem
                      valoriza o autoconhecimento e o cuidado emocional, sem apresentar o conteúdo
                      como substituto de tratamento profissional.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-serif text-[clamp(1.2rem,2vw,1.45rem)] font-medium leading-[1.3] text-[#54205F]">
                      <a
                        href="/livros/bem-estar-integrativo"
                        onClick={(e) => handleLink(e, '/livros/bem-estar-integrativo')}
                        className={BOOK_LINK_CLASS}
                      >
                        Bem-Estar Integrativo (Visão Holística)
                      </a>
                    </h3>
                    <p className="mt-2.5">
                      A terceira obra amplia a perspectiva para o bem-estar como um conjunto de
                      dimensões interligadas. A partir de cinco pilares — propósito, conexão,
                      presença, ritmo e ambiente —, o livro convida o leitor a observar diferentes
                      aspectos da própria vida e compreender como pequenas escolhas podem
                      contribuir para uma experiência mais equilibrada e significativa.
                    </p>
                  </div>
                </div>

                <p>
                  Juntos, os três livros representam uma trajetória de reflexão: compreender os
                  hábitos, cuidar da saúde emocional e ampliar o olhar sobre o bem-estar. Não são
                  temas separados, mas diferentes perspectivas de uma mesma busca por uma vida mais
                  consciente.
                </p>

                <h2 className="pt-4 font-serif text-[clamp(1.5rem,2.5vw,1.95rem)] font-medium leading-[1.25] text-[#54205F]">
                  Livros e artigos para continuar aprendendo
                </h2>
                <p>
                  Além dos livros, Glaucia Freitas compartilha artigos sobre assuntos relacionados
                  à saúde emocional, ao autoconhecimento, aos hábitos saudáveis, ao emagrecimento
                  consciente e à qualidade de vida.
                </p>
                <p>
                  Esses conteúdos ampliam as reflexões presentes nas obras e exploram questões
                  específicas da vida cotidiana, oferecendo informações e novas perspectivas para
                  quem deseja aprender, questionar padrões e desenvolver escolhas mais alinhadas
                  com suas necessidades e seus valores.
                </p>
                <p>
                  A intenção é criar um espaço de conhecimento e reflexão no qual livros e artigos
                  se complementem, permitindo que cada leitor encontre assuntos relevantes para seu
                  próprio momento e avance no seu ritmo.
                </p>

                <h2 className="pt-4 font-serif text-[clamp(1.5rem,2.5vw,1.95rem)] font-medium leading-[1.25] text-[#54205F]">
                  Uma mudança possível começa com consciência
                </h2>
                <p>
                  Glaucia acredita que cuidar de si não significa buscar uma versão perfeita de
                  quem somos. Significa desenvolver uma compreensão mais profunda das próprias
                  necessidades, reconhecer limites, valorizar pequenas conquistas e construir
                  escolhas que façam sentido ao longo do tempo.
                </p>
                <p>
                  É essa visão que orienta seu trabalho como autora: aproximar conhecimento,
                  reflexão e vida cotidiana, respeitando a individualidade de cada pessoa e
                  reconhecendo que o desenvolvimento pessoal é um processo contínuo.
                </p>
                <p>
                  <strong>
                    Conheça os{' '}
                    <a
                      href="/livros"
                      onClick={(e) => handleLink(e, '/livros')}
                      className={`text-[#54205F] ${BOOK_LINK_CLASS}`}
                    >
                      livros de Glaucia Freitas
                    </a>{' '}
                    e explore os{' '}
                    <a
                      href="/artigos"
                      onClick={(e) => handleLink(e, '/artigos')}
                      className={`text-[#54205F] ${BOOK_LINK_CLASS}`}
                    >
                      artigos
                    </a>{' '}
                    para descobrir novas perspectivas sobre bem-estar, autoconhecimento e
                    desenvolvimento pessoal.
                  </strong>
                </p>

                <div className="pt-2 space-y-2.5">
                  <p>
                    <strong className="font-semibold text-[#54205F]">Glaucia Freitas</strong>
                  </p>
                  <p>
                    Site:{' '}
                    <a
                      href="https://glauciafreitas.vercel.app/"
                      onClick={(e) => handleLink(e, '/')}
                      className={`text-[#54205F] break-all ${BOOK_LINK_CLASS}`}
                    >
                      https://glauciafreitas.vercel.app/
                    </a>
                  </p>
                  <p>
                    Blog:{' '}
                    <a
                      href="https://saudesemcomplicar.blogspot.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`text-[#54205F] break-all ${BOOK_LINK_CLASS}`}
                    >
                      https://saudesemcomplicar.blogspot.com/
                    </a>
                  </p>
                  <p>
                    Instagram:{' '}
                    <a
                      href="https://www.instagram.com/glauciafreitas120/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`text-[#54205F] break-all ${BOOK_LINK_CLASS}`}
                    >
                      https://www.instagram.com/glauciafreitas120/
                    </a>
                  </p>
                  <p>
                    Mais informações:{' '}
                    <a
                      href="https://glauciafreitas.taplink.bio/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`text-[#54205F] break-all ${BOOK_LINK_CLASS}`}
                    >
                      https://glauciafreitas.taplink.bio/
                    </a>
                  </p>
                </div>
              </div>

              <BotanicalDivider className="my-12 justify-start" />

              <div className="flex flex-wrap items-center gap-4">
                <a
                  href="/livros"
                  onClick={(e) => handleLink(e, '/livros')}
                  className="inline-flex items-center gap-2 rounded-[4px] bg-[#54205F] px-6 py-3 text-sm font-medium text-[#FFFFFF] hover:bg-[#41174A] transition-colors"
                >
                  Conheça os livros
                  <ArrowRight className="w-4 h-4 text-[#78A928]" aria-hidden="true" />
                </a>
                <a
                  href="/artigos"
                  onClick={(e) => handleLink(e, '/artigos')}
                  className="inline-flex items-center justify-center rounded-[4px] border border-[#78A928] px-6 py-3 text-sm font-medium text-[#557A19] hover:bg-[#78A928] hover:text-[#FFFFFF] transition-colors"
                >
                  Ler artigos
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
