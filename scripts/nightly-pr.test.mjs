import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { candidatePaths, createNightlyPr, materializeFiles, mergeSourceMetadata, selectOpenPullRequest } from './nightly-pr.mjs';

test('source metadata merge preserves earlier candidate records', () => {
  const existing = JSON.stringify({ sourceRepository: 'xgo-dev/llgo', pages: {
    'content/docs/en/old.mdx': { sourcePath: 'old.md', candidateSourceCommit: 'a'.repeat(40), candidateChangedSources: ['old.md'] },
  } });
  const current = JSON.stringify({ sourceRepository: 'xgo-dev/llgo', pages: {
    'content/docs/en/new.mdx': { sourcePath: 'new.md', candidateSourceCommit: 'b'.repeat(40), candidateChangedSources: ['new.md'] },
  } });
  const merged = JSON.parse(mergeSourceMetadata(existing, current));
  assert.equal(merged.pages['content/docs/en/old.mdx'].candidateSourceCommit, 'a'.repeat(40));
  assert.equal(merged.pages['content/docs/en/new.mdx'].candidateSourceCommit, 'b'.repeat(40));
});

test('materializing a later candidate preserves earlier file hashes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-materialize-'));
  try {
    fs.mkdirSync(path.join(root, 'upstream-sync/nightly'), { recursive: true });
    fs.writeFileSync(path.join(root, 'upstream-sync/nightly/branch-state.json'), JSON.stringify({ candidateId: 'a'.repeat(16), files: { 'content/docs/en/old.mdx': 'old-hash' } }));
    materializeFiles(root, { candidateId: 'b'.repeat(16), files: [{ path: 'content/docs/en/new.mdx', content: 'new content' }] });
    const state = JSON.parse(fs.readFileSync(path.join(root, 'upstream-sync/nightly/branch-state.json'), 'utf8'));
    assert.equal(state.files['content/docs/en/old.mdx'], 'old-hash');
    assert.equal(typeof state.files['content/docs/en/new.mdx'], 'string');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('candidate paths allow documentation, metadata, sources, and nightly evidence only', () => {
  const candidate = {
    candidateId: '0123456789abcdef',
    files: [
      { path: 'content/docs/en/(xgo)/meta.json', content: '{}' },
      { path: 'content/sources.json', content: '{}' },
      { path: 'upstream-sync/nightly/report.md', content: 'report' },
    ],
  };
  assert.deepEqual(candidatePaths(candidate), candidate.files.map((file) => file.path));
  for (const path of ['.github/workflows/pwn.yml', 'scripts/pwn.mjs', 'content/docs/../pwn.mdx', 'content/sources.json']) {
    const files = path === 'content/sources.json' ? [
      { path, content: '{}' },
      { path, content: '{}' },
    ] : [{ path, content: '{}' }];
    assert.throws(() => candidatePaths({ candidateId: '0123456789abcdef', files }), /unsupported|Invalid/);
  }
});

test('open PR selection only accepts current repository nightly branches', () => {
  const pulls = [
    { number: 1, state: 'open', updated_at: '2026-12-01T01:00:00Z', head: { ref: 'automation/nightly-docs-2026-12-01', repo: { full_name: 'example/site' } } },
    { number: 2, state: 'open', updated_at: '2026-12-01T02:00:00Z', head: { ref: 'automation/nightly-docs-2026-12-02', repo: { full_name: 'other/site' } } },
    { number: 3, state: 'closed', updated_at: '2026-12-01T03:00:00Z', head: { ref: 'automation/nightly-docs-2026-12-03', repo: { full_name: 'example/site' } } },
  ];
  assert.equal(selectOpenPullRequest(pulls, 'example/site').number, 1);
});

test('missing token fails before reading candidate files or running commands', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-pr-test-'));
  try {
    let calls = 0;
    assert.throws(() => createNightlyPr({ root, env: { GITHUB_REPOSITORY: 'example/site' }, runner: () => { calls += 1; } }), /GITHUB_TOKEN/);
    assert.equal(calls, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
