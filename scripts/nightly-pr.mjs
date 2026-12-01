import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const shaPattern = /^[a-f0-9]{40}$/;
const repositoryPattern = /^[\w.-]+\/[\w.-]+$/;
const branchPattern = /^automation\/nightly-docs-[0-9]{4}-[0-9]{2}-[0-9]{2}(?:-[a-f0-9]{8})?$/;

function safeRelative(file) {
  return typeof file === 'string' && !file.startsWith('/') && file.split('/').every((part) => part && part !== '.' && part !== '..') && /^[\w./() -]+$/.test(file);
}

export function candidatePaths(candidate) {
  if (!candidate || typeof candidate.candidateId !== 'string' || !/^[a-f0-9]{16,64}$/.test(candidate.candidateId)) {
    throw new Error('Nightly candidate must contain a hexadecimal candidateId.');
  }
  if (!Array.isArray(candidate.files) || candidate.files.length === 0) throw new Error('Nightly candidate must contain files.');
  const seen = new Set();
  for (const file of candidate.files) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string' || seen.has(file.path) || !safeRelative(file.path)) {
      throw new Error(`Invalid nightly candidate path: ${file?.path ?? '<missing>'}`);
    }
    const allowed = file.path.startsWith('content/docs/') && /\.mdx?$/.test(file.path) ||
      file.path.startsWith('content/docs/') && file.path.endsWith('/meta.json') ||
      ['content/sources.json', 'content/glossary.json'].includes(file.path) ||
      file.path.startsWith('upstream-sync/nightly/');
    if (!allowed) throw new Error(`Nightly candidate contains an unsupported path: ${file.path}`);
    seen.add(file.path);
  }
  return [...seen];
}

function readCandidate(root) {
  const file = path.join(root, 'upstream-sync/nightly/generated.json');
  if (!fs.existsSync(file)) return null;
  const candidate = JSON.parse(fs.readFileSync(file, 'utf8'));
  candidatePaths(candidate);
  return candidate;
}

function runCommand(runner, command, args, options = {}) {
  const result = runner(command, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, ...options });
  if (result.status !== 0) throw new Error(`${command} ${args[0] ?? ''} failed. ${result.stderr ?? ''}`.trim());
  return (result.stdout ?? '').trim();
}

function parseJson(output, description) {
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`Invalid JSON from ${description}.`);
  }
}

export function selectOpenPullRequest(pulls, repository, prefix = 'automation/nightly-docs-') {
  return pulls
    .filter((pull) => pull.state === 'open' && pull.head?.repo?.full_name?.toLowerCase() === repository.toLowerCase() && pull.head.ref?.startsWith(prefix) && branchPattern.test(pull.head.ref))
    .sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)))
    .at(-1);
}

function validateRepository(repository) {
  if (!repositoryPattern.test(repository)) throw new Error('GITHUB_REPOSITORY must use owner/repository format.');
}

function ensureInside(root, file) {
  const target = path.resolve(root, file);
  const base = `${path.resolve(root)}${path.sep}`;
  if (!target.startsWith(base)) throw new Error(`Candidate path escapes checkout: ${file}`);
  return target;
}

export function mergeSourceMetadata(existingContent, candidateContent) {
  let existing;
  let candidate;
  try {
    existing = JSON.parse(existingContent);
    candidate = JSON.parse(candidateContent);
  } catch {
    throw new Error('Nightly sources metadata must contain valid JSON.');
  }
  if (!existing || typeof existing !== 'object' || !existing.pages || typeof existing.pages !== 'object' ||
      !candidate || typeof candidate !== 'object' || !candidate.pages || typeof candidate.pages !== 'object') {
    throw new Error('Nightly sources metadata must contain a pages object.');
  }
  const pages = { ...existing.pages, ...candidate.pages };
  for (const [pagePath, existingMetadata] of Object.entries(existing.pages)) {
    const candidateMetadata = candidate.pages[pagePath];
    if (!candidateMetadata || typeof candidateMetadata !== 'object' || !existingMetadata || typeof existingMetadata !== 'object') continue;
    pages[pagePath] = { ...existingMetadata, ...candidateMetadata };
    for (const field of ['candidateSourceCommit', 'candidateChangedSources']) {
      if (candidateMetadata[field] === undefined && existingMetadata[field] !== undefined) {
        pages[pagePath][field] = existingMetadata[field];
      }
    }
  }
  return `${JSON.stringify({ ...existing, ...candidate, pages }, null, 2)}\n`;
}

export function materializeFiles(checkout, candidate) {
  const existingStatePath = path.join(checkout, 'upstream-sync/nightly/branch-state.json');
  let existingState = {};
  if (fs.existsSync(existingStatePath)) {
    try {
      existingState = JSON.parse(fs.readFileSync(existingStatePath, 'utf8'));
    } catch {
      throw new Error('Existing nightly branch has an invalid branch-state.json.');
    }
    if (!existingState || typeof existingState !== 'object' ||
        (existingState.files !== undefined && (!existingState.files || typeof existingState.files !== 'object' || Array.isArray(existingState.files)))) {
      throw new Error('Existing nightly branch has an invalid branch-state.json.');
    }
  }
  const materialized = candidate.files.map((file) => {
    if (file.path !== 'content/sources.json') return file;
    const sourcePath = path.join(checkout, file.path);
    if (!fs.existsSync(sourcePath)) return file;
    return { ...file, content: mergeSourceMetadata(fs.readFileSync(sourcePath, 'utf8'), file.content) };
  });
  for (const file of materialized) {
    const target = ensureInside(checkout, file.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) throw new Error(`Candidate target is a symbolic link: ${file.path}`);
    fs.writeFileSync(target, file.content);
  }
  const state = { ...(existingState.files ?? {}) };
  for (const file of materialized) {
    if (file.path !== 'upstream-sync/nightly/branch-state.json') state[file.path] = hash(file.content);
  }
  fs.mkdirSync(path.dirname(existingStatePath), { recursive: true });
  fs.writeFileSync(existingStatePath, `${JSON.stringify({ candidateId: candidate.candidateId, files: state }, null, 2)}\n`);
}

function readBranchFile(runner, checkout, file) {
  const result = runner('git', ['show', `HEAD:${file}`], { cwd: checkout, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.status !== 0) return undefined;
  return result.stdout;
}

export function protectManualEdits(runner, checkout, candidate, baseSha) {
  const stateText = readBranchFile(runner, checkout, 'upstream-sync/nightly/branch-state.json');
  const state = stateText === undefined ? { files: {} } : parseJson(stateText, 'branch-state.json');
  if (!state.files || typeof state.files !== 'object') throw new Error('Existing nightly branch has an invalid branch-state.json.');
  for (const file of candidate.files) {
    const expected = state.files[file.path];
    if (!expected) {
      const diff = runner('git', ['diff', '--quiet', `${baseSha}...HEAD`, '--', file.path], { cwd: checkout });
      if (diff.status === 0) continue;
      if (diff.status !== 1) throw new Error('Unable to compare nightly branch with its base for ' + file.path);
      throw new Error('Existing nightly branch contains a manual edit in ' + file.path);
    }
    const actual = readBranchFile(runner, checkout, file.path);
    if (actual === undefined || hash(actual) !== expected) throw new Error(`Existing nightly branch contains a manual edit in ${file.path}. Review it before updating.`);
  }
}

function copyReport(root, candidate) {
  if (typeof candidate.report === 'string') {
    fs.mkdirSync(path.join(root, 'upstream-sync/nightly'), { recursive: true });
    fs.writeFileSync(path.join(root, 'upstream-sync/nightly/report.md'), `${candidate.report.trimEnd()}\n`);
  }
}

export function createNightlyPr({ root = process.cwd(), env = process.env, runner = spawnSync, now = new Date() } = {}) {
  const repository = env.GITHUB_REPOSITORY;
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
  const base = env.NIGHTLY_BASE_BRANCH ?? 'main';
  validateRepository(repository ?? '');
  if (!token) throw new Error('GITHUB_TOKEN is required to create a nightly branch and PR.');
  if (!/^[\w.-]+$/.test(base)) throw new Error('NIGHTLY_BASE_BRANCH contains unsupported characters.');
  const candidate = readCandidate(root);
  if (!candidate) return { action: 'no-candidate' };
  if (candidate.shouldOpen === false) return { action: 'no-change', candidateId: candidate.candidateId };
  copyReport(root, candidate);
  const date = now.toISOString().slice(0, 10);
  const branch = `automation/nightly-docs-${date}`;
  const githubEnv = { ...env, GH_TOKEN: token };
  const gitEnv = { ...env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` };
  const pulls = parseJson(runCommand(runner, 'gh', ['api', '--paginate', '--slurp', `repos/${repository}/pulls?state=open&base=${encodeURIComponent(base)}&per_page=100`], { cwd: root, env: githubEnv }), 'open pull requests');
  const open = selectOpenPullRequest(Array.isArray(pulls) ? pulls.flat() : [], repository);
  let targetBranch = open?.head?.ref ?? branch;
  if (!branchPattern.test(targetBranch)) throw new Error('Existing nightly PR has an invalid branch name.');
  runCommand(runner, 'git', ['fetch', '--no-tags', 'origin', `refs/heads/${base}:refs/remotes/origin/${base}`], { cwd: root, env: gitEnv });
  const baseSha = runCommand(runner, 'git', ['rev-parse', `origin/${base}`], { cwd: root, env: gitEnv });
  if (candidate.baseSha !== undefined && (!shaPattern.test(candidate.baseSha) || candidate.baseSha !== baseSha)) {
    throw new Error('Nightly candidate was generated from a stale default-branch revision. Retry the nightly run.');
  }
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'xgo-nightly-pr-'));
  const checkout = path.join(temporary, 'checkout');
  try {
    if (open) runCommand(runner, 'git', ['fetch', '--no-tags', 'origin', `refs/heads/${targetBranch}:refs/remotes/origin/${targetBranch}`], { cwd: root, env: gitEnv });
    runCommand(runner, 'git', ['worktree', 'add', '--detach', checkout, open ? `origin/${targetBranch}` : baseSha], { cwd: root, env: gitEnv });
    if (open) protectManualEdits(runner, checkout, candidate, baseSha);
    materializeFiles(checkout, candidate);
    const files = candidatePaths(candidate);
    runCommand(runner, 'git', ['-C', checkout, 'add', '--', ...files, 'upstream-sync/nightly/branch-state.json'], { cwd: root, env: gitEnv });
    const changed = runCommand(runner, 'git', ['-C', checkout, 'diff', '--cached', '--name-only'], { cwd: root, env: gitEnv });
    const title = candidate.title ?? 'docs(sync): review upstream documentation updates';
    const reportPath = path.join(root, 'upstream-sync/nightly/report.md');
    if (!changed) {
      if (open) {
        runCommand(runner, 'gh', ['pr', 'edit', String(open.number), '--repo', repository, '--title', title, '--body-file', reportPath], { cwd: root, env: githubEnv });
        return { action: 'updated', branch: targetBranch, number: open.number, candidateId: candidate.candidateId };
      }
      return { action: 'no-change', branch: targetBranch, candidateId: candidate.candidateId };
    }
    runCommand(runner, 'git', ['-C', checkout, '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=XGo documentation automation', '-c', 'user.email=xgo-docs-automation@users.noreply.github.com', 'commit', '-m', 'docs(sync): review upstream documentation updates'], { cwd: root, env: gitEnv });
    let reuse = false;
    if (!open) {
      for (const name of [branch, branch + '-' + candidate.candidateId.slice(0, 8)]) {
        targetBranch = name;
        const ref = 'refs/heads/' + name;
        const remote = runner('git', ['ls-remote', '--exit-code', 'origin', ref], { cwd: checkout, env: gitEnv });
        if (remote.status === 2) break;
        if (remote.status !== 0) throw new Error('Unable to inspect nightly branch ' + name);
        runCommand(runner, 'git', ['fetch', '--no-tags', 'origin', ref], { cwd: checkout, env: gitEnv });
        const revision = (spec) => runCommand(runner, 'git', ['rev-parse', spec], { cwd: checkout, env: gitEnv });
        if (runCommand(runner, 'git', ['show', '-s', '--format=%P', 'FETCH_HEAD'], { cwd: checkout, env: gitEnv }) === baseSha && revision('FETCH_HEAD^{tree}') === revision('HEAD^{tree}')) {
          const history = parseJson(runCommand(runner, 'gh', ['api', 'repos/' + repository + '/pulls?state=all&head=' + encodeURIComponent(repository.split('/')[0] + ':' + name) + '&per_page=1'], { cwd: root, env: githubEnv }), 'branch pull requests');
          if (!history.length) { reuse = true; break; }
        }
        if (name !== branch) throw new Error('Nightly candidate branch is already in use: ' + name);
      }
    }
    if (!reuse) runCommand(runner, 'git', ['push', 'origin', 'HEAD:refs/heads/' + targetBranch], { cwd: checkout, env: gitEnv });
    if (open) {
      runCommand(runner, 'gh', ['pr', 'edit', String(open.number), '--repo', repository, '--title', title, '--body-file', reportPath], { cwd: root, env: githubEnv });
      return { action: 'updated', branch: targetBranch, number: open.number, candidateId: candidate.candidateId };
    }
    const output = runCommand(runner, 'gh', ['pr', 'create', '--repo', repository, '--head', targetBranch, '--base', base, '--draft', '--title', title, '--body-file', reportPath], { cwd: root, env: githubEnv });
    return { action: 'created', branch: targetBranch, url: output, candidateId: candidate.candidateId };
  } finally {
    runner('git', ['worktree', 'remove', '--force', checkout], { cwd: root, env: gitEnv, encoding: 'utf8' });
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(createNightlyPr()));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
