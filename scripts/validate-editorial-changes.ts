import fs from 'node:fs';
import path from 'node:path';
import { validateEditorialLinkChangesStore } from '../shared/editorialLinkChanges.ts';
import type { EditorialRegistryState } from '../shared/editorialRegistry.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REGISTRY_PATH = path.resolve(DATA_DIR, 'editorial-registry.json');
const CHANGES_PATH = path.resolve(DATA_DIR, 'editorial-link-changes.json');

function readJsonStrict(filePath: string): unknown {
  if (!fs.existsSync(filePath)) {
    console.error(`[erro] Arquivo ${path.basename(filePath)} não encontrado.`);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(
      `[erro] ${path.basename(filePath)} contém JSON inválido: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }
}

function main(): void {
  const registry = readJsonStrict(REGISTRY_PATH) as EditorialRegistryState;
  const changesRaw = readJsonStrict(CHANGES_PATH);
  const result = validateEditorialLinkChangesStore(changesRaw, registry);

  if (result.warnings.length > 0) {
    console.warn('[aviso] Alertas das alterações editoriais (Fase 3):');
    for (const w of result.warnings) console.warn(`  - ${w}`);
  }

  if (!result.valid) {
    console.error('[erro] Validação da Fase 3 (alterações controladas) falhou:');
    for (const e of result.errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const typed = changesRaw as { changes: unknown[]; history: unknown[]; fixtureMode?: boolean };
  console.log(
    `[ok] Alterações controladas (Fase 3) válidas: ${typed.changes.length} alteração(ões), ${typed.history.length} evento(s) no histórico (modo fixture: ${typed.fixtureMode ? 'ativo' : 'inativo'}).`
  );
}

main();
