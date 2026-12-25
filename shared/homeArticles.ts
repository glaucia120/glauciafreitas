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
  previousIds?: string[];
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

export function getArticleComboKey(ids: string[]): string {
  return [...new Set(ids)].sort().join('|');
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function pickWeightedFromPool<T>(
  weightedItems: Array<{ item: T; weight: number }>,
  rng: () => number
): T | null {
  if (weightedItems.length === 0) return null;
  if (weightedItems.length === 1) return weightedItems[0].item;

  const totalWeight = weightedItems.reduce((sum, entry) => sum + entry.weight, 0);
  if (totalWeight <= 0) return weightedItems[0].item;

  let threshold = rng() * totalWeight;
  for (const entry of weightedItems) {
    threshold -= entry.weight;
    if (threshold <= 0) {
      return entry.item;
    }
  }
  return weightedItems[weightedItems.length - 1].item;
}

function pickWeightedArticle(
  candidates: Article[],
  previousIdSet: Set<string>,
  rng: () => number
): Article | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  // Sort newest first so rank 0 gets a moderate recency boost without excluding older articles
  const sorted = [...candidates].sort((a, b) => getArticleTimestamp(b) - getArticleTimestamp(a));
  const hasUnseen = sorted.some((article) => !previousIdSet.has(article.id));

  const weighted = sorted.map((article, rank) => {
    // Gentle recency curve: newest = 1.0, 2nd = 0.80, 3rd = 0.67, 4th = 0.57, 5th = 0.50
    const recencyWeight = 1 / (1 + rank * 0.25);
    const repeatFactor = hasUnseen && previousIdSet.has(article.id) ? 0.55 : 1.0;
    return {
      item: article,
      weight: recencyWeight * repeatFactor,
    };
  });

  return pickWeightedFromPool(weighted, rng);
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

function drawDiverseSelection(
  eligible: Article[],
  byCategoryKey: Map<string, Article[]>,
  previousIdSet: Set<string>,
  rng: () => number,
  seedArticle?: Article
): Article[] {
  const selected: Article[] = [];
  const selectedIds = new Set<string>();
  const usedCategoryKeys = new Set<string>();

  if (seedArticle) {
    selected.push(seedArticle);
    selectedIds.add(seedArticle.id);
    usedCategoryKeys.add(seedArticle.category_id || '__uncategorized__');
  }

  // Pass 1: pick articles from distinct categories chosen dynamically across ALL available categories
  while (selected.length < 3) {
    const categoryEntries: Array<{ item: string; weight: number }> = [];
    for (const [catKey, list] of byCategoryKey.entries()) {
      if (usedCategoryKeys.has(catKey)) continue;
      const available = list.filter((a) => !selectedIds.has(a.id));
      if (available.length === 0) continue;
      const hasUnseen = available.some((a) => !previousIdSet.has(a.id));
      // Mild preference toward categories containing an article not shown in the last combo,
      // while keeping every category genuinely eligible on every draw.
      const weight = hasUnseen ? 1.35 : 1.0;
      categoryEntries.push({ item: catKey, weight });
    }

    if (categoryEntries.length === 0) break;

    const chosenCatKey = pickWeightedFromPool(categoryEntries, rng);
    if (!chosenCatKey) break;

    const pool = (byCategoryKey.get(chosenCatKey) || []).filter((a) => !selectedIds.has(a.id));
    const chosenArticle = pickWeightedArticle(pool, previousIdSet, rng);
    if (!chosenArticle) break;

    selected.push(chosenArticle);
    selectedIds.add(chosenArticle.id);
    usedCategoryKeys.add(chosenCatKey);
  }

  // Pass 2: if fewer than 3 distinct categories have remaining articles, backfill from eligible pool
  while (selected.length < 3) {
    const remaining = eligible.filter((a) => !selectedIds.has(a.id));
    const chosenArticle = pickWeightedArticle(remaining, previousIdSet, rng);
    if (!chosenArticle) break;
    selected.push(chosenArticle);
    selectedIds.add(chosenArticle.id);
  }

  return shuffleInPlace(selected, rng);
}

/**
 * Selects up to 3 published articles for the Home page with:
 * - Dynamic eligibility over ALL published articles (no hardcoded IDs, titles, or category locks).
 * - Automatic inclusion of future published articles and exclusion of drafts/unpublished items.
 * - Diversity across all available categories whenever enough exist.
 * - Moderate recency preference while keeping older articles eligible.
 * - Guaranteed avoidance of repeating the exact previous combination when alternatives exist.
 */
export function selectHomeFeaturedArticles(
  articles: Article[],
  categories: Category[],
  options: HomeArticleSelectionOptions = {}
): Article[] {
  const nowMs = options.nowMs ?? Date.now();
  const rng = options.rng ?? Math.random;

  // Deduplicate defensively by article ID and exclude drafts / future scheduled articles
  const seenIds = new Set<string>();
  const eligible: Article[] = [];
  for (const article of articles) {
    if (!article || !article.id || seenIds.has(article.id)) continue;
    if (!isEligiblePublishedArticle(article, nowMs)) continue;
    seenIds.add(article.id);
    eligible.push(article);
  }

  if (eligible.length === 0) return [];
  if (eligible.length <= 3) {
    return shuffleInPlace([...eligible], rng);
  }

  // Resolve previous selection IDs from either previousIds or previousSlugs
  const previousIds: string[] = [];
  if (Array.isArray(options.previousIds) && options.previousIds.length > 0) {
    previousIds.push(...options.previousIds);
  } else if (Array.isArray(options.previousSlugs) && options.previousSlugs.length > 0) {
    const slugToId = new Map(eligible.map((a) => [a.slug, a.id]));
    for (const slug of options.previousSlugs) {
      const id = slugToId.get(slug);
      if (id) previousIds.push(id);
    }
  }

  const previousIdSet = new Set(previousIds);
  const previousComboKey =
    previousIds.length === 3 ? getArticleComboKey(previousIds) : '';

  // Keep category metadata map ready while grouping dynamically by actual article.category_id
  const knownCategoryIds = new Set(categories.map((c) => c.id));
  const byCategoryKey = new Map<string, Article[]>();
  for (const article of eligible) {
    const catKey =
      article.category_id && (knownCategoryIds.size === 0 || knownCategoryIds.has(article.category_id))
        ? article.category_id
        : article.category_id || '__uncategorized__';
    const list = byCategoryKey.get(catKey) || [];
    list.push(article);
    byCategoryKey.set(catKey, list);
  }

  // Controlled random retry: avoid returning the exact same 3-article combination consecutively
  const MAX_ATTEMPTS = 24;
  let candidate: Article[] = [];
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    candidate = drawDiverseSelection(eligible, byCategoryKey, previousIdSet, rng);
    if (
      !previousComboKey ||
      getArticleComboKey(candidate.map((a) => a.id)) !== previousComboKey
    ) {
      return candidate;
    }
  }

  // Guaranteed fallback when eligible.length > 3: seed with an article not in the previous combo
  const unseenArticles = eligible.filter((a) => !previousIdSet.has(a.id));
  if (unseenArticles.length > 0) {
    const seed = unseenArticles[Math.floor(rng() * unseenArticles.length)];
    return drawDiverseSelection(eligible, byCategoryKey, previousIdSet, rng, seed);
  }

  return candidate;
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
