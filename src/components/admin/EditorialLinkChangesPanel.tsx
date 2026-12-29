import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  FileDiff,
  History,
  Play,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { EditorialLink } from '../../../shared/editorialArchitecture.ts';
import {
  computeLineDiff,
  resolveChangeTargetScope,
  type EditorialChangeHistoryAction,
  type EditorialLinkChange,
  type EditorialLinkChangeMode,
  type EditorialLinkChangeStatus,
} from '../../../shared/editorialLinkChanges.ts';
import { api } from '../../lib/api.ts';
import {
  getStaticEditorialLinkChangesSnapshot,
  type EditorialLinkChangesPayload,
} from '../../lib/editorialLinkChangesData.ts';

interface EditorialLinkChangesPanelProps {
  mode: 'api' | 'static';
  token?: string | null;
  approvedProposals: EditorialLink[];
  resolveTitle: (id: string) => string;
  onNotify?: (type: 'ok' | 'err', text: string) => void;
  onArchitectureChanged?: () => void;
}

const CHANGE_STATUS_LABELS: Record<EditorialLinkChangeStatus, string> = {
  prepared: 'Preparada',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  applied: 'Aplicada',
  reverted: 'Revertida',
  conflict: 'Conflito de hash',
};

function getChangeStatusLabel(change: EditorialLinkChange): string {
  const scope = resolveChangeTargetScope(change);
  if (change.status === 'applied') {
    return scope === 'fixture' ? 'Aplicada (fixture)' : 'Aplicada (publicado)';
  }
  if (change.status === 'prepared' && scope === 'published') {
    return 'Preparada (publicado)';
  }
  if (change.status === 'approved' && scope === 'published') {
    return 'Aprovada individualmente (publicado)';
  }
  return CHANGE_STATUS_LABELS[change.status];
}

const CHANGE_STATUS_STYLES: Record<EditorialLinkChangeStatus, string> = {
  prepared: 'text-[#303033] bg-[#FFF9EF] border-[#E0CCE3]',
  approved: 'text-[#54205F] bg-[#F0E2F1] border-[#D8B9DC]',
  rejected: 'text-[#6E1D45] bg-[#FDF1F6] border-[#E8BDD0]',
  applied: 'text-[#557A19] bg-[#F2F7E7] border-[#C9DE9F]',
  reverted: 'text-[#5E5C63] bg-[#F5F4F6] border-[#DFDDE2]',
  conflict: 'text-[#6E1D45] bg-[#FDF1F6] border-[#6E1D45]',
};

const CHANGE_HISTORY_LABELS: Record<EditorialChangeHistoryAction, string> = {
  change_prepared: 'Alteração preparada',
  change_approved: 'Alteração aprovada',
  change_rejected: 'Alteração rejeitada',
  change_applied: 'Alteração aplicada',
  change_reverted: 'Alteração revertida',
  change_conflict: 'Conflito bloqueado',
  ai_analysis_imported: 'Análise IA importada',
};

function formatDateTimePtBr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function EditorialLinkChangesPanel({
  mode,
  token,
  approvedProposals,
  resolveTitle,
  onNotify,
  onArchitectureChanged,
}: EditorialLinkChangesPanelProps) {
  const [payload, setPayload] = useState<EditorialLinkChangesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  // Prepare form state
  const [selectedLinkId, setSelectedLinkId] = useState('');
  const [selectedFixtureId, setSelectedFixtureId] = useState('');
  const [preferredMode, setPreferredMode] = useState<EditorialLinkChangeMode>('anchor_wrap');
  const [anchorOverride, setAnchorOverride] = useState('');
  const [preparing, setPreparing] = useState(false);

  // Assisted AI JSON import state
  const [aiJsonText, setAiJsonText] = useState('');
  const [importingAi, setImportingAi] = useState(false);
  const [aiImportErrors, setAiImportErrors] = useState<string[]>([]);

  const loadChanges = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'static' || !token) {
        const snap = getStaticEditorialLinkChangesSnapshot();
        setPayload(snap);
        if (!selectedFixtureId && snap.fixturesStore.articles[0]) {
          setSelectedFixtureId(snap.fixturesStore.articles[0].id);
        }
      } else {
        const res = await api.getEditorialLinkChanges(token);
        setPayload(res);
        if (!selectedFixtureId && res.fixturesStore.articles[0]) {
          setSelectedFixtureId(res.fixturesStore.articles[0].id);
        }
      }
    } catch (err) {
      onNotify?.(
        'err',
        err instanceof Error ? err.message : 'Erro ao carregar alterações controladas.'
      );
    } finally {
      setLoading(false);
    }
  }, [mode, token, onNotify, selectedFixtureId]);

  useEffect(() => {
    void loadChanges();
  }, [loadChanges]);

  useEffect(() => {
    if (!selectedLinkId && approvedProposals[0]) {
      setSelectedLinkId(approvedProposals[0].id);
    }
  }, [approvedProposals, selectedLinkId]);

  const handlePrepare = async (e: FormEvent) => {
    e.preventDefault();
    if (mode !== 'api' || !token || !selectedLinkId || !selectedFixtureId) return;
    setPreparing(true);
    try {
      const res = await api.prepareEditorialLinkChange(token, {
        linkId: selectedLinkId,
        fixtureArticleId: selectedFixtureId,
        preferredMode,
        ...(anchorOverride.trim() ? { anchorOverride: anchorOverride.trim() } : {}),
      });
      setPayload(res);
      setExpandedDiffId(res.createdChange.id);
      setAnchorOverride('');
      onNotify?.('ok', 'Alteração preparada no ambiente de fixture com hash SHA-256.');
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Falha ao preparar alteração.');
    } finally {
      setPreparing(false);
    }
  };

  const handleReview = async (changeId: string, decision: 'approved' | 'rejected') => {
    if (mode !== 'api' || !token) return;
    setBusyId(changeId);
    try {
      const note = notesById[changeId];
      const res = await api.reviewEditorialLinkChange(token, changeId, {
        decision,
        ...(note ? { notes: note } : {}),
      });
      setPayload(res);
      onNotify?.(
        'ok',
        decision === 'approved'
          ? 'Alteração aprovada individualmente.'
          : 'Alteração rejeitada.'
      );
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Erro ao revisar alteração.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApply = async (changeId: string) => {
    if (mode !== 'api' || !token) return;
    setBusyId(changeId);
    try {
      const res = await api.applyEditorialLinkChange(token, changeId);
      setPayload(res);
      onNotify?.('ok', 'Alteração aplicada ao fixture com verificação de hash e escrita atômica.');
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Erro ao aplicar alteração.');
      await loadChanges();
    } finally {
      setBusyId(null);
    }
  };

  const handleRevert = async (changeId: string) => {
    if (mode !== 'api' || !token) return;
    setBusyId(changeId);
    try {
      const note = notesById[changeId];
      const res = await api.revertEditorialLinkChange(
        token,
        changeId,
        note ? { notes: note } : undefined
      );
      setPayload(res);
      onNotify?.('ok', 'Reversão controlada concluída com verificação de hash.');
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Erro ao reverter alteração.');
      await loadChanges();
    } finally {
      setBusyId(null);
    }
  };

  const handleImportAi = async (e: FormEvent) => {
    e.preventDefault();
    if (mode !== 'api' || !token) return;
    setAiImportErrors([]);
    let parsed: unknown;
    try {
      parsed = JSON.parse(aiJsonText);
    } catch {
      setAiImportErrors(['JSON inválido. Verifique vírgulas, aspas e chaves antes de importar.']);
      return;
    }

    setImportingAi(true);
    try {
      const res = await api.importAssistedAiAnalysis(token, parsed);
      setPayload(res.changesPayload);
      setAiJsonText('');
      onArchitectureChanged?.();
      onNotify?.(
        'ok',
        `Análise assistida importada (${res.importedProposalsCount} nova(s) proposta(s) pendente(s)).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar JSON.';
      setAiImportErrors([msg]);
      onNotify?.('err', msg);
    } finally {
      setImportingAi(false);
    }
  };

  const fixtureTitleById = useMemo(() => {
    const map = new Map<string, string>();
    payload?.fixturesStore.articles.forEach((a) => map.set(a.id, a.title));
    return map;
  }, [payload]);

  if (loading && !payload) {
    return (
      <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-6 text-sm text-[#5E5C63]">
        Carregando alterações controladas (Fase 3)...
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="bg-white border border-[#6E1D45] rounded-[6px] p-6 text-sm text-[#6E1D45]">
        Não foi possível carregar os dados da Fase 3.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Safety, Policy & Pilot Mode Banner */}
      <div className="bg-white border border-[#E0CCE3] rounded-[6px] p-4 space-y-3 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-[#54205F]">
            <ShieldCheck className="w-4 h-4 text-[#557A19] shrink-0" aria-hidden="true" />
            <span>
              {payload.publishedPolicy.enabled
                ? `Fase 4 — Modo piloto explícito: ${payload.publishedPolicy.pilotArticleId}`
                : 'Fases 3/4 — Modo fixture isolado (artigos publicados bloqueados por padrão)'}
            </span>
          </div>
          <span className="text-xs text-[#5E5C63]">
            {payload.validation.valid ? 'Esquema válido' : `${payload.validation.errors.length} erro(s)`}
            {' · '}
            {mode === 'api' ? 'Execução local autenticada' : 'Produção estática (somente leitura)'}
          </span>
        </div>

        <p className="text-xs text-[#5E5C63] leading-relaxed">
          {payload.publishedPolicy.reason}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-[#F0E2F1] text-xs">
          <div className="bg-[#FFF9EF] border border-[#F0E2F1] rounded-[4px] px-3 py-2">
            <span className="block text-[#5E5C63]">Fixtures</span>
            <strong className="text-[#54205F]">
              {payload.changesStore.changes.filter((c) => resolveChangeTargetScope(c) === 'fixture').length}
            </strong>
          </div>
          <div className="bg-[#FFF9EF] border border-[#F0E2F1] rounded-[4px] px-3 py-2">
            <span className="block text-[#5E5C63]">Preparadas (publicado)</span>
            <strong className="text-[#54205F]">
              {
                payload.changesStore.changes.filter(
                  (c) => resolveChangeTargetScope(c) === 'published' && c.status === 'prepared'
                ).length
              }
            </strong>
          </div>
          <div className="bg-[#FFF9EF] border border-[#F0E2F1] rounded-[4px] px-3 py-2">
            <span className="block text-[#5E5C63]">Aprovadas (publicado)</span>
            <strong className="text-[#54205F]">
              {
                payload.changesStore.changes.filter(
                  (c) => resolveChangeTargetScope(c) === 'published' && c.status === 'approved'
                ).length
              }
            </strong>
          </div>
          <div className="bg-[#FFF9EF] border border-[#F0E2F1] rounded-[4px] px-3 py-2">
            <span className="block text-[#5E5C63]">Aplicadas (publicado)</span>
            <strong className="text-[#557A19]">
              {
                payload.changesStore.changes.filter(
                  (c) => resolveChangeTargetScope(c) === 'published' && c.status === 'applied'
                ).length
              }
            </strong>
          </div>
        </div>

        <p className="text-xs text-[#5E5C63] leading-relaxed">
          {payload.fixturesStore.fixtureNotice} As gravações locais usam verificação SHA-256 e
          escrita atômica em <code className="font-mono text-[#303033]">{payload.sourceFiles.changes}</code>{' '}
          e <code className="font-mono text-[#303033]">{payload.sourceFiles.fixtures}</code>. Fonte
          real publicada (somente leitura nesta fase):{' '}
          <code className="font-mono text-[#303033]">{payload.sourceFiles.publishedSource}</code>{' '}
          (espelho local: <code className="font-mono text-[#303033]">{payload.sourceFiles.localStoreMirror}</code>).
        </p>
      </div>

      {mode === 'static' && (
        <div className="bg-white border border-[#E0CCE3] rounded-[6px] p-4 text-xs sm:text-sm text-[#5E5C63]">
          Em produção estática (Vercel), preparação, aprovação individual, aplicação, reversão e
          importação de análises de IA ficam desativadas. Apenas a consulta ao registro e às
          comparações visuais versionadas está habilitada.
        </div>
      )}

      {/* Prepare Change From Approved Proposal (Local mode only) */}
      {mode === 'api' && (
        <form
          onSubmit={handlePrepare}
          className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-4"
        >
          <div>
            <h2 className="font-serif text-xl font-medium text-[#54205F]">
              Preparar alteração a partir de proposta aprovada
            </h2>
            <p className="mt-1 text-xs text-[#5E5C63]">
              Apenas propostas previamente marcadas como <strong>Aprovada</strong> na aba Propostas
              podem gerar uma alteração controlada com comparação visual e hashes SHA-256.
            </p>
          </div>

          {approvedProposals.length === 0 ? (
            <p className="text-xs text-[#5E5C63] bg-[#FFF9EF] border border-[#F0E2F1] rounded-[4px] p-3">
              Nenhuma proposta aprovada no momento. Para testar este fluxo, aprove uma proposta
              individualmente na sub-aba <strong>Propostas</strong>.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="p3-prop" className="block text-xs font-medium text-[#303033] mb-1">
                  Proposta aprovada
                </label>
                <select
                  id="p3-prop"
                  value={selectedLinkId}
                  onChange={(e) => setSelectedLinkId(e.target.value)}
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-xs bg-white"
                >
                  {approvedProposals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {resolveTitle(p.sourceId)} → {resolveTitle(p.targetId)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="p3-fix" className="block text-xs font-medium text-[#303033] mb-1">
                  Conteúdo de teste (fixture)
                </label>
                <select
                  id="p3-fix"
                  value={selectedFixtureId}
                  onChange={(e) => setSelectedFixtureId(e.target.value)}
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-xs bg-white"
                >
                  {payload.fixturesStore.articles.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="p3-mode" className="block text-xs font-medium text-[#303033] mb-1">
                  Modo de inserção
                </label>
                <select
                  id="p3-mode"
                  value={preferredMode}
                  onChange={(e) => setPreferredMode(e.target.value as EditorialLinkChangeMode)}
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-xs bg-white"
                >
                  <option value="anchor_wrap">Envolver texto-âncora existente (se encontrado)</option>
                  <option value="paragraph_append">Anexar parágrafo contextual</option>
                </select>
              </div>
              <div>
                <label htmlFor="p3-anc" className="block text-xs font-medium text-[#303033] mb-1">
                  Texto-âncora personalizado (opcional)
                </label>
                <input
                  id="p3-anc"
                  type="text"
                  value={anchorOverride}
                  onChange={(e) => setAnchorOverride(e.target.value)}
                  placeholder="Ex.: higiene do sono"
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-xs focus:border-[#54205F] focus:outline-none"
                />
              </div>
            </div>
          )}

          {approvedProposals.length > 0 && (
            <button
              type="submit"
              disabled={preparing}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#54205F] px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-[#41174A] disabled:opacity-60"
            >
              <FileDiff className="w-4 h-4" aria-hidden="true" />
              {preparing ? 'Preparando...' : 'Preparar alteração no fixture'}
            </button>
          )}
        </form>
      )}

      {/* Changes List & Visual Diff */}
      <div className="space-y-4">
        <h2 className="font-serif text-xl font-medium text-[#54205F]">
          Alterações controladas ({payload.changesStore.changes.length})
        </h2>

        {payload.changesStore.changes.length === 0 ? (
          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-6 text-sm text-[#5E5C63]">
            Nenhuma alteração controlada preparada ainda. Os 8 artigos publicados permanecem intactos.
          </div>
        ) : (
          payload.changesStore.changes.map((chg) => {
            const isOpen = expandedDiffId === chg.id;
            const isBusy = busyId === chg.id;
            const scope = resolveChangeTargetScope(chg);
            const diffLines = isOpen ? computeLineDiff(chg.snippetOriginal, chg.snippetProposed) : [];

            return (
              <article
                key={chg.id}
                className="bg-white border border-[#E0CCE3]/75 rounded-[6px] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-[4px] border font-medium ${CHANGE_STATUS_STYLES[chg.status]}`}
                      >
                        {getChangeStatusLabel(chg)}
                      </span>
                      {scope === 'fixture' ? (
                        <span className="text-[11px] font-medium text-[#54205F]">Fixture</span>
                      ) : (
                        <span className="text-[11px] font-medium text-[#6E1D45]">
                          Artigo publicado{chg.pilotAuthorized ? ' (piloto)' : ''}
                        </span>
                      )}
                      <span className="text-[#5E5C63]">Modo: {chg.insertionMode}</span>
                    </div>
                    <h3 className="font-serif text-lg font-medium text-[#54205F]">
                      {scope === 'fixture'
                        ? fixtureTitleById.get(chg.articleId) || chg.articleId
                        : resolveTitle(chg.articleId)}{' '}
                      <span className="font-sans text-[#78A928]">→</span> {chg.targetUrl}
                    </h3>
                    <p className="text-xs text-[#5E5C63] font-mono">
                      link: {chg.linkId} · before: {chg.beforeHash.slice(0, 12)} · after:{' '}
                      {chg.afterHash.slice(0, 12)} · âncora: &ldquo;{chg.anchorText}&rdquo;
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedDiffId(isOpen ? null : chg.id)}
                    className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E0CCE3] bg-white px-3 py-1.5 text-xs font-medium text-[#54205F] hover:bg-[#F0E2F1]"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    {isOpen ? 'Ocultar diff' : 'Comparar original vs proposto'}
                  </button>
                </div>

                {chg.conflictReason && (
                  <p className="text-xs text-[#6E1D45] bg-[#FDF1F6] border border-[#E8BDD0] rounded-[4px] p-2.5 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{chg.conflictReason}</span>
                  </p>
                )}

                {chg.justification && (
                  <p className="text-xs text-[#303033] bg-[#FFF9EF] border border-[#F0E2F1] rounded-[4px] p-2.5">
                    <strong className="text-[#54205F]">Justificativa editorial:</strong>{' '}
                    {chg.justification}
                  </p>
                )}

                {chg.notes && (
                  <p className="text-xs text-[#5E5C63]">
                    <strong className="text-[#303033]">Nota:</strong> {chg.notes}
                  </p>
                )}

                {isOpen && (
                  <div className="border border-[#E0CCE3] rounded-[4px] overflow-hidden">
                    <div className="bg-[#FFF9EF] px-3 py-2 border-b border-[#E0CCE3] text-xs font-medium text-[#54205F]">
                      Comparação visual (Original vs Proposto)
                    </div>
                    <div className="divide-y divide-[#F0E2F1] font-mono text-[11px] overflow-x-auto">
                      {diffLines.map((line, i) => (
                        <div
                          key={i}
                          className={`px-3 py-1.5 whitespace-pre-wrap break-words flex gap-3 ${
                            line.kind === 'removed'
                              ? 'bg-[#FDF1F6] text-[#6E1D45]'
                              : line.kind === 'added'
                                ? 'bg-[#F2F7E7] text-[#3E5A12]'
                                : 'bg-white text-[#303033]'
                          }`}
                        >
                          <span className="w-6 shrink-0 text-right opacity-60 select-none">
                            {line.kind === 'removed' ? '-' : line.kind === 'added' ? '+' : ' '}
                          </span>
                          <span className="flex-1">{line.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {mode === 'api' && (chg.status === 'prepared' || chg.status === 'approved' || chg.status === 'applied') && (
                  <div className="pt-3 border-t border-[#F0E2F1] flex flex-col sm:flex-row sm:items-center gap-3">
                    <input
                      type="text"
                      value={notesById[chg.id] ?? ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [chg.id]: e.target.value }))
                      }
                      placeholder="Nota editorial opcional..."
                      className="flex-1 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-xs focus:border-[#54205F] focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {chg.status === 'prepared' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReview(chg.id, 'approved')}
                            className="inline-flex items-center gap-1 rounded-[4px] bg-[#557A19] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#466414] disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Aprovar individualmente
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReview(chg.id, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-[4px] border border-[#E8BDD0] bg-white px-3 py-1.5 text-xs font-medium text-[#6E1D45] hover:bg-[#FDF1F6] disabled:opacity-60"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            Rejeitar
                          </button>
                        </>
                      )}
                      {chg.status === 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy || (scope === 'published' && !payload.publishedPolicy.sourceFileWriteReady)}
                          title={
                            scope === 'published' && !payload.publishedPolicy.sourceFileWriteReady
                              ? 'Aplicação direta em artigos publicados retida nesta Fase 4 até autorização final do piloto.'
                              : undefined
                          }
                          onClick={() => void handleApply(chg.id)}
                          className="inline-flex items-center gap-1 rounded-[4px] bg-[#54205F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#41174A] disabled:opacity-60"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          {scope === 'fixture'
                            ? 'Aplicar no fixture (SHA-256)'
                            : payload.publishedPolicy.sourceFileWriteReady
                              ? 'Aplicar no piloto (sincronizado + SHA-256)'
                              : 'Aplicar no piloto (bloqueado por padrão)'}
                        </button>
                      )}
                      {chg.status === 'applied' && (
                        <button
                          type="button"
                          disabled={isBusy || (scope === 'published' && !payload.publishedPolicy.sourceFileWriteReady)}
                          onClick={() => void handleRevert(chg.id)}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[#54205F] bg-white px-3 py-1.5 text-xs font-medium text-[#54205F] hover:bg-[#F0E2F1] disabled:opacity-60"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Reverter com verificação de hash
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Validated Assisted AI JSON Import (Local mode only) */}
      {mode === 'api' && (
        <form
          onSubmit={handleImportAi}
          className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-3"
        >
          <div>
            <h2 className="font-serif text-xl font-medium text-[#54205F]">
              Importação validada de análise assistida por IA
            </h2>
            <p className="mt-1 text-xs text-[#5E5C63]">
              Cole o JSON exportado manualmente do Google AI Studio (com{' '}
              <code className="font-mono text-[#303033]">schemaVersion: 1</code> e{' '}
              <code className="font-mono text-[#303033]">analysisSource: "assisted_ai"</code>).
              IDs inexistentes, páginas legais, auto-links e duplicações são bloqueados antes da
              gravação.
            </p>
          </div>

          <textarea
            rows={6}
            value={aiJsonText}
            onChange={(e) => setAiJsonText(e.target.value)}
            placeholder='{"schemaVersion":1,"analysisSource":"assisted_ai","analysisType":"assisted_ai_export","contentId":"art-cinco-pilares-equilibrio","relatedContentIds":["art-higiene-do-sono"],"summary":"...","recommendations":["..."]}'
            aria-label="JSON de análise assistida por IA"
            className="w-full rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF]/50 p-3 font-mono text-xs text-[#303033] focus:border-[#54205F] focus:outline-none"
          />

          {aiImportErrors.length > 0 && (
            <ul className="text-xs text-[#6E1D45] bg-[#FDF1F6] border border-[#E8BDD0] rounded-[4px] p-3 space-y-1">
              {aiImportErrors.map((err, i) => (
                <li key={i}>• {err}</li>
              ))}
            </ul>
          )}

          <button
            type="submit"
            disabled={importingAi || !aiJsonText.trim()}
            className="inline-flex items-center gap-2 rounded-[4px] border border-[#54205F] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#54205F] hover:bg-[#F0E2F1] disabled:opacity-60"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            {importingAi ? 'Validando...' : 'Validar e importar análise'}
          </button>
        </form>
      )}

      {/* Phase 3 Application History */}
      <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#54205F]" aria-hidden="true" />
          <h2 className="font-serif text-xl font-medium text-[#54205F]">
            Histórico de aplicações e reversões ({payload.changesStore.history.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E0CCE3]/65 bg-[#FFF9EF]/60 text-[#5E5C63]">
              <tr>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Data</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Ação</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Hashes</th>
                <th className="py-2.5 px-3 font-medium">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E2F1]">
              {payload.changesStore.history.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 px-3 text-[#5E5C63] tabular-nums whitespace-nowrap">
                    {formatDateTimePtBr(ev.createdAt)}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#54205F] whitespace-nowrap">
                    {CHANGE_HISTORY_LABELS[ev.action]}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#5E5C63] whitespace-nowrap">
                    {ev.beforeHash ? ev.beforeHash.slice(0, 8) : '—'} →{' '}
                    {ev.afterHash ? ev.afterHash.slice(0, 8) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-[#303033]">{ev.note}</td>
                </tr>
              ))}
              {payload.changesStore.history.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-5 px-3 text-[#5E5C63] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#557A19]" aria-hidden="true" />
                    Nenhum evento de aplicação ou reversão registrado ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
