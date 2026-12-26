import { useEffect } from 'react';

export interface SeoConfig {
  title: string;
  description: string;
  path: string;
  canonicalBase: string;
  ogType?: 'website' | 'article' | 'book' | 'profile';
  ogImage?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogSiteName?: string;
  ogLocale?: string;
  author?: string;
  keywords?: string;
  noindex?: boolean;
  omitCanonical?: boolean;
  skip?: boolean;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(url: string): void {
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = url;
}

export function usePageSeo(config: SeoConfig): void {
  useEffect(() => {
    if (config.skip) return;
    const base = (config.canonicalBase || 'https://glauciafreitas.vercel.app').replace(/\/+$/, '');
    const normalizedPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
    const canonicalUrl = `${base}${normalizedPath}`;
    const imageUrl = config.ogImage
      ? config.ogImage.startsWith('http')
        ? config.ogImage
        : `${base}${config.ogImage.startsWith('/') ? '' : '/'}${config.ogImage}`
      : '';

    const ogTitle = config.ogTitle || config.title;
    const ogDescription = config.ogDescription || config.description;

    document.title = config.title;
    setMeta('name', 'description', config.description);
    setMeta('name', 'robots', config.noindex ? 'noindex, nofollow' : 'index, follow');
    if (config.author) {
      setMeta('name', 'author', config.author);
    }
    if (config.keywords) {
      setMeta('name', 'keywords', config.keywords);
    }
    if (config.omitCanonical) {
      document.querySelectorAll('link[rel="canonical"]').forEach((node) => node.remove());
    } else {
      setCanonical(canonicalUrl);
    }

    setMeta('property', 'og:type', config.ogType || 'website');
    setMeta('property', 'og:site_name', config.ogSiteName || 'Glaucia Freitas');
    setMeta('property', 'og:locale', config.ogLocale || 'pt_BR');
    setMeta('property', 'og:title', ogTitle);
    setMeta('property', 'og:description', ogDescription);
    setMeta('property', 'og:url', canonicalUrl);
    if (imageUrl) {
      setMeta('property', 'og:image', imageUrl);
      setMeta('name', 'twitter:image', imageUrl);
    }

    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', ogTitle);
    setMeta('name', 'twitter:description', ogDescription);

    // Replace dynamic JSON-LD structured data cleanly
    document.querySelectorAll('script[data-editorial-jsonld="true"]').forEach((node) => node.remove());
    if (config.jsonLd) {
      const items = Array.isArray(config.jsonLd) ? config.jsonLd : [config.jsonLd];
      items.forEach((item) => {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-editorial-jsonld', 'true');
        script.textContent = JSON.stringify(item);
        document.head.appendChild(script);
      });
    }
  }, [
    config.title,
    config.description,
    config.path,
    config.canonicalBase,
    config.ogType,
    config.ogImage,
    config.ogTitle,
    config.ogDescription,
    config.ogSiteName,
    config.ogLocale,
    config.author,
    config.keywords,
    config.noindex,
    config.omitCanonical,
    config.skip,
    config.jsonLd,
  ]);
}
