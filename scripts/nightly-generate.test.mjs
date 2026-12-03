import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { probeModel } from './nightly-preflight.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildDocumentContext, isAllowedPage } from './document-context.mjs';
import { createLlmClient, validateCandidate } from './llm-client.mjs';
import { buildNightlyCandidate, generate, validateGeneratedFiles } from './nightly-generate.mjs';

const sha = 'a'.repeat(40);
const candidate = (overrides = {}) => ({ candidateId: 'a'.repeat(16), repository: 'xgo-dev/llgo', sourceCommit: sha, stableRelease: 'v1.0.10', decision: 'update-preview', summary: 'Update the page.', pages: [{ englishPath: 'content/docs/en/llgo/index.mdx', translationPath: 'content/docs/zh-CN/llgo/index.mdx', operation: 'update', reason: 'The source changed.', englishContent: '---\ntitle: LLGo\ndescription: Compiler\n---\n\nUpdated.', translationContent: '---\ntitle: LLGo\ndescription: 编译器\n---\n\n更新。' }], evidence: [{ commit: sha, path: 'README.md', claim: 'The README documents the behavior.', sourceUrl: 'https://github.com/xgo-dev/llgo/blob/' + sha + '/README.md' }], verification: [{ kind: 'report-only', command: 'inspect source', expected: 'review evidence', required: true }], openQuestions: [], ...overrides });

test('client uses Responses API and validates structured output', async () => {
  let request;
  const client = createLlmClient({ baseUrl: 'https://example.test/v1', apiKey: 'secret', model: 'model', fetcher: async (url, init) => { request = { url, init }; return { ok: true, status: 200, text: async () => JSON.stringify({ output_text: JSON.stringify(candidate()) }) }; } });
  assert.equal((await client.generate({ system: 'system', input: 'input', schema: { type: 'object' } })).repository, 'xgo-dev/llgo');
  assert.equal(request.url, 'https://example.test/v1/responses');
  assert.equal(JSON.parse(request.init.body).model, 'model');
  assert.equal(request.init.headers.authorization, 'Bearer secret');
});

test('missing key produces disabled client', () => assert.equal(createLlmClient({ apiKey: '' }).enabled, false));

test('local OpenAI-compatible endpoint can run without a key when explicitly enabled', () => {
  assert.equal(createLlmClient({ apiKey: '', baseUrl: 'http://127.0.0.1:11434/v1', model: 'local', allowLocalNoKey: true }).enabled, true);
  assert.equal(createLlmClient({ apiKey: '', baseUrl: 'https://example.test/v1', model: 'local', allowLocalNoKey: true }).enabled, false);
});

test('candidate validation rejects unsupported decisions and unsafe evidence paths', () => {
  assert.throws(() => validateCandidate(candidate({ decision: 'other' })), /decision/);
  assert.throws(() => validateCandidate(candidate({ evidence: [{ ...candidate().evidence[0], path: '../secret' }] })), /evidence/);
});

test('context only reads allowed pages', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-context-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'content/docs/en'), { recursive: true });
  fs.writeFileSync(path.join(root, 'content/docs/en/page.mdx'), 'page');
  assert.equal(buildDocumentContext({ root, change: { repository: 'xgo-dev/llgo', sourceCommit: sha, affectedPages: ['content/docs/en/page.mdx'] } }).affectedPages[0].content, 'page');
  assert.equal(isAllowedPage('content/docs/en/page.mdx'), true);
  assert.equal(isAllowedPage('content/docs/../secret.mdx'), false);
});

test('generation falls back to deterministic report when key is absent', async () => {
  const result = await generate({ changes: [{ repository: 'xgo-dev/llgo', sourceCommit: sha, affectedPages: [] }], client: { enabled: false } });
  assert.equal(result.mode, 'report-only');
  assert.equal(result.candidates.length, 0);
  assert.match(result.failures[0].message, /not configured/);
});

test('generated pages require frontmatter and source-range evidence', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-generate-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'content/docs/en/llgo'), { recursive: true });
  fs.writeFileSync(path.join(root, 'content/docs/en/llgo/index.mdx'), 'old');
  assert.doesNotThrow(() => validateGeneratedFiles({ root, candidate: candidate(), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }));
  assert.throws(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: 'bad' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }), /frontmatter/);
  assert.throws(() => validateGeneratedFiles({ root, candidate: candidate({ evidence: [{ ...candidate().evidence[0], commit: 'b'.repeat(40) }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }), /outside/);
  assert.doesNotThrow(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\n<Card href="/docs/llgo">LLGo</Card>' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }));
  assert.doesNotThrow(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\n<p><span>LLGo</span></p>' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }));
  const validateBody = (body) => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\n' + body }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } });
  assert.throws(() => validateBody('<div {...{}} />'), /mdxJsxExpressionAttribute/);
  assert.throws(() => validateBody('<!-- comment -->'), /not valid Markdown/);
  assert.doesNotThrow(() => validateBody('~~~mdx\n<!-- comment -->\n{literal}\n~~~'));
  assert.throws(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\nexport const injected = true' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }), /executable MDX/);
  assert.throws(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\n{process.env.SECRET}' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }), /executable MDX/);
  assert.throws(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\n<Unknown>unsafe</Unknown>' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }), /unsupported JSX/);
  fs.writeFileSync(path.join(root, 'content/docs/en/llgo/index.mdx'), '---\ntitle: LLGo\n---\n\n<!-- BEGIN USER-SPECIFIED -->\nKeep this.\n<!-- END USER-SPECIFIED -->');
  assert.throws(() => validateGeneratedFiles({ root, candidate: candidate({ pages: [{ ...candidate().pages[0], englishContent: '---\ntitle: LLGo\n---\n\n<!-- BEGIN USER-SPECIFIED -->\nChanged.\n<!-- END USER-SPECIFIED -->' }] }), sourceChange: { repository: 'xgo-dev/llgo', sourceCommit: sha } }), /USER-SPECIFIED/);
});

test('nightly candidate includes review metadata and skips empty runs', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-candidate-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'content/docs/en/llgo'), { recursive: true });
  fs.mkdirSync(path.join(root, 'content/docs/zh-CN/llgo'), { recursive: true });
  fs.writeFileSync(path.join(root, 'content/sources.json'), JSON.stringify({ pages: { 'content/docs/en/llgo/index.mdx': { sourcePath: 'README.md' }, 'content/docs/zh-CN/llgo/index.mdx': { sourcePath: 'README.md' } } }));
  const result = { mode: 'model', generatorVersion: '1.1.0', sourceChanges: [{ repository: 'xgo-dev/llgo', sourceCommit: sha, candidateId: 'b'.repeat(16) }], candidates: [candidate()], failures: [] };
  const generated = buildNightlyCandidate({ root, result });
  assert.equal(generated.files.some((file) => file.path === 'content/sources.json'), true);
  const omittedTranslation = buildNightlyCandidate({ root, result: { ...result, candidates: [candidate({ pages: [{ ...candidate().pages[0], translationPath: null }] })] } });
  assert.equal(omittedTranslation.files.some((file) => file.path === 'content/docs/zh-CN/llgo/index.mdx'), true);
  const generatedSources = JSON.parse(generated.files.find((file) => file.path === 'content/sources.json').content);
  assert.equal(generatedSources.pages['content/docs/en/llgo/index.mdx'].candidateSourceCommit, sha);
  assert.equal(buildNightlyCandidate({ root, result: { ...result, failures: [{ type: 'generation', message: 'failed' }] } }), null);
  for (const page of candidate().pages) {
    fs.writeFileSync(path.join(root, page.englishPath), page.englishContent);
    fs.writeFileSync(path.join(root, page.translationPath), page.translationContent);
  }
  assert.equal(buildNightlyCandidate({ root, result }), null);
  const empty = buildNightlyCandidate({ root, result: { ...result, sourceChanges: [], candidates: [] } });
  assert.equal(empty, null);
  assert.equal(fs.existsSync(path.join(root, 'upstream-sync/nightly/generated.json')), false);
});

test('preflight uses the production response format and diagnoses HTTP and network failures', async () => {
  const config = { apiKey: 'fixture-secret', model: 'probe', baseUrl: 'https://example.test/v1' };
  await probeModel(createLlmClient({ ...config, fetcher: async (url, init) => {
    assert.equal(url, config.baseUrl + '/responses');
    const body = JSON.parse(init.body);
    assert.ok(body.text.format.schema.properties.pages);
    return Response.json({ output_text: body.input[1].content[0].text });
  } }));
  for (const [fetcher, pattern] of [
    [async () => new Response('fixture-secret', { status: 401 }), /HTTP 401.*LLM_API_KEY/],
    [async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }); }, /ENOTFOUND.*DNS/],
  ]) {
    await assert.rejects(probeModel(createLlmClient({ ...config, fetcher })), error => {
      assert.match(error.message, pattern);
      assert.doesNotMatch(error.message, /fixture-secret/);
      return true;
    });
  }
  assert.throws(() => createLlmClient({ ...config, baseUrl: 'invalid' }), /LLM_BASE_URL/);
  assert.throws(() => createLlmClient({ ...config, model: '' }), /LLM_MODEL/);
});

test('generation CLI exits unsuccessfully with diagnostics and no publishable manifest', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-cli-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'upstream-sync/nightly');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'changes.json'), JSON.stringify([{ repository: 'example/project', sourceCommit: sha }]));
  const cli = fileURLToPath(new URL('./nightly-generate.mjs', import.meta.url));
  const run = spawnSync(process.execPath, [cli, '--materialize'], { cwd: root, encoding: 'utf8', env: { LLM_API_KEY: '' } });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /LLM_API_KEY/);
  assert.match(fs.readFileSync(path.join(dir, 'generation-report.md'), 'utf8'), /Failures: 1/);
  assert.equal(fs.existsSync(path.join(dir, 'generated.json')), false);
});
