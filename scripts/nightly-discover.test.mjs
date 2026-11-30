import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildSourceIndex, discoverNightly, discoverRepositories, mapChangesToPages } from './nightly-discover.mjs';

const config = { organizations: ['goplus', 'xgo-dev', 'llarhub'], activityWindowHours: 24, maxRepositoriesPerOrganization: 20, maxCommitsPerRepository: 20, maxDiffBytesPerRepository: 1000 };

test('source index maps primary, external, additional, and coverage paths', () => {
  const index = buildSourceIndex({
    sources: { sourceRepository: 'goplus/xgo', pages: { 'content/docs/en/x.mdx': { sourcePath: 'README.md', additionalSourcePaths: ['cmd/main.go'], externalSources: [{ repository: 'xgo-dev/llgo', path: 'doc/llgo.md' }] } } },
    coverage: { projects: { 'llarhub/py': { files: [{ path: 'README.md', siteUrls: ['/docs/py'] }] } } },
  });
  assert.deepEqual([...index.get('goplus/xgo:README.md')], ['content/docs/en/x.mdx']);
  assert.deepEqual([...index.get('xgo-dev/llgo:doc/llgo.md')], ['content/docs/en/x.mdx']);
  assert.deepEqual([...index.get('llarhub/py:README.md')], ['/docs/py']);
});

test('change mapping handles renames and reports paths without pages', () => {
  const index = new Map([['goplus/xgo:old.md', new Set(['content/docs/old.mdx'])], ['goplus/xgo:new.md', new Set(['content/docs/new.mdx'])]]);
  const changes = [{ status: 'R100', previousPath: 'old.md', path: 'new.md' }, { status: 'M', path: 'internal/compiler.go' }];
  const result = mapChangesToPages({ repository: 'goplus/xgo', changes, sourceIndex: index });
  assert.deepEqual(result.affectedPages, ['content/docs/new.mdx', 'content/docs/old.mdx']);
  assert.deepEqual(result.unmappedChanges, ['internal/compiler.go']);
});

test('repository discovery reads all organizations, filters archived forks and marks active commits', async () => {
  const repositories = {
    goplus: [{ full_name: 'goplus/xgo', default_branch: 'main' }, { full_name: 'goplus/old', default_branch: 'main', archived: true }, { full_name: 'goplus/fork', default_branch: 'main', fork: true }],
    'xgo-dev': [{ full_name: 'xgo-dev/llgo', default_branch: 'main' }],
    llarhub: [{ full_name: 'llarhub/py', default_branch: 'main' }],
  };
  const github = {
    listOrganizationRepositories: async (organization) => repositories[organization],
    listCommits: async (repository) => repository.endsWith('/xgo') ? [{ sha: 'a'.repeat(40), commit: { author: { date: '2026-12-01T00:00:00Z' }, message: 'docs' }, html_url: 'url' }] : [],
  };
  const result = await discoverRepositories({ config, github, state: { repositories: { 'xgo-dev/llgo': { lastScannedSha: 'b'.repeat(40) } } }, now: new Date('2026-12-01T01:00:00Z') });
  assert.deepEqual(result.map((item) => item.repository), ['goplus/xgo', 'llarhub/py', 'xgo-dev/llgo']);
  assert.equal(result[0].active, true);
  assert.equal(result[2].active, false);
});

test('nightly discovery records an inactive repository head before its first change', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xgo-nightly-baseline-'));
  try {
    fs.mkdirSync(path.join(root, 'content'), { recursive: true });
    fs.writeFileSync(path.join(root, 'content/sources.json'), JSON.stringify({ pages: {} }));
    const configWithOneOrg = { ...config, organizations: ['goplus'] };
    const result = await discoverNightly({
      root,
      config: configWithOneOrg,
      now: new Date('2026-12-01T01:00:00Z'),
      fetcher: async (url) => {
        if (url.includes('/orgs/')) return { ok: true, json: async () => [{ full_name: 'goplus/xgo', default_branch: 'main' }] };
        if (url.includes('/commits?')) return { ok: true, json: async () => [] };
        return { ok: true, json: async () => ({ sha: 'c'.repeat(40) }) };
      },
    });
    assert.equal(result.changes.length, 0);
    assert.equal(result.state.repositories['goplus/xgo'].status, 'baseline');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('configuration artifacts remain ordinary files and can be read from a fixture root', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xgo-nightly-test-'));
  try {
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    fs.writeFileSync(path.join(root, 'config/upstream-organizations.json'), JSON.stringify(config));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'config/upstream-organizations.json'), 'utf8')).organizations, config.organizations);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
