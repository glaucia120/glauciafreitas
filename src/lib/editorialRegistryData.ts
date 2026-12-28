import rawRegistry from '../../data/editorial-registry.json';
import {
  EDITORIAL_REGISTRY_SCHEMA_VERSION,
  computeEditorialRegistrySummary,
  filterEditorialRegistryItems,
  validateEditorialRegistry,
  type EditorialContent,
  type EditorialRegistryState,
  type EditorialRegistrySummary,
  type EditorialSyncReport,
} from '../../shared/editorialRegistry.ts';
import type { Category } from '../../shared/types.ts';
import { INITIAL_ARTICLES } from '../data/articles.ts';
import { INITIAL_BOOKS } from '../data/books.ts';
import { INITIAL_CATEGORIES } from '../data/categories.ts';
import { INITIAL_SITE_SETTINGS } from '../data/site.ts';

export interface EditorialRegistrySnapshot {
  schemaVersion: number;
  sourceFile: string;
  items: EditorialContent[];
  summary: EditorialRegistrySummary;
  lastSyncReport: EditorialSyncReport | null;
  validation: {
    valid: boolean;
    errors: string[];
    warnings: string[];
  };
  categories: Category[];
}

const typedState = rawRegistry as unknown as EditorialRegistryState;

/**
 * Loads the Git-versioned public editorial metadata index (data/editorial-registry.json)
 * in strictly read-only mode for static production consultation (zero secrets, zero drafts,
 * zero network writes). Imported only by the lazy AdminPage chunk.
 */
export function getStaticEditorialRegistrySnapshot(params?: {
  type?: string;
  categoryId?: string;
  status?: string;
  search?: string;
}): EditorialRegistrySnapshot {
  const validation = validateEditorialRegistry(typedState, {
    settings: INITIAL_SITE_SETTINGS,
    categories: INITIAL_CATEGORIES,
    articles: INITIAL_ARTICLES,
    books: INITIAL_BOOKS,
  });

  const allItems = Array.isArray(typedState.items) ? typedState.items : [];
  const filtered = params
    ? filterEditorialRegistryItems(allItems, params)
    : allItems;

  return {
    schemaVersion: typedState.schemaVersion ?? EDITORIAL_REGISTRY_SCHEMA_VERSION,
    sourceFile: 'data/editorial-registry.json',
    items: filtered,
    summary: computeEditorialRegistrySummary(typedState),
    lastSyncReport: typedState.lastSyncReport ?? null,
    validation: {
      valid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
    },
    categories: INITIAL_CATEGORIES,
  };
}
