import fs from 'node:fs';
import path from 'node:path';
import type { EditorialLinkRules } from '../shared/editorialArchitecture.ts';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
} from '../shared/editorialArchitecture.ts';
import {
  buildBatchProposedHtml,
  type EditorialBatch,
  type EditorialBatchHistoryEvent,
  type EditorialBatchItem,
  type EditorialBatchesStore,
} from '../shared/editorialBatches.ts';
import {
  sha256Hex,
  validateEditorialLinkChangesStore,
  validateTargetFilePathInsideRoot,
  type EditorialChangeHistoryEvent,
  type EditorialLinkChange,
  type EditorialLinkChangesStore,
} from '../shared/editorialLinkChanges.ts';
import type { EditorialRegistryState } from '../shared/editorialRegistry.ts';
import {
  applyPublishedLinkChangeDualFile,
  locateArticleContentInTsSource,
  resolveAllowlistedPublishedPaths,
} from './publishedLinkWriter.ts';

export interface BatchExecutionItemResult {
  itemId: string;
  linkId: string;
  changeId: string;
  articleId: string;
  targetUrl: string;
  status: 'applied' | 'conflict' | 'failed';
  reason?: string;
}

export interface BatchExecutionResult {
  ok: boolean;
  haltedOnError: boolean;
  appliedCount: number;
  results: BatchExecutionItemResult[];
  batchesStore: EditorialBatchesStore;
  error?: string;
  statusCode: 200 | 400 | 403 | 404 | 409 | 500;
}

function writeJsonAtomicInsideRoot(rootDir: string, targetPath: string, payload: unknown): void {
  const base = path.resolve(rootDir);
  const resolved = path.resolve(targetPath);
  if (!validateTargetFilePathInsideRoot(base, resolved, path.sep)) {
    throw new Error('Operação bloqueada: caminho de destino fora do diretório raiz autorizado.');
  }
  const tmpPath = `${resolved}.${process.pid}.${Date.now()}.batch.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, resolved);
}

/**
 * Executes APPROVED items inside a single batch strictly SEQUENTIALLY, delegating every
 * real write to Phase 4's `applyPublishedLinkChangeDualFile` (fixed allowlist, full-file
 * SHA-256 verification, editorial revalidation, two-phase temp+rename, compensating recovery).
 *
 * Halts immediately on the first integrity conflict or write failure while keeping any
 * previously succeeded items individually tracked and reversible.
 */
export function executeApprovedBatchSequentially(params: {
  rootDir: string;
  batchId: string;
  registry: EditorialRegistryState;
  rules?: EditorialLinkRules;
  batchesJsonPath?: string;
  onAfterFilesChanged?: () => void;
  nowIso?: string;
}): BatchExecutionResult {
  const { rootDir, batchId, registry, onAfterFilesChanged } = params;
  const rules = params.rules ?? DEFAULT_EDITORIAL_LINK_RULES;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const resolvedAllow = resolveAllowlistedPublishedPaths(rootDir);
  if (!resolvedAllow.ok) {
    throw new Error(resolvedAllow.reason);
  }
  const { paths } = resolvedAllow;

  const expectedBatchesPath = path.resolve(rootDir, 'data', 'editorial-batches.json');
  const batchesPath = path.resolve(params.batchesJsonPath ?? expectedBatchesPath);
  if (batchesPath !== expectedBatchesPath) {
    throw new Error('Operação bloqueada: caminho de lotes fora da allowlist fixa (data/editorial-batches.json).');
  }

  let batchesStore = JSON.parse(fs.readFileSync(batchesPath, 'utf8')) as EditorialBatchesStore;
  const batchIdx = batchesStore.batches.findIndex((b) => b.id === batchId);
  if (batchIdx === -1) {
    return {
      ok: false,
      haltedOnError: false,
      appliedCount: 0,
      results: [],
      batchesStore,
      error: `Lote não encontrado: ${batchId}.`,
      statusCode: 404,
    };
  }

  const batch: EditorialBatch = batchesStore.batches[batchIdx];
  const approvedItems = batch.items.filter((i) => i.status === 'approved');
  if (approvedItems.length === 0) {
    return {
      ok: false,
      haltedOnError: false,
      appliedCount: 0,
      results: [],
      batchesStore,
      error: 'Nenhum item aprovado individualmente neste lote para execução.',
      statusCode: 400,
    };
  }

  const results: BatchExecutionItemResult[] = [];
  let appliedCount = 0;

  for (const item of approvedItems) {
    const curArticlesTs = fs.readFileSync(paths.articlesTsPath, 'utf8');
    const curStoreJson = fs.readFileSync(paths.storeJsonPath, 'utf8');
    const curChangesStore = JSON.parse(
      fs.readFileSync(paths.changesJsonPath, 'utf8')
    ) as EditorialLinkChangesStore;

    // 1. Verify target article content hash still matches the prepared batch item
    const located = locateArticleContentInTsSource(curArticlesTs, item.articleId);
    if (!located.ok) {
      const reason = located.reason;
      results.push({
        itemId: item.id,
        linkId: item.linkId,
        changeId: item.plannedChangeId,
        articleId: item.articleId,
        targetUrl: item.targetUrl,
        status: 'conflict',
        reason,
      });
      batchesStore = markItemResult(batchesStore, batchId, item, 'conflict', reason, nowIso);
      writeJsonAtomicInsideRoot(rootDir, batchesPath, batchesStore);
      return {
        ok: false,
        haltedOnError: true,
        appliedCount,
        results,
        batchesStore,
        error: `Lote interrompido no item "${item.id}": ${reason}`,
        statusCode: 409,
      };
    }

    const liveContentHash = sha256Hex(located.content);
    if (liveContentHash !== item.beforeHash) {
      const reason = `Conflito de concorrência: conteúdo atual de "${item.articleId}" (${liveContentHash.slice(0, 12)}) difere de beforeHash (${item.beforeHash.slice(0, 12)}). Lote interrompido sem sobrescrever.`;
      results.push({
        itemId: item.id,
        linkId: item.linkId,
        changeId: item.plannedChangeId,
        articleId: item.articleId,
        targetUrl: item.targetUrl,
        status: 'conflict',
        reason,
      });
      batchesStore = markItemResult(batchesStore, batchId, item, 'conflict', reason, nowIso);
      writeJsonAtomicInsideRoot(rootDir, batchesPath, batchesStore);
      return {
        ok: false,
        haltedOnError: true,
        appliedCount,
        results,
        batchesStore,
        error: reason,
        statusCode: 409,
      };
    }

    // 2. Rebuild exact full-article proposed HTML and verify afterHash bit-for-bit
    const built = buildBatchProposedHtml({
      originalHtml: located.content,
      targetPath: item.targetUrl,
      anchorText: item.anchorText,
      insertionMode: item.insertionMode,
      targetBlock: item.insertionMode === 'anchor_wrap' ? item.anchorBlock : null,
      customParagraphHtml:
        item.insertionMode === 'paragraph_append' ? item.excerptProposed : undefined,
    });
    const rebuiltAfterHash = sha256Hex(built.proposedHtml);
    if (rebuiltAfterHash !== item.afterHash) {
      const reason = `Integridade comprometida: HTML proposto recalculado (${rebuiltAfterHash.slice(0, 12)}) difere de afterHash (${item.afterHash.slice(0, 12)}).`;
      results.push({
        itemId: item.id,
        linkId: item.linkId,
        changeId: item.plannedChangeId,
        articleId: item.articleId,
        targetUrl: item.targetUrl,
        status: 'conflict',
        reason,
      });
      batchesStore = markItemResult(batchesStore, batchId, item, 'conflict', reason, nowIso);
      writeJsonAtomicInsideRoot(rootDir, batchesPath, batchesStore);
      return {
        ok: false,
        haltedOnError: true,
        appliedCount,
        results,
        batchesStore,
        error: reason,
        statusCode: 409,
      };
    }

    // 3. Stage individual approved EditorialLinkChange record using LIVE file hashes
    const liveFileHashes = {
      articlesTs: sha256Hex(curArticlesTs),
      storeJson: sha256Hex(curStoreJson),
    };
    const changeId = `${item.plannedChangeId}-${Date.now()}-${curChangesStore.changes.length + 1}`;
    const stagedChange: EditorialLinkChange = {
      id: changeId,
      linkId: item.linkId,
      articleId: item.articleId,
      targetId: item.targetId,
      targetUrl: item.targetUrl,
      linkType: item.linkType,
      anchorText: item.anchorText,
      insertionMode: built.insertionMode,
      snippetOriginal: built.sanitizedOriginal,
      snippetProposed: built.proposedHtml,
      justification: item.decisionNotes
        ? `${item.justification} | Nota humana: ${item.decisionNotes}`
        : item.justification,
      targetScope: 'published',
      pilotAuthorized: false,
      beforeHash: liveContentHash,
      afterHash: rebuiltAfterHash,
      beforeFileHashes: liveFileHashes,
      status: 'approved',
      notes: `Preparado e aprovado via lote ${batch.id} (${item.id}).`,
      analysisSource: item.scoreOrigin,
      fixtureOnly: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      approvedAt: item.reviewedAt || nowIso,
    };

    const prepEvent: EditorialChangeHistoryEvent = {
      id: `chg-hist-batch-prep-${Date.now()}-${curChangesStore.history.length + 1}`,
      action: 'change_approved',
      changeId: stagedChange.id,
      linkId: stagedChange.linkId,
      articleId: stagedChange.articleId,
      previousStatus: 'prepared',
      nextStatus: 'approved',
      beforeHash: stagedChange.beforeHash,
      afterHash: stagedChange.afterHash,
      fileHashes: liveFileHashes,
      note: `Alteração individual preparada e registrada a partir do lote "${batch.id}" (${item.id}).`,
      actor: 'human_admin',
      fixtureOnly: false,
      createdAt: nowIso,
    };

    const stagedStore: EditorialLinkChangesStore = {
      ...curChangesStore,
      changes: [stagedChange, ...curChangesStore.changes],
      history: [prepEvent, ...curChangesStore.history],
    };

    const stagedValidation = validateEditorialLinkChangesStore(stagedStore, registry);
    if (!stagedValidation.valid) {
      const reason = `Validação do registro de alteração falhou: ${stagedValidation.errors.join('; ')}`;
      results.push({
        itemId: item.id,
        linkId: item.linkId,
        changeId,
        articleId: item.articleId,
        targetUrl: item.targetUrl,
        status: 'failed',
        reason,
      });
      batchesStore = markItemResult(batchesStore, batchId, item, 'conflict', reason, nowIso);
      writeJsonAtomicInsideRoot(rootDir, batchesPath, batchesStore);
      return {
        ok: false,
        haltedOnError: true,
        appliedCount,
        results,
        batchesStore,
        error: reason,
        statusCode: 400,
      };
    }

    writeJsonAtomicInsideRoot(rootDir, paths.changesJsonPath, stagedStore);

    // 4. Delegate real dual-file write to Phase 4 writer (atomic temp + verify + rename + recovery)
    const writeRes = applyPublishedLinkChangeDualFile({
      rootDir,
      changeId,
      registry,
      rules,
      onAfterFilesChanged,
      nowIso,
    });

    if (!writeRes.ok) {
      results.push({
        itemId: item.id,
        linkId: item.linkId,
        changeId,
        articleId: item.articleId,
        targetUrl: item.targetUrl,
        status: 'conflict',
        reason: writeRes.reason,
      });
      batchesStore = markItemResult(batchesStore, batchId, item, 'conflict', writeRes.reason, nowIso);
      writeJsonAtomicInsideRoot(rootDir, batchesPath, batchesStore);
      return {
        ok: false,
        haltedOnError: true,
        appliedCount,
        results,
        batchesStore,
        error: `Lote interrompido no item "${item.id}": ${writeRes.reason}`,
        statusCode: writeRes.statusCode,
      };
    }

    appliedCount += 1;
    results.push({
      itemId: item.id,
      linkId: item.linkId,
      changeId,
      articleId: item.articleId,
      targetUrl: item.targetUrl,
      status: 'applied',
    });
    batchesStore = markItemResult(
      batchesStore,
      batchId,
      { ...item, plannedChangeId: changeId },
      'applied',
      `Aplicado com sucesso via Phase 4 dual-file writer (${writeRes.afterContentHash.slice(0, 12)}).`,
      nowIso
    );
    writeJsonAtomicInsideRoot(rootDir, batchesPath, batchesStore);
  }

  return {
    ok: true,
    haltedOnError: false,
    appliedCount,
    results,
    batchesStore,
    statusCode: 200,
  };
}

function markItemResult(
  store: EditorialBatchesStore,
  batchId: string,
  targetItem: EditorialBatchItem,
  nextStatus: 'applied' | 'conflict',
  note: string,
  nowIso: string
): EditorialBatchesStore {
  const nextBatches = store.batches.map((b) => {
    if (b.id !== batchId) return b;
    const nextItems = b.items.map((it) => {
      if (it.id !== targetItem.id) return it;
      return {
        ...it,
        plannedChangeId: targetItem.plannedChangeId,
        status: nextStatus,
        ...(nextStatus === 'applied' ? { appliedAt: nowIso, conflictReason: undefined } : { conflictReason: note }),
      };
    });
    const allApplied = nextItems.length > 0 && nextItems.every((i) => i.status === 'applied');
    return {
      ...b,
      items: nextItems,
      status: allApplied ? ('applied' as const) : b.status,
      updatedAt: nowIso,
    };
  });

  const event: EditorialBatchHistoryEvent = {
    id: `batch-hist-${nextStatus}-${Date.now()}-${store.history.length + 1}`,
    action: nextStatus === 'applied' ? 'item_applied' : 'item_conflict',
    batchId,
    itemId: targetItem.id,
    linkId: targetItem.linkId,
    articleId: targetItem.articleId,
    previousStatus: targetItem.status,
    nextStatus,
    note,
    actor: 'human_admin',
    createdAt: nowIso,
  };

  let preparedItemsCount = 0;
  let approvedItemsCount = 0;
  let rejectedItemsCount = 0;
  let skippedDiscardCount = 0;
  let appliedItemsCount = 0;
  for (const b of nextBatches) {
    for (const i of b.items) {
      if (i.status === 'pending_review') preparedItemsCount += 1;
      else if (i.status === 'approved') approvedItemsCount += 1;
      else if (i.status === 'rejected') rejectedItemsCount += 1;
      else if (i.status === 'skipped_discard') skippedDiscardCount += 1;
      else if (i.status === 'applied') appliedItemsCount += 1;
    }
  }

  return {
    ...store,
    batches: nextBatches,
    summary: {
      ...store.summary,
      preparedItemsCount,
      approvedItemsCount,
      rejectedItemsCount,
      skippedDiscardCount,
      appliedItemsCount,
    },
    history: [event, ...store.history],
    updatedAt: nowIso,
  };
}
