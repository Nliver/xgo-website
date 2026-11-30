import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { candidatePaths, createNightlyPr, selectOpenPullRequest } from './nightly-pr.mjs';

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
