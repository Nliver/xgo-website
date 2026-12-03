import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { candidatePaths, createNightlyPr, materializeFiles, mergeSourceMetadata, protectManualEdits, selectOpenPullRequest } from './nightly-pr.mjs';

const workflow = parse(fs.readFileSync(new URL('../.github/workflows/nightly-docs.yml', import.meta.url), 'utf8'));

test('model preflight gates discovery, generation and publication', () => {
  assert.equal(workflow.jobs.preflight.environment, 'nightly-docs');
  assert.equal(workflow.jobs.discover.needs, 'preflight');
  assert.equal(workflow.jobs.generate.needs, 'discover');
  assert.equal(workflow.jobs.publish.needs, 'generate');
  assert.deepEqual(workflow.jobs.preflight.steps.at(-1).env, workflow.jobs.generate.steps.find(step => step.run?.includes('nightly-generate.mjs')).env);
  assert.equal(workflow.jobs.generate.environment, 'nightly-docs');
  assert.equal(workflow.jobs.discover.environment, undefined);
  assert.equal(workflow.jobs.publish.environment, undefined);
});

test('the workflow initializes a state-only branch and advances it on the next run', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-state-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'site');
  fs.mkdirSync(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git('init', '--bare', '--quiet', path.join(root, 'remote.git'));
  git('remote', 'add', 'origin', path.join(root, 'remote.git'));
  fs.writeFileSync(path.join(cwd, 'README.md'), 'site');
  git('add', 'README.md');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'site');

  const stateFile = 'upstream-sync/nightly/repository-state.json';
  const stateRef = workflow.env.STATE_REF;
  const ref = 'refs/remotes/origin/' + stateRef;
  const persist = workflow.jobs.publish.steps.find((step) => step.name === 'Persist repository heads after candidate publication');
  const env = { ...process.env, RUNNER_TEMP: root, STATE_REF: stateRef, GITHUB_SHA: git('rev-parse', 'HEAD') };
  fs.mkdirSync(path.dirname(path.join(cwd, stateFile)), { recursive: true });
  for (const revision of [1, 2]) {
    const state = JSON.stringify({ revision });
    fs.writeFileSync(path.join(cwd, stateFile), state);
    execFileSync('bash', ['-c', persist.run], { cwd, env, stdio: 'pipe' });
    assert.equal(git('show', ref + ':' + stateFile), state);
    assert.equal(git('ls-tree', '-r', '--name-only', ref), stateFile);
    assert.equal(git('rev-list', '--count', ref), String(revision));
  }
});

test('protects first-time candidate paths edited, added or deleted on the draft', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-edits-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  for (const file of ['edited', 'deleted', 'untouched']) fs.writeFileSync(path.join(cwd, file), 'base');
  git('add', '.');
  git('commit', '-qm', 'base');
  git('branch', 'nightly-draft');
  fs.writeFileSync(path.join(cwd, 'untouched'), 'updated only on the base branch');
  git('commit', '-qam', 'advance base');
  const base = git('rev-parse', 'HEAD');
  git('switch', '-q', 'nightly-draft');
  for (const file of ['added', 'edited']) fs.writeFileSync(path.join(cwd, file), 'reviewer');
  fs.unlinkSync(path.join(cwd, 'deleted'));
  git('add', '-A');
  git('commit', '-qm', 'review');
  const check = (file) => protectManualEdits(spawnSync, cwd, { files: [{ path: file }] }, base);
  for (const file of ['added', 'edited', 'deleted']) assert.throws(() => check(file), /manual edit/);
  for (const file of ['untouched', 'new']) assert.doesNotThrow(() => check(file));
});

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

test('retry opens a draft for the already pushed tree without pushing twice', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-retry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'site');
  fs.mkdirSync(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-qb', 'main');
  git('init', '--bare', '-q', path.join(root, 'remote.git'));
  git('remote', 'add', 'origin', path.join(root, 'remote.git'));
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-qm', 'base');
  git('push', '-q', 'origin', 'main');
  const dir = path.join(cwd, 'upstream-sync/nightly');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'generated.json'), JSON.stringify({ candidateId: 'a'.repeat(16), baseSha: git('rev-parse', 'HEAD'), files: [{ path: 'content/docs/example.mdx', content: 'text' }], report: 'review' }));
  let pushes = 0;
  let creates = 0;
  const runner = (command, args, options) => {
    if (command === 'git') {
      if (args[0] === 'push') pushes++;
      return spawnSync(command, args, options);
    }
    if (args[0] === 'api') return { status: 0, stdout: '[]' };
    assert.deepEqual(args.slice(0, 2), ['pr', 'create']);
    return { status: ++creates === 1 ? 1 : 0, stdout: 'draft', stderr: 'temporary failure' };
  };
  const publish = () => createNightlyPr({ root: cwd, runner, now: new Date('2026-12-01T00:00:00Z'), env: { ...process.env, GITHUB_REPOSITORY: 'example/site', GITHUB_TOKEN: 'fixture' } });
  assert.throws(publish, /temporary failure/);
  assert.equal(publish().branch, 'automation/nightly-docs-2026-12-01');
  assert.equal(pushes, 1);
});
