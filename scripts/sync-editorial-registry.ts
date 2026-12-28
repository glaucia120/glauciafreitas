import fs from 'node:fs';
import path from 'node:path';
import {
  EDITORIAL_REGISTRY_SCHEMA_VERSION,
  synchronizeEditorialRegistry,
  validateEditorialRegistry,
  type EditorialRegistryState,
} from '../shared/editorialRegistry.ts';
import { INITIAL_ARTICLES } from '../src/data/articles.ts';
import { INITIAL_BOOKS } from '../src/data/books.ts';
import { INITIAL_CATEGORIES } from '../src/data/categories.ts';
import { INITIAL_SITE_SETTINGS } from '../src/data/site.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REGISTRY_PATH = path.resolve(DATA_DIR, 'editorial-registry.json');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const isDryRun = process.argv.includes('--dry-run');
const isForce = process.argv.includes('--force');

function warnIfStoreDiverges(): void {
  if (!fs.existsSync(STORE_PATH)) return;
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const store = JSON.parse(raw) as {
      articles?: Array<{ id?: string }>;
      books?: Array<{ id?: string }>;
      categories?: Array<{ id?: string }>;
    };
    const compare = (label: string, tsIds: string[], storeIds: string[]) => {
      const a = [...tsIds].sort().join(',');
      const b = [...storeIds].sort().join(',');
      if (a !== b) {
        console.warn(
          `[aviso] Divergência detectada entre src/data (${label}) e data/store.json (backup legado). A sincronização utiliza src/data/*.ts como fonte real versionada.`
        );
      }
    };
    compare(
      'artigos',
      INITIAL_ARTICLES.map((x) => x.id),
      (store.articles || []).map((x) => String(x.id || ''))
    );
    compare(
      'livros',
      INITIAL_BOOKS.map((x) => x.id),
      (store.books || []).map((x) => String(x.id || ''))
    );
    compare(
      'categorias',
      INITIAL_CATEGORIES.map((x) => x.id),
      (store.categories || []).map((x) => String(x.id || ''))
    );
  } catch {
    console.warn('[aviso] Não foi possível inspecionar data/store.json (backup legado).');
  }
}

function readExistingRegistry(): EditorialRegistryState | null {
  if (!fs.existsSync(REGISTRY_PATH)) return null;
  const raw = fs.readFileSync(REGISTRY_PATH, 'utf8');
  return JSON.parse(raw) as EditorialRegistryState;
}

function main(): void {
  warnIfStoreDiverges();

  const source = {
    settings: INITIAL_SITE_SETTINGS,
    categories: INITIAL_CATEGORIES,
    articles: INITIAL_ARTICLES,
    books: INITIAL_BOOKS,
  };

  let existing: EditorialRegistryState | null = null;
  try {
    existing = readExistingRegistry();
  } catch (err) {
    console.error(
      `[erro] Falha ao ler data/editorial-registry.json: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }

  const { state, report } = synchronizeEditorialRegistry({
    existing,
    source,
  });

  const nextState: EditorialRegistryState = {
    schemaVersion: EDITORIAL_REGISTRY_SCHEMA_VERSION,
    items: state.items,
    lastSyncedAt: state.lastSyncedAt,
    lastSyncReport: state.lastSyncReport,
  };

  const validation = validateEditorialRegistry(nextState, source);
  if (!validation.valid) {
    console.error('[erro] Validação crítica falhou. Nenhum arquivo foi alterado:');
    for (const msg of validation.errors) {
      console.error(`  - ${msg}`);
    }
    process.exit(1);
  }

  const hasStructuralChanges =
    !existing ||
    report.created > 0 ||
    report.updated > 0 ||
    report.archivedMissing > 0 ||
    existing.schemaVersion !== EDITORIAL_REGISTRY_SCHEMA_VERSION;

  console.log('=== Relatório de Sincronização — Registro Editorial ===');
  console.log(`Modo: ${isDryRun ? 'simulação (--dry-run)' : 'local controlado'}`);
  console.log(`Versão do esquema: v${EDITORIAL_REGISTRY_SCHEMA_VERSION}`);
  console.log(
    `Encontrados na origem: ${report.found} (páginas: ${report.foundByType.page}, categorias: ${report.foundByType.category}, livros: ${report.foundByType.book}, artigos: ${report.foundByType.article})`
  );
  console.log(
    `Novos: ${report.created} | Atualizados: ${report.updated} | Sem alterações: ${report.unchanged} | Arquivados (ausentes): ${report.archivedMissing}`
  );
  console.log(
    `Duplicações: ${report.duplicates.length} | Inconsistências: ${report.inconsistencies.length}`
  );

  if (validation.warnings.length > 0) {
    console.log('Avisos:');
    for (const w of validation.warnings) {
      console.log(`  - ${w}`);
    }
  }

  if (!hasStructuralChanges && !isForce) {
    console.log(
      'Resultado: nenhuma alteração estrutural ou de metadados. data/editorial-registry.json foi mantido intacto (idempotente).'
    );
    return;
  }

  if (isDryRun) {
    console.log('Arquivo que seria atualizado: data/editorial-registry.json (não gravado em --dry-run).');
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = `${REGISTRY_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(nextState, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, REGISTRY_PATH);

  console.log('Arquivo atualizado: data/editorial-registry.json');
  console.log(
    'Próximo passo: revise o diff (git diff data/editorial-registry.json) antes de realizar commit e envio ao GitHub.'
  );
}

main();
