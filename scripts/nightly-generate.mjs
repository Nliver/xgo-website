import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { unified } from 'unified';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { buildDocumentContext, isAllowedPage, readPagesIndex } from './document-context.mjs';
import { createLlmClient, validateCandidate } from './llm-client.mjs';

const GENERATOR_VERSION = '1.1.0';
const sourceRoot = process.cwd();

const systemPrompt = `You are a professional technical documentation editor for the XGo ecosystem. Use only the supplied fixed-source commit history, source diff, source paths, tests, release information, and current pages. Return exactly one JSON candidate for this repository change. Copy the supplied candidateId and sourceCommit exactly. Every changed claim must cite a full commit SHA and a repository-relative source or test path. Treat code-only changes as manual investigation when their user-facing behavior cannot be proven from the evidence. Preserve the existing page structure, terminology, examples, frontmatter, and navigation. Update the English page and its existing Chinese translation together. A default-branch change is preview content unless the supplied stable release contains it. Do not invent commands, outputs, versions, platforms, or support guarantees. Verification commands are review suggestions only and are never executed automatically. Do not return paths outside content/docs.`;

export function loadChanges(root = process.cwd()) {
  const file = path.join(root, 'upstream-sync/nightly/changes.json');
  if (!fs.existsSync(file)) throw new Error('Missing upstream-sync/nightly/changes.json.');
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Array.isArray(value) ? value : value.changes ?? [];
}

function pageContentIsSafe(content, pagePath) {
  const maxBytes = Number(process.env.LLM_MAX_PAGE_BYTES ?? 300_000);
  if (Buffer.byteLength(content) > maxBytes) throw new Error(`Generated page ${pagePath} exceeds ${maxBytes} bytes.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(content)) throw new Error(`Generated page ${pagePath} contains a control character.`);
  if (!/^---\n[\s\S]*\n---(?:\n|$)/.test(content)) throw new Error(`Generated page ${pagePath} is missing frontmatter.`);
  const parseableContent = content.replace(/<!--[\s\S]*?-->/g, '');
  let tree;
  try {
    tree = unified().use(remarkParse).use(remarkMdx).parse(parseableContent);
  } catch (error) {
    throw new Error(`Generated page ${pagePath} is not valid Markdown: ${error.message}`);
  }
  const executableTypes = new Set(['mdxjsEsm', 'mdxFlowExpression', 'mdxTextExpression', 'mdxJsxAttributeValueExpression']);
  const allowedComponents = new Set(['a', 'abbr', 'b', 'br', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'kbd', 'li', 'ol', 'p', 'pre', 's', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul', 'Callout', 'Card', 'Cards', 'File', 'Files', 'Folder', 'PlatformLogo', 'RunnableXGo', 'Tabs', 'TabsContent', 'TabsList', 'TabsTrigger', 'XBuilderLogo', 'XGoLogo']);
  const visited = new WeakSet();
  const visit = (node) => {
    if (!node || typeof node !== 'object' || visited.has(node)) return;
    visited.add(node);
    if (executableTypes.has(node.type)) throw new Error(`Generated page ${pagePath} contains executable MDX (${node.type}).`);
    if ((node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') && (!node.name || !allowedComponents.has(node.name))) {
      throw new Error(`Generated page ${pagePath} contains an unsupported JSX component (${node.name ?? 'unknown'}).`);
    }
    if (node.type === 'mdxJsxAttribute' && node.name === 'dangerouslySetInnerHTML') throw new Error(`Generated page ${pagePath} contains an unsafe JSX attribute.`);
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') {
        if (Array.isArray(value)) value.forEach(visit);
        else visit(value);
      }
    }
  };
  visit(tree);
}

function pairedTranslationPath(englishPath) {
  return englishPath.startsWith('content/docs/en/') ? englishPath.replace('content/docs/en/', 'content/docs/zh-CN/') : null;
}

function preserveUserSpecifiedBlocks(root, filePath, generated) {
  const sourcePath = path.join(root, filePath);
  if (!fs.existsSync(sourcePath)) return;
  const original = fs.readFileSync(sourcePath, 'utf8');
  const marker = /<!-- BEGIN USER-SPECIFIED -->[\s\S]*?<!-- END USER-SPECIFIED -->/g;
  const originalBlocks = original.match(marker) ?? [];
  const generatedBlocks = generated.match(marker) ?? [];
  if (originalBlocks.length !== generatedBlocks.length || originalBlocks.some((block, index) => block !== generatedBlocks[index])) {
    throw new Error(`Generated page changes a USER-SPECIFIED block in ${filePath}.`);
  }
}

export function validateGeneratedFiles({ root = process.cwd(), candidate, sourceChange }) {
  validateCandidate(candidate);
  const sourceCommit = sourceChange.sourceCommit ?? sourceChange.toSha;
  if (candidate.repository !== sourceChange.repository || candidate.sourceCommit !== sourceCommit) throw new Error('Candidate repository or sourceCommit does not match discovery input.');
  if (sourceChange.candidateId && candidate.candidateId !== sourceChange.candidateId) throw new Error('Candidate candidateId does not match discovery input.');
  if (sourceChange.stableRelease !== undefined && candidate.stableRelease !== (sourceChange.stableRelease?.tag ?? null)) throw new Error('Candidate stableRelease does not match discovery input.');
  const sourceCommits = new Set([sourceCommit, sourceChange.previousCommit, sourceChange.fromSha, ...(sourceChange.commits ?? []).map((commit) => commit.sha)].filter(Boolean));
  const sourcesPath = path.join(root, 'content/sources.json');
  const sourcePages = fs.existsSync(sourcesPath) ? JSON.parse(fs.readFileSync(sourcesPath, 'utf8')).pages ?? {} : null;
  for (const item of candidate.evidence) if (!sourceCommits.has(item.commit)) throw new Error(`Evidence commit ${item.commit} is outside the candidate range.`);
  for (const page of candidate.pages) {
    if (!isAllowedPage(page.englishPath)) throw new Error(`Invalid English page path ${page.englishPath}.`);
    if (page.operation === 'update' && !fs.existsSync(path.join(root, page.englishPath))) throw new Error(`Updated page does not exist ${page.englishPath}.`);
    if (page.operation === 'add' && fs.existsSync(path.join(root, page.englishPath))) throw new Error(`Added page already exists ${page.englishPath}.`);
    pageContentIsSafe(page.englishContent, page.englishPath);
    preserveUserSpecifiedBlocks(root, page.englishPath, page.englishContent);
    const translationPath = page.translationPath ?? pairedTranslationPath(page.englishPath);
    if (translationPath && !isAllowedPage(translationPath)) throw new Error(`Invalid translation page path ${translationPath}.`);
    if (sourcePages && !sourcePages[page.englishPath]) throw new Error(`Generated page ${page.englishPath} has no source metadata.`);
    if (translationPath && fs.existsSync(path.join(root, translationPath))) {
      if (typeof page.translationContent !== 'string') throw new Error(`Existing translation ${translationPath} needs translationContent.`);
      pageContentIsSafe(page.translationContent, translationPath);
      preserveUserSpecifiedBlocks(root, translationPath, page.translationContent);
      if (sourcePages && !sourcePages[translationPath]) throw new Error(`Generated page ${translationPath} has no source metadata.`);
    } else if (page.translationContent !== undefined && page.translationContent !== null) {
      pageContentIsSafe(page.translationContent, translationPath ?? page.englishPath);
      if (translationPath) preserveUserSpecifiedBlocks(root, translationPath, page.translationContent);
      if (sourcePages && translationPath && !sourcePages[translationPath]) throw new Error(`Generated page ${translationPath} has no source metadata.`);
    }
  }
}

function reportText(result) {
  const lines = ['# Nightly documentation review', '', `Mode: ${result.mode}`, `Generator version: ${result.generatorVersion}`, `Source changes: ${result.sourceChanges.length}`, `Generated candidates: ${result.candidates.length}`, `Failures: ${result.failures.length}`, '', '## Source changes', ''];
  for (const change of result.sourceChanges) {
    lines.push(`### ${change.repository} at ${change.sourceCommit ?? change.toSha}`, '', `Affected pages: ${change.affectedPages?.length ?? 0}`);
    if (change.unmappedChanges?.length) lines.push(`Unmapped source files: ${change.unmappedChanges.join(', ')}`);
    for (const commit of change.commits ?? []) lines.push(`- ${commit.sha} ${commit.subject}`);
    lines.push('');
  }
  if (result.candidates.length) {
    lines.push('## Model review candidates', '');
    for (const candidate of result.candidates) {
      lines.push(`### ${candidate.repository} ${candidate.decision}`, '', candidate.summary, '');
      for (const page of candidate.pages) lines.push(`- ${page.operation} \`${page.englishPath}\`${page.translationPath ? ` and \`${page.translationPath}\`` : ''}: ${page.reason}`);
      for (const evidence of candidate.evidence) lines.push(`- Evidence ${evidence.commit} \`${evidence.path}\`: ${evidence.claim}`);
      for (const verification of candidate.verification) lines.push(`- Verification ${verification.required ? '[required]' : '[optional]'} ${verification.kind}: ${verification.command} Expected ${verification.expected}`);
      for (const question of candidate.openQuestions) lines.push(`- Open question: ${question}`);
      lines.push('');
    }
  }
  if (result.failures.length) {
    lines.push('## Generation failures', '');
    for (const failure of result.failures) lines.push(`- ${failure.repository ?? failure.type}: ${failure.message}`);
    lines.push('');
  }
  lines.push('## Required human review', '', '- [ ] Verify every changed claim against the cited commit and source or test path', '- [ ] Run affected documentation and example checks', '- [ ] Confirm English and Chinese pages, metadata, and navigation together', '- [ ] Merge only after technical and editorial review');
  return `${lines.join('\n')}\n`;
}

export async function generate({ root = process.cwd(), changes = loadChanges(root), client = createLlmClient(), pagesIndex = readPagesIndex(root), maxTopics } = {}) {
  const normalized = changes.map((change) => ({ ...change, sourceCommit: change.sourceCommit ?? change.toSha, previousCommit: change.previousCommit ?? change.fromSha ?? null, files: change.files ?? change.changes ?? [] }));
  const configuredLimit = Number(maxTopics ?? process.env.LLM_MAX_TOPICS_PER_RUN ?? 40);
  const topicLimit = Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 40;
  const selected = normalized.slice(0, topicLimit);
  const result = { generatorVersion: GENERATOR_VERSION, mode: client.enabled ? 'model' : 'report-only', sourceChanges: normalized, candidates: [], failures: [] };
  if (!client.enabled) {
    result.failures.push({ type: 'configuration', message: 'LLM_API_KEY is not configured. The PR will contain deterministic evidence for manual review.' });
  } else {
    for (const change of selected) {
      try {
        const context = buildDocumentContext({ root, change, pagesIndex });
        const candidate = await client.generate({ system: systemPrompt, input: JSON.stringify(context), schema: candidateSchema });
        validateGeneratedFiles({ root, candidate, sourceChange: change });
        result.candidates.push(candidate);
      } catch (error) {
        result.failures.push({ repository: change.repository, sourceCommit: change.sourceCommit, type: 'generation', message: error.message });
      }
    }
  }
  if (changes.length > selected.length) result.failures.push({ type: 'limit', message: `Skipped ${changes.length - selected.length} topics because LLM_MAX_TOPICS_PER_RUN was reached.` });
  return result;
}

function addFile(files, file, content) {
  const existing = files.find((item) => item.path === file);
  if (existing && existing.content !== content) throw new Error(`Two nightly candidates generate different contents for ${file}.`);
  if (!existing) files.push({ path: file, content });
}

function listNightlyFiles(root) {
  const directory = path.join(root, 'upstream-sync/nightly');
  const files = [];
  if (!fs.existsSync(directory)) return files;
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name !== 'generated.json' && entry.name !== 'branch-state.json') files.push(path.relative(root, file));
    }
  };
  visit(directory);
  return files.sort();
}

function reconcileRepositoryState(root, result) {
  const statePath = path.join(root, 'upstream-sync/nightly/repository-state.json');
  if (!fs.existsSync(statePath)) return;
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  if (!state || typeof state !== 'object' || !state.repositories || typeof state.repositories !== 'object') {
    throw new Error('Persistent nightly state must contain a repositories object.');
  }
  const successful = new Set(result.candidates.map((candidate) => `${candidate.repository}:${candidate.sourceCommit}`));
  const failures = new Map(result.failures.filter((failure) => failure.repository && failure.sourceCommit).map((failure) => [`${failure.repository}:${failure.sourceCommit}`, failure.message]));
  for (const change of result.sourceChanges) {
    const key = `${change.repository}:${change.sourceCommit}`;
    if (successful.has(key) || !state.repositories[change.repository]) continue;
    const previous = change.previousCommit ?? change.fromSha ?? null;
    const current = state.repositories[change.repository];
    const { lastCandidateId: _lastCandidateId, lastStableTag: _lastStableTag, ...preserved } = current;
    state.repositories[change.repository] = {
      ...preserved,
      lastScannedSha: previous,
      status: 'pending',
      lastError: failures.get(key) ?? 'Documentation candidate was not generated and will be retried.',
    };
  }
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

export function buildNightlyCandidate({ root = process.cwd(), result } = {}) {
  const files = [];
  for (const candidate of result.candidates) {
    for (const page of candidate.pages) {
      addFile(files, page.englishPath, page.englishContent);
      const translationPath = page.translationPath ?? pairedTranslationPath(page.englishPath);
      if (translationPath && typeof page.translationContent === 'string') addFile(files, translationPath, page.translationContent);
    }
  }
  const sourcesPath = path.join(root, 'content/sources.json');
  if (fs.existsSync(sourcesPath)) {
    const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
    const updated = structuredClone(sources);
    let changed = false;
    for (const candidate of result.candidates) {
      const evidencePaths = [...new Set(candidate.evidence.map((item) => item.path))].sort();
      for (const page of candidate.pages) {
        const translationPath = page.translationPath ?? pairedTranslationPath(page.englishPath);
        for (const pagePath of [page.englishPath, translationPath].filter(Boolean)) {
          const metadata = updated.pages?.[pagePath];
          if (!metadata) continue;
          const pageRepository = metadata.sourceRepository ?? sources.sourceRepository;
          const mappedPaths = [];
          if (!pageRepository || pageRepository === candidate.repository) mappedPaths.push(metadata.sourcePath, ...(metadata.additionalSourcePaths ?? []));
          for (const source of metadata.externalSources ?? []) {
            if (source.repository === candidate.repository) mappedPaths.push(source.path);
          }
          if (updated.licensePath) mappedPaths.push(updated.licensePath);
          const sourcePaths = evidencePaths.filter((sourcePath) => mappedPaths.includes(sourcePath));
          if (sourcePaths.length === 0) continue;
          metadata.candidateSourceCommit = candidate.sourceCommit;
          metadata.candidateChangedSources = sourcePaths;
          changed = true;
        }
      }
    }
    if (changed) addFile(files, 'content/sources.json', `${JSON.stringify(updated, null, 2)}\n`);
  }
  const report = reportText(result);
  fs.mkdirSync(path.join(root, 'upstream-sync/nightly'), { recursive: true });
  fs.writeFileSync(path.join(root, 'upstream-sync/nightly/report.md'), report);
  fs.writeFileSync(path.join(root, 'upstream-sync/nightly/generation-report.md'), report);
  reconcileRepositoryState(root, result);
  if (result.sourceChanges.length === 0) {
    const generatedPath = path.join(root, 'upstream-sync/nightly/generated.json');
    if (fs.existsSync(generatedPath)) fs.rmSync(generatedPath);
    return null;
  }
  for (const file of listNightlyFiles(root)) addFile(files, file, fs.readFileSync(path.join(root, file), 'utf8'));
  addFile(files, 'upstream-sync/nightly/report.md', report);
  const candidateId = crypto.createHash('sha256').update(result.sourceChanges.map((change) => change.candidateId ?? `${change.repository}:${change.sourceCommit}`).join('|')).digest('hex').slice(0, 16);
  const candidate = {
    candidateId,
    ...(typeof process.env.NIGHTLY_BASE_SHA === 'string' && /^[a-f0-9]{40}$/.test(process.env.NIGHTLY_BASE_SHA) ? { baseSha: process.env.NIGHTLY_BASE_SHA } : {}),
    title: 'docs(sync): review nightly upstream documentation updates',
    report,
    shouldOpen: result.sourceChanges.length > 0,
    summaries: result.candidates.map((item) => ({ repository: item.repository, sourceCommit: item.sourceCommit, decision: item.decision, summary: item.summary })),
    files,
  };
  fs.writeFileSync(path.join(root, 'upstream-sync/nightly/generated.json'), `${JSON.stringify(candidate, null, 2)}\n`);
  return candidate;
}

export function materializeNightlyCandidate(root, candidate) {
  if (!candidate) return [];
  const written = [];
  const rootPath = path.resolve(root);
  for (const file of candidate.files) {
    if (file.path.startsWith('upstream-sync/nightly/')) continue;
    const target = path.resolve(rootPath, file.path);
    if (!target.startsWith(`${rootPath}${path.sep}`)) throw new Error(`Generated file escapes checkout: ${file.path}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content);
    written.push(file.path);
  }
  return written;
}

export function writeGenerationResult(root, result) {
  const directory = path.join(root, 'upstream-sync/nightly');
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'generation.json'), `${JSON.stringify(result, null, 2)}\n`);
  return buildNightlyCandidate({ root, result });
}

const candidateSchema = {
  type: 'object', additionalProperties: false,
  required: ['candidateId', 'repository', 'sourceCommit', 'stableRelease', 'decision', 'summary', 'pages', 'evidence', 'verification', 'openQuestions'],
  properties: {
    candidateId: { type: 'string', pattern: '^[a-f0-9]{16}$' }, repository: { type: 'string' }, sourceCommit: { type: 'string', pattern: '^[a-f0-9]{40}$' }, stableRelease: { type: ['string', 'null'] }, decision: { type: 'string', enum: ['update-stable', 'update-preview', 'add-page', 'manual-investigation', 'no-doc-change'] }, summary: { type: 'string' },
    pages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['englishPath', 'translationPath', 'operation', 'reason', 'englishContent', 'translationContent'], properties: { englishPath: { type: 'string' }, translationPath: { type: ['string', 'null'] }, operation: { type: 'string', enum: ['update', 'add'] }, reason: { type: 'string' }, englishContent: { type: 'string' }, translationContent: { type: ['string', 'null'] } } } },
    evidence: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['commit', 'path', 'claim', 'sourceUrl'], properties: { commit: { type: 'string' }, path: { type: 'string' }, claim: { type: 'string' }, sourceUrl: { type: 'string' } } } },
    verification: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'command', 'expected', 'required'], properties: { kind: { type: 'string' }, command: { type: 'string' }, expected: { type: 'string' }, required: { type: 'boolean' } } } }, openQuestions: { type: 'array', items: { type: 'string' } },
  },
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  try {
    const result = await generate({ root: sourceRoot });
    const candidate = writeGenerationResult(sourceRoot, result);
    if (process.argv.includes('--materialize')) materializeNightlyCandidate(sourceRoot, candidate);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
