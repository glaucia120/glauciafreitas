import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileDiff,
  FileText,
  FolderTree,
  GitBranch,
  History,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  classifyRelevanceScore,
  type EditorialAnalysisSource,
  type EditorialHistoryAction,
  type EditorialLink,
  type EditorialLinkStatus,
  type EditorialLinkType,
  type PreArticleReportResult,
} from '../../../shared/editorialArchitecture.ts';
import { api } from '../../lib/api.ts';
import {
  computeStaticPreArticleReport,
  getStaticEditorialArchitectureSnapshot,
  type EditorialArchitecturePayload,
} from '../../lib/editorialArchitectureData.ts';
import { EditorialLinkChangesPanel } from './EditorialLinkChangesPanel.tsx';
import { EditorialBatchesPanel } from './EditorialBatchesPanel.tsx';

interface EditorialArchitectureSectionProps {
  mode: 'api' | 'static';
  token?: string | null;
  onNotify?: (type: 'ok' | 'err', text: string) => void;
}

type ArchSubTab =
  | 'overview'
  | 'map'
  | 'audit'
  | 'proposals'
  | 'batches'
  | 'changes'
  | 'pre_article'
  | 'rules';

const LINK_TYPE_LABELS: Record<EditorialLinkType, string> = {
  article_to_article: 'Artigo → Artigo',
  article_to_category: 'Artigo → Categoria',
  article_to_book: 'Artigo → Livro',
  category_to_category: 'Categoria → Categoria',
  category_to_article: 'Categoria → Artigo',
  book_to_article: 'Livro → Artigo',
  book_to_category: 'Livro → Categoria',
};

const LINK_STATUS_LABELS: Record<EditorialLinkStatus, string> = {
  proposed: 'Proposta',
  pending_review: 'Pendente de revisão',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  deferred: 'Adiada',
  implemented: 'Implementada',
};

const LINK_STATUS_STYLES: Record<EditorialLinkStatus, string> = {
  implemented: 'text-[#557A19] bg-[#F2F7E7] border-[#C9DE9F]',
  approved: 'text-[#54205F] bg-[#F0E2F1] border-[#D8B9DC]',
  pending_review: 'text-[#303033] bg-[#FFF9EF] border-[#E0CCE3]',
  proposed: 'text-[#303033] bg-[#FFF9EF] border-[#E0CCE3]',
  deferred: 'text-[#5E5C63] bg-[#F5F4F6] border-[#DFDDE2]',
  rejected: 'text-[#6E1D45] bg-[#FDF1F6] border-[#E8BDD0]',
};

const ORIGIN_LABELS: Record<EditorialAnalysisSource, string> = {
  local_rules: 'Regra automática local',
  assisted_ai: 'Análise assistida por IA',
  human_review: 'Revisão humana',
};

const HISTORY_ACTION_LABELS: Record<EditorialHistoryAction, string> = {
  proposal_created: 'Proposta criada',
  proposal_approved: 'Proposta aprovada',
  proposal_rejected: 'Proposta rejeitada',
  proposal_deferred: 'Proposta adiada',
  proposal_implemented: 'Link implementado',
  relation_removed: 'Relação removida',
  audit_executed: 'Auditoria executada',
  rules_updated: 'Regras atualizadas',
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

export function EditorialArchitectureSection({
  mode,
  token,
  onNotify,
}: EditorialArchitectureSectionProps) {
  const [subTab, setSubTab] = useState<ArchSubTab>('overview');
  const [data, setData] = useState<EditorialArchitecturePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAudit, setBusyAudit] = useState(false);

  // Relation map selection
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Proposals filters & decision drafts
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [originFilter, setOriginFilter] = useState<string>('');
  const [proposalSearch, setProposalSearch] = useState('');
  const [decisionNotesById, setDecisionNotesById] = useState<Record<string, string>>({});
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);

  // Pre-article form
  const [preTitle, setPreTitle] = useState('');
  const [preTopic, setPreTopic] = useState('');
  const [preCategoryId, setPreCategoryId] = useState('');
  const [preKeywordsText, setPreKeywordsText] = useState('');
  const [preResult, setPreResult] = useState<{
    report: PreArticleReportResult;
    aiPrompt: string;
  } | null>(null);
  const [busyPre, setBusyPre] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'static' || !token) {
        const snapshot = getStaticEditorialArchitectureSnapshot();
        setData(snapshot);
        if (!preCategoryId) {
          const firstCat = snapshot.registry.items.find((i) => i.type === 'category');
          if (firstCat) setPreCategoryId(firstCat.id);
        }
      } else {
        const payload = await api.getEditorialArchitecture(token);
        setData(payload);
        if (!preCategoryId) {
          const firstCat = payload.registry.items.find((i) => i.type === 'category');
          if (firstCat) setPreCategoryId(firstCat.id);
        }
      }
    } catch (err) {
      onNotify?.(
        'err',
        err instanceof Error ? err.message : 'Erro ao carregar a Arquitetura Editorial.'
      );
    } finally {
      setLoading(false);
    }
  }, [mode, token, onNotify, preCategoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const itemById = useMemo(() => {
    const map = new Map<string, EditorialArchitecturePayload['registry']['items'][number]>();
    if (!data) return map;
    for (const item of data.registry.items) {
      map.set(item.id, item);
    }
    return map;
  }, [data]);

  const eligibleItems = useMemo(() => {
    if (!data) return [];
    return data.registry.items.filter(
      (i) => i.status === 'published' && !(i.type === 'page' && i.eligibleForInternalLinking === false)
    );
  }, [data]);

  const articleItems = useMemo(
    () => eligibleItems.filter((i) => i.type === 'article'),
    [eligibleItems]
  );
  const categoryItems = useMemo(
    () => eligibleItems.filter((i) => i.type === 'category'),
    [eligibleItems]
  );
  const bookItems = useMemo(
    () => eligibleItems.filter((i) => i.type === 'book'),
    [eligibleItems]
  );

  const filteredLinks = useMemo(() => {
    if (!data) return [];
    const needle = proposalSearch.trim().toLowerCase();
    return data.linksStore.links.filter((link) => {
      if (statusFilter && link.status !== statusFilter) return false;
      if (typeFilter && link.type !== typeFilter) return false;
      if (originFilter && link.analysisSource !== originFilter) return false;
      if (needle) {
        const srcTitle = itemById.get(link.sourceId)?.title.toLowerCase() || '';
        const tgtTitle = itemById.get(link.targetId)?.title.toLowerCase() || '';
        const hay = `${link.sourceId} ${link.targetId} ${srcTitle} ${tgtTitle} ${link.anchorText} ${link.justification}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [data, statusFilter, typeFilter, originFilter, proposalSearch, itemById]);

  const selectedConnections = useMemo(() => {
    if (!data || !selectedNodeId) return { incoming: [] as EditorialLink[], outgoing: [] as EditorialLink[] };
    const links = data.linksStore.links;
    return {
      outgoing: links.filter((l) => l.sourceId === selectedNodeId && l.status !== 'rejected'),
      incoming: links.filter((l) => l.targetId === selectedNodeId && l.status !== 'rejected'),
    };
  }, [data, selectedNodeId]);

  const handleRunReadOnlyAudit = async () => {
    if (mode !== 'api' || !token) return;
    setBusyAudit(true);
    try {
      const res = await api.runReadOnlyLinkAudit(token);
      setData(res);
      onNotify?.('ok', 'Auditoria executada em memória (modo somente leitura).');
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Erro ao executar auditoria.');
    } finally {
      setBusyAudit(false);
    }
  };

  const handleLinkDecision = async (
    linkId: string,
    status: Extract<EditorialLinkStatus, 'approved' | 'rejected' | 'deferred' | 'pending_review'>
  ) => {
    if (mode !== 'api' || !token) return;
    setBusyLinkId(linkId);
    try {
      const draftNote = decisionNotesById[linkId];
      const res = await api.decideEditorialLink(token, linkId, {
        status,
        ...(typeof draftNote === 'string' ? { notes: draftNote } : {}),
      });
      setData(res);
      setDecisionNotesById((prev) => {
        const next = { ...prev };
        delete next[linkId];
        return next;
      });
      onNotify?.('ok', `Decisão registrada: ${LINK_STATUS_LABELS[status]}.`);
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Não foi possível salvar a decisão.');
    } finally {
      setBusyLinkId(null);
    }
  };

  const handlePreArticleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const keywords = preKeywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (!preTitle.trim() && !preTopic.trim()) {
      onNotify?.('err', 'Informe ao menos um título ou tema.');
      return;
    }

    const input = {
      title: preTitle.trim(),
      topic: preTopic.trim() || preTitle.trim(),
      categoryId: preCategoryId || categoryItems[0]?.id || '',
      keywords,
    };

    setBusyPre(true);
    try {
      if (mode === 'static' || !token) {
        setPreResult(computeStaticPreArticleReport(input));
      } else {
        const res = await api.generatePreArticleReport(token, input);
        setPreResult(res);
      }
      setCopiedPrompt(false);
    } catch (err) {
      onNotify?.('err', err instanceof Error ? err.message : 'Erro ao gerar relatório pré-artigo.');
    } finally {
      setBusyPre(false);
    }
  };

  const handleCopyPrompt = async () => {
    if (!preResult?.aiPrompt) return;
    try {
      await navigator.clipboard.writeText(preResult.aiPrompt);
      setCopiedPrompt(true);
      onNotify?.('ok', 'Prompt copiado para uso manual no Google AI Studio.');
      window.setTimeout(() => setCopiedPrompt(false), 3000);
    } catch {
      onNotify?.('err', 'Não foi possível copiar automaticamente. Selecione e copie o texto abaixo.');
    }
  };

  const resolveTitle = (id: string): string => itemById.get(id)?.title || id;

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-8 text-sm text-[#5E5C63]">
        Carregando Arquitetura Editorial...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-[#6E1D45] rounded-[6px] p-6 text-sm text-[#6E1D45]">
        Não foi possível carregar os dados de Arquitetura Editorial.
      </div>
    );
  }

  const allLinks = data.linksStore.links;
  const implementedCount = allLinks.filter((l) => l.status === 'implemented').length;
  const approvedCount = allLinks.filter((l) => l.status === 'approved').length;
  const pendingCount = allLinks.filter(
    (l) => l.status === 'proposed' || l.status === 'pending_review'
  ).length;
  const rules = data.linksStore.rules;
  const audit = data.audit;
  const totalIssuesLastAudit = audit.countsBySeverity.error + audit.countsBySeverity.warning;

  const subTabs: Array<{ id: ArchSubTab; label: string; icon: typeof Layers }> = [
    { id: 'overview', label: 'Visão geral', icon: Layers },
    { id: 'map', label: 'Mapa de relações', icon: GitBranch },
    { id: 'audit', label: 'Auditoria de links', icon: ShieldCheck },
    { id: 'proposals', label: `Propostas (${pendingCount})`, icon: ArrowRight },
    { id: 'batches', label: 'Lotes (Fase 5)', icon: Layers },
    { id: 'changes', label: 'Alterações (Fase 3)', icon: FileDiff },
    { id: 'pre_article', label: 'Pré-artigo & IA manual', icon: Sparkles },
    { id: 'rules', label: 'Regras e histórico', icon: History },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-medium text-[#54205F]">
            Arquitetura Editorial e Links Internos
          </h1>
          <p className="mt-1 text-sm text-[#5E5C63] max-w-3xl">
            Gestão versionada no GitHub (custo zero, sem banco de dados e sem chamadas de API de
            IA). Avaliações automáticas são determinísticas e exigem revisão humana antes de
            qualquer alteração nos artigos publicados.
          </p>
          <p className="mt-1.5 text-xs text-[#5E5C63]">
            Fontes:{' '}
            <code className="font-mono text-[#303033]">{data.sourceFiles.links}</code> ·{' '}
            <code className="font-mono text-[#303033]">{data.sourceFiles.analyses}</code> ·{' '}
            <code className="font-mono text-[#303033]">{data.sourceFiles.history}</code>
          </p>
        </div>

        {mode === 'api' && (
          <button
            type="button"
            disabled={busyAudit}
            onClick={() => void handleRunReadOnlyAudit()}
            className="inline-flex items-center justify-center gap-2 rounded-[4px] border border-[#54205F] bg-white px-4 py-2 text-sm font-medium text-[#54205F] hover:bg-[#F0E2F1] disabled:opacity-60 transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${busyAudit ? 'animate-spin' : ''}`} aria-hidden="true" />
            Executar auditoria (leitura)
          </button>
        )}
      </div>

      {/* Mode & Integrity Banner */}
      <div
        className={`bg-white border rounded-[6px] p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
          data.validation.valid ? 'border-[#E0CCE3]/65' : 'border-[#6E1D45]'
        }`}
      >
        <div className="flex items-center gap-2">
          {data.validation.valid ? (
            <CheckCircle2 className="w-4 h-4 text-[#557A19] shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#6E1D45] shrink-0" aria-hidden="true" />
          )}
          <span className="font-medium text-[#54205F]">
            {data.validation.valid
              ? 'Integridade estrutural validada'
              : `${data.validation.errors.length} erro(s) de validação encontrado(s)`}
          </span>
          <span className="text-[#5E5C63]">
            · {mode === 'api' ? 'Modo local (decisões salvas nos JSONs versionados)' : 'Modo estático (somente consulta)'}
          </span>
        </div>
        <span className="text-xs text-[#5E5C63] tabular-nums">
          Última auditoria gravada: {formatDateTimePtBr(data.linksStore.lastAuditAt)}
        </span>
      </div>

      {/* Sub-navigation */}
      <div
        role="tablist"
        aria-label="Seções da Arquitetura Editorial"
        className="flex flex-wrap gap-2 border-b border-[#E0CCE3]/70 pb-4"
      >
        {subTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm rounded-[4px] transition-colors whitespace-nowrap shrink-0 ${
              subTab === id
                ? 'bg-[#54205F] text-white font-medium'
                : 'bg-white border border-[#E0CCE3]/70 text-[#303033] hover:bg-[#F0E2F1]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: VISÃO GERAL */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Conteúdos elegíveis', value: eligibleItems.length, tone: 'text-[#54205F]' },
              { label: 'Relações registradas', value: allLinks.length, tone: 'text-[#54205F]' },
              { label: 'Propostas pendentes', value: pendingCount, tone: 'text-[#303033]' },
              { label: 'Relações aprovadas', value: approvedCount, tone: 'text-[#54205F]' },
              { label: 'Implementadas nos artigos', value: implementedCount, tone: 'text-[#557A19]' },
              { label: 'Sem links de entrada', value: audit.missingIncomingLinks.length, tone: 'text-[#303033]' },
              { label: 'Sem links de saída', value: audit.missingOutgoingLinks.length, tone: 'text-[#303033]' },
              {
                label: 'Erros e alertas (auditoria)',
                value: totalIssuesLastAudit,
                tone: audit.countsBySeverity.error > 0 ? 'text-[#6E1D45]' : 'text-[#54205F]',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4"
              >
                <p className="text-xs text-[#5E5C63]">{kpi.label}</p>
                <p className={`mt-1.5 font-serif text-3xl font-medium tabular-nums ${kpi.tone}`}>
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {/* Cluster Gap Summary */}
          {data.analysesStore.analyses.length > 0 && (
            <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-medium text-[#54205F]">
                  Diagnóstico estrutural atual
                </h2>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF] text-[#5E5C63]">
                  Origem: {ORIGIN_LABELS[data.analysesStore.analyses[0].analysisSource]}
                </span>
              </div>
              <p className="text-sm text-[#303033] leading-relaxed">
                {data.analysesStore.analyses[0].summary}
              </p>
              <ul className="space-y-1.5 text-sm text-[#303033] list-disc pl-5">
                {data.analysesStore.analyses[0].recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Latest History */}
          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-medium text-[#54205F]">
                Últimos registros de histórico
              </h2>
              <button
                type="button"
                onClick={() => setSubTab('rules')}
                className="text-xs font-medium text-[#54205F] hover:underline"
              >
                Ver histórico completo
              </button>
            </div>
            <ul className="divide-y divide-[#F0E2F1] text-sm">
              {data.historyStore.events.slice(0, 5).map((ev) => (
                <li key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <span className="font-medium text-[#54205F]">
                      {HISTORY_ACTION_LABELS[ev.action]}
                    </span>
                    <span className="mx-2 text-[#E0CCE3]">·</span>
                    <span className="text-[#303033]">{ev.note}</span>
                  </div>
                  <span className="text-xs text-[#5E5C63] tabular-nums shrink-0">
                    {formatDateTimePtBr(ev.createdAt)}
                  </span>
                </li>
              ))}
              {data.historyStore.events.length === 0 && (
                <li className="py-4 text-[#5E5C63]">Nenhum evento registrado ainda.</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: MAPA DE RELAÇÕES */}
      {subTab === 'map' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#303033]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#78A928]" aria-hidden="true" />
              Link implementado no artigo
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#54205F]" aria-hidden="true" />
              Proposta aprovada (aguardando inserção humana)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C9B3CF]" aria-hidden="true" />
              Proposta pendente de revisão
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#6E1D45]" aria-hidden="true" />
              Artigo isolado (sem entrada nem saída)
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Grouped Inventory Grid */}
            <div className="lg:col-span-8 space-y-6">
              {/* Articles */}
              <div className="space-y-3">
                <h2 className="flex items-center gap-2 font-serif text-lg font-medium text-[#54205F]">
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  Artigos ({articleItems.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {articleItems.map((item) => {
                    const row = audit.articleRows.find((r) => r.articleId === item.id);
                    const isIsolated = row?.isolated ?? false;
                    const isSelected = selectedNodeId === item.id;
                    const implIn = row?.incomingArticleLinks.length ?? 0;
                    const implOut = row?.outgoingArticleLinks.length ?? 0;
                    const pendingRel = allLinks.filter(
                      (l) =>
                        (l.sourceId === item.id || l.targetId === item.id) &&
                        (l.status === 'pending_review' || l.status === 'proposed')
                    ).length;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedNodeId(item.id)}
                        className={`text-left bg-white rounded-[6px] p-4 border transition-colors ${
                          isSelected
                            ? 'border-[#54205F] ring-2 ring-[#54205F]/20'
                            : isIsolated
                              ? 'border-[#6E1D45] bg-[#FDF1F6]/40 hover:border-[#6E1D45]'
                              : 'border-[#E0CCE3]/70 hover:border-[#54205F]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-[#54205F]">Artigo</span>
                          {isIsolated && (
                            <span className="text-[11px] font-medium text-[#6E1D45]">
                              Isolado
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-medium text-[#303033] leading-snug">
                          {item.title}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-[#5E5C63] tabular-nums">
                          <span className="text-[#557A19] font-medium">
                            Saída: {implOut}
                          </span>
                          <span className="text-[#557A19] font-medium">
                            Entrada: {implIn}
                          </span>
                          <span>Pendentes: {pendingRel}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Categories & Books */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h2 className="flex items-center gap-2 font-serif text-lg font-medium text-[#54205F]">
                    <FolderTree className="w-4 h-4" aria-hidden="true" />
                    Categorias ({categoryItems.length})
                  </h2>
                  <div className="space-y-2.5">
                    {categoryItems.map((cat) => {
                      const isSelected = selectedNodeId === cat.id;
                      const relCount = allLinks.filter(
                        (l) =>
                          (l.sourceId === cat.id || l.targetId === cat.id) &&
                          l.status !== 'rejected'
                      ).length;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedNodeId(cat.id)}
                          className={`w-full text-left bg-white rounded-[6px] p-3.5 border transition-colors ${
                            isSelected
                              ? 'border-[#54205F] ring-2 ring-[#54205F]/20'
                              : 'border-[#E0CCE3]/70 hover:border-[#54205F]'
                          }`}
                        >
                          <p className="text-sm font-medium text-[#303033]">{cat.title}</p>
                          <p className="mt-1 text-[11px] text-[#5E5C63] tabular-nums">
                            Conexões registradas: {relCount}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <h2 className="flex items-center gap-2 font-serif text-lg font-medium text-[#54205F]">
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    Livros ({bookItems.length})
                  </h2>
                  <div className="space-y-2.5">
                    {bookItems.map((book) => {
                      const isSelected = selectedNodeId === book.id;
                      const relCount = allLinks.filter(
                        (l) =>
                          (l.sourceId === book.id || l.targetId === book.id) &&
                          l.status !== 'rejected'
                      ).length;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => setSelectedNodeId(book.id)}
                          className={`w-full text-left bg-white rounded-[6px] p-3.5 border transition-colors ${
                            isSelected
                              ? 'border-[#54205F] ring-2 ring-[#54205F]/20'
                              : 'border-[#E0CCE3]/70 hover:border-[#54205F]'
                          }`}
                        >
                          <p className="text-sm font-medium text-[#303033]">{book.title}</p>
                          <p className="mt-1 text-[11px] text-[#5E5C63] tabular-nums">
                            Conexões registradas: {relCount}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Node Connection Inspector */}
            <div className="lg:col-span-4">
              <div className="bg-white border border-[#E0CCE3] rounded-[6px] p-5 sticky top-24 space-y-4">
                {!selectedNodeId ? (
                  <p className="text-sm text-[#5E5C63] leading-relaxed">
                    Selecione qualquer artigo, categoria ou livro à esquerda para inspecionar suas
                    relações de entrada e saída (implementadas, aprovadas e pendentes).
                  </p>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2 border-b border-[#F0E2F1] pb-3">
                      <div>
                        <p className="text-[11px] font-mono text-[#5E5C63]">{selectedNodeId}</p>
                        <h3 className="font-serif text-lg font-medium text-[#54205F] leading-snug mt-0.5">
                          {resolveTitle(selectedNodeId)}
                        </h3>
                      </div>
                      <button
                        type="button"
                        aria-label="Limpar seleção"
                        onClick={() => setSelectedNodeId(null)}
                        className="p-1 text-[#5E5C63] hover:text-[#54205F]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-[#303033]">
                        Conexões de saída ({selectedConnections.outgoing.length})
                      </h4>
                      {selectedConnections.outgoing.length === 0 ? (
                        <p className="text-xs text-[#5E5C63]">Nenhuma saída registrada.</p>
                      ) : (
                        <ul className="space-y-2">
                          {selectedConnections.outgoing.map((l) => (
                            <li
                              key={l.id}
                              className={`text-xs border rounded-[4px] p-2.5 ${LINK_STATUS_STYLES[l.status]}`}
                            >
                              <p className="font-medium leading-snug">→ {resolveTitle(l.targetId)}</p>
                              <p className="mt-1 opacity-85">
                                {LINK_STATUS_LABELS[l.status]} · {LINK_TYPE_LABELS[l.type]}
                                {l.relevanceScore !== null ? ` · ${l.relevanceScore}/100` : ''}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-[#303033]">
                        Conexões de entrada ({selectedConnections.incoming.length})
                      </h4>
                      {selectedConnections.incoming.length === 0 ? (
                        <p className="text-xs text-[#5E5C63]">Nenhuma entrada registrada.</p>
                      ) : (
                        <ul className="space-y-2">
                          {selectedConnections.incoming.map((l) => (
                            <li
                              key={l.id}
                              className={`text-xs border rounded-[4px] p-2.5 ${LINK_STATUS_STYLES[l.status]}`}
                            >
                              <p className="font-medium leading-snug">← {resolveTitle(l.sourceId)}</p>
                              <p className="mt-1 opacity-85">
                                {LINK_STATUS_LABELS[l.status]} · {LINK_TYPE_LABELS[l.type]}
                                {l.relevanceScore !== null ? ` · ${l.relevanceScore}/100` : ''}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: AUDITORIA DE LINKS */}
      {subTab === 'audit' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4">
              <p className="text-xs text-[#5E5C63]">Erros estruturais</p>
              <p
                className={`mt-1 font-serif text-3xl font-medium tabular-nums ${
                  audit.countsBySeverity.error > 0 ? 'text-[#6E1D45]' : 'text-[#557A19]'
                }`}
              >
                {audit.countsBySeverity.error}
              </p>
            </div>
            <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4">
              <p className="text-xs text-[#5E5C63]">Alertas (ex.: artigos isolados)</p>
              <p className="mt-1 font-serif text-3xl font-medium text-[#54205F] tabular-nums">
                {audit.countsBySeverity.warning}
              </p>
            </div>
            <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4">
              <p className="text-xs text-[#5E5C63]">Oportunidades identificadas</p>
              <p className="mt-1 font-serif text-3xl font-medium text-[#303033] tabular-nums">
                {audit.countsBySeverity.opportunity}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E0CCE3]/65 bg-[#FFF9EF]/60 text-xs text-[#5E5C63]">
                <tr>
                  <th className="py-3.5 px-4 font-medium">Artigo</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Saída (máx. {rules.maxContextualArticleLinks})</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Entrada</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Cat. (máx. {rules.maxContextualCategoryLinks})</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Livros (máx. {rules.maxContextualBookLinks})</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Relac. (máx. {rules.maxRelatedCards})</th>
                  <th className="py-3.5 px-4 font-medium whitespace-nowrap">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E2F1]">
                {audit.articleRows.map((row) => (
                  <tr key={row.articleId} className="hover:bg-[#FFF9EF]/50">
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[#303033]">{row.title}</p>
                      <p className="text-[11px] text-[#5E5C63] font-mono">/artigos/{row.slug}</p>
                    </td>
                    <td className="py-3.5 px-3 tabular-nums">{row.outgoingArticleLinks.length}</td>
                    <td className="py-3.5 px-3 tabular-nums">{row.incomingArticleLinks.length}</td>
                    <td className="py-3.5 px-3 tabular-nums">{row.categoryLinks.length}</td>
                    <td className="py-3.5 px-3 tabular-nums">{row.bookLinks.length}</td>
                    <td className="py-3.5 px-3 tabular-nums">{row.relatedCards.length}</td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      {row.brokenLinks.length > 0 || row.duplicateLinks.length > 0 ? (
                        <span className="text-[#6E1D45] font-medium">Erro de link</span>
                      ) : row.isolated ? (
                        <span className="text-[#6E1D45] font-medium">Isolado</span>
                      ) : row.overLimit ? (
                        <span className="text-[#54205F] font-medium">Acima do limite</span>
                      ) : row.missingIncomingLinks || row.missingOutgoingLinks ? (
                        <span className="text-[#5E5C63]">Oportunidade</span>
                      ) : (
                        <span className="text-[#557A19] font-medium">Conectado</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-3">
            <h2 className="font-serif text-xl font-medium text-[#54205F]">
              Detalhamento da auditoria ({audit.auditIssues.length})
            </h2>
            <ul className="divide-y divide-[#F0E2F1] text-xs sm:text-sm max-h-[380px] overflow-y-auto">
              {audit.auditIssues.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`} className="py-2.5 flex items-start gap-2.5">
                  <span
                    className={`font-medium shrink-0 ${
                      issue.severity === 'error'
                        ? 'text-[#6E1D45]'
                        : issue.severity === 'warning'
                          ? 'text-[#54205F]'
                          : 'text-[#5E5C63]'
                    }`}
                  >
                    {issue.severity === 'error'
                      ? 'Erro'
                      : issue.severity === 'warning'
                        ? 'Alerta'
                        : 'Oportunidade'}
                  </span>
                  <span className="text-[#303033]">{issue.message}</span>
                </li>
              ))}
              {audit.auditIssues.length === 0 && (
                <li className="py-3 text-[#557A19]">Nenhum problema ou oportunidade pendente.</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: OPORTUNIDADES E PROPOSTAS */}
      {subTab === 'proposals' && (
        <div className="space-y-5">
          {mode === 'static' && (
            <div className="bg-white border border-[#E0CCE3] rounded-[6px] p-4 text-xs sm:text-sm text-[#5E5C63]">
              Em ambiente estático (Vercel), a aprovação, rejeição ou adiamento de propostas está
              desativada para manter transparência total. Para registrar decisões humanas, execute o
              painel localmente com <code className="font-mono text-[#303033]">npm run dev</code>.
            </div>
          )}

          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4">
            <div className="md:col-span-4 flex items-center border border-[#E0CCE3] rounded-[4px] px-3">
              <Search className="w-4 h-4 text-[#5E5C63] shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={proposalSearch}
                onChange={(e) => setProposalSearch(e.target.value)}
                placeholder="Buscar por título, âncora ou justificativa..."
                aria-label="Buscar propostas"
                className="w-full px-2.5 py-2 text-sm focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por status"
              className="md:col-span-3 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
            >
              <option value="">Todos os status</option>
              <option value="implemented">Implementada</option>
              <option value="approved">Aprovada</option>
              <option value="pending_review">Pendente de revisão</option>
              <option value="deferred">Adiada</option>
              <option value="rejected">Rejeitada</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo"
              className="md:col-span-3 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
            >
              <option value="">Todos os tipos</option>
              <option value="article_to_article">Artigo → Artigo</option>
              <option value="article_to_category">Artigo → Categoria</option>
              <option value="article_to_book">Artigo → Livro</option>
            </select>

            <select
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value)}
              aria-label="Filtrar por origem"
              className="md:col-span-2 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
            >
              <option value="">Todas origens</option>
              <option value="local_rules">Regra local</option>
              <option value="assisted_ai">IA assistida</option>
              <option value="human_review">Revisão humana</option>
            </select>
          </div>

          {/* Proposals list */}
          <div className="space-y-3">
            {filteredLinks.map((link) => {
              const band =
                link.relevanceScore !== null ? classifyRelevanceScore(link.relevanceScore) : null;
              const isImplemented = link.status === 'implemented';
              const isBusy = busyLinkId === link.id;
              return (
                <article
                  key={link.id}
                  className="bg-white border border-[#E0CCE3]/70 rounded-[6px] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-[4px] border font-medium ${LINK_STATUS_STYLES[link.status]}`}
                        >
                          {LINK_STATUS_LABELS[link.status]}
                        </span>
                        <span className="text-[#5E5C63]">{LINK_TYPE_LABELS[link.type]}</span>
                        <span className="text-[#E0CCE3]">·</span>
                        <span className="text-[#5E5C63]">{ORIGIN_LABELS[link.analysisSource]}</span>
                      </div>
                      <h3 className="font-serif text-lg font-medium text-[#54205F] leading-snug">
                        {resolveTitle(link.sourceId)}{' '}
                        <span className="text-[#78A928] font-sans">→</span>{' '}
                        {resolveTitle(link.targetId)}
                      </h3>
                    </div>

                    {link.relevanceScore !== null && band && (
                      <div className="text-right shrink-0">
                        <p className="font-serif text-2xl font-medium text-[#54205F] tabular-nums leading-none">
                          {link.relevanceScore}
                          <span className="text-xs font-sans text-[#5E5C63]">/100</span>
                        </p>
                        <p className="text-[11px] text-[#5E5C63] mt-1">{band.label}</p>
                      </div>
                    )}
                  </div>

                  <p className="text-sm text-[#303033] leading-relaxed">{link.justification}</p>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FFF9EF]/65 border border-[#F0E2F1] rounded-[4px] p-3">
                    <div>
                      <dt className="text-[#5E5C63]">Âncora sugerida / usada</dt>
                      <dd className="text-[#303033] font-medium mt-0.5">{link.anchorText || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[#5E5C63]">Localização</dt>
                      <dd className="text-[#303033] mt-0.5">{link.location}</dd>
                    </div>
                    {link.scoreBreakdown && (
                      <div className="sm:col-span-2 pt-2 border-t border-[#F0E2F1] flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5E5C63] tabular-nums">
                        <span>Temática: {link.scoreBreakdown.thematicRelation}/30</span>
                        <span>Complementaridade: {link.scoreBreakdown.contentComplementarity}/25</span>
                        <span>Intenção: {link.scoreBreakdown.readingIntent}/20</span>
                        <span>Coerência: {link.scoreBreakdown.editorialCoherence}/15</span>
                        <span>Equilíbrio: {link.scoreBreakdown.architectureBalance}/10</span>
                      </div>
                    )}
                  </dl>

                  {link.notes && (
                    <p className="text-xs text-[#5E5C63]">
                      <strong className="text-[#303033]">Observação:</strong> {link.notes}
                    </p>
                  )}

                  {mode === 'api' && !isImplemented && (
                    <div className="pt-3 border-t border-[#F0E2F1] flex flex-col sm:flex-row sm:items-center gap-3">
                      <input
                        type="text"
                        value={decisionNotesById[link.id] ?? ''}
                        onChange={(e) =>
                          setDecisionNotesById((prev) => ({
                            ...prev,
                            [link.id]: e.target.value,
                          }))
                        }
                        placeholder="Nota editorial opcional para esta decisão..."
                        className="flex-1 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-xs focus:border-[#54205F] focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleLinkDecision(link.id, 'approved')}
                          className="inline-flex items-center gap-1 rounded-[4px] bg-[#557A19] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#466414] disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Aprovar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleLinkDecision(link.id, 'deferred')}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[#E0CCE3] bg-white px-3 py-1.5 text-xs font-medium text-[#303033] hover:bg-[#F0E2F1] disabled:opacity-60"
                        >
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          Adiar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleLinkDecision(link.id, 'rejected')}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[#E8BDD0] bg-white px-3 py-1.5 text-xs font-medium text-[#6E1D45] hover:bg-[#FDF1F6] disabled:opacity-60"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          Rejeitar
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}

            {filteredLinks.length === 0 && (
              <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-8 text-sm text-[#5E5C63]">
                Nenhuma relação encontrada com os filtros aplicados.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4A: LOTES CONSOLIDADOS (FASE 5) */}
      {subTab === 'batches' && (
        <EditorialBatchesPanel mode={mode} token={token} onNotify={onNotify} />
      )}

      {/* SUB-TAB 4B: IMPLEMENTAÇÃO CONTROLADA (FASE 3) */}
      {subTab === 'changes' && (
        <EditorialLinkChangesPanel
          mode={mode}
          token={token}
          approvedProposals={allLinks.filter((l) => l.status === 'approved')}
          resolveTitle={resolveTitle}
          onNotify={onNotify}
          onArchitectureChanged={() => void loadData()}
        />
      )}

      {/* SUB-TAB 5: PRÉ-ARTIGO & IA MANUAL */}
      {subTab === 'pre_article' && (
        <div className="space-y-6">
          <form
            onSubmit={handlePreArticleSubmit}
            className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-6 space-y-4"
          >
            <div>
              <h2 className="font-serif text-xl font-medium text-[#54205F]">
                Relatório pré-artigo e prompt manual (Google AI Studio)
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#5E5C63]">
                Simulação determinística em memória (zero chamadas de API e zero gravação em disco).
                Identifica sobreposições, possíveis riscos de canibalização e gera um prompt pronto
                para copiar e avaliar manualmente no Google AI Studio.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pre-title" className="block text-xs font-medium text-[#303033] mb-1">
                  Título provisório
                </label>
                <input
                  id="pre-title"
                  type="text"
                  value={preTitle}
                  onChange={(e) => setPreTitle(e.target.value)}
                  placeholder="Ex.: Como criar uma rotina de leitura leve"
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm focus:border-[#54205F] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pre-cat" className="block text-xs font-medium text-[#303033] mb-1">
                  Categoria principal
                </label>
                <select
                  id="pre-cat"
                  value={preCategoryId}
                  onChange={(e) => setPreCategoryId(e.target.value)}
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
                >
                  {categoryItems.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pre-topic" className="block text-xs font-medium text-[#303033] mb-1">
                  Tema / recorte editorial
                </label>
                <input
                  id="pre-topic"
                  type="text"
                  value={preTopic}
                  onChange={(e) => setPreTopic(e.target.value)}
                  placeholder="Resumo breve da proposta do artigo..."
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm focus:border-[#54205F] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pre-kw" className="block text-xs font-medium text-[#303033] mb-1">
                  Palavras-chave (separadas por vírgula)
                </label>
                <input
                  id="pre-kw"
                  type="text"
                  value={preKeywordsText}
                  onChange={(e) => setPreKeywordsText(e.target.value)}
                  placeholder="hábitos, foco, bem-estar, rotina"
                  className="w-full rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm focus:border-[#54205F] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyPre}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#54205F] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#41174A] disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {busyPre ? 'Analisando...' : 'Gerar diagnóstico local e prompt'}
            </button>
          </form>

          {preResult && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E0CCE3] rounded-[6px] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0E2F1] pb-3">
                  <div>
                    <h3 className="font-serif text-xl font-medium text-[#54205F]">
                      Diagnóstico determinístico
                    </h3>
                    <p className="text-xs text-[#5E5C63] mt-0.5">{preResult.report.disclaimer}</p>
                  </div>
                  <span
                    className={`text-xs font-medium px-2.5 py-1 rounded-[4px] border ${
                      preResult.report.cannibalizationRisk === 'alto'
                        ? 'text-[#6E1D45] bg-[#FDF1F6] border-[#E8BDD0]'
                        : preResult.report.cannibalizationRisk === 'medio'
                          ? 'text-[#54205F] bg-[#F0E2F1] border-[#D8B9DC]'
                          : 'text-[#557A19] bg-[#F2F7E7] border-[#C9DE9F]'
                    }`}
                  >
                    Risco de sobreposição: {preResult.report.cannibalizationRisk.toUpperCase()}
                  </span>
                </div>

                <p className="text-sm text-[#303033]">{preResult.report.cannibalizationReason}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
                  <div className="space-y-2">
                    <h4 className="font-medium text-[#54205F]">
                      Oportunidades de saída (máx. {rules.maxContextualArticleLinks})
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-5 text-[#303033]">
                      {preResult.report.outboundOpportunities.map((op) => (
                        <li key={op.targetId}>
                          <strong>{op.title}</strong> — {op.justification}
                        </li>
                      ))}
                      {preResult.report.outboundOpportunities.length === 0 && (
                        <li className="text-[#5E5C63]">Nenhuma correspondência direta encontrada.</li>
                      )}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-medium text-[#54205F]">
                      Oportunidades futuras de entrada (após publicar)
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-5 text-[#303033]">
                      {preResult.report.inboundOpportunities.map((op) => (
                        <li key={op.sourceId}>
                          <strong>{op.title}</strong> — {op.justification}
                        </li>
                      ))}
                      {preResult.report.inboundOpportunities.length === 0 && (
                        <li className="text-[#5E5C63]">Nenhum artigo antigo fortemente correlato.</li>
                      )}
                    </ul>
                  </div>
                </div>

                {(preResult.report.relatedBooks.length > 0 ||
                  preResult.report.relatedCategories.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#F0E2F1] text-xs sm:text-sm">
                    <div>
                      <h4 className="font-medium text-[#54205F] mb-1">Categorias relacionadas</h4>
                      <ul className="space-y-1 text-[#303033]">
                        {preResult.report.relatedCategories.map((c) => (
                          <li key={c.id}>
                            <strong>{c.name}:</strong> {c.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4 className="font-medium text-[#54205F] mb-1">Livros relacionados</h4>
                      <ul className="space-y-1 text-[#303033]">
                        {preResult.report.relatedBooks.map((b) => (
                          <li key={b.id}>
                            <strong>{b.title}:</strong> {b.reason}
                          </li>
                        ))}
                        {preResult.report.relatedBooks.length === 0 && (
                          <li className="text-[#5E5C63]">Nenhum livro diretamente relacionado.</li>
                        )}
                      </ul>
                    </div>
                  </div>
                )}

                {preResult.report.editorialGaps.length > 0 && (
                  <div className="pt-3 border-t border-[#F0E2F1] text-xs text-[#5E5C63] space-y-1">
                    {preResult.report.editorialGaps.map((g, idx) => (
                      <p key={idx}>• {g}</p>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#E0CCE3] rounded-[6px] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-lg font-medium text-[#54205F]">
                      Prompt para análise manual no Google AI Studio
                    </h3>
                    <p className="text-xs text-[#5E5C63]">
                      Copie e cole manualmente no Google AI Studio. Nenhuma chamada de IA é feita
                      automaticamente pelo site.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#54205F] bg-white px-3.5 py-2 text-xs font-medium text-[#54205F] hover:bg-[#F0E2F1]"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#557A19]" aria-hidden="true" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Copiar prompt
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={12}
                  value={preResult.aiPrompt}
                  aria-label="Prompt para Google AI Studio"
                  className="w-full rounded-[4px] border border-[#E0CCE3] bg-[#FFF9EF]/50 p-3 font-mono text-xs text-[#303033] leading-relaxed focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 6: REGRAS E HISTÓRICO */}
      {subTab === 'rules' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-4">
              <h2 className="font-serif text-xl font-medium text-[#54205F]">
                Regras editoriais de linkagem
              </h2>
              <dl className="divide-y divide-[#F0E2F1] text-sm">
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#5E5C63]">Links contextuais Artigo → Artigo</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">
                    mín. rec. {rules.recommendedMinArticleLinks} · máx. {rules.maxContextualArticleLinks}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#5E5C63]">Links contextuais Artigo → Categoria</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">
                    até {rules.maxContextualCategoryLinks} (não entra no limite de 4)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#5E5C63]">Links contextuais Artigo → Livro</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">
                    até {rules.maxContextualBookLinks} (não entra no limite de 4)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#5E5C63]">Artigos relacionados (seção independente)</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">
                    máx. {rules.maxRelatedCards} cartões (exclui o próprio artigo)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#5E5C63]">Categorias complementares</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">
                    até {rules.maxComplementaryCategories} (com justificativa editorial)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#5E5C63]">Páginas legais (Privacidade / Termos)</dt>
                  <dd className="font-medium text-[#6E1D45]">Não elegíveis como alvo</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-4">
              <h2 className="font-serif text-xl font-medium text-[#54205F]">
                Matriz de relevância (0–100)
              </h2>
              <dl className="divide-y divide-[#F0E2F1] text-sm">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#5E5C63]">Relação temática</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">{rules.weights.thematicRelation}%</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#5E5C63]">Complementaridade dos conteúdos</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">{rules.weights.contentComplementarity}%</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#5E5C63]">Intenção de leitura</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">{rules.weights.readingIntent}%</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#5E5C63]">Contexto e coerência editorial</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">{rules.weights.editorialCoherence}%</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#5E5C63]">Equilíbrio da arquitetura</dt>
                  <dd className="font-medium text-[#303033] tabular-nums">{rules.weights.architectureBalance}%</dd>
                </div>
              </dl>
              <div className="pt-2 border-t border-[#F0E2F1] text-xs text-[#5E5C63] space-y-1">
                <p><strong>85–100:</strong> relação muito alta · <strong>70–84:</strong> relação alta</p>
                <p><strong>50–69:</strong> relação média · <strong>0–49:</strong> relação baixa (não priorizar)</p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-5 space-y-4">
            <h2 className="font-serif text-xl font-medium text-[#54205F]">
              Histórico completo ({data.historyStore.events.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-[#E0CCE3]/65 bg-[#FFF9EF]/60 text-xs text-[#5E5C63]">
                  <tr>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Data</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Ação</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Origem</th>
                    <th className="py-3 px-4 font-medium">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E2F1]">
                  {data.historyStore.events.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-3 px-4 text-[#5E5C63] tabular-nums whitespace-nowrap">
                        {formatDateTimePtBr(ev.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#54205F] whitespace-nowrap">
                        {HISTORY_ACTION_LABELS[ev.action]}
                      </td>
                      <td className="py-3 px-4 text-[#5E5C63] whitespace-nowrap">
                        {ev.actor === 'human_admin' ? 'Administração humana' : 'Script local'}
                      </td>
                      <td className="py-3 px-4 text-[#303033]">{ev.note}</td>
                    </tr>
                  ))}
                  {data.historyStore.events.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 px-4 text-[#5E5C63]">
                        Nenhum evento registrado no histórico.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs text-[#5E5C63] leading-relaxed">
            Para atualizar os arquivos versionados após alterar artigos, execute{' '}
            <code className="font-mono text-[#303033]">npm run links:audit</code> localmente, revise
            o <code className="font-mono text-[#303033]">git diff data/</code> e envie ao GitHub.
            A validação automática somente leitura{' '}
            <code className="font-mono text-[#303033]">npm run links:validate</code> é executada
            antes de cada build.
          </p>
        </div>
      )}
    </div>
  );
}
