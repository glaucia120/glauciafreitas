import fs from 'node:fs';
import path from 'node:path';
import { validateEditorialBatchesStore } from '../shared/editorialBatches.ts';
import type { EditorialRegistryState } from '../shared/editorialRegistry.ts';

const ROOT = process.cwd();
const REGISTRY_JSON_PATH = path.resolve(ROOT, 'data/editorial-registry.json');
const BATCHES_JSON_PATH = path.resolve(ROOT, 'data/editorial-batches.json');

function main() {
  if (!fs.existsSync(BATCHES_JSON_PATH)) {
    console.error('ERRO: data/editorial-batches.json não encontrado. Execute "npm run batches:plan".');
    process.exit(1);
  }

  const registry = JSON.parse(fs.readFileSync(REGISTRY_JSON_PATH, 'utf8')) as EditorialRegistryState;
  const batchesStore = JSON.parse(fs.readFileSync(BATCHES_JSON_PATH, 'utf8')) as unknown;

  const result = validateEditorialBatchesStore(batchesStore, registry);
  if (!result.valid) {
    console.error('ERRO na validação de data/editorial-batches.json:');
    for (const err of result.errors) console.error(' -', err);
    process.exit(1);
  }

  console.log('✓ Validação dos lotes editoriais (Fase 5) concluída sem erros.');
  if (result.warnings.length > 0) {
    console.log(`  Avisos de limite projetado (${result.warnings.length}):`);
    for (const w of result.warnings) console.log('   !', w);
  }
}

main();
