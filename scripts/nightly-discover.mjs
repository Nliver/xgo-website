import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const shaPattern = /^[a-f0-9]{40}$/;
const repositoryPattern = /^[\w.-]+\/[\w.-]+$/;
const pathPattern = /^[\w./()@+~-]+$/;
const defaultApiUrl = 'https://api.github.com';
const defaultUserAgent = 'xgo-website-nightly-upstream-discovery';

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashFile(filePath) {
  const digest = crypto.createHash('sha256');
  const descriptor = fs.openSync(filePath, 'r');
  const buffer = Buffer.allocUnsafe(64 * 1024);
  try {
    let bytesRead = 0;
    do {
      bytesRead = fs.readSync(descriptor, buffer, 0, buffer.length, null);
      if (bytesRead > 0) digest.update(buffer.subarray(0, bytesRead));
    } while (bytesRead > 0);
    return digest.digest('hex');
  } finally {
    fs.closeSync(descriptor);
  }
}

function validPath(value) {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('/') &&
    value.split('/').every((part) => part && part !== '.' && part !== '..') && pathPattern.test(value);
}

function routeToPage(root, route) {
  if (!root || typeof route !== 'string') return [route];
  const locale = route.startsWith('/zh-CN/docs') ? 'zh-CN' : route.startsWith('/docs') ? 'en' : null;
  if (!locale) return [];
  const prefix = locale === 'zh-CN' ? '/zh-CN/docs' : '/docs';
  const relative = route.slice(prefix.length).replace(/^\//, '').replace(/\/$/, '').split('#')[0];
  const candidates = relative
    ? [`content/docs/${locale}/${relative}.mdx`, `content/docs/${locale}/${relative}/index.mdx`]
    : locale === 'en' ? ['content/docs/en/(xgo)/index.mdx', 'content/docs/en/index.mdx'] : ['content/docs/zh-CN/(xgo)/index.mdx', 'content/docs/zh-CN/index.mdx'];
  return candidates.filter((candidate) => fs.existsSync(path.join(root, candidate)));
}

function assertConfig(config) {
  if (!config || !Array.isArray(config.organizations) || config.organizations.length === 0 ||
      !config.organizations.every((organization) => /^[\w.-]+$/.test(organization))) {
    throw new Error('organizations must contain valid GitHub organization names.');
  }
  for (const field of ['activityWindowHours', 'maxRepositoriesPerOrganization', 'maxCommitsPerRepository', 'maxDiffBytesPerRepository']) {
    if (!Number.isInteger(config[field]) || config[field] <= 0) throw new Error(`${field} must be a positive integer.`);
  }
  if (config.stateRef !== undefined && !/^[\w./-]+$/.test(config.stateRef)) throw new Error('stateRef must be a safe ref name.');
}

function assertRepository(repository) {
  if (!repositoryPattern.test(repository)) throw new Error(`Invalid repository name: ${repository}`);
}

function commitDate(commit) {
  return commit?.commit?.author?.date ?? commit?.commit?.committer?.date;
}

function sortByRepository(items) {
  return [...items].sort((left, right) => left.repository.localeCompare(right.repository));
}

export function buildSourceIndex({ sources, coverage = {}, root } = {}) {
  if (!sources || typeof sources !== 'object' || !sources.pages || typeof sources.pages !== 'object') {
    throw new Error('content/sources.json must contain a pages object.');
  }
  const index = new Map();
  const add = (repository, sourcePath, page) => {
    if (!repositoryPattern.test(repository) || !validPath(sourcePath)) return;
    const key = `${repository}:${sourcePath}`;
    if (!index.has(key)) index.set(key, new Set());
    index.get(key).add(page);
  };
  for (const [page, metadata] of Object.entries(sources.pages)) {
    if (!validPath(page) || !metadata || typeof metadata !== 'object') continue;
    const repository = metadata.sourceRepository ?? sources.sourceRepository;
    if (repository && typeof metadata.sourcePath === 'string') add(repository, metadata.sourcePath, page);
    for (const source of metadata.externalSources ?? []) add(source.repository, source.path, page);
    for (const sourcePath of metadata.additionalSourcePaths ?? []) {
      if (repository) add(repository, sourcePath, page);
    }
  }
  for (const [repository, metadata] of Object.entries(coverage.projects ?? {})) {
    for (const file of metadata.files ?? []) {
      if (file?.path && file.siteUrls) {
        for (const siteUrl of file.siteUrls) {
          for (const page of routeToPage(root, siteUrl)) add(repository, file.path, page);
        }
      }
    }
  }
  return index;
}

export function mapChangesToPages({ repository, changes, sourceIndex } = {}) {
  assertRepository(repository);
  const affectedPages = new Set();
  const unmappedChanges = [];
  for (const change of changes) {
    const paths = [change.path, ...(change.previousPath ? [change.previousPath] : [])];
    const pages = new Set(paths.flatMap((sourcePath) => [...(sourceIndex.get(`${repository}:${sourcePath}`) ?? [])]));
    if (pages.size === 0) unmappedChanges.push(change.path);
    for (const page of pages) affectedPages.add(page);
    change.affectedPages = [...pages].sort();
  }
  return { affectedPages: [...affectedPages].sort(), unmappedChanges: unmappedChanges.sort() };
}

export function parseGitLog(output) {
  return output.split('\x01').filter((record) => record.trim()).map((record) => {
    const [sha, parents, date, subject, body = ''] = record.trimEnd().split('\x00');
    return { sha, parents: parents ? parents.split(' ') : [], date, subject, body: body.trim() };
  }).reverse();
}

function runGit(args, cwd, env = process.env, { maxBuffer = 20 * 1024 * 1024 } = {}) {
  const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer });
  if (result.error || result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.error?.message ?? result.stderr.trim()}`);
  return result.stdout;
}

function runGitToFile(args, cwd, outputPath, env = process.env) {
  const descriptor = fs.openSync(outputPath, 'w');
  let result;
  try {
    result = spawnSync('git', args, { cwd, env, stdio: ['ignore', descriptor, 'pipe'] });
  } finally {
    fs.closeSync(descriptor);
  }
  const stderr = result?.stderr ? result.stderr.toString().trim() : '';
  if (result?.error || result?.status !== 0) {
    throw new Error(`git ${args[0]} failed: ${result?.error?.message ?? stderr}`);
  }
}

function gitEnvironment(token) {
  if (!token) return process.env;
  const auth = Buffer.from(`x-access-token:${token}`).toString('base64');
  return {
    ...process.env,
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${auth}`,
  };
}

export function collectGitRange({ repository, branch, fromSha, toSha, token, diffLimit, tempRoot = os.tmpdir(), remoteUrl = `https://github.com/${repository}.git` } = {}) {
  assertRepository(repository);
  if (!/^[\w./-]+$/.test(branch) || !shaPattern.test(toSha)) throw new Error('Invalid branch or target SHA.');
  if (fromSha !== null && fromSha !== undefined && !shaPattern.test(fromSha)) throw new Error('Invalid baseline SHA.');
  if (typeof remoteUrl !== 'string' || remoteUrl.length === 0) throw new Error('Invalid upstream remote URL.');
  const directory = fs.mkdtempSync(path.join(tempRoot, 'xgo-nightly-git-'));
  const env = gitEnvironment(token);
  try {
    runGit(['init', '--quiet', directory], process.cwd(), env);
    runGit(['remote', 'add', 'upstream', remoteUrl], directory, env);
    const fetchOptions = remoteUrl.startsWith('http://') || remoteUrl.startsWith('https://') ? ['--filter=blob:none'] : [];
    runGit(['fetch', '--no-tags', ...fetchOptions, '--quiet', 'upstream', `+refs/heads/${branch}:refs/remotes/upstream/${branch}`], directory, env);
    if (fromSha && fromSha !== toSha) {
      try {
        runGit(['cat-file', '-e', `${fromSha}^{commit}`], directory, env);
      } catch {
        runGit(['fetch', '--no-tags', '--filter=blob:none', '--quiet', 'upstream', fromSha], directory, env);
      }
      try {
        runGit(['merge-base', '--is-ancestor', fromSha, toSha], directory, env);
      } catch {
        throw new Error(`Baseline ${fromSha} is not an ancestor of ${toSha}. Upstream history needs manual review.`);
      }
    }
    const commits = fromSha && fromSha !== toSha
      ? parseGitLog(runGit(['log', '--format=%x01%H%x00%P%x00%aI%x00%s%x00%b', `${fromSha}..${toSha}`, '--'], directory, env))
      : [];
    const names = fromSha && fromSha !== toSha
      ? runGit(['diff', '--name-status', '-M', fromSha, toSha, '--'], directory, env).split('\n').filter(Boolean).map((line) => {
        const fields = line.split('\t');
        const status = fields.shift();
        if (/^[RC]/.test(status)) return { status: status[0], similarity: Number(status.slice(1)) || null, previousPath: fields[0], path: fields[1] };
        return { status, path: fields[0] };
      })
      : [];
    const patchPath = path.join(directory, 'diff.patch');
    if (fromSha && fromSha !== toSha) runGitToFile(['diff', '--binary', '--no-ext-diff', fromSha, toSha, '--'], directory, patchPath, env);
    else fs.writeFileSync(patchPath, '');
    const patchBytes = fs.statSync(patchPath).size;
    const patchHash = hashFile(patchPath);
    return {
      commits,
      changes: names,
      patch: patchBytes <= diffLimit ? fs.readFileSync(patchPath, 'utf8') : null,
      patchBytes,
      patchHash,
      truncated: patchBytes > diffLimit,
    };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function createGithubClient({ token, fetcher = fetch, apiUrl = defaultApiUrl } = {}) {
  const headers = {
    accept: 'application/vnd.github+json',
    'user-agent': defaultUserAgent,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  async function request(url) {
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`GitHub request failed (${response.status}) for ${url}.`);
    return response.json();
  }
  async function allPages(url) {
    const results = [];
    for (let page = 1; ; page += 1) {
      const separator = url.includes('?') ? '&' : '?';
      const batch = await request(`${url}${separator}per_page=100&page=${page}`);
      if (!Array.isArray(batch)) throw new Error(`GitHub returned a non-array page for ${url}.`);
      results.push(...batch);
      if (batch.length < 100) return results;
    }
  }
  return {
    listOrganizationRepositories: (organization) => allPages(`${apiUrl}/orgs/${encodeURIComponent(organization)}/repos?type=all`),
    listCommits: async (repository, branch, since, limit) => {
      const results = [];
      const pageSize = Math.min(limit, 100);
      for (let page = 1; results.length < limit; page += 1) {
        const batch = await request(`${apiUrl}/repos/${repository}/commits?sha=${encodeURIComponent(branch)}&since=${encodeURIComponent(since)}&per_page=${pageSize}&page=${page}`);
        if (!Array.isArray(batch)) throw new Error(`GitHub returned a non-array commit page for ${repository}.`);
        results.push(...batch);
        if (batch.length < pageSize) break;
      }
      return results.slice(0, limit);
    },
    getCommit: (repository, ref) => request(`${apiUrl}/repos/${repository}/commits/${encodeURIComponent(ref)}`),
    getLatestRelease: async (repository) => {
      try {
        const release = await request(`${apiUrl}/repos/${repository}/releases/latest`);
        if (release?.tag_name) {
          try {
            const target = await request(`${apiUrl}/repos/${repository}/commits/${encodeURIComponent(release.tag_name)}`);
            release.target_commitish = shaPattern.test(target?.sha) ? target.sha : null;
          } catch {
            release.target_commitish = null;
          }
        }
        return release;
      } catch (error) {
        if (/\(404\)/.test(error.message)) return null;
        throw error;
      }
    },
  };
}

export async function discoverRepositories({ config, github, state = {}, now = new Date() } = {}) {
  assertConfig(config);
  const since = new Date(now.getTime() - config.activityWindowHours * 60 * 60 * 1000).toISOString();
  const discovered = [];
  for (const organization of config.organizations) {
    const repositories = await github.listOrganizationRepositories(organization);
    if (repositories.length > config.maxRepositoriesPerOrganization) throw new Error(`${organization} has more repositories than configured limit.`);
    for (const repository of repositories) {
      if (repository.archived || repository.disabled || repository.fork || repository.visibility === 'private') continue;
      const fullName = repository.full_name ?? `${organization}/${repository.name}`;
      assertRepository(fullName);
      const branch = repository.default_branch;
      if (!branch || !/^[\w./-]+$/.test(branch)) continue;
      const recentCommits = await github.listCommits(fullName, branch, since, config.maxCommitsPerRepository);
      const previous = state.repositories?.[fullName];
      const latest = recentCommits[0]?.sha ?? (typeof github.getCommit === 'function' ? (await github.getCommit(fullName, branch))?.sha : null) ?? previous?.lastScannedSha;
      const head = latest ?? null;
      const active = recentCommits.length > 0 || Boolean(head && head !== previous?.lastScannedSha);
      discovered.push({ repository: fullName, organization, defaultBranch: branch, active, since, headSha: head ?? null, lastScannedSha: previous?.lastScannedSha ?? null, recentCommits: recentCommits.map((commit) => ({ sha: commit.sha, date: commitDate(commit), subject: commit.commit?.message?.split('\n')[0] ?? '', url: commit.html_url ?? null })) });
    }
  }
  return discovered.sort((left, right) => left.repository.localeCompare(right.repository));
}

export async function discoverNightly({ root = process.cwd(), config: suppliedConfig, fetcher = fetch, now = new Date(), write = false, bootstrap = false, token = process.env.GH_TOKEN } = {}) {
  const config = suppliedConfig ?? JSON.parse(fs.readFileSync(path.join(root, 'config/upstream-organizations.json'), 'utf8'));
  assertConfig(config);
  const sources = JSON.parse(fs.readFileSync(path.join(root, 'content/sources.json'), 'utf8'));
  const coveragePath = path.join(root, 'content/upstream-coverage.json');
  const coverage = fs.existsSync(coveragePath) ? JSON.parse(fs.readFileSync(coveragePath, 'utf8')) : {};
  const statePath = path.join(root, 'upstream-sync/nightly/repository-state.json');
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { repositories: {} };
  if (bootstrap && Object.keys(state.repositories ?? {}).length) throw new Error('Bootstrap requires empty repository state. Run normal discovery to preserve existing checkpoints.');
  const github = createGithubClient({ token, fetcher });
  const repositories = await discoverRepositories({ config, github, state, now });
  const sourceIndex = buildSourceIndex({ sources, coverage, root });
  const changes = [];
  const nextState = structuredClone(state);
  const failures = [];
  for (const discovered of repositories) {
    const previous = discovered.lastScannedSha;
    if (!discovered.headSha) continue;
    if (bootstrap) {
      nextState.repositories[discovered.repository] = { defaultBranch: discovered.defaultBranch, lastScannedSha: discovered.headSha, lastScannedAt: now.toISOString(), status: 'baseline' };
      continue;
    }
    if (previous && previous === discovered.headSha) continue;
    if (!previous) {
      nextState.repositories[discovered.repository] = { defaultBranch: discovered.defaultBranch, lastScannedSha: discovered.headSha, lastScannedAt: now.toISOString(), status: 'baseline' };
      continue;
    }
    if (!discovered.active) continue;
    try {
      const range = collectGitRange({ repository: discovered.repository, branch: discovered.defaultBranch, fromSha: previous ?? null, toSha: discovered.headSha, token, diffLimit: config.maxDiffBytesPerRepository });
      const mapped = mapChangesToPages({ repository: discovered.repository, changes: range.changes, sourceIndex });
      const release = await github.getLatestRelease(discovered.repository);
      const sourceCommit = discovered.headSha;
      const previousCommit = previous ?? null;
      const item = { repository: discovered.repository, organization: discovered.organization, defaultBranch: discovered.defaultBranch, fromSha: previousCommit, toSha: sourceCommit, sourceCommit, previousCommit, stableRelease: release ? { tag: release.tag_name, sha: release.target_commitish, publishedAt: release.published_at ?? null, url: release.html_url ?? null } : null, releaseNotes: typeof release?.body === 'string' ? release.body.slice(0, 120_000) : '', commits: range.commits, changes: range.changes, files: range.changes, affectedPages: mapped.affectedPages, unmappedChanges: mapped.unmappedChanges, patch: range.patch, patchBytes: range.patchBytes, patchHash: range.patchHash, truncated: range.truncated, patchPath: `upstream-sync/nightly/evidence/${discovered.repository}/${sourceCommit}/diff.patch` };
      item.candidateId = hash(JSON.stringify({ repository: item.repository, fromSha: item.fromSha, toSha: item.toSha, changes: item.changes, patchHash: item.patchHash })).slice(0, 16);
      changes.push(item);
      nextState.repositories[discovered.repository] = { defaultBranch: discovered.defaultBranch, lastScannedSha: discovered.headSha, lastScannedAt: now.toISOString(), lastStableTag: release?.tag_name ?? null, lastCandidateId: item.candidateId, status: 'ok' };
    } catch (error) {
      failures.push({ repository: discovered.repository, error: error.message });
      nextState.repositories[discovered.repository] = { ...(state.repositories?.[discovered.repository] ?? {}), defaultBranch: discovered.defaultBranch, status: 'failed', lastError: error.message };
    }
  }
  const run = { schemaVersion: 1, generatorVersion: 1, generatedAt: now.toISOString(), organizations: config.organizations, repositories: repositories.map(({ recentCommits, ...item }) => ({ ...item, recentCommitCount: recentCommits.length })), failures, status: failures.length ? 'partial-failure' : 'ok' };
  const result = { run, changes: sortByRepository(changes), state: nextState };
  if (write) writeArtifacts(root, result);
  return result;
}

function writeArtifacts(root, result) {
  const directory = path.join(root, 'upstream-sync/nightly');
  fs.rmSync(path.join(directory, 'evidence'), { recursive: true, force: true });
  fs.mkdirSync(path.join(directory, 'evidence'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'run.json'), `${JSON.stringify(result.run, null, 2)}\n`);
  fs.writeFileSync(path.join(directory, 'changes.json'), `${JSON.stringify({ schemaVersion: 1, generatedAt: result.run.generatedAt, changes: result.changes.map(({ patch, ...item }) => item) }, null, 2)}\n`);
  fs.writeFileSync(path.join(directory, 'repository-state.json'), `${JSON.stringify(result.state, null, 2)}\n`);
  for (const item of result.changes) {
    const evidence = path.join(directory, 'evidence', item.repository, item.toSha);
    fs.mkdirSync(evidence, { recursive: true });
    fs.writeFileSync(path.join(evidence, 'commits.json'), `${JSON.stringify(item.commits, null, 2)}\n`);
    if (item.patch !== null) fs.writeFileSync(path.join(evidence, 'diff.patch'), item.patch);
    fs.writeFileSync(path.join(evidence, 'summary.json'), `${JSON.stringify({ ...item, patch: undefined }, null, 2)}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await discoverNightly({ write: process.argv.includes('--write'), bootstrap: process.argv.includes('--bootstrap') });
    console.log(JSON.stringify({ status: result.run.status, repositories: result.run.repositories.length, changes: result.changes.length, failures: result.run.failures.length }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
