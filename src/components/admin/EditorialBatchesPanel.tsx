import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  EditorialBatch,
  EditorialBatchItem,
  EditorialBatchItemStatus,
  EditorialBatchStatus,
} from '../../../shared/editorialBatches.ts';
import { api } from '../../lib/api.ts';
import {
  getStaticEditorialBatchesSnapshot,
  type EditorialBatchesPayload,
} from '../../lib/editorialBatchesData.ts';

interface EditorialBatchesPanelProps {
  mode: 'api' | 'static';
  token?: string | null;
  onNotify?: (type: 'ok' | 'err', text: string) => void;
}

const BATCH_STATUS_LABELS: Record<EditorialBatchStatus, string> = {
  ready_for_review: 'Pronto para revisão',
  partially_approved: 'Parcialmente aprovado',
  approved: 'Aprovado (aguardando autorização)',
  discard_review: 'Separado para descarte/justificativa',
  applied: 'Aplicado',
};

const ITEM_STATUS_LABELS: Record<EditorialBatchItemStatus, string> = {
  pending_review: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  skipped_discard: 'Sinalizado p/ descarte',
  applied: 'Aplicado',
  conflict: 'Conflito',
};

const ITEM_STATUS_STYLES: Record<EditorialBatchItemStatus, string> = {
  pending_review: 'text-[#303033] bg-[#FFF9EF] border-[#E0CCE3]',
  approved: 'text-[#557A19] bg-[#F2F7E7] border-[#C9DE9F]',
  rejected: 'text-[#6E1D45] bg-[#FDF1F6] border-[#E8BDD0]',
  skipped_discard: 'text-[#6E1D45] bg-[#FDF1F6] border-[#E8BDD0]',
  applied: 'text-[#557A19] bg-[#F2F7E7] border-[#78A928]',
  conflict: 'text-[#6E1D45] bg-[#FDF1F6] border-[#6E1D45]',
};

const PRIORITY_STYLES: Record<EditorialBatchItem['priorityTier'], string> = {
  high: 'text-[#557A19] bg-[#F2F7E7] border-[#C9DE9F]',
  good: 'text-[#54205F] bg-[#F0E2F1] border-[#D8B9DC]',
  review: 'text-[#303033] bg-[#FFF9EF] border-[#E0CCE3]',
  discard: 'text-[#6E1D45] bg-[#FDF1F6] border-[#E8BDD0]',
};

const LINK_TYPE_LABELS: Record<EditorialBatchItem['linkType'], string> = {
  article_to_article: 'Artigo → Artigo',
  article_to_category: 'Artigo → Categoria',
  article_to_book: 'Artigo → Livro',
  category_to_category: 'Categoria → Categoria',
  category_to_article: 'Categoria → Artigo',
  book_to_article: 'Livro → Artigo',
  book_to_category: 'Livro → Categoria',
};

export function EditorialBatchesPanel({
  mode,
  token,
  onNotify,
}: EditorialBatchesPanelProps) {
  const [payload, setPayload] = useState<EditorialBatchesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedByBatch, setSelectedByBatch] = useState<Record<string, string[]>>({});
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [notesByBatch, setNotesByBatch] = useState<Record<string, string>>({});
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'static' || !token) {
        setPayload(getStaticEditorialBatchesSnapshot());
      } else {
        const res = await api.getEditorialBatches(token);
        setPayload(res);
      }
    } catch (err) {
      onNotify?.(
        'err',
        err instanceof Error ? err.message : 'Erro ao carregar os lotes editoriais.'
      );
    } finally {
      setLoading(false);
    }
  }, [mode, token, onNotify]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const toggleItemSelection = (batchId: string, itemId: string) => {
    setSelectedByBatch((prev) => {
      const current = prev[batchId] || [];
      const exists = current.includes(itemId);
      return {
        ...prev,
        [batchId]: exists ? current.filter((id) => id !== itemId) : [...current, itemId],
      };
    });
  };

  const selectAllReviewableInBatch = (batch: EditorialBatch) => {
    const ids = batch.items
      .filter((i) => i.status !== 'applied' && i.priorityTier !== 'discard')
      .map((i) => i.id);
    setSelectedByBatch((prev) => ({ ...prev, [batch.id]: ids }));
  };

  const clearSelectionInBatch = (batchId: string) => {
    setSelectedByBatch((prev) => ({ ...prev, [batchId]: [] }));
  };

  const toggleDiff = (itemId: string) => {
    setExpandedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const submitDecision = async (
    batchId: string,
    itemIds: string[],
    decision: 'approved' | 'rejected' | 'pending_review',
    customNote?: string
  ) => {
    if (mode !== 'api' || !token) return;
    if (itemIds.length === 0) {
      onNotify?.('err', 'Selecione ao menos um item do lote.');
      return;
    }
    setBusyBatchId(batchId);
    try {
      const res = await api.decideEditorialBatchItems(token, batchId, {
        itemIds,
        decision,
        notes: (customNote ?? notesByBatch[batchId] ?? '').trim() || undefined,
      });
      setPayload(res);
      setSelectedByBatch((prev) => ({ ...prev, [batchId]: [] }));
      onNotify?.(
        'ok',
        `${res.updatedItemsCount} item(ns) atualizado(s) individualmente no histórico (${decision}).`
      );
    } catch (err) {
      onNotify?.(
        'err',
        err instanceof Error ? err.message : 'Não foi possível registrar a decisão do lote.'
      );
    } finally {
      setBusyBatchId(null);
    }
  };

  if (loading && !payload) {
    return (
      <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-8 text-sm text-[#5E5C63]">
        Carregando lotes consolidados da Fase 5...
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="bg-white border border-[#6E1D45] rounded-[6px] p-6 text-sm text-[#6E1D45]">
        Não foi possível carregar os lotes editoriais.
      </div>
    );
  }

  const { batchesStore, validation } = payload;
  const { summary } = batchesStore;

  return (
    <div className="space-y-6">
      {/* Safety Banner */}
      <div className="bg-[#FFF9EF] border border-[#E0CCE3] rounded-[6px] p-5 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-[#54205F]">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <h2 className="font-serif text-xl font-medium">
            Gestão Consolidada em Lotes (Fase 5 — Somente Preparação e Revisão)
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-[#303033] leading-relaxed">
          Nenhuma alteração é aplicada automaticamente nos artigos publicados. Aprovar itens aqui
          registra cada decisão individualmente em{' '}
          <code className="font-mono text-[#54205F]">data/editorial-batches.json</code> e preserva
          integralmente <code className="font-mono text-[#54205F]">src/data/articles.ts</code> e{' '}
          <code className="font-mono text-[#54205F]">data/store.json</code>. A execução real exige
          autorização explícita posterior.
        </p>
        {batchesStore.appliedPilotReference && (
          <p className="text-xs text-[#5E5C63] pt-1 border-t border-[#E0CCE3]/70">
            <strong className="text-[#557A19]">Piloto Fase 4 preservado:</strong>{' '}
            {batchesStore.appliedPilotReference.articleId} →{' '}
            {batchesStore.appliedPilotReference.targetId} (
            <code className="font-mono">{batchesStore.appliedPilotReference.targetUrl}</code>).{' '}
            {batchesStore.appliedPilotReference.note}
          </p>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Propostas pendentes', value: summary.totalPendingProposals, tone: 'text-[#54205F]' },
          { label: 'Prioridade Alta', value: summary.byPriority.high, tone: 'text-[#557A19]' },
          { label: 'Prioridade Boa', value: summary.byPriority.good, tone: 'text-[#54205F]' },
          { label: 'Revisão (50–69)', value: summary.byPriority.review, tone: 'text-[#303033]' },
          { label: 'Descartar / sinal.', value: summary.byPriority.discard, tone: 'text-[#6E1D45]' },
          { label: 'Aprovados no lote', value: summary.approvedItemsCount, tone: 'text-[#557A19]' },
          { label: 'Aplicados', value: summary.appliedItemsCount, tone: 'text-[#557A19]' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-3.5"
          >
            <p className="text-[11px] text-[#5E5C63] leading-tight">{kpi.label}</p>
            <p className={`mt-1.5 font-serif text-2xl font-medium tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Validation Status */}
      <div
        className={`bg-white border rounded-[6px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
          validation.valid ? 'border-[#E0CCE3]/65' : 'border-[#6E1D45]'
        }`}
      >
        <div className="flex items-center gap-2">
          {validation.valid ? (
            <CheckCircle2 className="w-4 h-4 text-[#557A19] shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#6E1D45] shrink-0" aria-hidden="true" />
          )}
          <span className="font-medium text-[#54205F]">
            {validation.valid
              ? 'Plano de lotes validado (0 erros estruturais)'
              : `${validation.errors.length} erro(s) encontrado(s) no plano`}
          </span>
        </div>
        <span className="text-[#5E5C63] font-mono">
          {mode === 'static' ? 'Modo estático (somente consulta)' : 'Modo local autenticado'}
        </span>
      </div>

      {/* Batches */}
      <div className="space-y-6">
        {batchesStore.batches.map((batch) => {
          const selectedIds = selectedByBatch[batch.id] || [];
          const isBusy = busyBatchId === batch.id;
          const approvedInBatch = batch.items.filter((i) => i.status === 'approved').length;

          return (
            <section
              key={batch.id}
              className="bg-white border border-[#E0CCE3] rounded-[6px] overflow-hidden"
            >
              {/* Batch Header */}
              <div className="p-5 border-b border-[#F0E2F1] bg-[#FFF9EF]/55 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono text-[#5E5C63]">{batch.id}</span>
                      <span className="px-2 py-0.5 rounded-[4px] border border-[#D8B9DC] bg-[#F0E2F1] text-[#54205F] font-medium">
                        {BATCH_STATUS_LABELS[batch.status]}
                      </span>
                      <span className="text-[#5E5C63] tabular-nums">
                        {batch.items.length} item(ns) · {approvedInBatch} aprovado(s)
                      </span>
                    </div>
                    <h3 className="font-serif text-xl font-medium text-[#54205F]">
                      {batch.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#303033] leading-relaxed">
                      {batch.description}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-xs text-[#5E5C63] bg-white border border-[#E0CCE3] rounded-[4px] px-3 py-1.5 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#54205F]" aria-hidden="true" />
                    Aplicação bloqueada
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#5E5C63]">
                  <div>
                    <strong className="text-[#303033]">Ordem / Execução:</strong>{' '}
                    {batch.executionOrderNote}
                  </div>
                  <div>
                    <strong className="text-[#303033]">Artigos envolvidos:</strong>{' '}
                    <span className="font-mono">{batch.articlesInvolved.join(', ')}</span>
                  </div>
                </div>

                {batch.risks.length > 0 && (
                  <ul className="text-xs text-[#5E5C63] list-disc pl-5 space-y-0.5">
                    {batch.risks.map((risk, idx) => (
                      <li key={idx}>{risk}</li>
                    ))}
                  </ul>
                )}

                {/* Consolidated Batch Decision Bar */}
                {mode === 'api' && batch.items.some((i) => i.status !== 'applied') && (
                  <div className="pt-3 border-t border-[#E0CCE3]/65 flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => selectAllReviewableInBatch(batch)}
                        className="rounded-[4px] border border-[#E0CCE3] bg-white px-2.5 py-1.5 text-[#303033] hover:bg-[#F0E2F1]"
                      >
                        Selecionar elegíveis
                      </button>
                      <button
                        type="button"
                        onClick={() => clearSelectionInBatch(batch.id)}
                        className="rounded-[4px] border border-[#E0CCE3] bg-white px-2.5 py-1.5 text-[#5E5C63] hover:bg-[#F0E2F1]"
                      >
                        Limpar ({selectedIds.length})
                      </button>
                    </div>
                    <input
                      type="text"
                      value={notesByBatch[batch.id] ?? ''}
                      onChange={(e) =>
                        setNotesByBatch((prev) => ({ ...prev, [batch.id]: e.target.value }))
                      }
                      placeholder={
                        batch.category === 'discard_flagged'
                          ? 'Justificativa manual obrigatória para aprovar itens sinalizados...'
                          : 'Nota editorial opcional (registrada individualmente em cada item selecionado)...'
                      }
                      className="flex-1 rounded-[4px] border border-[#E0CCE3] bg-white px-3 py-1.5 text-xs focus:border-[#54205F] focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy || selectedIds.length === 0}
                        onClick={() => void submitDecision(batch.id, selectedIds, 'approved')}
                        className="inline-flex items-center gap-1 rounded-[4px] bg-[#557A19] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#466414] disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Aprovar selecionados ({selectedIds.length})
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || selectedIds.length === 0}
                        onClick={() => void submitDecision(batch.id, selectedIds, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[#E8BDD0] bg-white px-3 py-1.5 text-xs font-medium text-[#6E1D45] hover:bg-[#FDF1F6] disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        Rejeitar selecionados
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Batch Items */}
              <div className="divide-y divide-[#F0E2F1]">
                {batch.items.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const isExpanded = Boolean(expandedItems[item.id]);

                  return (
                    <article key={item.id} className="p-4 sm:p-5 space-y-3 hover:bg-[#FFF9EF]/30">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          {mode === 'api' && item.status !== 'applied' && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleItemSelection(batch.id, item.id)}
                              aria-label={`Selecionar ${item.articleId} para ${item.targetId}`}
                              className="mt-1 h-4 w-4 rounded border-[#E0CCE3] text-[#54205F] focus:ring-[#54205F]"
                            />
                          )}
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span
                                className={`px-2 py-0.5 rounded-[4px] border font-medium ${ITEM_STATUS_STYLES[item.status]}`}
                              >
                                {ITEM_STATUS_LABELS[item.status]}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-[4px] border font-medium ${PRIORITY_STYLES[item.priorityTier]}`}
                              >
                                {item.priorityLabel}
                              </span>
                              <span className="text-[#5E5C63]">
                                {LINK_TYPE_LABELS[item.linkType]}
                              </span>
                              <span className="text-[#5E5C63]">
                                · {item.scoreOrigin === 'local_rules' ? 'Regra local' : 'IA assistida'}
                              </span>
                            </div>

                            <h4 className="font-serif text-base sm:text-lg font-medium text-[#54205F] leading-snug">
                              {item.articleTitle}{' '}
                              <span className="text-[#78A928] font-sans">→</span>{' '}
                              {item.targetTitle}
                            </h4>
                            <p className="text-xs text-[#5E5C63] font-mono">
                              {item.articleId} → {item.targetUrl} · {item.linkId}
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <p className="font-serif text-2xl font-medium text-[#54205F] tabular-nums leading-none">
                            {item.relevanceScore ?? '—'}
                            <span className="text-xs font-sans text-[#5E5C63]">/100</span>
                          </p>
                          <p className="text-[11px] text-[#5E5C63] mt-1 font-mono">
                            {item.insertionMode}
                          </p>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-[#303033] leading-relaxed">
                        {item.justification}
                      </p>

                      {item.editorialRiskFlag && (
                        <div className="flex items-start gap-2 rounded-[4px] border border-[#E8BDD0] bg-[#FDF1F6] p-2.5 text-xs text-[#6E1D45]">
                          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                          <span>{item.editorialRiskFlag}</span>
                        </div>
                      )}

                      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-[#FFF9EF]/65 border border-[#F0E2F1] rounded-[4px] p-3">
                        <div>
                          <dt className="text-[#5E5C63]">Âncora / Localização</dt>
                          <dd className="text-[#303033] font-medium mt-0.5">
                            &ldquo;{item.anchorText}&rdquo;{' '}
                            {item.anchorBlock
                              ? `(Bloco #${item.anchorBlock}/${item.anchorTotalBlocks}, ${item.anchorOccurrences}x)`
                              : '(novo parágrafo final)'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#5E5C63]">Limites na origem</dt>
                          <dd className="text-[#303033] tabular-nums mt-0.5">
                            Art: {item.limitProjection.articleLinksBefore}→
                            {item.limitProjection.articleLinksAfter}/
                            {item.limitProjection.maxArticleLinks} · Livros:{' '}
                            {item.limitProjection.bookLinksBefore}→
                            {item.limitProjection.bookLinksAfter}/
                            {item.limitProjection.maxBookLinks}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#5E5C63]">Entradas no destino</dt>
                          <dd className="text-[#303033] tabular-nums mt-0.5">
                            {item.linkType === 'article_to_article'
                              ? `${item.targetIncomingBefore} → ${item.targetIncomingAfter}`
                              : 'N/A (livro/categoria)'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#5E5C63]">Hashes SHA-256</dt>
                          <dd className="text-[#303033] font-mono mt-0.5">
                            {item.beforeHash.slice(0, 8)} → {item.afterHash.slice(0, 8)}
                          </dd>
                        </div>
                      </dl>

                      {item.decisionNotes && (
                        <p className="text-xs text-[#5E5C63]">
                          <strong className="text-[#303033]">Nota registrada:</strong>{' '}
                          {item.decisionNotes}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => toggleDiff(item.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#54205F] hover:underline"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {isExpanded ? 'Ocultar comparação' : 'Comparar original vs proposto'}
                        </button>

                        {mode === 'api' && item.status !== 'applied' && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void submitDecision(batch.id, [item.id], 'approved')}
                              className="inline-flex items-center gap-1 rounded-[4px] border border-[#C9DE9F] bg-[#F2F7E7] px-2.5 py-1 text-xs font-medium text-[#557A19] hover:bg-[#E4F0CC] disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" aria-hidden="true" />
                              Aprovar
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void submitDecision(batch.id, [item.id], 'rejected')}
                              className="inline-flex items-center gap-1 rounded-[4px] border border-[#E8BDD0] bg-[#FDF1F6] px-2.5 py-1 text-xs font-medium text-[#6E1D45] hover:bg-[#FAE2EC] disabled:opacity-50"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                              Rejeitar
                            </button>
                            {(item.status === 'approved' || item.status === 'rejected') && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void submitDecision(batch.id, [item.id], 'pending_review')
                                }
                                className="inline-flex items-center gap-1 rounded-[4px] border border-[#E0CCE3] bg-white px-2.5 py-1 text-xs text-[#5E5C63] hover:bg-[#F0E2F1] disabled:opacity-50"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                Revisar
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs font-mono">
                          <div className="rounded-[4px] border border-[#E8BDD0] bg-[#FDF1F6]/50 p-3 space-y-1">
                            <p className="font-sans font-semibold text-[#6E1D45]">Original</p>
                            <pre className="whitespace-pre-wrap break-words text-[#303033] leading-relaxed">
                              {item.excerptOriginal}
                            </pre>
                          </div>
                          <div className="rounded-[4px] border border-[#C9DE9F] bg-[#F2F7E7]/60 p-3 space-y-1">
                            <p className="font-sans font-semibold text-[#557A19]">Proposto</p>
                            <pre className="whitespace-pre-wrap break-words text-[#303033] leading-relaxed">
                              {item.excerptProposed}
                            </pre>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Individual Decision History */}
      <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-3">
        <h3 className="font-serif text-lg font-medium text-[#54205F]">
          Histórico individual dos lotes ({batchesStore.history.length})
        </h3>
        <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E0CCE3]/65 bg-[#FFF9EF]/60 text-[#5E5C63]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Ação</th>
                <th className="py-2.5 px-3 font-medium">Lote / Item</th>
                <th className="py-2.5 px-3 font-medium">Descrição</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E2F1]">
              {batchesStore.history.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 px-3 font-mono text-[#54205F] whitespace-nowrap">
                    {ev.action}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#5E5C63] whitespace-nowrap">
                    {ev.itemId || ev.batchId}
                  </td>
                  <td className="py-2.5 px-3 text-[#303033]">{ev.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
