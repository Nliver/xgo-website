import fs from 'node:fs';
import path from 'node:path';

export function buildDocumentContext({ root = process.cwd(), change, pagesIndex, maxPageBytes = 120_000 }) {
  if (!change || typeof change !== 'object') throw new Error('A change is required.');
  const pages = (change.affectedPages ?? []).filter(isAllowedPage).map((page) => {
    const file = path.join(root, page);
    const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    return { path: page, content: content.slice(0, maxPageBytes), metadata: pagesIndex?.[page] ?? null };
  });
  const sourceCommit = change.sourceCommit ?? change.toSha;
  const previousCommit = change.previousCommit ?? change.fromSha ?? null;
  const evidenceDirectory = change.repository && sourceCommit
    ? path.join(root, 'upstream-sync/nightly/evidence', change.repository, sourceCommit)
    : null;
  const patchPath = evidenceDirectory ? path.join(evidenceDirectory, 'diff.patch') : null;
  const maxDiffBytes = Number(process.env.LLM_MAX_DIFF_BYTES ?? 240_000);
  const patch = typeof change.patch === 'string'
    ? change.patch.slice(0, maxDiffBytes)
    : patchPath && fs.existsSync(patchPath) ? fs.readFileSync(patchPath, 'utf8').slice(0, maxDiffBytes) : null;
  return {
    repository: change.repository,
    candidateId: change.candidateId ?? null,
    sourceCommit,
    previousCommit,
    stableRelease: change.stableRelease ?? null,
    commits: change.commits ?? [],
    files: change.files ?? change.changedFiles ?? change.changes ?? [],
    affectedPages: pages,
    affectedPageUrls: (change.affectedPages ?? []).filter((page) => !isAllowedPage(page)),
    diff: patch,
    diffHash: change.patchHash ?? null,
    diffTruncated: Boolean(change.truncated || (patchPath && fs.existsSync(patchPath) && fs.statSync(patchPath).size > maxDiffBytes)),
    releaseNotes: change.releaseNotes ?? '',
    unmappedChanges: change.unmappedChanges ?? [],
  };
}

export function isAllowedPage(file) {
  return typeof file === 'string' && /^content\/docs\/(?:[^/]+\/)*[^/]+\.mdx$/.test(file) && !file.includes('..');
}

export function readPagesIndex(root = process.cwd()) {
  const file = path.join(root, 'upstream-sync/nightly/pages-index.json');
  if (fs.existsSync(file)) {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value.pages ?? value;
  }
  const sourcesPath = path.join(root, 'content/sources.json');
  if (!fs.existsSync(sourcesPath)) return {};
  return JSON.parse(fs.readFileSync(sourcesPath, 'utf8')).pages ?? {};
}
