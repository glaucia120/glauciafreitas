import fs from 'node:fs';
import path from 'node:path';
import {
  validateEditorialRegistry,
  type EditorialRegistryState,
} from '../shared/editorialRegistry.ts';
import { INITIAL_ARTICLES } from '../src/data/articles.ts';
import { INITIAL_BOOKS } from '../src/data/books.ts';
import { INITIAL_CATEGORIES } from '../src/data/categories.ts';
import { INITIAL_SITE_SETTINGS } from '../src/data/site.ts';

const REGISTRY_PATH = path.resolve(process.cwd(), 'data', 'editorial-registry.json');

function main(): void {
  if (!fs.existsSync(REGISTRY_PATH)) {
    console.error(
      '[erro] Arquivo data/editorial-registry.json não encontrado. Execute "npm run registry:sync" localmente e faça commit do arquivo.'
    );
    process.exit(1);
  }

  let parsed: unknown;
  try {
    const raw = fs.readFileSync(REGISTRY_PATH, 'utf8');
    parsed = JSON.parse(raw);
  } catch (err) {
    console.error(
      `[erro] data/editorial-registry.json contém JSON inválido: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }

  const result = validateEditorialRegistry(parsed as EditorialRegistryState, {
    settings: INITIAL_SITE_SETTINGS,
    categories: INITIAL_CATEGORIES,
    articles: INITIAL_ARTICLES,
    books: INITIAL_BOOKS,
  });

  if (result.warnings.length > 0) {
    console.warn('[aviso] Alertas do Registro Editorial:');
    for (const w of result.warnings) {
      console.warn(`  - ${w}`);
    }
  }

  if (!result.valid) {
    console.error('[erro] Validação do Registro Editorial falhou:');
    for (const e of result.errors) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }

  const { summary } = result;
  console.log(
    `[ok] Registro Editorial válido: ${summary.total} registros (páginas: ${summary.totalPages}, categorias: ${summary.totalCategories}, livros: ${summary.totalBooks}, artigos: ${summary.totalArticles}).`
  );
}

main();
