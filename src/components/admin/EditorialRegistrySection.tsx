import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  EditorialContent,
  EditorialContentStatus,
  EditorialContentType,
  EditorialPageRole,
  EditorialRegistrySummary,
  EditorialSyncReport,
} from '../../../shared/editorialRegistry.ts';
import { isSafeExternalUrl, type Category } from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { getStaticEditorialRegistrySnapshot } from '../../lib/editorialRegistryData.ts';

interface EditorialRegistrySectionProps {
  mode: 'api' | 'static';
  token?: string | null;
  onNotify?: (type: 'ok' | 'err', text: string) => void;
}

interface ValidationSummary {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const TYPE_LABELS: Record<EditorialContentType, string> = {
  page: 'Página',
  category: 'Categoria',
  article: 'Artigo',
  book: 'Livro',
};

const STATUS_LABELS: Record<EditorialContentStatus, string> = {
  published: 'Publicado',
  draft: 'Rascunho',
  archived: 'Arquivado',
};

const PAGE_ROLE_LABELS: Record<EditorialPageRole, string> = {
  main: 'Principal',
  secondary: 'Secundária',
  legal: 'Legal',
};

const STATUS_CLASSES: Record<EditorialContentStatus, string> = {
  published: 'text-[#557A19] font-medium',
  draft: 'text-[#5E5C63] font-medium',
  archived: 'text-[#6E1D45] font-medium',
};

function formatDateTimePtBr(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDateOnlyPtBr(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function formatDisplayPath(canonicalUrl: string): string {
  try {
    const parsed = new URL(canonicalUrl);
    return parsed.pathname || '/';
  } catch {
    return canonicalUrl;
  }
}

export function EditorialRegistrySection({
  mode,
  token,
  onNotify,
}: EditorialRegistrySectionProps) {
  const [schemaVersion, setSchemaVersion] = useState<number>(1);
  const [sourceFile, setSourceFile] = useState<string>('data/editorial-registry.json');
  const [items, setItems] = useState<EditorialContent[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [summary, setSummary] = useState<EditorialRegistrySummary | null>(null);
  const [lastSyncReport, setLastSyncReport] = useState<EditorialSyncReport | null>(null);
  const [validation, setValidation] = useState<ValidationSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  // Selected item detail modal
  const [selectedItem, setSelectedItem] = useState<EditorialContent | null>(null);
  const [showIssues, setShowIssues] = useState(false);

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    try {
      const filters = {
        type: typeFilter || undefined,
        categoryId: categoryFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      };

      if (mode === 'static' || !token) {
        const snapshot = getStaticEditorialRegistrySnapshot(filters);
        setSchemaVersion(snapshot.schemaVersion);
        setSourceFile(snapshot.sourceFile);
        setItems(snapshot.items);
        setCategories(snapshot.categories);
        setSummary(snapshot.summary);
        setLastSyncReport(snapshot.lastSyncReport);
        setValidation(snapshot.validation);
      } else {
        const res = await api.getEditorialRegistry(token, filters);
        setSchemaVersion(res.schemaVersion);
        setSourceFile(res.sourceFile);
        setItems(res.items);
        setCategories(res.categories);
        setSummary(res.summary);
        setLastSyncReport(res.lastSyncReport);
        setValidation(res.validation);
      }
    } catch (err) {
      onNotify?.(
        'err',
        err instanceof Error ? err.message : 'Erro ao carregar o Registro Editorial.'
      );
    } finally {
      setLoading(false);
    }
  }, [mode, token, typeFilter, categoryFilter, statusFilter, search, onNotify]);

  useEffect(() => {
    void loadRegistry();
  }, [loadRegistry]);

  useEffect(() => {
    if (!selectedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem]);

  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const resolveCategoryLabel = (item: EditorialContent): string => {
    if (item.categoryId) {
      return categoryNameById.get(item.categoryId) || item.categoryId;
    }
    if (item.type === 'category') {
      return item.title;
    }
    return '—';
  };

  const validationIssueCount =
    (validation?.errors.length ?? 0) + (validation?.warnings.length ?? 0);
  const syncIssueCount = lastSyncReport?.inconsistencies.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-medium text-[#54205F]">
            Registro Editorial
          </h1>
          <p className="mt-1 text-sm text-[#5E5C63] max-w-2xl">
            Consulta somente leitura do índice versionado no GitHub contendo páginas públicas
            (principais, secundárias e legais), categorias, livros e artigos.
          </p>
          <p className="mt-1.5 text-xs text-[#5E5C63]">
            Versão do registro:{' '}
            <span className="font-mono font-medium text-[#303033]">v{schemaVersion}</span>
            {' · '}Fonte:{' '}
            <code className="font-mono text-[#303033]">{sourceFile}</code>
          </p>
        </div>

        {mode === 'api' && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadRegistry()}
            className="inline-flex items-center justify-center gap-2 rounded-[4px] border border-[#54205F] bg-white px-4 py-2 text-sm font-medium text-[#54205F] hover:bg-[#F0E2F1] disabled:opacity-60 transition-colors shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Atualizar visualização
          </button>
        )}
      </div>

      {/* Validation Status Banner */}
      {validation && (
        <div
          className={`bg-white border rounded-[6px] p-4 space-y-2 ${
            validation.valid ? 'border-[#E0CCE3]/65' : 'border-[#6E1D45]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              {validation.valid ? (
                <CheckCircle2 className="w-4 h-4 text-[#557A19] shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#6E1D45] shrink-0" aria-hidden="true" />
              )}
              <span className="font-medium text-[#54205F]">
                {validation.valid
                  ? 'Validação automática aprovada'
                  : 'Inconsistências críticas detectadas na validação'}
              </span>
              {validationIssueCount > 0 && (
                <span className="text-xs text-[#6E1D45] tabular-nums">
                  ({validation.errors.length} erro(s), {validation.warnings.length} aviso(s))
                </span>
              )}
            </div>
            {(validation.errors.length > 0 || validation.warnings.length > 0) && (
              <button
                type="button"
                onClick={() => setShowIssues((v) => !v)}
                className="text-xs font-medium text-[#54205F] hover:underline"
              >
                {showIssues ? 'Ocultar detalhes' : 'Ver detalhes'}
              </button>
            )}
          </div>

          {showIssues &&
            (validation.errors.length > 0 || validation.warnings.length > 0) && (
              <ul className="border-t border-[#F0E2F1] pt-3 space-y-1 text-xs text-[#303033]">
                {validation.errors.map((err, idx) => (
                  <li key={`val-err-${idx}`} className="flex items-start gap-2">
                    <span className="font-medium text-[#6E1D45] shrink-0">Erro:</span>
                    <span>{err}</span>
                  </li>
                ))}
                {validation.warnings.map((warn, idx) => (
                  <li key={`val-warn-${idx}`} className="flex items-start gap-2">
                    <span className="font-medium text-[#54205F] shrink-0">Aviso:</span>
                    <span>{warn}</span>
                  </li>
                ))}
              </ul>
            )}
        </div>
      )}

      {/* Overview KPIs */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {[
            { label: 'Páginas', value: summary.totalPages },
            { label: 'Categorias', value: summary.totalCategories },
            { label: 'Artigos', value: summary.totalArticles },
            { label: 'Livros', value: summary.totalBooks },
            { label: 'Publicados', value: summary.totalPublished },
            { label: 'Rascunhos', value: summary.totalDraft },
            { label: 'Arquivados', value: summary.totalArchived },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4"
            >
              <p className="text-xs text-[#5E5C63]">{kpi.label}</p>
              <p className="mt-1.5 font-serif text-2xl font-medium text-[#54205F] tabular-nums">
                {kpi.value}
              </p>
            </div>
          ))}
          <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4 col-span-2 sm:col-span-4 lg:col-span-1 flex flex-col justify-between">
            <p className="text-xs text-[#5E5C63]">Última sincronização</p>
            <p className="mt-1.5 text-xs font-medium text-[#303033] tabular-nums leading-snug">
              {summary.lastSyncedAt ? formatDateTimePtBr(summary.lastSyncedAt) : 'Pendente'}
            </p>
          </div>
        </div>
      )}

      {/* Last Sync Report Banner */}
      {lastSyncReport && (
        <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[#303033]">
              <span className="font-medium text-[#54205F]">
                Relatório da última sincronização local
              </span>
              <span className="text-xs text-[#5E5C63] tabular-nums">
                ({formatDateTimePtBr(lastSyncReport.syncedAt)})
              </span>
            </div>
            {syncIssueCount > 0 && (
              <button
                type="button"
                onClick={() => setShowIssues((v) => !v)}
                className="text-xs font-medium text-[#54205F] hover:underline"
              >
                {showIssues ? 'Ocultar alertas' : `Ver ${syncIssueCount} alerta(s)`}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="bg-[#FFF9EF] border border-[#E0CCE3]/50 rounded-[4px] px-3 py-2">
              <span className="text-[#5E5C63] block">Encontrados</span>
              <span className="text-sm font-medium text-[#303033] tabular-nums">
                {lastSyncReport.found}
              </span>
            </div>
            <div className="bg-[#FFF9EF] border border-[#E0CCE3]/50 rounded-[4px] px-3 py-2">
              <span className="text-[#5E5C63] block">Novos</span>
              <span className="text-sm font-medium text-[#557A19] tabular-nums">
                {lastSyncReport.created}
              </span>
            </div>
            <div className="bg-[#FFF9EF] border border-[#E0CCE3]/50 rounded-[4px] px-3 py-2">
              <span className="text-[#5E5C63] block">Atualizados</span>
              <span className="text-sm font-medium text-[#54205F] tabular-nums">
                {lastSyncReport.updated}
              </span>
            </div>
            <div className="bg-[#FFF9EF] border border-[#E0CCE3]/50 rounded-[4px] px-3 py-2">
              <span className="text-[#5E5C63] block">Sem alterações</span>
              <span className="text-sm font-medium text-[#303033] tabular-nums">
                {lastSyncReport.unchanged}
              </span>
            </div>
            <div className="bg-[#FFF9EF] border border-[#E0CCE3]/50 rounded-[4px] px-3 py-2">
              <span className="text-[#5E5C63] block">Inconsistências</span>
              <span
                className={`text-sm font-medium tabular-nums ${
                  syncIssueCount > 0 ? 'text-[#6E1D45]' : 'text-[#303033]'
                }`}
              >
                {syncIssueCount}
              </span>
            </div>
            <div className="bg-[#FFF9EF] border border-[#E0CCE3]/50 rounded-[4px] px-3 py-2">
              <span className="text-[#5E5C63] block">Duplicações</span>
              <span
                className={`text-sm font-medium tabular-nums ${
                  lastSyncReport.duplicates.length > 0 ? 'text-[#6E1D45]' : 'text-[#303033]'
                }`}
              >
                {lastSyncReport.duplicates.length}
              </span>
            </div>
          </div>

          {showIssues && syncIssueCount > 0 && (
            <ul className="border-t border-[#F0E2F1] pt-3 space-y-1.5 text-xs text-[#303033]">
              {lastSyncReport.inconsistencies.map((issue, idx) => (
                <li
                  key={`${issue.code}-${issue.contentId}-${idx}`}
                  className="flex items-start gap-2"
                >
                  <span
                    className={`font-medium shrink-0 ${
                      issue.severity === 'error' ? 'text-[#6E1D45]' : 'text-[#54205F]'
                    }`}
                  >
                    {issue.severity === 'error' ? 'Erro:' : 'Aviso:'}
                  </span>
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-white border border-[#E0CCE3]/65 rounded-[6px] p-4">
        <div className="md:col-span-4 flex items-center border border-[#E0CCE3] rounded-[4px] px-3">
          <Search className="w-4 h-4 text-[#5E5C63] shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por título ou slug..."
            aria-label="Pesquisar por título ou slug"
            className="w-full px-2.5 py-2 text-sm focus:outline-none"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filtrar por tipo de conteúdo"
          className="md:col-span-2 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
        >
          <option value="">Todos os tipos</option>
          <option value="page">Páginas</option>
          <option value="category">Categorias</option>
          <option value="article">Artigos</option>
          <option value="book">Livros</option>
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filtrar por categoria"
          className="md:col-span-4 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
        >
          <option value="">Todas as categorias</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filtrar por estado"
          className="md:col-span-2 rounded-[4px] border border-[#E0CCE3] px-3 py-2 text-sm bg-white"
        >
          <option value="">Todos os estados</option>
          <option value="published">Publicado</option>
          <option value="draft">Rascunho</option>
          <option value="archived">Arquivado</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E0CCE3]/65 rounded-[6px] overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E0CCE3]/65 bg-[#FFF9EF]/60 text-xs text-[#5E5C63]">
            <tr>
              <th className="py-3.5 px-4 font-medium whitespace-nowrap">Tipo</th>
              <th className="py-3.5 px-4 font-medium">Título</th>
              <th className="py-3.5 px-4 font-medium">URL</th>
              <th className="py-3.5 px-4 font-medium">Categoria</th>
              <th className="py-3.5 px-4 font-medium whitespace-nowrap">Estado</th>
              <th className="py-3.5 px-4 font-medium whitespace-nowrap">Data de publicação</th>
              <th className="py-3.5 px-4 font-medium whitespace-nowrap">
                Última sincronização
              </th>
              <th className="py-3.5 px-4 font-medium whitespace-nowrap">Ficha</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0E2F1]">
            {loading && (
              <tr>
                <td colSpan={8} className="py-10 px-5 text-sm text-[#5E5C63]">
                  Carregando Registro Editorial...
                </td>
              </tr>
            )}

            {!loading &&
              items.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className="hover:bg-[#FFF9EF]/60 cursor-pointer transition-colors"
                >
                  <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-[#54205F]">
                    <span>{TYPE_LABELS[item.type]}</span>
                    {item.type === 'page' && item.pageRole && (
                      <span className="block text-[11px] font-normal text-[#5E5C63]">
                        {PAGE_ROLE_LABELS[item.pageRole]}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-[#303033]">{item.title}</p>
                    <p className="text-[11px] text-[#5E5C63] mt-0.5 font-mono">{item.id}</p>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#5E5C63] max-w-[220px] truncate">
                    {formatDisplayPath(item.canonicalUrl)}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#303033]">
                    {resolveCategoryLabel(item)}
                  </td>
                  <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${STATUS_CLASSES[item.status]}`}>
                    {STATUS_LABELS[item.status]}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#5E5C63] tabular-nums whitespace-nowrap">
                    {formatDateOnlyPtBr(item.publishedAt)}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#5E5C63] tabular-nums whitespace-nowrap">
                    {formatDateTimePtBr(item.lastSyncedAt)}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItem(item);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#54205F] hover:underline"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      Detalhes
                    </button>
                  </td>
                </tr>
              ))}

            {!loading && items.length === 0 && (
              <tr>
                <td colSpan={8} className="py-10 px-5 text-sm text-[#5E5C63]">
                  Nenhum conteúdo encontrado com os filtros aplicados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Update workflow note */}
      <p className="text-xs text-[#5E5C63] leading-relaxed">
        Este painel opera em modo somente leitura. Para atualizar o índice, execute{' '}
        <code className="font-mono text-[#303033]">npm run registry:sync</code> localmente,
        revise as alterações em{' '}
        <code className="font-mono text-[#303033]">data/editorial-registry.json</code> e envie
        o commit ao GitHub. A validação automática{' '}
        <code className="font-mono text-[#303033]">npm run registry:validate</code> é
        executada antes de cada build.
      </p>

      {/* Individual record detail modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#3B1543]/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editorial-detail-title"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white border border-[#E0CCE3] rounded-[6px] shadow-xl p-6 sm:p-8 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#F0E2F1] pb-4">
              <div>
                <p className="text-xs font-medium text-[#54205F]">
                  {TYPE_LABELS[selectedItem.type]}
                  {selectedItem.type === 'page' && selectedItem.pageRole
                    ? ` (${PAGE_ROLE_LABELS[selectedItem.pageRole]})`
                    : ''}{' '}
                  · {STATUS_LABELS[selectedItem.status]}
                </p>
                <h2
                  id="editorial-detail-title"
                  className="mt-1 font-serif text-2xl font-medium text-[#54205F]"
                >
                  {selectedItem.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fechar ficha do conteúdo"
                onClick={() => setSelectedItem(null)}
                className="rounded-[4px] p-1.5 text-[#5E5C63] hover:bg-[#F0E2F1] hover:text-[#54205F]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-[#5E5C63]">ID estável</dt>
                <dd className="mt-0.5 font-mono text-xs text-[#303033] break-all">
                  {selectedItem.id}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5E5C63]">Slug</dt>
                <dd className="mt-0.5 font-mono text-xs text-[#303033] break-all">
                  {selectedItem.slug || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#5E5C63]">URL canônica</dt>
                <dd className="mt-0.5 text-xs text-[#54205F] break-all">
                  {isSafeExternalUrl(selectedItem.canonicalUrl) ? (
                    <a
                      href={selectedItem.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {selectedItem.canonicalUrl}
                    </a>
                  ) : (
                    selectedItem.canonicalUrl
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5E5C63]">Categoria principal</dt>
                <dd className="mt-0.5 text-[#303033]">{resolveCategoryLabel(selectedItem)}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5E5C63]">Data de publicação</dt>
                <dd className="mt-0.5 text-[#303033] tabular-nums">
                  {formatDateTimePtBr(selectedItem.publishedAt)}
                </dd>
              </div>
              {selectedItem.type === 'page' && (
                <>
                  <div>
                    <dt className="text-xs text-[#5E5C63]">Classificação da página</dt>
                    <dd className="mt-0.5 text-[#303033]">
                      {selectedItem.pageRole ? PAGE_ROLE_LABELS[selectedItem.pageRole] : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5E5C63]">Elegível para linkagem futura</dt>
                    <dd className="mt-0.5 text-[#303033]">
                      {selectedItem.eligibleForInternalLinking === false ? 'Não' : 'Sim'}
                    </dd>
                  </div>
                </>
              )}
              <div>
                <dt className="text-xs text-[#5E5C63]">Criado em</dt>
                <dd className="mt-0.5 text-[#303033] tabular-nums">
                  {formatDateTimePtBr(selectedItem.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5E5C63]">Atualizado em</dt>
                <dd className="mt-0.5 text-[#303033] tabular-nums">
                  {formatDateTimePtBr(selectedItem.updatedAt)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#5E5C63]">Última sincronização</dt>
                <dd className="mt-0.5 text-[#303033] tabular-nums">
                  {formatDateTimePtBr(selectedItem.lastSyncedAt)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#5E5C63]">Temas registrados</dt>
                <dd className="mt-1 text-xs text-[#303033]">
                  {selectedItem.topics.length > 0 ? selectedItem.topics.join(' · ') : '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#5E5C63]">Palavras-chave</dt>
                <dd className="mt-1 text-xs text-[#303033]">
                  {selectedItem.keywords.length > 0 ? selectedItem.keywords.join(', ') : '—'}
                </dd>
              </div>
            </dl>

            <div className="flex justify-end pt-3 border-t border-[#F0E2F1]">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="rounded-[4px] border border-[#E0CCE3] bg-white px-4 py-2 text-sm text-[#303033] hover:bg-[#F0E2F1]"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
