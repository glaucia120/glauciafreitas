import fs from 'node:fs';
import path from 'node:path';
import type { EditorialLinksStore } from '../shared/editorialArchitecture.ts';
import {
  buildConsolidatedBatchPlan,
  validateEditorialBatchesStore,
} from '../shared/editorialBatches.ts';
import {
  sha256Hex,
  type EditorialLinkChangesStore,
} from '../shared/editorialLinkChanges.ts';
import type { EditorialRegistryState } from '../shared/editorialRegistry.ts';
import type { Article } from '../shared/types.ts';

const ROOT = process.cwd();
const ARTICLES_TS_PATH = path.resolve(ROOT, 'src/data/articles.ts');
const STORE_JSON_PATH = path.resolve(ROOT, 'data/store.json');
const REGISTRY_JSON_PATH = path.resolve(ROOT, 'data/editorial-registry.json');
const LINKS_JSON_PATH = path.resolve(ROOT, 'data/editorial-links.json');
const CHANGES_JSON_PATH = path.resolve(ROOT, 'data/editorial-link-changes.json');
const BATCHES_OUT_PATH = path.resolve(ROOT, 'data/editorial-batches.json');

function main() {
  const articlesTsRaw = fs.readFileSync(ARTICLES_TS_PATH, 'utf8');
  const storeJsonRaw = fs.readFileSync(STORE_JSON_PATH, 'utf8');
  const registryRaw = fs.readFileSync(REGISTRY_JSON_PATH, 'utf8');
  const linksRaw = fs.readFileSync(LINKS_JSON_PATH, 'utf8');
  const changesRaw = fs.readFileSync(CHANGES_JSON_PATH, 'utf8');

  const store = JSON.parse(storeJsonRaw) as { articles: Article[] };
  const registry = JSON.parse(registryRaw) as EditorialRegistryState;
  const linksStore = JSON.parse(linksRaw) as EditorialLinksStore;
  const changesStore = JSON.parse(changesRaw) as EditorialLinkChangesStore;

  const baselineHashes = {
    articlesTs: sha256Hex(articlesTsRaw),
    storeJson: sha256Hex(storeJsonRaw),
    editorialRegistryJson: sha256Hex(registryRaw),
    editorialLinksJson: sha256Hex(linksRaw),
    editorialLinkChangesJson: sha256Hex(changesRaw),
  };

  const plan = buildConsolidatedBatchPlan({
    registry,
    linksStore,
    articles: store.articles,
    existingChanges: changesStore.changes,
    baselineHashes,
  });

  const validation = validateEditorialBatchesStore(plan, registry);
  if (!validation.valid) {
    console.error('ERRO: Plano de lotes inválido:');
    for (const e of validation.errors) console.error(' -', e);
    process.exit(1);
  }

  // Atomic write strictly to data/editorial-batches.json
  const tmpPath = `${BATCHES_OUT_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, BATCHES_OUT_PATH);

  console.log('✓ Plano consolidado da Fase 5 gerado com sucesso em data/editorial-batches.json');
  console.log(
    `  Total pendentes: ${plan.summary.totalPendingProposals} | Alta: ${plan.summary.byPriority.high} | Boa: ${plan.summary.byPriority.good} | Revisão: ${plan.summary.byPriority.review} | Descartar/Sinalizadas: ${plan.summary.byPriority.discard}`
  );
  console.log(`  Lotes: ${plan.summary.totalBatches} | Itens aplicados: ${plan.summary.appliedItemsCount} (zero alterações em artigos publicados)`);
  if (validation.warnings.length > 0) {
    console.log(`  Avisos (${validation.warnings.length}):`);
    for (const w of validation.warnings) console.log('   !', w);
  }
}

main();
