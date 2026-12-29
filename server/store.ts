import fs from 'fs';
import path from 'path';
import type {
  Article,
  Book,
  Category,
  ContactMessage,
  SiteSettings,
} from '../shared/types.ts';
import {
  EDITORIAL_REGISTRY_SCHEMA_VERSION,
  synchronizeEditorialRegistry,
  validateEditorialRegistry,
  type EditorialRegistryState,
  type EditorialRegistryValidationResult,
} from '../shared/editorialRegistry.ts';
import { INITIAL_ARTICLES } from '../src/data/articles.ts';
import { INITIAL_BOOKS } from '../src/data/books.ts';
import { INITIAL_CATEGORIES } from '../src/data/categories.ts';
import { INITIAL_SITE_SETTINGS } from '../src/data/site.ts';

export interface StoredAdminCredential {
  id: string;
  email: string;
  name: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export interface DataStore {
  books: Book[];
  categories: Category[];
  articles: Article[];
  settings: SiteSettings;
  messages: ContactMessage[];
  adminCredential: StoredAdminCredential | null;
  editorialRegistry?: EditorialRegistryState;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const EDITORIAL_REGISTRY_PATH = path.resolve(DATA_DIR, 'editorial-registry.json');

function createInitialStore(): DataStore {
  return {
    books: INITIAL_BOOKS,
    categories: INITIAL_CATEGORIES,
    articles: INITIAL_ARTICLES,
    settings: INITIAL_SITE_SETTINGS,
    messages: [],
    adminCredential: null,
  };
}

let cachedStore: DataStore | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): DataStore {
  if (cachedStore) return cachedStore;
  ensureDataDir();

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DataStore>;
      cachedStore = {
        books: Array.isArray(parsed.books) ? parsed.books : INITIAL_BOOKS,
        categories: Array.isArray(parsed.categories) ? parsed.categories : INITIAL_CATEGORIES,
        articles: Array.isArray(parsed.articles) ? parsed.articles : INITIAL_ARTICLES,
        settings: parsed.settings
          ? { ...INITIAL_SITE_SETTINGS, ...parsed.settings }
          : INITIAL_SITE_SETTINGS,
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        adminCredential: parsed.adminCredential ?? null,
        ...(parsed.editorialRegistry && Array.isArray(parsed.editorialRegistry.items)
          ? { editorialRegistry: parsed.editorialRegistry }
          : {}),
      };
      return cachedStore;
    } catch {
      // Fallback safely to local seed modules if store file cannot be parsed
    }
  }

  cachedStore = createInitialStore();
  saveStore(cachedStore);
  return cachedStore;
}

export function saveStore(store: DataStore): void {
  ensureDataDir();
  cachedStore = store;
  const tempPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_PATH);
}

/**
 * Clears the in-memory store cache so subsequent reads reload data/store.json from disk
 * after a controlled dual-file update or rollback.
 */
export function invalidateStoreCache(): void {
  cachedStore = null;
}

/**
 * Strictly read-only loader for the Git-versioned data/editorial-registry.json index.
 * Never writes to disk at runtime or mutates data/store.json.
 */
export function readVersionedEditorialRegistry(store: DataStore): {
  state: EditorialRegistryState;
  validation: EditorialRegistryValidationResult;
  sourceFile: 'data/editorial-registry.json' | 'memory-fallback';
} {
  const validationSource = {
    settings: store.settings,
    categories: store.categories,
    articles: store.articles,
    books: store.books,
  };

  if (fs.existsSync(EDITORIAL_REGISTRY_PATH)) {
    try {
      const raw = fs.readFileSync(EDITORIAL_REGISTRY_PATH, 'utf8');
      const parsed = JSON.parse(raw) as EditorialRegistryState;
      const validation = validateEditorialRegistry(parsed, validationSource);
      return {
        state: {
          schemaVersion: parsed.schemaVersion ?? EDITORIAL_REGISTRY_SCHEMA_VERSION,
          items: Array.isArray(parsed.items) ? parsed.items : [],
          lastSyncedAt: parsed.lastSyncedAt ?? null,
          lastSyncReport: parsed.lastSyncReport ?? null,
        },
        validation,
        sourceFile: 'data/editorial-registry.json',
      };
    } catch {
      // Fall through to read-only in-memory snapshot if versioned file is unreadable
    }
  }

  const fallback = synchronizeEditorialRegistry({
    existing: store.editorialRegistry ?? null,
    source: validationSource,
  });
  return {
    state: fallback.state,
    validation: validateEditorialRegistry(fallback.state, validationSource),
    sourceFile: 'memory-fallback',
  };
}

export function isArticlePubliclyVisible(article: Article, nowMs = Date.now()): boolean {
  if (article.status === 'published') return true;
  if (article.status === 'scheduled' && article.published_at) {
    const t = new Date(article.published_at).getTime();
    return !Number.isNaN(t) && t <= nowMs;
  }
  return false;
}
