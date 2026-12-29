import type {
  EditorialAnalysis,
  EditorialAnalysisSource,
  EditorialLink,
  EditorialLinkRules,
  EditorialLinkType,
} from './editorialArchitecture.ts';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  extractHtmlLinks,
} from './editorialArchitecture.ts';
import type { EditorialRegistryState } from './editorialRegistry.ts';
import { sanitizeEditorialHtml } from './sanitize.ts';

export const EDITORIAL_LINK_CHANGES_SCHEMA_VERSION = 1;

export type EditorialLinkChangeStatus =
  | 'prepared'
  | 'approved'
  | 'rejected'
  | 'applied'
  | 'reverted'
  | 'conflict';

export type EditorialLinkChangeMode = 'anchor_wrap' | 'paragraph_append';

export type EditorialLinkChangeTargetScope = 'fixture' | 'published';

export type PublishedWritePolicyMode = 'fixture_only' | 'pilot_single_article';

export interface PublishedFileHashes {
  articlesTs: string;
  storeJson: string;
}

export interface PublishedWritePolicy {
  enabled: boolean;
  mode: PublishedWritePolicyMode;
  pilotArticleId: string | null;
  reason: string;
  /** True only when explicit single-article pilot opt-in is enabled and the dual-file adapter is active. */
  sourceFileWriteReady: boolean;
}

export type EditorialChangeHistoryAction =
  | 'change_prepared'
  | 'change_approved'
  | 'change_rejected'
  | 'change_applied'
  | 'change_reverted'
  | 'change_conflict'
  | 'ai_analysis_imported';

export interface EditorialLinkChange {
  id: string;
  linkId: string;
  articleId: string;
  targetId: string;
  targetUrl: string;
  linkType: EditorialLinkType;
  anchorText: string;
  insertionMode: EditorialLinkChangeMode;
  snippetOriginal: string;
  snippetProposed: string;
  /** Editorial justification required for published-article changes (Phase 4). */
  justification?: string;
  /** Clear distinction between isolated sandbox fixture and real published article. */
  targetScope?: EditorialLinkChangeTargetScope;
  /** True when the change was prepared under an explicit single-article pilot authorization. */
  pilotAuthorized?: boolean;
  beforeHash: string;
  afterHash: string;
  /** Full-file SHA-256 hashes of src/data/articles.ts and data/store.json before apply (Phase 4). */
  beforeFileHashes?: PublishedFileHashes;
  /** Full-file SHA-256 hashes of src/data/articles.ts and data/store.json after apply (Phase 4). */
  afterFileHashes?: PublishedFileHashes;
  status: EditorialLinkChangeStatus;
  notes: string;
  analysisSource: EditorialAnalysisSource;
  fixtureOnly: boolean;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  rejectedAt?: string;
  appliedAt?: string;
  revertedAt?: string;
  conflictReason?: string;
}

export interface EditorialChangeHistoryEvent {
  id: string;
  action: EditorialChangeHistoryAction;
  changeId?: string;
  linkId?: string;
  articleId?: string;
  previousStatus?: EditorialLinkChangeStatus;
  nextStatus?: EditorialLinkChangeStatus;
  beforeHash?: string;
  afterHash?: string;
  fileHashes?: PublishedFileHashes;
  note: string;
  actor: 'human_admin' | 'local_script';
  fixtureOnly: boolean;
  createdAt: string;
}

export interface EditorialLinkChangesStore {
  schemaVersion: number;
  fixtureMode: boolean;
  changes: EditorialLinkChange[];
  history: EditorialChangeHistoryEvent[];
}

export interface FixtureArticleRecord {
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  content: string;
  updatedAt: string;
  isFixture: true;
}

export interface Phase3FixtureStore {
  schemaVersion: number;
  fixtureNotice: string;
  articles: FixtureArticleRecord[];
}

export interface DiffLine {
  kind: 'same' | 'removed' | 'added';
  lineNumberBefore: number | null;
  lineNumberAfter: number | null;
  text: string;
}

export interface AssistedAiImportProposalInput {
  sourceId: string;
  targetId: string;
  type: EditorialLinkType;
  anchorText: string;
  location?: string;
  justification: string;
  relevanceScore?: number | null;
}

export interface AssistedAiImportPayload {
  schemaVersion: number;
  analysisSource: 'assisted_ai';
  modelLabel?: string;
  analysisType: 'pre_article' | 'post_publish_inbound' | 'cluster_gap' | 'assisted_ai_export';
  contentId: string;
  relatedContentIds: string[];
  summary: string;
  recommendations: string[];
  proposals?: AssistedAiImportProposalInput[];
}

export interface ValidationOutcome {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const VALID_CHANGE_STATUSES: readonly EditorialLinkChangeStatus[] = [
  'prepared',
  'approved',
  'rejected',
  'applied',
  'reverted',
  'conflict',
];

const VALID_LINK_TYPES: readonly EditorialLinkType[] = [
  'article_to_article',
  'article_to_category',
  'article_to_book',
  'category_to_category',
  'category_to_article',
  'book_to_article',
  'book_to_category',
];

const VALID_HISTORY_ACTIONS: readonly EditorialChangeHistoryAction[] = [
  'change_prepared',
  'change_approved',
  'change_rejected',
  'change_applied',
  'change_reverted',
  'change_conflict',
  'ai_analysis_imported',
];

const VALID_ANALYSIS_TYPES = new Set([
  'pre_article',
  'post_publish_inbound',
  'cluster_gap',
  'assisted_ai_export',
]);

const VALID_TARGET_SCOPES: readonly EditorialLinkChangeTargetScope[] = [
  'fixture',
  'published',
];

const SAFE_ARTICLE_ID_REGEX = /^[a-z0-9-]+$/;

/**
 * Pure helper to determine a change's target scope with Phase 3 backward compatibility.
 */
export function resolveChangeTargetScope(
  change: Pick<EditorialLinkChange, 'targetScope' | 'fixtureOnly'>
): EditorialLinkChangeTargetScope {
  if (change.targetScope === 'published' || change.targetScope === 'fixture') {
    return change.targetScope;
  }
  return change.fixtureOnly ? 'fixture' : 'published';
}

/**
 * Evaluates explicit opt-in configuration for published-article changes (Phase 4).
 * Always defaults to disabled (`fixture_only`). Rejects wildcards, blanks, or unsafe IDs.
 */
export function evaluatePublishedWritePolicy(env: {
  ENABLE_PUBLISHED_ARTICLE_LINK_WRITES?: string;
  PILOT_ARTICLE_ID?: string;
}): PublishedWritePolicy {
  const flag = (env.ENABLE_PUBLISHED_ARTICLE_LINK_WRITES || '').trim().toLowerCase();
  const rawPilotId = (env.PILOT_ARTICLE_ID || '').trim();

  if (flag !== 'true') {
    return {
      enabled: false,
      mode: 'fixture_only',
      pilotArticleId: null,
      reason:
        'Aplicação em artigos publicados bloqueada por padrão (ENABLE_PUBLISHED_ARTICLE_LINK_WRITES != "true"). Apenas fixtures isolados estão ativos.',
      sourceFileWriteReady: false,
    };
  }

  if (!rawPilotId) {
    return {
      enabled: false,
      mode: 'fixture_only',
      pilotArticleId: null,
      reason:
        'PILOT_ARTICLE_ID não definido. A ativação controlada exige exatamente um único artigo piloto explícito.',
      sourceFileWriteReady: false,
    };
  }

  if (!SAFE_ARTICLE_ID_REGEX.test(rawPilotId)) {
    return {
      enabled: false,
      mode: 'fixture_only',
      pilotArticleId: null,
      reason:
        'PILOT_ARTICLE_ID inválido. Use apenas um identificador simples de artigo (letras minúsculas, números e hífen; curingas e caminhos são bloqueados).',
      sourceFileWriteReady: false,
    };
  }

  return {
    enabled: true,
    mode: 'pilot_single_article',
    pilotArticleId: rawPilotId,
    reason: `Modo piloto habilitado explicitamente apenas para o artigo "${rawPilotId}". Adaptador sincronizado de src/data/articles.ts e data/store.json pronto com verificação de hashes e recuperação compensatória.`,
    sourceFileWriteReady: true,
  };
}

/**
 * Verifies whether a published-article target is strictly permitted under the active policy.
 */
export function assertPublishedTargetAllowed(params: {
  policy: PublishedWritePolicy;
  articleId: string;
  targetScope: EditorialLinkChangeTargetScope;
}): { allowed: true } | { allowed: false; reason: string; statusCode: 400 | 403 } {
  const { policy, articleId, targetScope } = params;

  if (targetScope !== 'published') {
    return {
      allowed: false,
      reason: 'Escopo inválido para verificação de artigo publicado.',
      statusCode: 400,
    };
  }

  if (!SAFE_ARTICLE_ID_REGEX.test(articleId)) {
    return {
      allowed: false,
      reason: 'Identificador de artigo inválido ou inseguro (caractere não permitido ou tentativa de traversal).',
      statusCode: 400,
    };
  }

  if (!policy.enabled || !policy.pilotArticleId) {
    return {
      allowed: false,
      reason: policy.reason,
      statusCode: 403,
    };
  }

  if (articleId !== policy.pilotArticleId) {
    return {
      allowed: false,
      reason: `Escopo restrito ao artigo piloto "${policy.pilotArticleId}". O artigo "${articleId}" não está autorizado.`,
      statusCode: 403,
    };
  }

  return { allowed: true };
}

/**
 * Confirms a target path stays strictly inside the expected base directory
 * without relying on Node-only APIs (works uniformly in tests and server).
 */
export function validateTargetFilePathInsideRoot(
  rootDir: string,
  resolvedTargetPath: string,
  sep = '/'
): boolean {
  if (!rootDir || !resolvedTargetPath) return false;
  if (resolvedTargetPath.includes('\0')) return false;
  const normalize = (p: string) => p.replace(/[\\/]+/g, sep).replace(new RegExp(`\\${sep}+$`), '');
  const base = normalize(rootDir);
  const target = normalize(resolvedTargetPath);
  if (!base || !target) return false;
  return target.startsWith(`${base}${sep}`);
}

// =========================================================================
// Pure synchronous SHA-256 (works identically in browser and Node.js)
// =========================================================================
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripPlainText(value: string): string {
  return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeRelativeTargetPath(canonicalUrl: string): string {
  try {
    const parsed = new URL(canonicalUrl);
    return parsed.pathname.replace(/\/+$/, '') || '/';
  } catch {
    const clean = canonicalUrl.split('?')[0].split('#')[0].replace(/\/+$/, '');
    return clean.startsWith('/') ? clean : `/${clean}`;
  }
}

/**
 * Computes a readable line-level diff between original and proposed HTML.
 * Zero external dependencies.
 */
export function computeLineDiff(original: string, proposed: string): DiffLine[] {
  const splitBlocks = (html: string) =>
    html
      .replace(/>\s*</g, '>\n<')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

  const a = splitBlocks(original);
  const b = splitBlocks(proposed);
  const m = a.length;
  const n = b.length;

  // Classic LCS DP matrix for small/medium editorial HTML blocks
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let lineBefore = 1;
  let lineAfter = 1;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({
        kind: 'same',
        lineNumberBefore: lineBefore++,
        lineNumberAfter: lineAfter++,
        text: a[i],
      });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({
        kind: 'removed',
        lineNumberBefore: lineBefore++,
        lineNumberAfter: null,
        text: a[i],
      });
      i += 1;
    } else {
      lines.push({
        kind: 'added',
        lineNumberBefore: null,
        lineNumberAfter: lineAfter++,
        text: b[j],
      });
      j += 1;
    }
  }

  while (i < m) {
    lines.push({
      kind: 'removed',
      lineNumberBefore: lineBefore++,
      lineNumberAfter: null,
      text: a[i++],
    });
  }
  while (j < n) {
    lines.push({
      kind: 'added',
      lineNumberBefore: null,
      lineNumberAfter: lineAfter++,
      text: b[j++],
    });
  }

  return lines;
}

/**
 * Safely wraps the first plain-text occurrence of anchorText outside existing tags/links,
 * or appends a contextual paragraph if the exact anchor phrase is not present.
 */
function buildProposedHtml(params: {
  originalHtml: string;
  targetPath: string;
  anchorText: string;
  preferredMode?: EditorialLinkChangeMode;
}): { proposedHtml: string; insertionMode: EditorialLinkChangeMode } {
  const { originalHtml, targetPath, anchorText, preferredMode } = params;
  const cleanAnchor = stripPlainText(anchorText).slice(0, 160);
  const safeHref = escapeHtmlText(targetPath);

  if (preferredMode !== 'paragraph_append' && cleanAnchor.length >= 3) {
    // Walk HTML segments: skip inside any existing <a>...</a> and skip tag markup
    const tokens = originalHtml.split(/(<[^>]+>)/g);
    let insideAnchor = false;
    let replaced = false;
    const lowerAnchor = cleanAnchor.toLowerCase();

    const updatedTokens = tokens.map((tok) => {
      if (tok.startsWith('<')) {
        if (/^<a\b/i.test(tok)) insideAnchor = true;
        else if (/^<\/a\b/i.test(tok)) insideAnchor = false;
        return tok;
      }
      if (replaced || insideAnchor) return tok;
      const idx = tok.toLowerCase().indexOf(lowerAnchor);
      if (idx === -1) return tok;
      replaced = true;
      const before = tok.slice(0, idx);
      const exactMatch = tok.slice(idx, idx + cleanAnchor.length);
      const after = tok.slice(idx + cleanAnchor.length);
      return `${before}<a href="${safeHref}">${exactMatch}</a>${after}`;
    });

    if (replaced) {
      return {
        proposedHtml: sanitizeEditorialHtml(updatedTokens.join('')),
        insertionMode: 'anchor_wrap',
      };
    }
  }

  const addition = `<p>Para aprofundar este tema, leia também <a href="${safeHref}">${escapeHtmlText(cleanAnchor || targetPath)}</a>.</p>`;
  const combined = `${originalHtml.trim()}\n${addition}`;
  return {
    proposedHtml: sanitizeEditorialHtml(combined),
    insertionMode: 'paragraph_append',
  };
}

function countLinksByCategoryInHtml(html: string): {
  articleLinks: number;
  categoryLinks: number;
  bookLinks: number;
  normalizedPaths: Set<string>;
} {
  const links = extractHtmlLinks(html);
  let articleLinks = 0;
  let categoryLinks = 0;
  let bookLinks = 0;
  const normalizedPaths = new Set<string>();

  for (const l of links) {
    if (!l.isInternal) continue;
    normalizedPaths.add(l.normalizedPath);
    if (l.normalizedPath.startsWith('/artigos/')) articleLinks += 1;
    else if (l.normalizedPath.startsWith('/categorias/')) categoryLinks += 1;
    else if (l.normalizedPath.startsWith('/livros/')) bookLinks += 1;
  }

  return { articleLinks, categoryLinks, bookLinks, normalizedPaths };
}

/**
 * Prepares a controlled EditorialLinkChange strictly from an APPROVED proposal.
 * Enforces editorial limits, legal-page exclusions, duplicate-URL checks, and SHA-256 hashing.
 */
export function prepareLinkChangeFromProposal(params: {
  proposal: EditorialLink;
  articleHtml: string;
  registry: EditorialRegistryState;
  rules?: EditorialLinkRules;
  existingChanges: EditorialLinkChange[];
  preferredMode?: EditorialLinkChangeMode;
  anchorOverride?: string;
  justification?: string;
  targetScope?: EditorialLinkChangeTargetScope;
  pilotAuthorized?: boolean;
  fixtureOnly: boolean;
  nowIso?: string;
}): { change: EditorialLinkChange; event: EditorialChangeHistoryEvent } {
  const {
    proposal,
    articleHtml,
    registry,
    existingChanges,
    preferredMode,
    anchorOverride,
    justification,
    pilotAuthorized,
    fixtureOnly,
  } = params;
  const targetScope: EditorialLinkChangeTargetScope =
    params.targetScope ?? (fixtureOnly ? 'fixture' : 'published');
  const effectiveFixtureOnly = targetScope === 'fixture';
  const rules = params.rules ?? DEFAULT_EDITORIAL_LINK_RULES;
  const nowIso = params.nowIso ?? new Date().toISOString();

  if (targetScope === 'published' && fixtureOnly) {
    throw new Error('Configuração inconsistente: targetScope "published" não pode ter fixtureOnly=true.');
  }

  const cleanJustification = stripPlainText(
    justification || proposal.justification || ''
  ).slice(0, 600);
  if (targetScope === 'published' && !cleanJustification) {
    throw new Error(
      'Justificativa editorial obrigatória para preparar alteração em artigo publicado.'
    );
  }

  if (proposal.status !== 'approved') {
    throw new Error(
      `Somente propostas aprovadas podem ser preparadas para implementação (status atual: "${proposal.status}").`
    );
  }

  const targetItem = registry.items.find((i) => i.id === proposal.targetId);
  if (!targetItem) {
    throw new Error(`Conteúdo de destino não encontrado no Registro Editorial: ${proposal.targetId}.`);
  }
  if (targetItem.type === 'page' && targetItem.eligibleForInternalLinking === false) {
    throw new Error(`Páginas legais não são elegíveis como alvo de linkagem interna (${targetItem.title}).`);
  }

  const activeDup = existingChanges.find(
    (c) =>
      c.linkId === proposal.id &&
      (c.status === 'prepared' || c.status === 'approved' || c.status === 'applied')
  );
  if (activeDup) {
    throw new Error(`Já existe uma alteração ativa (${activeDup.status}) para a proposta "${proposal.id}".`);
  }

  const targetPath = normalizeRelativeTargetPath(targetItem.canonicalUrl);
  const sanitizedOriginal = sanitizeEditorialHtml(articleHtml);
  const counts = countLinksByCategoryInHtml(sanitizedOriginal);

  if (counts.normalizedPaths.has(targetPath)) {
    throw new Error(`O conteúdo já possui um link interno apontando para ${targetPath}.`);
  }
  if (proposal.type === 'article_to_article' && counts.articleLinks >= rules.maxContextualArticleLinks) {
    throw new Error(
      `Limite editorial atingido: o artigo já possui ${counts.articleLinks} links contextuais para artigos (máx. ${rules.maxContextualArticleLinks}).`
    );
  }
  if (proposal.type === 'article_to_category' && counts.categoryLinks >= rules.maxContextualCategoryLinks) {
    throw new Error(
      `Limite editorial atingido: o artigo já possui ${counts.categoryLinks} links para categorias (máx. ${rules.maxContextualCategoryLinks}).`
    );
  }
  if (proposal.type === 'article_to_book' && counts.bookLinks >= rules.maxContextualBookLinks) {
    throw new Error(
      `Limite editorial atingido: o artigo já possui ${counts.bookLinks} link para livro (máx. ${rules.maxContextualBookLinks}).`
    );
  }

  const chosenAnchor = stripPlainText(anchorOverride || proposal.anchorText || targetItem.title);
  if (!chosenAnchor) {
    throw new Error('Texto-âncora obrigatório para preparar a alteração.');
  }

  const { proposedHtml, insertionMode } = buildProposedHtml({
    originalHtml: sanitizedOriginal,
    targetPath,
    anchorText: chosenAnchor,
    preferredMode,
  });

  const beforeHash = sha256Hex(sanitizedOriginal);
  const afterHash = sha256Hex(proposedHtml);
  if (beforeHash === afterHash) {
    throw new Error('Nenhuma modificação efetiva foi gerada entre o conteúdo original e o proposto.');
  }

  const changeId = `chg-${proposal.id}-${Date.now()}-${existingChanges.length + 1}`;
  const change: EditorialLinkChange = {
    id: changeId,
    linkId: proposal.id,
    articleId: proposal.sourceId,
    targetId: proposal.targetId,
    targetUrl: targetPath,
    linkType: proposal.type,
    anchorText: chosenAnchor,
    insertionMode,
    snippetOriginal: sanitizedOriginal,
    snippetProposed: proposedHtml,
    justification: cleanJustification || 'Teste operacional em fixture isolado.',
    targetScope,
    pilotAuthorized: targetScope === 'published' ? Boolean(pilotAuthorized) : false,
    beforeHash,
    afterHash,
    status: 'prepared',
    notes: effectiveFixtureOnly
      ? 'Alteração preparada em ambiente de fixture (artigos publicados preservados).'
      : 'Alteração preparada para artigo publicado (piloto) — aguardando aprovação individual.',
    analysisSource: proposal.analysisSource,
    fixtureOnly: effectiveFixtureOnly,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const event: EditorialChangeHistoryEvent = {
    id: `chg-hist-prep-${Date.now()}-${existingChanges.length + 1}`,
    action: 'change_prepared',
    changeId: change.id,
    linkId: change.linkId,
    articleId: change.articleId,
    nextStatus: 'prepared',
    beforeHash,
    afterHash,
    note:
      targetScope === 'published'
        ? `Alteração de artigo publicado preparada (${insertionMode}) para ${targetPath} com âncora "${chosenAnchor}". Justificativa: ${cleanJustification}`
        : `Alteração preparada (${insertionMode}) para ${targetPath} com âncora "${chosenAnchor}".`,
    actor: 'human_admin',
    fixtureOnly: effectiveFixtureOnly,
    createdAt: nowIso,
  };

  return { change, event };
}

/**
 * Individual editorial approval/rejection for a single prepared change.
 */
export function reviewPreparedLinkChange(params: {
  store: EditorialLinkChangesStore;
  changeId: string;
  decision: 'approved' | 'rejected';
  notes?: string;
  nowIso?: string;
}): { store: EditorialLinkChangesStore; updated: EditorialLinkChange } {
  const { store, changeId, decision, notes } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const idx = store.changes.findIndex((c) => c.id === changeId);
  if (idx === -1) {
    throw new Error('Alteração editorial não encontrada.');
  }
  const current = store.changes[idx];
  if (current.status === 'applied' || current.status === 'reverted') {
    throw new Error(
      `Alterações com status "${current.status}" não podem ser alteradas por aprovação/rejeição.`
    );
  }
  if (current.status === 'conflict') {
    throw new Error('Alterações em conflito exigem nova preparação após revisar o conteúdo.');
  }

  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 600) : current.notes;
  const updated: EditorialLinkChange = {
    ...current,
    status: decision,
    notes: cleanNotes,
    updatedAt: nowIso,
    ...(decision === 'approved' ? { approvedAt: nowIso } : { rejectedAt: nowIso }),
  };

  const nextChanges = [...store.changes];
  nextChanges[idx] = updated;

  const event: EditorialChangeHistoryEvent = {
    id: `chg-hist-rev-${Date.now()}-${store.history.length + 1}`,
    action: decision === 'approved' ? 'change_approved' : 'change_rejected',
    changeId: updated.id,
    linkId: updated.linkId,
    articleId: updated.articleId,
    previousStatus: current.status,
    nextStatus: decision,
    beforeHash: updated.beforeHash,
    afterHash: updated.afterHash,
    note:
      cleanNotes ||
      `Decisão individual sobre a alteração: ${current.status} → ${decision}.`,
    actor: 'human_admin',
    fixtureOnly: updated.fixtureOnly,
    createdAt: nowIso,
  };

  return {
    store: {
      ...store,
      changes: nextChanges,
      history: [event, ...store.history],
    },
    updated,
  };
}

/**
 * Applies an individually APPROVED change after strict SHA-256 hash verification
 * to protect against concurrent edits. On mismatch, records a conflict event and aborts.
 */
export function applyLinkChangeWithHashCheck(params: {
  store: EditorialLinkChangesStore;
  changeId: string;
  currentArticleHtml: string;
  nowIso?: string;
}):
  | {
      ok: true;
      store: EditorialLinkChangesStore;
      updated: EditorialLinkChange;
      nextHtml: string;
    }
  | {
      ok: false;
      reason: string;
      statusCode: 400 | 404 | 409;
      store: EditorialLinkChangesStore;
      updated?: EditorialLinkChange;
    } {
  const { store, changeId, currentArticleHtml } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const idx = store.changes.findIndex((c) => c.id === changeId);
  if (idx === -1) {
    return {
      ok: false,
      reason: 'Alteração editorial não encontrada.',
      statusCode: 404,
      store,
    };
  }

  const current = store.changes[idx];
  if (current.status === 'applied') {
    return {
      ok: false,
      reason: 'Esta alteração já foi aplicada anteriormente (duplicação bloqueada).',
      statusCode: 409,
      store,
      updated: current,
    };
  }
  if (current.status !== 'approved') {
    return {
      ok: false,
      reason: `A alteração precisa estar aprovada individualmente antes da aplicação (status atual: "${current.status}").`,
      statusCode: 400,
      store,
      updated: current,
    };
  }

  const sanitizedCurrent = sanitizeEditorialHtml(currentArticleHtml);
  const actualHash = sha256Hex(sanitizedCurrent);
  if (actualHash !== current.beforeHash) {
    const conflictReason = `Conflito de concorrência detectado: hash atual (${actualHash.slice(0, 12)}) difere do hash esperado (${current.beforeHash.slice(0, 12)}). Aplicação abortada sem alterar o conteúdo.`;
    const conflicted: EditorialLinkChange = {
      ...current,
      status: 'conflict',
      conflictReason,
      updatedAt: nowIso,
    };
    const nextChanges = [...store.changes];
    nextChanges[idx] = conflicted;
    const event: EditorialChangeHistoryEvent = {
      id: `chg-hist-conf-${Date.now()}-${store.history.length + 1}`,
      action: 'change_conflict',
      changeId: current.id,
      linkId: current.linkId,
      articleId: current.articleId,
      previousStatus: current.status,
      nextStatus: 'conflict',
      beforeHash: current.beforeHash,
      afterHash: actualHash,
      note: conflictReason,
      actor: 'human_admin',
      fixtureOnly: current.fixtureOnly,
      createdAt: nowIso,
    };
    return {
      ok: false,
      reason: conflictReason,
      statusCode: 409,
      store: {
        ...store,
        changes: nextChanges,
        history: [event, ...store.history],
      },
      updated: conflicted,
    };
  }

  const sanitizedProposed = sanitizeEditorialHtml(current.snippetProposed);
  const computedAfterHash = sha256Hex(sanitizedProposed);
  if (computedAfterHash !== current.afterHash) {
    const reason = 'Integridade do snippet proposto comprometida (afterHash divergente). Aplicação bloqueada.';
    return {
      ok: false,
      reason,
      statusCode: 409,
      store,
      updated: current,
    };
  }

  const applied: EditorialLinkChange = {
    ...current,
    status: 'applied',
    appliedAt: nowIso,
    updatedAt: nowIso,
    conflictReason: undefined,
  };
  const nextChanges = [...store.changes];
  nextChanges[idx] = applied;
  const event: EditorialChangeHistoryEvent = {
    id: `chg-hist-app-${Date.now()}-${store.history.length + 1}`,
    action: 'change_applied',
    changeId: applied.id,
    linkId: applied.linkId,
    articleId: applied.articleId,
    previousStatus: current.status,
    nextStatus: 'applied',
    beforeHash: applied.beforeHash,
    afterHash: applied.afterHash,
    note: applied.fixtureOnly
      ? `Alteração aplicada no fixture de teste com hash verificado (${applied.afterHash.slice(0, 12)}).`
      : `Alteração aplicada localmente com hash verificado (${applied.afterHash.slice(0, 12)}).`,
    actor: 'human_admin',
    fixtureOnly: applied.fixtureOnly,
    createdAt: nowIso,
  };

  return {
    ok: true,
    store: {
      ...store,
      changes: nextChanges,
      history: [event, ...store.history],
    },
    updated: applied,
    nextHtml: sanitizedProposed,
  };
}

/**
 * Controlled rollback with strict SHA-256 verification against afterHash so newer
 * manual edits are never overwritten silently.
 */
export function revertLinkChangeWithHashCheck(params: {
  store: EditorialLinkChangesStore;
  changeId: string;
  currentArticleHtml: string;
  notes?: string;
  nowIso?: string;
}):
  | {
      ok: true;
      store: EditorialLinkChangesStore;
      updated: EditorialLinkChange;
      restoredHtml: string;
    }
  | {
      ok: false;
      reason: string;
      statusCode: 400 | 404 | 409;
      store: EditorialLinkChangesStore;
      updated?: EditorialLinkChange;
    } {
  const { store, changeId, currentArticleHtml, notes } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const idx = store.changes.findIndex((c) => c.id === changeId);
  if (idx === -1) {
    return {
      ok: false,
      reason: 'Alteração editorial não encontrada.',
      statusCode: 404,
      store,
    };
  }

  const current = store.changes[idx];
  if (current.status !== 'applied') {
    return {
      ok: false,
      reason: `Somente alterações aplicadas podem ser revertidas (status atual: "${current.status}").`,
      statusCode: 400,
      store,
      updated: current,
    };
  }

  const sanitizedCurrent = sanitizeEditorialHtml(currentArticleHtml);
  const actualHash = sha256Hex(sanitizedCurrent);
  if (actualHash !== current.afterHash) {
    const conflictReason = `Reversão bloqueada por segurança: o conteúdo atual (${actualHash.slice(0, 12)}) não corresponde ao estado pós-aplicação (${current.afterHash.slice(0, 12)}).`;
    const event: EditorialChangeHistoryEvent = {
      id: `chg-hist-revconf-${Date.now()}-${store.history.length + 1}`,
      action: 'change_conflict',
      changeId: current.id,
      linkId: current.linkId,
      articleId: current.articleId,
      previousStatus: current.status,
      nextStatus: current.status,
      beforeHash: current.afterHash,
      afterHash: actualHash,
      note: conflictReason,
      actor: 'human_admin',
      fixtureOnly: current.fixtureOnly,
      createdAt: nowIso,
    };
    return {
      ok: false,
      reason: conflictReason,
      statusCode: 409,
      store: {
        ...store,
        history: [event, ...store.history],
      },
      updated: current,
    };
  }

  const restoredHtml = sanitizeEditorialHtml(current.snippetOriginal);
  if (sha256Hex(restoredHtml) !== current.beforeHash) {
    return {
      ok: false,
      reason: 'Snapshot original corrompido (beforeHash divergente). Reversão abortada.',
      statusCode: 409,
      store,
      updated: current,
    };
  }

  const reverted: EditorialLinkChange = {
    ...current,
    status: 'reverted',
    revertedAt: nowIso,
    updatedAt: nowIso,
    notes: notes ? notes.trim().slice(0, 600) : current.notes,
  };
  const nextChanges = [...store.changes];
  nextChanges[idx] = reverted;
  const event: EditorialChangeHistoryEvent = {
    id: `chg-hist-reb-${Date.now()}-${store.history.length + 1}`,
    action: 'change_reverted',
    changeId: reverted.id,
    linkId: reverted.linkId,
    articleId: reverted.articleId,
    previousStatus: 'applied',
    nextStatus: 'reverted',
    beforeHash: current.afterHash,
    afterHash: current.beforeHash,
    note: notes
      ? `Reversão controlada concluída: ${notes.trim().slice(0, 300)}`
      : `Reversão controlada concluída. Conteúdo restaurado para hash ${current.beforeHash.slice(0, 12)}.`,
    actor: 'human_admin',
    fixtureOnly: reverted.fixtureOnly,
    createdAt: nowIso,
  };

  return {
    ok: true,
    store: {
      ...store,
      changes: nextChanges,
      history: [event, ...store.history],
    },
    updated: reverted,
    restoredHtml,
  };
}

/**
 * Validates and converts a manually exported JSON analysis from Google AI Studio
 * (zero paid API calls) into safe, traceable Phase 2/3 records labeled `assisted_ai`.
 */
export function validateAndPrepareAssistedAiImport(params: {
  rawPayload: unknown;
  registry: EditorialRegistryState;
  existingLinks: EditorialLink[];
  nowIso?: string;
}): {
  valid: boolean;
  errors: string[];
  analysis?: EditorialAnalysis;
  proposals?: EditorialLink[];
  historyEvent?: EditorialChangeHistoryEvent;
} {
  const { rawPayload, registry, existingLinks } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const errors: string[] = [];

  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return { valid: false, errors: ['O payload importado deve ser um objeto JSON válido.'] };
  }

  const p = rawPayload as Partial<AssistedAiImportPayload>;
  if (p.schemaVersion !== 1) {
    errors.push('Campo "schemaVersion" deve ser igual a 1.');
  }
  if (p.analysisSource !== 'assisted_ai') {
    errors.push('Campo "analysisSource" deve ser exatamente "assisted_ai" para manter rastreabilidade.');
  }
  if (!p.analysisType || !VALID_ANALYSIS_TYPES.has(p.analysisType)) {
    errors.push('Campo "analysisType" inválido.');
  }

  const registryById = new Map(registry.items.map((i) => [i.id, i]));
  if (typeof p.contentId !== 'string' || !registryById.has(p.contentId)) {
    errors.push(`Campo "contentId" inválido ou inexistente no Registro Editorial: "${String(p.contentId)}".`);
  }

  const relatedIds = Array.isArray(p.relatedContentIds) ? p.relatedContentIds : null;
  if (!relatedIds) {
    errors.push('Campo "relatedContentIds" deve ser um array de IDs.');
  } else {
    for (const rid of relatedIds) {
      if (typeof rid !== 'string' || !registryById.has(rid)) {
        errors.push(`ID relacionado inexistente no Registro Editorial: "${String(rid)}".`);
      }
    }
  }

  const summary = typeof p.summary === 'string' ? stripPlainText(p.summary).slice(0, 1000) : '';
  if (!summary) {
    errors.push('Campo "summary" obrigatório e não pode estar vazio.');
  }

  const recs = Array.isArray(p.recommendations)
    ? p.recommendations.map((r) => stripPlainText(String(r || '')).slice(0, 400)).filter(Boolean)
    : [];
  if (recs.length === 0) {
    errors.push('Campo "recommendations" deve conter ao menos uma recomendação textual.');
  }

  const existingPairs = new Set(existingLinks.map((l) => `${l.sourceId}|${l.targetId}|${l.type}`));
  const seenImportPairs = new Set<string>();
  const importedProposals: EditorialLink[] = [];

  if (p.proposals !== undefined) {
    if (!Array.isArray(p.proposals)) {
      errors.push('Campo opcional "proposals" deve ser um array.');
    } else {
      for (let i = 0; i < p.proposals.length; i += 1) {
        const raw = p.proposals[i] as Partial<AssistedAiImportProposalInput>;
        const label = `proposta[${i}]`;
        if (!raw || typeof raw !== 'object') {
          errors.push(`${label} inválida.`);
          continue;
        }
        if (typeof raw.sourceId !== 'string' || !registryById.has(raw.sourceId)) {
          errors.push(`${label}: sourceId inexistente ("${String(raw.sourceId)}").`);
          continue;
        }
        if (typeof raw.targetId !== 'string' || !registryById.has(raw.targetId)) {
          errors.push(`${label}: targetId inexistente ("${String(raw.targetId)}").`);
          continue;
        }
        if (raw.sourceId === raw.targetId) {
          errors.push(`${label}: auto-link não permitido (${raw.sourceId}).`);
          continue;
        }
        const targetItem = registryById.get(raw.targetId)!;
        if (targetItem.type === 'page' && targetItem.eligibleForInternalLinking === false) {
          errors.push(`${label}: página legal não elegível como alvo ("${targetItem.id}").`);
          continue;
        }
        if (!raw.type || !VALID_LINK_TYPES.includes(raw.type)) {
          errors.push(`${label}: type inválido ("${String(raw.type)}").`);
          continue;
        }
        const anchorText = typeof raw.anchorText === 'string' ? stripPlainText(raw.anchorText).slice(0, 160) : '';
        if (!anchorText) {
          errors.push(`${label}: anchorText obrigatório.`);
          continue;
        }
        const justification =
          typeof raw.justification === 'string' ? stripPlainText(raw.justification).slice(0, 600) : '';
        if (!justification) {
          errors.push(`${label}: justification obrigatória.`);
          continue;
        }
        if (
          raw.relevanceScore !== undefined &&
          raw.relevanceScore !== null &&
          (typeof raw.relevanceScore !== 'number' || raw.relevanceScore < 0 || raw.relevanceScore > 100)
        ) {
          errors.push(`${label}: relevanceScore deve estar entre 0 e 100.`);
          continue;
        }

        const pairKey = `${raw.sourceId}|${raw.targetId}|${raw.type}`;
        if (seenImportPairs.has(pairKey)) {
          errors.push(`${label}: par duplicado no arquivo importado (${pairKey}).`);
          continue;
        }
        seenImportPairs.add(pairKey);

        if (existingPairs.has(pairKey)) {
          // Do not overwrite existing proposals/human decisions — silently skip duplicates already tracked
          continue;
        }

        importedProposals.push({
          id: `lnk-ai-${raw.sourceId}__${raw.targetId}-${i + 1}`,
          sourceId: raw.sourceId,
          targetId: raw.targetId,
          type: raw.type,
          anchorText,
          location: stripPlainText(String(raw.location || 'A definir na revisão humana')).slice(0, 180),
          justification: `[IA assistida] ${justification}`,
          relevanceScore: raw.relevanceScore ?? null,
          analysisSource: 'assisted_ai',
          status: 'pending_review',
          notes: p.modelLabel
            ? `Importado manualmente (${stripPlainText(p.modelLabel).slice(0, 80)}). Aguardando revisão humana.`
            : 'Análise assistida importada manualmente. Aguardando revisão humana.',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const analysisId = `analysis-ai-${Date.now()}`;
  const analysis: EditorialAnalysis = {
    id: analysisId,
    analysisType: p.analysisType!,
    contentId: p.contentId!,
    relatedContentIds: Array.from(new Set(relatedIds!)),
    summary,
    recommendations: recs,
    analysisSource: 'assisted_ai',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const historyEvent: EditorialChangeHistoryEvent = {
    id: `chg-hist-ai-${Date.now()}`,
    action: 'ai_analysis_imported',
    articleId: p.contentId!,
    note: `Análise assistida por IA importada com sucesso (${importedProposals.length} nova(s) proposta(s) pendente(s), sem sobrescrever decisões humanas).`,
    actor: 'human_admin',
    fixtureOnly: false,
    createdAt: nowIso,
  };

  return {
    valid: true,
    errors: [],
    analysis,
    proposals: importedProposals,
    historyEvent,
  };
}

export function validateEditorialLinkChangesStore(
  store: unknown,
  registry: EditorialRegistryState
): ValidationOutcome {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    return { valid: false, errors: ['data/editorial-link-changes.json deve ser um objeto JSON.'], warnings };
  }
  const s = store as Partial<EditorialLinkChangesStore>;
  if (s.schemaVersion !== EDITORIAL_LINK_CHANGES_SCHEMA_VERSION) {
    errors.push(`schemaVersion inválido em editorial-link-changes.json.`);
  }
  if (!Array.isArray(s.changes)) {
    return { valid: false, errors: [...errors, 'Campo "changes" deve ser um array.'], warnings };
  }
  if (!Array.isArray(s.history)) {
    return { valid: false, errors: [...errors, 'Campo "history" deve ser um array.'], warnings };
  }

  const registryById = new Map(registry.items.map((i) => [i.id, i]));
  const seenIds = new Set<string>();
  const sha256Regex = /^[a-f0-9]{64}$/;

  for (let i = 0; i < s.changes.length; i += 1) {
    const c = s.changes[i] as Partial<EditorialLinkChange>;
    const label = c?.id ? `"${c.id}"` : `índice ${i}`;
    if (!c || typeof c.id !== 'string' || !c.id.trim()) {
      errors.push(`Alteração no índice ${i} está sem "id".`);
      continue;
    }
    if (seenIds.has(c.id)) errors.push(`ID de alteração duplicado: ${label}.`);
    seenIds.add(c.id);

    if (!c.status || !VALID_CHANGE_STATUSES.includes(c.status)) {
      errors.push(`Alteração ${label} possui status inválido.`);
    }
    if (!c.linkType || !VALID_LINK_TYPES.includes(c.linkType)) {
      errors.push(`Alteração ${label} possui linkType inválido.`);
    }
    if (!c.targetId || !registryById.has(c.targetId)) {
      errors.push(`Alteração ${label} referencia targetId inexistente: "${String(c.targetId)}".`);
    } else {
      const t = registryById.get(c.targetId)!;
      if (t.type === 'page' && t.eligibleForInternalLinking === false) {
        errors.push(`Alteração ${label} aponta para página legal não elegível ("${t.id}").`);
      }
    }
    if (!c.beforeHash || !sha256Regex.test(c.beforeHash)) {
      errors.push(`Alteração ${label} possui beforeHash SHA-256 inválido.`);
    }
    if (!c.afterHash || !sha256Regex.test(c.afterHash)) {
      errors.push(`Alteração ${label} possui afterHash SHA-256 inválido.`);
    }
    if (typeof c.snippetOriginal !== 'string' || typeof c.snippetProposed !== 'string') {
      errors.push(`Alteração ${label} precisa conter snippetOriginal e snippetProposed.`);
    }
    if (c.targetScope !== undefined && !VALID_TARGET_SCOPES.includes(c.targetScope)) {
      errors.push(`Alteração ${label} possui targetScope inválido: "${String(c.targetScope)}".`);
    }
    if (c.targetScope === 'published' && c.fixtureOnly === true) {
      errors.push(`Alteração ${label} possui conflito entre targetScope "published" e fixtureOnly=true.`);
    }
    if (c.targetScope === 'published' && (!c.justification || !c.justification.trim())) {
      errors.push(`Alteração publicada ${label} exige justificativa editorial não vazia.`);
    }
    if (c.justification !== undefined && typeof c.justification !== 'string') {
      errors.push(`Alteração ${label} possui justification inválida.`);
    }
    const validateFileHashesObj = (obj: unknown, fieldName: string) => {
      if (obj === undefined) return;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        errors.push(`Alteração ${label} possui ${fieldName} inválido.`);
        return;
      }
      const fh = obj as Partial<PublishedFileHashes>;
      if (!fh.articlesTs || !sha256Regex.test(fh.articlesTs)) {
        errors.push(`Alteração ${label} possui ${fieldName}.articlesTs SHA-256 inválido.`);
      }
      if (!fh.storeJson || !sha256Regex.test(fh.storeJson)) {
        errors.push(`Alteração ${label} possui ${fieldName}.storeJson SHA-256 inválido.`);
      }
    };
    validateFileHashesObj(c.beforeFileHashes, 'beforeFileHashes');
    validateFileHashesObj(c.afterFileHashes, 'afterFileHashes');
    if (typeof c.createdAt !== 'string' || Number.isNaN(Date.parse(c.createdAt))) {
      errors.push(`Alteração ${label} possui createdAt inválido.`);
    }
  }

  const seenEvents = new Set<string>();
  for (let i = 0; i < s.history.length; i += 1) {
    const ev = s.history[i] as Partial<EditorialChangeHistoryEvent>;
    if (!ev || typeof ev.id !== 'string' || !ev.id.trim()) {
      errors.push(`Evento de histórico no índice ${i} está sem "id".`);
      continue;
    }
    if (seenEvents.has(ev.id)) errors.push(`ID de evento duplicado: "${ev.id}".`);
    seenEvents.add(ev.id);
    if (!ev.action || !VALID_HISTORY_ACTIONS.includes(ev.action)) {
      errors.push(`Evento "${ev.id}" possui action inválida.`);
    }
    if (typeof ev.createdAt !== 'string' || Number.isNaN(Date.parse(ev.createdAt))) {
      errors.push(`Evento "${ev.id}" possui createdAt inválido.`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
