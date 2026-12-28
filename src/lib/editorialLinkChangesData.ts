import rawChanges from '../../data/editorial-link-changes.json';
import rawFixtures from '../../data/phase3-fixture-articles.json';
import rawRegistry from '../../data/editorial-registry.json';
import {
  EDITORIAL_LINK_CHANGES_SCHEMA_VERSION,
  validateEditorialLinkChangesStore,
  type EditorialLinkChangesStore,
  type Phase3FixtureStore,
} from '../../shared/editorialLinkChanges.ts';
import type { EditorialRegistryState } from '../../shared/editorialRegistry.ts';

export interface EditorialLinkChangesPayload {
  changesStore: EditorialLinkChangesStore;
  fixturesStore: Phase3FixtureStore;
  validation: {
    valid: boolean;
    errors: string[];
    warnings: string[];
  };
  sourceFiles: {
    changes: string;
    fixtures: string;
  };
}

const typedRegistry = rawRegistry as unknown as EditorialRegistryState;
const typedChanges = rawChanges as unknown as EditorialLinkChangesStore;
const typedFixtures = rawFixtures as unknown as Phase3FixtureStore;

/**
 * Strictly read-only loader for Phase 3 controlled link changes and sandbox fixtures.
 * Imported only inside the lazy AdminPage chunk so public bundle stays zero-overhead.
 */
export function getStaticEditorialLinkChangesSnapshot(): EditorialLinkChangesPayload {
  const validation = validateEditorialLinkChangesStore(typedChanges, typedRegistry);
  return {
    changesStore: {
      schemaVersion: typedChanges.schemaVersion ?? EDITORIAL_LINK_CHANGES_SCHEMA_VERSION,
      fixtureMode: typedChanges.fixtureMode ?? true,
      changes: Array.isArray(typedChanges.changes) ? typedChanges.changes : [],
      history: Array.isArray(typedChanges.history) ? typedChanges.history : [],
    },
    fixturesStore: typedFixtures,
    validation,
    sourceFiles: {
      changes: 'data/editorial-link-changes.json',
      fixtures: 'data/phase3-fixture-articles.json',
    },
  };
}
