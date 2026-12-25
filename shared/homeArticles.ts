import type { Article, Category } from './types.ts';

export const HOME_CATEGORY_SLOTS = {
  emagrecimento: 'emagrecimento-e-habitos-saudaveis',
  ansiedade: 'ansiedade-e-saude-emocional',
  bemEstar: 'bem-estar-e-qualidade-de-vida',
  autoconhecimento: 'autoconhecimento-e-desenvolvimento-pessoal',
} as const;

export type ThirdSlotPreference = 'bem-estar' | 'autoconhecimento';

export interface HomeArticleSelectionOptions {
  nowMs?: number;
  previousSlugs?: string[];
  thirdSlotPreference?: ThirdSlotPreference;
  rng?: () => number;
}

export interface HomeArticleCardPayload {
  id: string;
  title: string;
  subtitle: string;
  slug: string;
  excerpt: string;
  featured_image_url: string;
  featured_image_alt?: string;
  category_id: string;
  author_name: string;
  published_at: string | null;
  status: Article['status'];
  created_at: string;
  updated_at: string;
}

export function isEligiblePublishedArticle(article: Article, nowMs = Date.now()): boolean {
  if (article.status === 'published') return true;
  if (article.status === 'scheduled' && article.published_at) {
    const t = new Date(article.published_at).getTime();
    return !Number.isNaN(t) && t <= nowMs;
  }
  return false;
}

function getArticleTimestamp(article: Article): number {
  const raw = article.published_at || article.created_at;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function pickWeightedArticle(
  candidates: Article[],
  previousSlugSet: Set<string>,
  rng: () => number
): Article | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  // Sort newest first so rank 0 gets the highest moderate recency weight
  const sorted = [...candidates].sort((a, b) => getArticleTimestamp(b) - getArticleTimestamp(a));

  const hasNonPrevious = sorted.some((article) => !previousSlugSet.has(article.slug));

  const weighted = sorted.map((article, rank) => {
    // Moderate recency curve: newest = 1.0, 2nd = ~0.69, 3rd = ~0.53, 4th = ~0.43
    const recencyWeight = 1 / (1 + rank * 0.45);
    const repeatFactor =
      hasNonPrevious && previousSlugSet.has(article.slug) ? 0.15 : 1.0;
    return {
      article,
      weight: recencyWeight * repeatFactor,
    };
  });

  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) return sorted[0];

  let threshold = rng() * totalWeight;
  for (const item of weighted) {
    threshold -= item.weight;
    if (threshold <= 0) {
      return item.article;
    }
  }
  return weighted[weighted.length - 1].article;
}

function resolveCategorySlugById(categories: Category[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const cat of categories) {
    map.set(cat.id, cat.slug);
  }
  return map;
}

export function resolveThirdSlotPreference(
  previousSlugs: string[],
  allArticles: Article[],
  categories: Category[],
  fallbackIndex = 0
): ThirdSlotPreference {
  const catSlugById = resolveCategorySlugById(categories);
  const articleBySlug = new Map(allArticles.map((a) => [a.slug, a]));

  let sawBemEstar = false;
  let sawAutoconhecimento = false;
  for (const slug of previousSlugs) {
    const article = articleBySlug.get(slug);
    if (!article) continue;
    const catSlug = catSlugById.get(article.category_id);
    if (catSlug === HOME_CATEGORY_SLOTS.bemEstar) sawBemEstar = true;
    if (catSlug === HOME_CATEGORY_SLOTS.autoconhecimento) sawAutoconhecimento = true;
  }

  if (sawAutoconhecimento && !sawBemEstar) return 'bem-estar';
  if (sawBemEstar && !sawAutoconhecimento) return 'autoconhecimento';
  return fallbackIndex % 2 === 0 ? 'autoconhecimento' : 'bem-estar';
}

/**
 * Selects up to 3 published articles for the Home page with:
 * - Category diversity: 1 Emagrecimento, 1 Ansiedade, and 1 alternating between
 *   Bem-Estar and Autoconhecimento when available.
 * - Moderate recency preference while keeping older articles eligible.
 * - Avoidance of repeating the exact previous selection when alternatives exist.
 * - Flexible backfill so up to 3 articles are returned whenever enough exist.
 */
export function selectHomeFeaturedArticles(
  articles: Article[],
  categories: Category[],
  options: HomeArticleSelectionOptions = {}
): Article[] {
  const nowMs = options.nowMs ?? Date.now();
  const rng = options.rng ?? Math.random;
  const previousSlugs = options.previousSlugs ?? [];
  const previousSlugSet = new Set(previousSlugs);

  const eligible = articles.filter((a) => isEligiblePublishedArticle(a, nowMs));
  if (eligible.length === 0) return [];
  if (eligible.length <= 3) {
    const catSlugById = resolveCategorySlugById(categories);
    const slotOrder = new Map<string, number>([
      [HOME_CATEGORY_SLOTS.emagrecimento, 0],
      [HOME_CATEGORY_SLOTS.ansiedade, 1],
      [HOME_CATEGORY_SLOTS.autoconhecimento, 2],
      [HOME_CATEGORY_SLOTS.bemEstar, 3],
    ]);
    return [...eligible].sort((a, b) => {
      const sa = slotOrder.get(catSlugById.get(a.category_id) || '') ?? 99;
      const sb = slotOrder.get(catSlugById.get(b.category_id) || '') ?? 99;
      if (sa !== sb) return sa - sb;
      return getArticleTimestamp(b) - getArticleTimestamp(a);
    });
  }

  const catSlugById = resolveCategorySlugById(categories);
  const byCatSlug = new Map<string, Article[]>();
  for (const article of eligible) {
    const slug = catSlugById.get(article.category_id) || '';
    const list = byCatSlug.get(slug) || [];
    list.push(article);
    byCatSlug.set(slug, list);
  }

  const selected: Article[] = [];
  const selectedIds = new Set<string>();
  const usedCatSlugs = new Set<string>();

  const tryPickFromCategory = (catSlug: string): boolean => {
    const pool = (byCatSlug.get(catSlug) || []).filter((a) => !selectedIds.has(a.id));
    const chosen = pickWeightedArticle(pool, previousSlugSet, rng);
    if (!chosen) return false;
    selected.push(chosen);
    selectedIds.add(chosen.id);
    usedCatSlugs.add(catSlug);
    return true;
  };

  // Slot 1: Emagrecimento e Hábitos Saudáveis
  tryPickFromCategory(HOME_CATEGORY_SLOTS.emagrecimento);

  // Slot 2: Ansiedade e Saúde Emocional
  tryPickFromCategory(HOME_CATEGORY_SLOTS.ansiedade);

  // Slot 3: Alternate between Bem-Estar e Qualidade de Vida and Autoconhecimento e Desenvolvimento Pessoal
  const preferredThird =
    options.thirdSlotPreference ??
    resolveThirdSlotPreference(previousSlugs, eligible, categories);
  const firstThirdSlug =
    preferredThird === 'bem-estar'
      ? HOME_CATEGORY_SLOTS.bemEstar
      : HOME_CATEGORY_SLOTS.autoconhecimento;
  const secondThirdSlug =
    preferredThird === 'bem-estar'
      ? HOME_CATEGORY_SLOTS.autoconhecimento
      : HOME_CATEGORY_SLOTS.bemEstar;

  if (!tryPickFromCategory(firstThirdSlug)) {
    tryPickFromCategory(secondThirdSlug);
  }

  // Flexible backfill pass 1: prefer categories not yet represented
  while (selected.length < 3) {
    const diversePool = eligible.filter(
      (a) => !selectedIds.has(a.id) && !usedCatSlugs.has(catSlugById.get(a.category_id) || '')
    );
    const chosen = pickWeightedArticle(diversePool, previousSlugSet, rng);
    if (!chosen) break;
    selected.push(chosen);
    selectedIds.add(chosen.id);
    usedCatSlugs.add(catSlugById.get(chosen.category_id) || '');
  }

  // Flexible backfill pass 2: any remaining eligible article (avoids incomplete row)
  while (selected.length < 3) {
    const remaining = eligible.filter((a) => !selectedIds.has(a.id));
    const chosen = pickWeightedArticle(remaining, previousSlugSet, rng);
    if (!chosen) break;
    selected.push(chosen);
    selectedIds.add(chosen.id);
  }

  return selected;
}

export function toHomeArticleCardPayload(article: Article): HomeArticleCardPayload {
  return {
    id: article.id,
    title: article.title,
    subtitle: article.subtitle,
    slug: article.slug,
    excerpt: article.excerpt,
    featured_image_url: article.featured_image_url,
    featured_image_alt: article.featured_image_alt,
    category_id: article.category_id,
    author_name: article.author_name,
    published_at: article.published_at,
    status: article.status,
    created_at: article.created_at,
    updated_at: article.updated_at,
  };
}
