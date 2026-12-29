import rawBatches from '../../data/editorial-batches.json';
import rawRegistry from '../../data/editorial-registry.json';
import {
  validateEditorialBatchesStore,
  type EditorialBatchesStore,
} from '../../shared/editorialBatches.ts';
import type { PublishedWritePolicy } from '../../shared/editorialLinkChanges.ts';
import type { EditorialRegistryState } from '../../shared/editorialRegistry.ts';

export interface EditorialBatchesPayload {
  batchesStore: EditorialBatchesStore;
  publishedPolicy: PublishedWritePolicy;
  validation: {
    valid: boolean;
    errors: string[];
    warnings: string[];
  };
  sourceFiles: {
    batches: string;
    links: string;
    changes: string;
    publishedSource: string;
    localStoreMirror: string;
  };
}

export function getStaticEditorialBatchesSnapshot(): EditorialBatchesPayload {
  const registry = rawRegistry as unknown as EditorialRegistryState;
  const batchesStore = rawBatches as unknown as EditorialBatchesStore;
  const validation = validateEditorialBatchesStore(batchesStore, registry);

  return {
    batchesStore,
    publishedPolicy: {
      enabled: false,
      mode: 'fixture_only',
      pilotArticleId: null,
      reason:
        'Ambiente estático (Vercel): somente consulta. Aprovação e aplicação controlada de lotes exigem servidor local autenticado.',
      sourceFileWriteReady: false,
    },
    validation,
    sourceFiles: {
      batches: 'data/editorial-batches.json',
      links: 'data/editorial-links.json',
      changes: 'data/editorial-link-changes.json',
      publishedSource: 'src/data/articles.ts',
      localStoreMirror: 'data/store.json',
    },
  };
}
