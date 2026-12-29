import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  extractHtmlLinks,
  type EditorialLinkRules,
} from '../shared/editorialArchitecture.ts';
import {
  resolveChangeTargetScope,
  sha256Hex,
  validateEditorialLinkChangesStore,
  validateTargetFilePathInsideRoot,
  type EditorialChangeHistoryEvent,
  type EditorialLinkChange,
  type EditorialLinkChangesStore,
  type PublishedFileHashes,
} from '../shared/editorialLinkChanges.ts';
import type { EditorialRegistryState } from '../shared/editorialRegistry.ts';
import { sanitizeEditorialHtml } from '../shared/sanitize.ts';
import type { Article } from '../shared/types.ts';

export const PUBLISHED_ARTICLES_TS_REL = path.join('src', 'data', 'articles.ts');
export const PUBLISHED_STORE_JSON_REL = path.join('data', 'store.json');
export const PUBLISHED_CHANGES_JSON_REL = path.join('data', 'editorial-link-changes.json');

export interface DualFileFaultInjection {
  failAfterFirstRename?: boolean;
  failOnHistoryWrite?: boolean;
}

export interface AllowlistedPaths {
  rootDir: string;
  articlesTsPath: string;
  storeJsonPath: string;
  changesJsonPath: string;
}

export interface DualFileOpError {
  ok: false;
  statusCode: 400 | 403 | 404 | 409 | 500;
  reason: string;
  recovered?: boolean;
  recoveryErrors?: string[];
  store?: EditorialLinkChangesStore;
  updated?: EditorialLinkChange;
}

export interface DualFileApplySuccess {
  ok: true;
  store: EditorialLinkChangesStore;
  updated: EditorialLinkChange;
  beforeFileHashes: PublishedFileHashes;
  afterFileHashes: PublishedFileHashes;
  beforeContentHash: string;
  afterContentHash: string;
}

export interface DualFileRevertSuccess {
  ok: true;
  store: EditorialLinkChangesStore;
  updated: EditorialLinkChange;
  restoredFileHashes: PublishedFileHashes;
  restoredContentHash: string;
}

function normalizeTargetPath(canonicalUrl: string): string {
  try {
    const parsed = new URL(canonicalUrl);
    return parsed.pathname.replace(/\/+$/, '') || '/';
  } catch {
    const clean = canonicalUrl.split('?')[0].split('#')[0].replace(/\/+$/, '');
    return clean.startsWith('/') ? clean : `/${clean}`;
  }
}

/**
 * Strictly resolves the fixed allowlist of files relative to rootDir and rejects
 * path traversal, null bytes, or any target outside the exact expected paths.
 */
export function resolveAllowlistedPublishedPaths(
  rootDir: string,
  candidateOverrides?: {
    articlesTsPath?: string;
    storeJsonPath?: string;
    changesJsonPath?: string;
  }
): { ok: true; paths: AllowlistedPaths } | { ok: false; reason: string; statusCode: 400 | 403 } {
  const base = path.resolve(rootDir);
  if (!base || base.includes('\0')) {
    return { ok: false, reason: 'Diretório raiz inválido.', statusCode: 400 };
  }

  const expectedArticlesTs = path.resolve(base, PUBLISHED_ARTICLES_TS_REL);
  const expectedStoreJson = path.resolve(base, PUBLISHED_STORE_JSON_REL);
  const expectedChangesJson = path.resolve(base, PUBLISHED_CHANGES_JSON_REL);

  const checkOne = (label: string, expected: string, provided?: string): string | null => {
    const resolved = path.resolve(provided ?? expected);
    if (resolved.includes('\0')) return null;
    if (!validateTargetFilePathInsideRoot(base, resolved, path.sep)) return null;
    // Fixed allowlist: must match exact target file path, never any sibling or arbitrary file
    if (resolved !== expected) return null;
    void label;
    return resolved;
  };

  const articlesTsPath = checkOne('articles.ts', expectedArticlesTs, candidateOverrides?.articlesTsPath);
  const storeJsonPath = checkOne('store.json', expectedStoreJson, candidateOverrides?.storeJsonPath);
  const changesJsonPath = checkOne(
    'editorial-link-changes.json',
    expectedChangesJson,
    candidateOverrides?.changesJsonPath
  );

  if (!articlesTsPath || !storeJsonPath || !changesJsonPath) {
    return {
      ok: false,
      reason:
        'Operação bloqueada: caminho de destino fora da allowlist fixa (src/data/articles.ts, data/store.json, data/editorial-link-changes.json).',
      statusCode: 403,
    };
  }

  return {
    ok: true,
    paths: {
      rootDir: base,
      articlesTsPath,
      storeJsonPath,
      changesJsonPath,
    },
  };
}

/**
 * Locates the exact template literal body (`content: \`...\`,`) of a single article
 * inside src/data/articles.ts without modifying a single byte outside that content value.
 */
export function locateArticleContentInTsSource(
  tsSource: string,
  articleId: string
):
  | {
      ok: true;
      content: string;
      status: string | null;
      startOffset: number;
      endOffset: number;
    }
  | { ok: false; reason: string } {
  const safeId = articleId.replace(/[^a-z0-9-]/g, '');
  if (!safeId || safeId !== articleId) {
    return { ok: false, reason: 'Identificador de artigo inválido para localização em articles.ts.' };
  }

  const singleQuoted = `id: '${safeId}'`;
  const doubleQuoted = `id: "${safeId}"`;
  const firstIdx =
    tsSource.indexOf(singleQuoted) !== -1
      ? tsSource.indexOf(singleQuoted)
      : tsSource.indexOf(doubleQuoted);

  if (firstIdx === -1) {
    return { ok: false, reason: `Artigo "${articleId}" não encontrado em src/data/articles.ts.` };
  }

  const secondSingle = tsSource.indexOf(singleQuoted, firstIdx + 1);
  const secondDouble = tsSource.indexOf(doubleQuoted, firstIdx + 1);
  if (secondSingle !== -1 || secondDouble !== -1) {
    return {
      ok: false,
      reason: `Múltiplas ocorrências do id "${articleId}" detectadas em src/data/articles.ts.`,
    };
  }

  // Bound search up to the next article object's `id:` (or end of file)
  const nextIdMatch = tsSource.slice(firstIdx + 10).search(/\n\s{4}id:\s*['"]/);
  const blockEnd = nextIdMatch === -1 ? tsSource.length : firstIdx + 10 + nextIdMatch;
  const articleBlock = tsSource.slice(firstIdx, blockEnd);

  const statusMatch = articleBlock.match(/\bstatus:\s*['"](draft|published|scheduled)['"]/);
  const status = statusMatch ? statusMatch[1] : null;

  const contentMarker = 'content: `';
  const relContentIdx = articleBlock.indexOf(contentMarker);
  if (relContentIdx === -1) {
    return {
      ok: false,
      reason: `Campo "content" em template literal não encontrado para "${articleId}" em src/data/articles.ts.`,
    };
  }

  const startOffset = firstIdx + relContentIdx + contentMarker.length;
  let endOffset = -1;
  for (let i = startOffset; i < blockEnd; i += 1) {
    const ch = tsSource[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '`') {
      endOffset = i;
      break;
    }
  }

  if (endOffset === -1) {
    return {
      ok: false,
      reason: `Fechamento de template literal inválido para "${articleId}" em src/data/articles.ts.`,
    };
  }

  const rawBody = tsSource.slice(startOffset, endOffset);
  if (rawBody.includes('${')) {
    return {
      ok: false,
      reason: `Conteúdo de "${articleId}" contém interpolação "\${", exigindo revisão manual.`,
    };
  }
  if (rawBody.includes('\\')) {
    return {
      ok: false,
      reason: `Conteúdo de "${articleId}" contém barra invertida "\\", exigindo revisão manual.`,
    };
  }

  return { ok: true, content: rawBody, status, startOffset, endOffset };
}

function spliceTsArticleContent(
  tsSource: string,
  located: { startOffset: number; endOffset: number },
  nextContent: string
): { ok: true; nextSource: string } | { ok: false; reason: string } {
  if (nextContent.includes('`') || nextContent.includes('${') || nextContent.includes('\\')) {
    return {
      ok: false,
      reason:
        'O novo HTML contém caracteres especiais de template literal (`, ${ ou \\). Patch automático abortado por segurança.',
    };
  }
  const prefix = tsSource.slice(0, located.startOffset);
  const suffix = tsSource.slice(located.endOffset);
  const nextSource = `${prefix}${nextContent}${suffix}`;
  // Assert byte-exact preservation of everything outside the single article content value
  if (nextSource.slice(0, located.startOffset) !== prefix || nextSource.slice(located.startOffset + nextContent.length) !== suffix) {
    return { ok: false, reason: 'Falha na verificação de integridade do patch em src/data/articles.ts.' };
  }
  return { ok: true, nextSource };
}

function patchStoreJsonArticleContent(
  storeRaw: string,
  articleId: string,
  nextContent: string
):
  | { ok: true; nextRaw: string; previousContent: string; status: string; parsedStore: Record<string, unknown> }
  | { ok: false; reason: string } {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(storeRaw) as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      reason: `data/store.json contém JSON inválido: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const articles = parsed.articles;
  if (!Array.isArray(articles)) {
    return { ok: false, reason: 'data/store.json não possui array "articles" válido.' };
  }

  const matches = articles
    .map((item, idx) => ({ item: item as Partial<Article>, idx }))
    .filter(({ item }) => item && item.id === articleId);
  if (matches.length !== 1) {
    return {
      ok: false,
      reason:
        matches.length === 0
          ? `Artigo "${articleId}" não encontrado em data/store.json.`
          : `Múltiplas entradas com id "${articleId}" em data/store.json.`,
    };
  }

  const { item: target, idx } = matches[0];
  if (typeof target.content !== 'string') {
    return { ok: false, reason: `Campo "content" inválido para "${articleId}" em data/store.json.` };
  }
  const previousContent = target.content;
  const status = String(target.status || '');

  const usesCrLf = storeRaw.includes('\r\n');
  const trailingNewline = storeRaw.endsWith('\n') ? (usesCrLf ? '\r\n' : '\n') : '';
  const serialize = (obj: unknown) => {
    const out = JSON.stringify(obj, null, 2);
    const normalized = usesCrLf ? out.replace(/\n/g, '\r\n') : out;
    return `${normalized}${trailingNewline}`;
  };

  // Verify exact round-trip formatting parity so unrelated fields/whitespace are never rewritten
  if (serialize(parsed) !== storeRaw) {
    return {
      ok: false,
      reason:
        'A formatação atual de data/store.json difere do round-trip JSON padrão (2 espaços). Escrita abortada para evitar alterações colaterais.',
    };
  }

  const updatedArticles = articles.map((entry, i) =>
    i === idx ? { ...(entry as Record<string, unknown>), content: nextContent } : entry
  );
  const nextStore = { ...parsed, articles: updatedArticles };
  const nextRaw = serialize(nextStore);

  return { ok: true, nextRaw, previousContent, status, parsedStore: nextStore };
}

function countLinksInHtml(html: string): {
  articleLinks: number;
  categoryLinks: number;
  bookLinks: number;
  paths: Set<string>;
} {
  const links = extractHtmlLinks(html);
  let articleLinks = 0;
  let categoryLinks = 0;
  let bookLinks = 0;
  const paths = new Set<string>();
  for (const l of links) {
    if (!l.isInternal) continue;
    paths.add(l.normalizedPath);
    if (l.normalizedPath.startsWith('/artigos/')) articleLinks += 1;
    else if (l.normalizedPath.startsWith('/categorias/')) categoryLinks += 1;
    else if (l.normalizedPath.startsWith('/livros/')) bookLinks += 1;
  }
  return { articleLinks, categoryLinks, bookLinks, paths };
}

function countAnchorPlainOccurrences(html: string, anchorText: string): number {
  const needle = anchorText.toLowerCase();
  if (!needle) return 0;
  const tokens = html.split(/(<[^>]+>)/g);
  let insideAnchor = false;
  let count = 0;
  for (const tok of tokens) {
    if (tok.startsWith('<')) {
      if (/^<a\b/i.test(tok)) insideAnchor = true;
      else if (/^<\/a\b/i.test(tok)) insideAnchor = false;
      continue;
    }
    if (insideAnchor) continue;
    const lower = tok.toLowerCase();
    let idx = 0;
    while (idx <= lower.length - needle.length) {
      const found = lower.indexOf(needle, idx);
      if (found === -1) break;
      count += 1;
      idx = found + needle.length;
    }
  }
  return count;
}

function revalidateBeforeApply(params: {
  change: EditorialLinkChange;
  currentContent: string;
  registry: EditorialRegistryState;
  rules: EditorialLinkRules;
}): { ok: true } | { ok: false; statusCode: 400 | 404 | 409; reason: string } {
  const { change, currentContent, registry, rules } = params;

  const sourceItem = registry.items.find((i) => i.id === change.articleId);
  if (!sourceItem || sourceItem.type !== 'article' || sourceItem.status !== 'published') {
    return {
      ok: false,
      statusCode: 404,
      reason: `Artigo de origem "${change.articleId}" ausente ou não publicado no Registro Editorial.`,
    };
  }

  const targetItem = registry.items.find((i) => i.id === change.targetId);
  if (!targetItem || targetItem.status !== 'published') {
    return {
      ok: false,
      statusCode: 404,
      reason: `Destino "${change.targetId}" ausente ou não publicado no Registro Editorial.`,
    };
  }
  if (targetItem.type === 'page' && targetItem.eligibleForInternalLinking === false) {
    return {
      ok: false,
      statusCode: 400,
      reason: `Páginas legais não são elegíveis como alvo de linkagem interna ("${targetItem.id}").`,
    };
  }

  const canonicalPath = normalizeTargetPath(targetItem.canonicalUrl);
  if (canonicalPath !== change.targetUrl) {
    return {
      ok: false,
      statusCode: 409,
      reason: `URL canônica divergente: alteração aponta para "${change.targetUrl}", mas registro indica "${canonicalPath}".`,
    };
  }

  const counts = countLinksInHtml(currentContent);
  if (counts.paths.has(canonicalPath)) {
    return {
      ok: false,
      statusCode: 409,
      reason: `Duplicidade bloqueada: o artigo já contém link interno para "${canonicalPath}".`,
    };
  }
  if (change.linkType === 'article_to_article' && counts.articleLinks >= rules.maxContextualArticleLinks) {
    return {
      ok: false,
      statusCode: 409,
      reason: `Limite editorial excedido: artigo já possui ${counts.articleLinks}/${rules.maxContextualArticleLinks} links contextuais para artigos.`,
    };
  }
  if (change.linkType === 'article_to_category' && counts.categoryLinks >= rules.maxContextualCategoryLinks) {
    return {
      ok: false,
      statusCode: 409,
      reason: `Limite editorial excedido: artigo já possui ${counts.categoryLinks}/${rules.maxContextualCategoryLinks} links para categorias.`,
    };
  }
  if (change.linkType === 'article_to_book' && counts.bookLinks >= rules.maxContextualBookLinks) {
    return {
      ok: false,
      statusCode: 409,
      reason: `Limite editorial excedido: artigo já possui ${counts.bookLinks}/${rules.maxContextualBookLinks} link para livro.`,
    };
  }

  if (change.insertionMode === 'anchor_wrap') {
    const occ = countAnchorPlainOccurrences(currentContent, change.anchorText);
    if (occ === 0) {
      return {
        ok: false,
        statusCode: 409,
        reason: `Texto-âncora "${change.anchorText}" não encontrado no conteúdo atual.`,
      };
    }
  }

  return { ok: true };
}

function writeAndVerifyTemp(targetPath: string, content: string, tag: string): string {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.${tag}.tmp`;
  fs.writeFileSync(tempPath, content, 'utf8');
  const readBack = fs.readFileSync(tempPath, 'utf8');
  if (sha256Hex(readBack) !== sha256Hex(content)) {
    fs.rmSync(tempPath, { force: true });
    throw new Error(`Falha na verificação SHA-256 do arquivo temporário para ${path.basename(targetPath)}.`);
  }
  return tempPath;
}

function restoreFromBackup(targetPath: string, backupContent: string): void {
  const tempRestore = `${targetPath}.${process.pid}.${Date.now()}.restore.tmp`;
  fs.writeFileSync(tempRestore, backupContent, 'utf8');
  fs.renameSync(tempRestore, targetPath);
  const check = fs.readFileSync(targetPath, 'utf8');
  if (sha256Hex(check) !== sha256Hex(backupContent)) {
    throw new Error(`Hash pós-restauração divergente em ${path.basename(targetPath)}.`);
  }
}

function safeUnlink(filePath: string | null): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Ignore cleanup errors during rollback
  }
}

/**
 * Two-phase coordinated writer for src/data/articles.ts + data/store.json + history store.
 * POSIX does not guarantee single-transaction atomicity across two separate files, so this
 * implements exact backups + verified temp files + coordinated renames + compensating recovery.
 */
function executeTwoPhaseWrite(params: {
  paths: AllowlistedPaths;
  backups: { articlesTs: string; storeJson: string; changesJson: string };
  nextPayloads: { articlesTs: string; storeJson: string; changesJson: string };
  faultInjection?: DualFileFaultInjection;
}): { ok: true } | { ok: false; reason: string; recovered: boolean; recoveryErrors: string[] } {
  const { paths, backups, nextPayloads, faultInjection } = params;
  let tmpArticles: string | null = null;
  let tmpStore: string | null = null;
  let tmpChanges: string | null = null;
  let articlesRenamed = false;
  let storeRenamed = false;
  let changesRenamed = false;

  try {
    // Phase 1: Write and SHA-256 verify all three temp files in their target directories
    tmpArticles = writeAndVerifyTemp(paths.articlesTsPath, nextPayloads.articlesTs, 'art');
    tmpStore = writeAndVerifyTemp(paths.storeJsonPath, nextPayloads.storeJson, 'str');
    tmpChanges = writeAndVerifyTemp(paths.changesJsonPath, nextPayloads.changesJson, 'chg');

    // Phase 2: Coordinated renames
    fs.renameSync(tmpArticles, paths.articlesTsPath);
    tmpArticles = null;
    articlesRenamed = true;

    if (faultInjection?.failAfterFirstRename) {
      throw new Error('Falha simulada na segunda gravação (data/store.json).');
    }

    fs.renameSync(tmpStore, paths.storeJsonPath);
    tmpStore = null;
    storeRenamed = true;

    if (faultInjection?.failOnHistoryWrite) {
      throw new Error('Falha simulada no registro de histórico (data/editorial-link-changes.json).');
    }

    fs.renameSync(tmpChanges, paths.changesJsonPath);
    tmpChanges = null;
    changesRenamed = true;

    // Post-write verification on disk
    if (sha256Hex(fs.readFileSync(paths.articlesTsPath, 'utf8')) !== sha256Hex(nextPayloads.articlesTs)) {
      throw new Error('Hash pós-gravação divergente em src/data/articles.ts.');
    }
    if (sha256Hex(fs.readFileSync(paths.storeJsonPath, 'utf8')) !== sha256Hex(nextPayloads.storeJson)) {
      throw new Error('Hash pós-gravação divergente em data/store.json.');
    }
    if (sha256Hex(fs.readFileSync(paths.changesJsonPath, 'utf8')) !== sha256Hex(nextPayloads.changesJson)) {
      throw new Error('Hash pós-gravação divergente em data/editorial-link-changes.json.');
    }

    return { ok: true };
  } catch (err) {
    safeUnlink(tmpArticles);
    safeUnlink(tmpStore);
    safeUnlink(tmpChanges);

    const recoveryErrors: string[] = [];
    if (changesRenamed) {
      try {
        restoreFromBackup(paths.changesJsonPath, backups.changesJson);
      } catch (re) {
        recoveryErrors.push(re instanceof Error ? re.message : String(re));
      }
    }
    if (storeRenamed) {
      try {
        restoreFromBackup(paths.storeJsonPath, backups.storeJson);
      } catch (re) {
        recoveryErrors.push(re instanceof Error ? re.message : String(re));
      }
    }
    if (articlesRenamed) {
      try {
        restoreFromBackup(paths.articlesTsPath, backups.articlesTs);
      } catch (re) {
        recoveryErrors.push(re instanceof Error ? re.message : String(re));
      }
    }

    return {
      ok: false,
      reason: err instanceof Error ? err.message : String(err),
      recovered: recoveryErrors.length === 0,
      recoveryErrors,
    };
  }
}

/**
 * Applies a single approved published-article link change across src/data/articles.ts
 * and data/store.json with full-file hash verification, revalidation, and compensating recovery.
 */
export function applyPublishedLinkChangeDualFile(params: {
  rootDir: string;
  changeId: string;
  registry: EditorialRegistryState;
  rules?: EditorialLinkRules;
  pathOverrides?: {
    articlesTsPath?: string;
    storeJsonPath?: string;
    changesJsonPath?: string;
  };
  faultInjection?: DualFileFaultInjection;
  onAfterFilesChanged?: () => void;
  nowIso?: string;
}): DualFileApplySuccess | DualFileOpError {
  const { rootDir, changeId, registry, pathOverrides, faultInjection, onAfterFilesChanged } = params;
  const rules = params.rules ?? DEFAULT_EDITORIAL_LINK_RULES;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const resolved = resolveAllowlistedPublishedPaths(rootDir, pathOverrides);
  if (!resolved.ok) {
    return { ok: false, statusCode: resolved.statusCode, reason: resolved.reason };
  }
  const { paths } = resolved;

  if (
    !fs.existsSync(paths.articlesTsPath) ||
    !fs.existsSync(paths.storeJsonPath) ||
    !fs.existsSync(paths.changesJsonPath)
  ) {
    return {
      ok: false,
      statusCode: 404,
      reason: 'Um ou mais arquivos necessários não existem no diretório autorizado.',
    };
  }

  const origArticlesTs = fs.readFileSync(paths.articlesTsPath, 'utf8');
  const origStoreJson = fs.readFileSync(paths.storeJsonPath, 'utf8');
  const origChangesJson = fs.readFileSync(paths.changesJsonPath, 'utf8');

  let changesStore: EditorialLinkChangesStore;
  try {
    changesStore = JSON.parse(origChangesJson) as EditorialLinkChangesStore;
  } catch {
    return {
      ok: false,
      statusCode: 400,
      reason: 'data/editorial-link-changes.json contém JSON inválido.',
    };
  }

  const idx = changesStore.changes.findIndex((c) => c.id === changeId);
  if (idx === -1) {
    return { ok: false, statusCode: 404, reason: 'Alteração editorial não encontrada.' };
  }
  const current = changesStore.changes[idx];

  if (resolveChangeTargetScope(current) !== 'published') {
    return {
      ok: false,
      statusCode: 400,
      reason: 'Esta operação é exclusiva para alterações de artigos publicados.',
    };
  }
  if (current.status === 'applied') {
    return {
      ok: false,
      statusCode: 409,
      reason: 'Esta alteração já foi aplicada anteriormente (duplicação bloqueada).',
      store: changesStore,
      updated: current,
    };
  }
  if (current.status !== 'approved') {
    return {
      ok: false,
      statusCode: 400,
      reason: `A alteração precisa estar aprovada individualmente antes da aplicação (status atual: "${current.status}").`,
      store: changesStore,
      updated: current,
    };
  }

  const beforeFileHashes: PublishedFileHashes = {
    articlesTs: sha256Hex(origArticlesTs),
    storeJson: sha256Hex(origStoreJson),
  };

  // Validate exact file hashes if previously recorded
  if (
    current.beforeFileHashes &&
    (current.beforeFileHashes.articlesTs !== beforeFileHashes.articlesTs ||
      current.beforeFileHashes.storeJson !== beforeFileHashes.storeJson)
  ) {
    return {
      ok: false,
      statusCode: 409,
      reason:
        'Conflito detectado: o hash completo de src/data/articles.ts ou data/store.json difere do estado registrado anteriormente.',
      store: changesStore,
      updated: current,
    };
  }

  const locatedTs = locateArticleContentInTsSource(origArticlesTs, current.articleId);
  if (!locatedTs.ok) {
    return { ok: false, statusCode: 404, reason: locatedTs.reason, store: changesStore, updated: current };
  }
  if (locatedTs.status !== 'published') {
    return {
      ok: false,
      statusCode: 409,
      reason: `Artigo "${current.articleId}" não está com status "published" em src/data/articles.ts.`,
      store: changesStore,
      updated: current,
    };
  }

  const storeCheck = patchStoreJsonArticleContent(origStoreJson, current.articleId, current.snippetProposed);
  if (!storeCheck.ok) {
    return { ok: false, statusCode: 409, reason: storeCheck.reason, store: changesStore, updated: current };
  }
  if (storeCheck.status !== 'published') {
    return {
      ok: false,
      statusCode: 409,
      reason: `Artigo "${current.articleId}" não está com status "published" em data/store.json.`,
      store: changesStore,
      updated: current,
    };
  }

  // Verify exact content parity between src/data/articles.ts and data/store.json
  const tsContentHash = sha256Hex(locatedTs.content);
  const storeContentHash = sha256Hex(storeCheck.previousContent);
  if (locatedTs.content !== storeCheck.previousContent || tsContentHash !== storeContentHash) {
    return {
      ok: false,
      statusCode: 409,
      reason:
        `Divergência detectada entre src/data/articles.ts (${tsContentHash.slice(0, 12)}) e data/store.json (${storeContentHash.slice(0, 12)}). Aplicação abortada sem alterar arquivos.`,
      store: changesStore,
      updated: current,
    };
  }

  if (tsContentHash !== current.beforeHash) {
    return {
      ok: false,
      statusCode: 409,
      reason:
        `Conflito de concorrência: hash atual do conteúdo (${tsContentHash.slice(0, 12)}) difere de beforeHash (${current.beforeHash.slice(0, 12)}).`,
      store: changesStore,
      updated: current,
    };
  }

  // Revalidate origin, destination, canonical URL, duplicate link, limits, and anchor occurrence
  const reval = revalidateBeforeApply({
    change: current,
    currentContent: locatedTs.content,
    registry,
    rules,
  });
  if (!reval.ok) {
    return {
      ok: false,
      statusCode: reval.statusCode,
      reason: reval.reason,
      store: changesStore,
      updated: current,
    };
  }

  const nextContent = sanitizeEditorialHtml(current.snippetProposed);
  const afterContentHash = sha256Hex(nextContent);
  if (afterContentHash !== current.afterHash) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'Integridade do snippet proposto comprometida (afterHash divergente). Aplicação bloqueada.',
      store: changesStore,
      updated: current,
    };
  }

  const patchedTs = spliceTsArticleContent(origArticlesTs, locatedTs, nextContent);
  if (!patchedTs.ok) {
    return { ok: false, statusCode: 409, reason: patchedTs.reason, store: changesStore, updated: current };
  }

  // Re-patch store.json with exact sanitized nextContent
  const patchedStore = patchStoreJsonArticleContent(origStoreJson, current.articleId, nextContent);
  if (!patchedStore.ok) {
    return { ok: false, statusCode: 409, reason: patchedStore.reason, store: changesStore, updated: current };
  }

  const afterFileHashes: PublishedFileHashes = {
    articlesTs: sha256Hex(patchedTs.nextSource),
    storeJson: sha256Hex(patchedStore.nextRaw),
  };

  const applied: EditorialLinkChange = {
    ...current,
    status: 'applied',
    appliedAt: nowIso,
    updatedAt: nowIso,
    beforeFileHashes,
    afterFileHashes,
    conflictReason: undefined,
  };
  const nextChanges = [...changesStore.changes];
  nextChanges[idx] = applied;
  const event: EditorialChangeHistoryEvent = {
    id: `chg-hist-app-${Date.now()}-${changesStore.history.length + 1}`,
    action: 'change_applied',
    changeId: applied.id,
    linkId: applied.linkId,
    articleId: applied.articleId,
    previousStatus: current.status,
    nextStatus: 'applied',
    beforeHash: current.beforeHash,
    afterHash: afterContentHash,
    fileHashes: afterFileHashes,
    note: `Alteração aplicada de forma sincronizada em src/data/articles.ts (${afterFileHashes.articlesTs.slice(0, 12)}) e data/store.json (${afterFileHashes.storeJson.slice(0, 12)}).`,
    actor: 'human_admin',
    fixtureOnly: false,
    createdAt: nowIso,
  };

  const nextChangesStore: EditorialLinkChangesStore = {
    ...changesStore,
    changes: nextChanges,
    history: [event, ...changesStore.history],
  };
  const validation = validateEditorialLinkChangesStore(nextChangesStore, registry);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: 400,
      reason: `Validação do histórico falhou antes da escrita: ${validation.errors.join('; ')}`,
      store: changesStore,
      updated: current,
    };
  }

  const writeRes = executeTwoPhaseWrite({
    paths,
    backups: {
      articlesTs: origArticlesTs,
      storeJson: origStoreJson,
      changesJson: origChangesJson,
    },
    nextPayloads: {
      articlesTs: patchedTs.nextSource,
      storeJson: patchedStore.nextRaw,
      changesJson: `${JSON.stringify(nextChangesStore, null, 2)}\n`,
    },
    faultInjection,
  });

  if (!writeRes.ok) {
    onAfterFilesChanged?.();
    return {
      ok: false,
      statusCode: 500,
      reason: writeRes.recovered
        ? `Escrita abortada e recuperação compensatória concluída (arquivos restaurados ao original): ${writeRes.reason}`
        : `Falha na escrita com erro durante recuperação compensatória: ${writeRes.reason}`,
      recovered: writeRes.recovered,
      recoveryErrors: writeRes.recoveryErrors,
      store: changesStore,
      updated: current,
    };
  }

  onAfterFilesChanged?.();
  return {
    ok: true,
    store: nextChangesStore,
    updated: applied,
    beforeFileHashes,
    afterFileHashes,
    beforeContentHash: tsContentHash,
    afterContentHash,
  };
}

/**
 * Controlled dual-file rollback: only proceeds when BOTH src/data/articles.ts and
 * data/store.json match their exact post-apply content AND full-file SHA-256 hashes.
 */
export function revertPublishedLinkChangeDualFile(params: {
  rootDir: string;
  changeId: string;
  registry: EditorialRegistryState;
  notes?: string;
  pathOverrides?: {
    articlesTsPath?: string;
    storeJsonPath?: string;
    changesJsonPath?: string;
  };
  faultInjection?: DualFileFaultInjection;
  onAfterFilesChanged?: () => void;
  nowIso?: string;
}): DualFileRevertSuccess | DualFileOpError {
  const { rootDir, changeId, registry, notes, pathOverrides, faultInjection, onAfterFilesChanged } =
    params;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const resolved = resolveAllowlistedPublishedPaths(rootDir, pathOverrides);
  if (!resolved.ok) {
    return { ok: false, statusCode: resolved.statusCode, reason: resolved.reason };
  }
  const { paths } = resolved;

  if (
    !fs.existsSync(paths.articlesTsPath) ||
    !fs.existsSync(paths.storeJsonPath) ||
    !fs.existsSync(paths.changesJsonPath)
  ) {
    return {
      ok: false,
      statusCode: 404,
      reason: 'Um ou mais arquivos necessários não existem no diretório autorizado.',
    };
  }

  const curArticlesTs = fs.readFileSync(paths.articlesTsPath, 'utf8');
  const curStoreJson = fs.readFileSync(paths.storeJsonPath, 'utf8');
  const curChangesJson = fs.readFileSync(paths.changesJsonPath, 'utf8');

  let changesStore: EditorialLinkChangesStore;
  try {
    changesStore = JSON.parse(curChangesJson) as EditorialLinkChangesStore;
  } catch {
    return {
      ok: false,
      statusCode: 400,
      reason: 'data/editorial-link-changes.json contém JSON inválido.',
    };
  }

  const idx = changesStore.changes.findIndex((c) => c.id === changeId);
  if (idx === -1) {
    return { ok: false, statusCode: 404, reason: 'Alteração editorial não encontrada.' };
  }
  const current = changesStore.changes[idx];

  if (resolveChangeTargetScope(current) !== 'published') {
    return {
      ok: false,
      statusCode: 400,
      reason: 'Esta operação é exclusiva para alterações de artigos publicados.',
    };
  }
  if (current.status !== 'applied') {
    return {
      ok: false,
      statusCode: 400,
      reason: `Somente alterações aplicadas podem ser revertidas (status atual: "${current.status}").`,
      store: changesStore,
      updated: current,
    };
  }

  const currentFileHashes: PublishedFileHashes = {
    articlesTs: sha256Hex(curArticlesTs),
    storeJson: sha256Hex(curStoreJson),
  };

  if (!current.afterFileHashes || !current.beforeFileHashes) {
    return {
      ok: false,
      statusCode: 409,
      reason:
        'Reversão bloqueada: registro da alteração não contém hashes completos de arquivo (beforeFileHashes/afterFileHashes).',
      store: changesStore,
      updated: current,
    };
  }

  // Strict full-file SHA-256 verification on BOTH files prevents overwriting later edits
  if (
    currentFileHashes.articlesTs !== current.afterFileHashes.articlesTs ||
    currentFileHashes.storeJson !== current.afterFileHashes.storeJson
  ) {
    return {
      ok: false,
      statusCode: 409,
      reason:
        'Reversão bloqueada por segurança (HTTP 409): src/data/articles.ts ou data/store.json foi alterado após a aplicação.',
      store: changesStore,
      updated: current,
    };
  }

  const locatedTs = locateArticleContentInTsSource(curArticlesTs, current.articleId);
  if (!locatedTs.ok) {
    return { ok: false, statusCode: 409, reason: locatedTs.reason, store: changesStore, updated: current };
  }
  if (sha256Hex(locatedTs.content) !== current.afterHash) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'Reversão bloqueada: hash do conteúdo em src/data/articles.ts diverge de afterHash.',
      store: changesStore,
      updated: current,
    };
  }

  const restoredContent = sanitizeEditorialHtml(current.snippetOriginal);
  if (sha256Hex(restoredContent) !== current.beforeHash) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'Snapshot original corrompido (beforeHash divergente). Reversão abortada.',
      store: changesStore,
      updated: current,
    };
  }

  const restoredTs = spliceTsArticleContent(curArticlesTs, locatedTs, restoredContent);
  if (!restoredTs.ok) {
    return { ok: false, statusCode: 409, reason: restoredTs.reason, store: changesStore, updated: current };
  }
  const restoredStore = patchStoreJsonArticleContent(curStoreJson, current.articleId, restoredContent);
  if (!restoredStore.ok) {
    return { ok: false, statusCode: 409, reason: restoredStore.reason, store: changesStore, updated: current };
  }

  const restoredFileHashes: PublishedFileHashes = {
    articlesTs: sha256Hex(restoredTs.nextSource),
    storeJson: sha256Hex(restoredStore.nextRaw),
  };

  if (
    restoredFileHashes.articlesTs !== current.beforeFileHashes.articlesTs ||
    restoredFileHashes.storeJson !== current.beforeFileHashes.storeJson
  ) {
    return {
      ok: false,
      statusCode: 409,
      reason:
        'Reversão abortada: os arquivos restaurados não reproduzem exatamente os hashes originais (beforeFileHashes).',
      store: changesStore,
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
  const nextChanges = [...changesStore.changes];
  nextChanges[idx] = reverted;
  const event: EditorialChangeHistoryEvent = {
    id: `chg-hist-reb-${Date.now()}-${changesStore.history.length + 1}`,
    action: 'change_reverted',
    changeId: reverted.id,
    linkId: reverted.linkId,
    articleId: reverted.articleId,
    previousStatus: 'applied',
    nextStatus: 'reverted',
    beforeHash: current.afterHash,
    afterHash: current.beforeHash,
    fileHashes: restoredFileHashes,
    note: notes
      ? `Reversão sincronizada concluída: ${notes.trim().slice(0, 300)}`
      : `Reversão sincronizada concluída. src/data/articles.ts e data/store.json restaurados aos hashes originais.`,
    actor: 'human_admin',
    fixtureOnly: false,
    createdAt: nowIso,
  };

  const nextChangesStore: EditorialLinkChangesStore = {
    ...changesStore,
    changes: nextChanges,
    history: [event, ...changesStore.history],
  };
  const validation = validateEditorialLinkChangesStore(nextChangesStore, registry);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: 400,
      reason: `Validação falhou antes da reversão: ${validation.errors.join('; ')}`,
      store: changesStore,
      updated: current,
    };
  }

  const writeRes = executeTwoPhaseWrite({
    paths,
    backups: {
      articlesTs: curArticlesTs,
      storeJson: curStoreJson,
      changesJson: curChangesJson,
    },
    nextPayloads: {
      articlesTs: restoredTs.nextSource,
      storeJson: restoredStore.nextRaw,
      changesJson: `${JSON.stringify(nextChangesStore, null, 2)}\n`,
    },
    faultInjection,
  });

  if (!writeRes.ok) {
    onAfterFilesChanged?.();
    return {
      ok: false,
      statusCode: 500,
      reason: writeRes.recovered
        ? `Reversão abortada e estado pós-aplicação restaurado: ${writeRes.reason}`
        : `Falha na reversão com erro na recuperação: ${writeRes.reason}`,
      recovered: writeRes.recovered,
      recoveryErrors: writeRes.recoveryErrors,
      store: changesStore,
      updated: current,
    };
  }

  onAfterFilesChanged?.();
  return {
    ok: true,
    store: nextChangesStore,
    updated: reverted,
    restoredFileHashes,
    restoredContentHash: sha256Hex(restoredContent),
  };
}
