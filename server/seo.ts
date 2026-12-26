import { CATEGORY_EDITORIAL_CONTENT } from '../shared/categoryEditorial.ts';
import type { HomeArticleCardPayload } from '../shared/homeArticles.ts';
import {
  selectHomeFeaturedArticles,
  toHomeArticleCardPayload,
} from '../shared/homeArticles.ts';
import type { Article } from '../shared/types.ts';
import type { DataStore } from './store.ts';
import { isArticlePubliclyVisible } from './store.ts';

export interface RouteSeoMeta {
  status: number;
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: string;
  ogImage: string;
  ogTitle?: string;
  ogDescription?: string;
  ogSiteName?: string;
  ogLocale?: string;
  keywords?: string;
  robots: string;
  omitCanonical?: boolean;
  jsonLd: Array<Record<string, unknown>>;
  homeFeaturedPayload?: HomeArticleCardPayload[];
  homeRootHtml?: string;
  preloadImages?: string[];
}

export interface ResolveRouteSeoOptions {
  homeFeaturedArticles?: Article[];
}

function safeDecodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function absUrl(base: string, maybeRelative: string): string {
  if (!maybeRelative) return '';
  if (maybeRelative.startsWith('http://') || maybeRelative.startsWith('https://')) {
    return maybeRelative;
  }
  return `${base}${maybeRelative.startsWith('/') ? '' : '/'}${maybeRelative}`;
}

export function resolveRouteSeo(
  rawPathname: string,
  store: DataStore,
  options: ResolveRouteSeoOptions = {}
): RouteSeoMeta {
  const base = (store.settings.canonical_url || 'https://glauciafreitas.vercel.app').replace(
    /\/+$/,
    ''
  );
  const pathname = (rawPathname || '/').replace(/\/+$/, '') || '/';
  const defaultOg = absUrl(base, store.settings.default_og_image_url);
  const now = Date.now();

  if (pathname === '/') {
    const featuredArticles =
      options.homeFeaturedArticles ??
      selectHomeFeaturedArticles(store.articles, store.categories, { nowMs: now });
    const homeFeaturedPayload = featuredArticles.map(toHomeArticleCardPayload);
    const categoryById = new Map(store.categories.map((c) => [c.id, c.name]));

    const articlesHtml = featuredArticles
      .map((article) => {
        const catName = escapeAttr(categoryById.get(article.category_id) || 'Reflexões');
        const safeHref = escapeAttr(`/artigos/${article.slug}`);
        const safeTitle = escapeAttr(article.title);
        const safeExcerpt = escapeAttr(article.excerpt);
        const safeAlt = escapeAttr(article.featured_image_alt || article.title);
        const safeImg = escapeAttr(article.featured_image_url);
        return `<article><a href="${safeHref}"><img src="${safeImg}" alt="${safeAlt}" /></a><p>${catName}</p><h3><a href="${safeHref}">${safeTitle}</a></h3><p>${safeExcerpt}</p><a href="${safeHref}">Continuar lendo</a></article>`;
      })
      .join('');

    const homeRootHtml = `<main class="gf-ssr"><section><h1>Cuidar de si é o começo de uma vida melhor.</h1><p>Livros e reflexões sobre bem-estar, autoconhecimento e desenvolvimento pessoal para inspirar escolhas mais conscientes e uma vida com mais equilíbrio.</p><div class="gf-ssr-actions"><a class="gf-ssr-btn" href="/livros">Conheça os livros</a> <a class="gf-ssr-btn-alt" href="/sobre-glaucia-freitas">Sobre a autora</a></div></section><section><h2>Livros e artigos sobre bem-estar, autoconhecimento e desenvolvimento pessoal</h2><p>Conhecimento, reflexão e pequenas mudanças podem abrir novos caminhos para quem deseja compreender melhor suas emoções, desenvolver hábitos saudáveis e fazer escolhas mais conscientes.</p><p>No site de Glaucia Freitas, você encontra livros e conteúdos informativos sobre saúde emocional, emagrecimento consciente, qualidade de vida e desenvolvimento pessoal. São diferentes perspectivas sobre temas que fazem parte da vida cotidiana, com explicações acessíveis e orientações que ajudam a transformar conhecimento em atitudes possíveis.</p></section><section><h2>Ideias e informações para aplicar à vida cotidiana</h2><p><a href="/artigos">Todos os artigos</a></p>${articlesHtml}</section></main>`;

    const jsonLd: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: store.settings.brand_name,
        url: `${base}/`,
        description: store.settings.seo_default_description,
        inLanguage: 'pt-BR',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: 'Glaucia Freitas',
        url: `${base}/sobre-glaucia-freitas`,
        description: store.settings.institutional_description,
      },
    ];

    if (featuredArticles.length > 0) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Artigos recentes',
        itemListElement: featuredArticles.map((article, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: article.title,
          description: article.excerpt,
          url: `${base}/artigos/${article.slug}`,
        })),
      });
    }

    return {
      status: 200,
      title: store.settings.seo_default_title,
      description: store.settings.seo_default_description,
      canonicalUrl: `${base}/`,
      ogType: 'website',
      ogImage: defaultOg,
      ogTitle: store.settings.seo_default_title,
      ogDescription: store.settings.seo_default_description,
      ogSiteName: 'Glaucia Freitas',
      ogLocale: 'pt_BR',
      robots: 'index, follow',
      jsonLd,
      homeFeaturedPayload,
      homeRootHtml,
      preloadImages: ['/src/assets/images/hero_mountains_nature_1798147553005.jpg'],
    };
  }

  if (pathname === '/livros') {
    const publishedBooks = [...store.books]
      .filter((b) => b.status === 'published')
      .sort((a, b) => a.display_order - b.display_order);
    const booksTitle = 'Livros de Glaucia Freitas | Bem-Estar e Desenvolvimento Pessoal';
    const booksDescription =
      'Livros de Glaucia Freitas sobre emagrecimento consciente, saúde emocional, autoconhecimento e bem-estar. Conheça as obras e descubra novas perspectivas.';
    const booksKeywords =
      'livros de desenvolvimento pessoal, livros de Glaucia Freitas, livros sobre bem-estar, livros sobre saúde emocional, livros sobre autoconhecimento, livros sobre emagrecimento consciente, livros de qualidade de vida';
    return {
      status: 200,
      title: booksTitle,
      description: booksDescription,
      keywords: booksKeywords,
      canonicalUrl: `${base}/livros`,
      ogType: 'website',
      ogTitle: booksTitle,
      ogDescription: booksDescription,
      ogSiteName: 'Glaucia Freitas',
      ogLocale: 'pt_BR',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: booksTitle,
          description: booksDescription,
          url: `${base}/livros`,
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
          name: 'Livros de Glaucia Freitas',
          url: `${base}/livros`,
          numberOfItems: publishedBooks.length,
          itemListElement: publishedBooks.map((book, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: book.title,
            url: `${base}/livros/${book.slug}`,
          })),
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
            { '@type': 'ListItem', position: 2, name: 'Livros', item: `${base}/livros` },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/livros/')) {
    const slug = safeDecodeSegment(pathname.slice('/livros/'.length));
    const book = slug
      ? store.books.find((b) => b.slug === slug && b.status === 'published')
      : undefined;
    if (book) {
      return {
        status: 200,
        title: `${book.title} | Glaucia Freitas`,
        description: book.short_description || book.commercial_description.slice(0, 155),
        canonicalUrl: `${base}/livros/${book.slug}`,
        ogType: 'book',
        ogImage: absUrl(base, book.cover_url) || defaultOg,
        robots: 'index, follow',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Book',
            name: book.title,
            alternateName: book.subtitle,
            description: book.commercial_description,
            genre: book.category,
            inLanguage: 'pt-BR',
            url: `${base}/livros/${book.slug}`,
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
              { '@type': 'ListItem', position: 2, name: 'Livros', item: `${base}/livros` },
              {
                '@type': 'ListItem',
                position: 3,
                name: book.title,
                item: `${base}/livros/${book.slug}`,
              },
            ],
          },
        ],
      };
    }
  }

  if (pathname === '/categorias') {
    const categoriesTitle = 'Categorias de Conteúdo | Bem-Estar e Desenvolvimento Pessoal';
    const categoriesDescription =
      'Explore categorias sobre emagrecimento saudável, ansiedade, saúde emocional, bem-estar, qualidade de vida e autoconhecimento. Encontre artigos e reflexões de Glaucia Freitas.';
    const categoriesKeywords =
      'categorias de desenvolvimento pessoal, artigos sobre bem-estar, emagrecimento e hábitos saudáveis, ansiedade e saúde emocional, qualidade de vida, autoconhecimento, desenvolvimento pessoal, hábitos saudáveis, bem-estar integrativo';
    const pageUrl = `${base}/categorias`;
    const categoryDescriptions: Record<string, string> = {
      'emagrecimento-e-habitos-saudaveis':
        'Conteúdos sobre alimentação equilibrada, emagrecimento consciente e construção de hábitos sustentáveis para uma rotina mais saudável.',
      'ansiedade-e-saude-emocional':
        'Reflexões sobre ansiedade, emoções, sobrecarga mental e práticas de cuidado emocional no cotidiano.',
      'bem-estar-e-qualidade-de-vida':
        'Ideias sobre equilíbrio, propósito, presença, descanso e escolhas que contribuem para uma vida com mais qualidade.',
      'autoconhecimento-e-desenvolvimento-pessoal':
        'Conteúdos para compreender comportamentos, reconhecer valores pessoais e desenvolver escolhas mais conscientes.',
    };
    const orderedCategories = [...store.categories].sort(
      (a, b) => a.display_order - b.display_order
    );
    const publishedBooks = [...store.books]
      .filter((b) => b.status === 'published' && b.slug.trim())
      .sort((a, b) => a.display_order - b.display_order);
    const publishedArticles = [...store.articles]
      .filter((a) => isArticlePubliclyVisible(a, now))
      .sort((a, b) => {
        const ta = new Date(a.published_at || a.created_at).getTime();
        const tb = new Date(b.published_at || b.created_at).getTime();
        return tb - ta;
      });

    const categoriesHtml = orderedCategories
      .map((cat) => {
        const desc = categoryDescriptions[cat.slug] || cat.description;
        const count = publishedArticles.filter((a) => a.category_id === cat.id).length;
        const countLabel =
          count === 0
            ? 'Nenhum artigo publicado no momento'
            : count === 1
              ? '1 artigo publicado'
              : `${count} artigos publicados`;
        const href = escapeAttr(`/categorias/${encodeURIComponent(cat.slug)}`);
        return `<article><p>${escapeAttr(countLabel)}</p><h3><a href="${href}">${escapeAttr(cat.name)}</a></h3><p>${escapeAttr(desc)}</p><a href="${href}">Explorar categoria</a></article>`;
      })
      .join('');

    const groupedArticlesHtml = orderedCategories
      .map((cat) => {
        const groupArts = publishedArticles.filter((a) => a.category_id === cat.id);
        const catHref = escapeAttr(`/categorias/${encodeURIComponent(cat.slug)}`);
        const itemsHtml =
          groupArts.length > 0
            ? groupArts
                .map((art) => {
                  const artHref = escapeAttr(`/artigos/${encodeURIComponent(art.slug)}`);
                  return `<article><h4><a href="${artHref}">${escapeAttr(art.title)}</a></h4><p>${escapeAttr(art.excerpt)}</p><a href="${artHref}">Ler artigo</a></article>`;
                })
                .join('')
            : '<p>Nenhum artigo publicado nesta categoria no momento.</p>';
        return `<div><h3><a href="${catHref}">${escapeAttr(cat.name)}</a></h3>${itemsHtml}</div>`;
      })
      .join('');

    const booksHtml = publishedBooks
      .map((book) => {
        const bookHref = escapeAttr(`/livros/${encodeURIComponent(book.slug)}`);
        return `<li><a href="${bookHref}">${escapeAttr(book.title)}</a></li>`;
      })
      .join('');

    const categoriesRootHtml = `<main class="gf-ssr"><section><nav aria-label="Caminho de navegação"><a href="/">Início</a> / <span>Categorias</span></nav><h1>Explore os temas e encontre conteúdos para sua jornada</h1><p>Cada pessoa vive momentos diferentes e encontra suas próprias perguntas ao longo da vida. Por isso, os conteúdos de Glaucia Freitas estão organizados em categorias que abordam diferentes aspectos do desenvolvimento pessoal, do bem-estar e da qualidade de vida.</p><p>Aqui você pode explorar reflexões sobre hábitos saudáveis, saúde emocional, autoconhecimento e equilíbrio, encontrando artigos que ajudam a ampliar perspectivas e compreender melhor questões presentes no cotidiano.</p></section><section><h2>Explore os temas e descubra novas perspectivas</h2>${categoriesHtml}</section><section><h2>Descubra os artigos por categoria</h2>${groupedArticlesHtml}</section><section><h2>Diferentes caminhos para uma vida mais consciente</h2><p>O bem-estar envolve diferentes dimensões da experiência humana. Os hábitos que construímos, a maneira como lidamos com nossas emoções, as escolhas que fazemos e a compreensão que desenvolvemos sobre nós mesmos estão relacionados.</p></section><section><h2>Aprofunde seus conhecimentos com os livros de Glaucia Freitas</h2><ul>${booksHtml}</ul><p><a class="gf-ssr-btn" href="/livros">Conheça todos os livros</a></p></section><section><p>Continue explorando os artigos e descubra novas perspectivas sobre os temas que fazem parte da sua vida.</p><p><a class="gf-ssr-btn-alt" href="/artigos">Ver todos os artigos</a></p></section></main>`;

    const jsonLd: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: categoriesTitle,
        description: categoriesDescription,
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
          description: categoryDescriptions[cat.slug] || cat.description,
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
      jsonLd.push({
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

    return {
      status: 200,
      title: categoriesTitle,
      description: categoriesDescription,
      keywords: categoriesKeywords,
      canonicalUrl: pageUrl,
      ogType: 'website',
      ogTitle: categoriesTitle,
      ogDescription: categoriesDescription,
      ogSiteName: 'Glaucia Freitas',
      ogLocale: 'pt_BR',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd,
      homeRootHtml: categoriesRootHtml,
    };
  }

  if (pathname.startsWith('/categorias/')) {
    const slug = safeDecodeSegment(pathname.slice('/categorias/'.length));
    const category = slug ? store.categories.find((c) => c.slug === slug) : undefined;
    if (category) {
      const editorial = CATEGORY_EDITORIAL_CONTENT[category.slug];
      const seoTitle = editorial?.seo_title || `${category.name} | Categorias | Glaucia Freitas`;
      const seoDescription = editorial?.seo_description || category.description;
      const ogImage =
        absUrl(base, editorial?.exclusive_image_url || category.image_url) || defaultOg;
      const keywords = editorial ? editorial.keywords.join(', ') : undefined;
      const categoryArticles = store.articles
        .filter((a) => a.category_id === category.id && isArticlePubliclyVisible(a, now))
        .sort(
          (a, b) =>
            new Date(b.published_at || b.created_at).getTime() -
            new Date(a.published_at || a.created_at).getTime()
        );
      const jsonLd: Array<Record<string, unknown>> = [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: category.name,
          description: seoDescription,
          url: `${base}/categorias/${category.slug}`,
          image: ogImage || undefined,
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
      if (editorial && categoryArticles.length > 0) {
        jsonLd.push({
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: `Artigos em ${category.name}`,
          itemListElement: categoryArticles.map((art, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: art.title,
            description: art.excerpt,
            url: `${base}/artigos/${art.slug}`,
          })),
        });
      }
      return {
        status: 200,
        title: seoTitle,
        description: seoDescription,
        canonicalUrl: `${base}/categorias/${category.slug}`,
        ogType: 'website',
        ogImage,
        ogTitle: seoTitle,
        ogDescription: seoDescription,
        ogSiteName: 'Glaucia Freitas',
        ogLocale: 'pt_BR',
        keywords,
        robots: 'index, follow',
        jsonLd,
      };
    }
  }

  if (pathname === '/artigos') {
    const publishedArticles = [...store.articles]
      .filter((a) => isArticlePubliclyVisible(a, now))
      .sort((a, b) => {
        const ta = new Date(a.published_at || a.created_at).getTime();
        const tb = new Date(b.published_at || b.created_at).getTime();
        return tb - ta;
      });
    const articlesTitle = 'Artigos sobre Bem-Estar, Saúde Emocional e Autoconhecimento';
    const articlesDescription =
      'Leia artigos sobre hábitos saudáveis, emagrecimento consciente, ansiedade, saúde emocional, bem-estar e autoconhecimento. Encontre reflexões e orientações para o dia a dia.';
    const articlesKeywords =
      'artigos sobre bem-estar, artigos sobre desenvolvimento pessoal, artigos sobre saúde emocional, artigos sobre autoconhecimento, hábitos saudáveis, emagrecimento consciente, qualidade de vida, equilíbrio emocional, bem-estar e saúde';
    const pageUrl = `${base}/artigos`;

    const categoriesLinksHtml = store.categories
      .map(
        (cat) =>
          `<li><a href="${escapeAttr(`/categorias/${cat.slug}`)}">${escapeAttr(cat.name)}</a></li>`
      )
      .join('');
    const articlesLinksHtml = publishedArticles
      .map(
        (art) =>
          `<article><h3><a href="${escapeAttr(`/artigos/${art.slug}`)}">${escapeAttr(art.title)}</a></h3><p>${escapeAttr(art.excerpt)}</p><a href="${escapeAttr(`/artigos/${art.slug}`)}">Continuar lendo</a></article>`
      )
      .join('');
    const articlesRootHtml = `<main class="gf-ssr"><section><h1>Artigos e reflexões</h1><p>Conteúdos informativos sobre hábitos saudáveis, equilíbrio emocional, bem-estar e autoconhecimento.</p></section><section><h2>Explore os temas dos artigos</h2><ul>${categoriesLinksHtml}</ul></section><section><h2>Artigos publicados</h2>${articlesLinksHtml}</section><section><h2>Conheça também os livros de Glaucia Freitas</h2><p><a class="gf-ssr-btn" href="/livros">Conheça os livros</a></p></section></main>`;

    const jsonLd: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Artigos e reflexões',
        description: articlesDescription,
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

    if (publishedArticles.length > 0) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Artigos e reflexões',
        url: pageUrl,
        numberOfItems: publishedArticles.length,
        itemListElement: publishedArticles.map((art, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: art.title,
          url: `${base}/artigos/${art.slug}`,
        })),
      });
    }

    return {
      status: 200,
      title: articlesTitle,
      description: articlesDescription,
      keywords: articlesKeywords,
      canonicalUrl: pageUrl,
      ogType: 'website',
      ogTitle: articlesTitle,
      ogDescription: articlesDescription,
      ogSiteName: 'Glaucia Freitas',
      ogLocale: 'pt_BR',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd,
      homeRootHtml: articlesRootHtml,
    };
  }

  if (pathname.startsWith('/artigos/')) {
    const slug = safeDecodeSegment(pathname.slice('/artigos/'.length));
    const article = slug
      ? store.articles.find((a) => a.slug === slug && isArticlePubliclyVisible(a, now))
      : undefined;
    if (article) {
      return {
        status: 200,
        title: article.seo_title || `${article.title} | Glaucia Freitas`,
        description: article.seo_description || article.excerpt,
        canonicalUrl: `${base}/artigos/${article.slug}`,
        ogType: 'article',
        ogImage: absUrl(base, article.featured_image_url) || defaultOg,
        robots: 'index, follow',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: article.title,
            description: article.seo_description || article.excerpt,
            image: absUrl(base, article.featured_image_url) || undefined,
            datePublished: article.published_at || article.created_at,
            dateModified: article.updated_at,
            inLanguage: 'pt-BR',
            author: {
              '@type': 'Person',
              name: article.author_name || 'Glaucia Freitas',
              url: `${base}/sobre-glaucia-freitas`,
            },
            mainEntityOfPage: `${base}/artigos/${article.slug}`,
          },
        ],
      };
    }
  }

  if (pathname === '/sobre-glaucia-freitas') {
    const aboutTitle = 'Sobre Glaucia Freitas | Escritora e Desenvolvimento Pessoal';
    const aboutDescription =
      'Conheça Glaucia Freitas, escritora e pesquisadora independente. Descubra seus livros e artigos sobre bem-estar, saúde emocional e desenvolvimento pessoal.';
    const aboutKeywords =
      'Glaucia Freitas, escritora de desenvolvimento pessoal, livros de Glaucia Freitas, pesquisadora independente, livros sobre bem-estar, saúde emocional, autoconhecimento, bem-estar integrativo, qualidade de vida';
    const authorDescription =
      'Glaucia Freitas é escritora e pesquisadora independente, dedicada a temas relacionados ao desenvolvimento pessoal, ao bem-estar, à saúde emocional e à qualidade de vida.';
    const pageUrl = `${base}/sobre-glaucia-freitas`;
    return {
      status: 200,
      title: aboutTitle,
      description: aboutDescription,
      keywords: aboutKeywords,
      canonicalUrl: pageUrl,
      ogType: 'profile',
      ogTitle: aboutTitle,
      ogDescription: aboutDescription,
      ogSiteName: 'Glaucia Freitas',
      ogLocale: 'pt_BR',
      ogImage: absUrl(base, store.settings.author_photo_url) || defaultOg,
      robots: 'index, follow',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'ProfilePage',
          name: 'Sobre Glaucia Freitas',
          description: aboutDescription,
          url: pageUrl,
          inLanguage: 'pt-BR',
          mainEntity: {
            '@type': 'Person',
            name: 'Glaucia Freitas',
            url: `${base}/`,
            description: authorDescription,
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
      ],
    };
  }

  if (pathname === '/contato') {
    return {
      status: 200,
      title: 'Contato | Glaucia Freitas',
      description:
        'Entre em contato com a equipe editorial de Glaucia Freitas para dúvidas sobre os livros, parcerias ou mensagens de leitores.',
      canonicalUrl: `${base}/contato`,
      ogType: 'website',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd: [],
    };
  }

  if (pathname === '/politica-de-privacidade') {
    return {
      status: 200,
      title: 'Política de Privacidade | Glaucia Freitas',
      description:
        'Informações sobre coleta e uso de dados no website oficial da autora Glaucia Freitas.',
      canonicalUrl: `${base}/politica-de-privacidade`,
      ogType: 'website',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd: [],
    };
  }

  if (pathname === '/termos-de-uso') {
    return {
      status: 200,
      title: 'Termos de Uso | Glaucia Freitas',
      description:
        'Termos e condições de navegação e uso dos conteúdos do site oficial de Glaucia Freitas.',
      canonicalUrl: `${base}/termos-de-uso`,
      ogType: 'website',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd: [],
    };
  }

  if (pathname === '/mapa-do-site') {
    const sitemapTitle = 'Mapa do Site | Livros, Artigos e Categorias — Glaucia Freitas';
    const sitemapDescription =
      'Encontre todas as páginas, livros, artigos e categorias de Glaucia Freitas em um só lugar. Explore conteúdos sobre bem-estar, saúde emocional e desenvolvimento pessoal.';
    const sitemapKeywords =
      'mapa do site Glaucia Freitas, livros de Glaucia Freitas, artigos sobre bem-estar, artigos sobre saúde emocional, artigos sobre autoconhecimento, emagrecimento consciente, hábitos saudáveis, desenvolvimento pessoal, qualidade de vida';
    const pageUrl = `${base}/mapa-do-site`;

    const mainPages = [
      {
        label: 'Início',
        path: '/',
        description:
          'Conheça o universo de Glaucia Freitas e descubra livros e conteúdos sobre bem-estar e desenvolvimento pessoal.',
      },
      {
        label: 'Sobre Glaucia Freitas',
        path: '/sobre-glaucia-freitas',
        description:
          'Conheça a autora, sua trajetória, sua proposta editorial e os temas que orientam seu trabalho.',
      },
      {
        label: 'Livros',
        path: '/livros',
        description:
          'Conheça as obras de Glaucia Freitas sobre emagrecimento consciente, saúde emocional e bem-estar integrativo.',
      },
      {
        label: 'Artigos e reflexões',
        path: '/artigos',
        description:
          'Explore conteúdos informativos sobre hábitos saudáveis, equilíbrio emocional, qualidade de vida e autoconhecimento.',
      },
    ];
    const institutionalPages = [
      { label: 'Contato', path: '/contato' },
      { label: 'Política de privacidade', path: '/politica-de-privacidade' },
      { label: 'Termos de uso', path: '/termos-de-uso' },
    ];
    const orderedCategories = [...store.categories].sort(
      (a, b) => a.display_order - b.display_order
    );
    const publishedArticles = [...store.articles]
      .filter((a) => isArticlePubliclyVisible(a, now))
      .sort((a, b) => {
        const ta = new Date(a.published_at || a.created_at).getTime();
        const tb = new Date(b.published_at || b.created_at).getTime();
        return tb - ta;
      });
    const publishedBooks = [...store.books]
      .filter((b) => b.status === 'published')
      .sort((a, b) => a.display_order - b.display_order);

    const groupedArticlesHtml = orderedCategories
      .map((cat) => {
        const catArts = publishedArticles.filter((a) => a.category_id === cat.id);
        const itemsHtml =
          catArts.length > 0
            ? catArts
                .map(
                  (a) =>
                    `<article><h4><a href="${escapeAttr(`/artigos/${encodeURIComponent(a.slug)}`)}">${escapeAttr(a.title)}</a></h4><p>${escapeAttr(a.excerpt)}</p></article>`
                )
                .join('')
            : '<p>Nenhum artigo publicado nesta categoria no momento.</p>';
        return `<div><h3><a href="${escapeAttr(`/categorias/${encodeURIComponent(cat.slug)}`)}">${escapeAttr(cat.name)}</a></h3>${itemsHtml}</div>`;
      })
      .join('');

    const htmlSitemapRoot = `<main class="gf-ssr"><section><nav aria-label="Caminho de navegação"><a href="/">Início</a> / <span>Mapa do Site</span></nav><h1>Mapa do Site: Livros, Artigos e Categorias</h1><p>Explore o universo de Glaucia Freitas e encontre livros, artigos e conteúdos sobre bem-estar, saúde emocional, hábitos saudáveis e desenvolvimento pessoal. Navegue pelas categorias, descubra novas perspectivas e encontre os assuntos que mais despertam seu interesse.</p></section><section><h2>O que você gostaria de encontrar?</h2><p>Pesquise por um assunto, livro ou artigo e encontre rapidamente o conteúdo que procura.</p></section><section><h2>Explore o site</h2><ul>${mainPages
      .map(
        (p) =>
          `<li><a href="${escapeAttr(p.path)}">${escapeAttr(p.label)}</a> — ${escapeAttr(p.description)}</li>`
      )
      .join('')}</ul></section><section><h2>Explore os conteúdos por categoria</h2><p>Os conteúdos estão organizados em categorias para facilitar a descoberta de assuntos relacionados aos seus interesses e às diferentes dimensões do bem-estar.</p><ul>${orderedCategories
      .map(
        (c) =>
          `<li><a href="${escapeAttr(`/categorias/${encodeURIComponent(c.slug)}`)}">${escapeAttr(c.name)}</a></li>`
      )
      .join('')}</ul></section><section><h2>Artigos e reflexões</h2><p>Descubra artigos sobre saúde emocional, emagrecimento consciente, hábitos saudáveis, bem-estar e autoconhecimento. Cada publicação apresenta informações e reflexões para ampliar perspectivas e incentivar escolhas mais conscientes no dia a dia.</p>${groupedArticlesHtml}<a href="/artigos">Ver todos os artigos</a></section><section><h2>Livros de Glaucia Freitas</h2><p>Conheça livros que abordam diferentes dimensões do cuidado pessoal, reunindo reflexões e ferramentas sobre emagrecimento consciente, saúde emocional e bem-estar integrativo.</p><ul>${publishedBooks
      .map(
        (b) =>
          `<li><a href="${escapeAttr(`/livros/${encodeURIComponent(b.slug)}`)}">${escapeAttr(b.title)}</a></li>`
      )
      .join('')}</ul><a href="/livros">Conheça todos os livros</a></section><section><h2>Outras informações</h2><ul>${institutionalPages
      .map((p) => `<li><a href="${escapeAttr(p.path)}">${escapeAttr(p.label)}</a></li>`)
      .join('')}</ul></section></main>`;

    const jsonLd: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Mapa do Site: Livros, Artigos e Categorias',
        description: sitemapDescription,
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
        numberOfItems: mainPages.length,
        itemListElement: mainPages.map((p, idx) => ({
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

    if (publishedArticles.length > 0) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Artigos e reflexões',
        url: pageUrl,
        numberOfItems: publishedArticles.length,
        itemListElement: publishedArticles.map((a, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: a.title,
          url: `${base}/artigos/${encodeURIComponent(a.slug)}`,
        })),
      });
    }

    if (publishedBooks.length > 0) {
      jsonLd.push({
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

    return {
      status: 200,
      title: sitemapTitle,
      description: sitemapDescription,
      keywords: sitemapKeywords,
      canonicalUrl: pageUrl,
      ogType: 'website',
      ogTitle: sitemapTitle,
      ogDescription: sitemapDescription,
      ogSiteName: 'Glaucia Freitas',
      ogLocale: 'pt_BR',
      ogImage: defaultOg,
      robots: 'index, follow',
      jsonLd,
      homeRootHtml: htmlSitemapRoot,
    };
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return {
      status: 200,
      title: 'Painel editorial | Glaucia Freitas',
      description: 'Área restrita de administração de conteúdos.',
      canonicalUrl: `${base}/admin`,
      ogType: 'website',
      ogImage: defaultOg,
      robots: 'noindex, nofollow',
      jsonLd: [],
    };
  }

  const notFoundTitle = 'Página não encontrada | Glaucia Freitas';
  const notFoundDescription =
    'A página que você procura não foi encontrada. Explore os livros, artigos e conteúdos de Glaucia Freitas.';
  const categoryById = new Map(store.categories.map((c) => [c.id, c.name]));
  const eligibleArticles = store.articles.filter((a) => isArticlePubliclyVisible(a, now));
  const recommendedArticles = selectHomeFeaturedArticles(eligibleArticles, store.categories, {
    nowMs: now,
  });
  const recommendedHtml =
    recommendedArticles.length > 0
      ? `<section><h2>Talvez você também goste</h2>${recommendedArticles
          .map((article) => {
            const catName = escapeAttr(categoryById.get(article.category_id) || 'Reflexões');
            const href = escapeAttr(`/artigos/${encodeURIComponent(article.slug)}`);
            return `<article><p>${catName}</p><h3><a href="${href}">${escapeAttr(article.title)}</a></h3><p>${escapeAttr(article.excerpt)}</p><a href="${href}">Continuar lendo</a></article>`;
          })
          .join('')}</section>`
      : '';
  const notFoundRootHtml = `<main class="gf-ssr"><section class="gf-ssr-center"><p class="gf-ssr-code">404</p><h1>Parece que este caminho mudou...</h1><p>A página que você procura não foi encontrada. Mas ainda há muitos caminhos para descobrir por aqui.</p></section><section><h2>Por onde você gostaria de começar?</h2><div class="gf-ssr-actions"><a class="gf-ssr-btn" href="/">Voltar ao início</a><a class="gf-ssr-btn-alt" href="/livros">Conhecer os livros</a><a class="gf-ssr-btn-alt" href="/artigos">Explorar os artigos</a></div></section><section><h2>O que você gostaria de encontrar?</h2><p>Pesquise assuntos e descubra artigos que podem ajudar você a encontrar novas perspectivas.</p></section>${recommendedHtml}<section><h2>Quer explorar outros conteúdos?</h2><p>Consulte o mapa do site e encontre todas as páginas, categorias, livros e artigos publicados por Glaucia Freitas.</p><p><a href="/mapa-do-site">Ver todos os conteúdos</a></p><p>&ldquo;Nem todo caminho leva ao destino esperado. Mas sempre é possível encontrar uma nova direção.&rdquo;</p></section></main>`;

  return {
    status: 404,
    title: notFoundTitle,
    description: notFoundDescription,
    canonicalUrl: '',
    omitCanonical: true,
    ogType: 'website',
    ogTitle: notFoundTitle,
    ogDescription: notFoundDescription,
    ogSiteName: 'Glaucia Freitas',
    ogLocale: 'pt_BR',
    ogImage: defaultOg,
    robots: 'noindex, nofollow',
    jsonLd: [],
    homeRootHtml: notFoundRootHtml,
  };
}

export function injectSeoIntoHtml(html: string, meta: RouteSeoMeta): string {
  const safeTitle = escapeAttr(meta.title);
  const safeDesc = escapeAttr(meta.description);
  const safeOgTitle = escapeAttr(meta.ogTitle || meta.title);
  const safeOgDesc = escapeAttr(meta.ogDescription || meta.description);
  const safeOgSiteName = escapeAttr(meta.ogSiteName || 'Glaucia Freitas');
  const safeOgLocale = escapeAttr(meta.ogLocale || 'pt_BR');
  const safeCanonical = escapeAttr(meta.canonicalUrl);
  const safeOgImage = escapeAttr(meta.ogImage);
  const safeOgType = escapeAttr(meta.ogType);
  const safeRobots = escapeAttr(meta.robots);

  let output = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"[^>]*>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(/<meta\s+name="robots"[^>]*>/i, `<meta name="robots" content="${safeRobots}" />`);

  if (meta.keywords) {
    const safeKeywords = escapeAttr(meta.keywords);
    output = output.replace(
      /<meta\s+name="keywords"[^>]*>/i,
      `<meta name="keywords" content="${safeKeywords}" />`
    );
  }

  if (meta.omitCanonical) {
    output = output.replace(/\s*<link\s+rel="canonical"[^>]*>\s*/i, '\n    ');
  } else {
    output = output.replace(
      /<link\s+rel="canonical"[^>]*>/i,
      `<link rel="canonical" href="${safeCanonical}" />`
    );
  }
  output = output
    .replace(
      /<meta\s+property="og:type"[^>]*>/i,
      `<meta property="og:type" content="${safeOgType}" />`
    )
    .replace(
      /<meta\s+property="og:site_name"[^>]*>/i,
      `<meta property="og:site_name" content="${safeOgSiteName}" />`
    )
    .replace(
      /<meta\s+property="og:locale"[^>]*>/i,
      `<meta property="og:locale" content="${safeOgLocale}" />`
    )
    .replace(
      /<meta\s+property="og:title"[^>]*>/i,
      `<meta property="og:title" content="${safeOgTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${safeOgDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"[^>]*>/i,
      `<meta name="twitter:title" content="${safeOgTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"[^>]*>/i,
      `<meta name="twitter:description" content="${safeOgDesc}" />`
    );

  if (meta.omitCanonical) {
    output = output.replace(/\s*<meta\s+property="og:url"[^>]*>\s*/i, '\n    ');
  } else {
    output = output.replace(
      /<meta\s+property="og:url"[^>]*>/i,
      `<meta property="og:url" content="${safeCanonical}" />`
    );
  }

  const extraTags: string[] = [];
  if (safeOgImage) {
    if (/<meta\s+property="og:image"[^>]*>/i.test(output)) {
      output = output.replace(
        /<meta\s+property="og:image"[^>]*>/i,
        `<meta property="og:image" content="${safeOgImage}" />`
      );
    } else {
      extraTags.push(`<meta property="og:image" content="${safeOgImage}" />`);
    }
    if (/<meta\s+name="twitter:image"[^>]*>/i.test(output)) {
      output = output.replace(
        /<meta\s+name="twitter:image"[^>]*>/i,
        `<meta name="twitter:image" content="${safeOgImage}" />`
      );
    } else {
      extraTags.push(`<meta name="twitter:image" content="${safeOgImage}" />`);
    }
  }
  for (const block of meta.jsonLd) {
    const safeJson = JSON.stringify(block).replace(/</g, '\\u003c');
    extraTags.push(`<script type="application/ld+json" data-editorial-jsonld="true">${safeJson}</script>`);
  }

  if (meta.homeFeaturedPayload) {
    const safeHomeJson = JSON.stringify(meta.homeFeaturedPayload).replace(/</g, '\\u003c');
    extraTags.push(
      `<script id="gf-home-articles" type="application/json">${safeHomeJson}</script>`
    );
  }

  if (meta.preloadImages && meta.preloadImages.length > 0) {
    for (const imgHref of meta.preloadImages) {
      if (imgHref && !output.includes(`href="${escapeAttr(imgHref)}"`)) {
        extraTags.push(
          `<link rel="preload" as="image" href="${escapeAttr(imgHref)}" fetchpriority="high" />`
        );
      }
    }
  }

  if (extraTags.length > 0) {
    output = output.replace('</head>', `    ${extraTags.join('\n    ')}\n  </head>`);
  }

  if (meta.homeRootHtml) {
    output = output.replace(
      /<div id="root"><\/div>/i,
      `<div id="root">${meta.homeRootHtml}</div>`
    );
  }

  return output;
}
