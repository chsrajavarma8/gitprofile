import { spawn, spawnSync } from 'node:child_process';
import { GitProfileError } from '../utils/errors.js';
import { resolveExecutable } from '../utils/exec.js';

const gitBin = () => resolveExecutable('git');

function notInstalled() {
  return new GitProfileError('Git is not installed or not on your PATH.', {
    hint: 'Install it from https://git-scm.com/downloads and open a new terminal.',
  });
}

/** Run git synchronously and capture output. Never throws on a non-zero exit. */
export function git(args, { cwd = process.cwd(), env, maxBuffer } = {}) {
  const result = spawnSync(gitBin(), args, {
    cwd,
    env: env ? { ...process.env, ...env } : process.env,
    encoding: 'utf8',
    ...(maxBuffer ? { maxBuffer } : {}),
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') throw notInstalled();
    throw new GitProfileError(`Could not run git: ${result.error.message}`);
  }
  return { status: result.status, stdout: (result.stdout || '').trim(), stderr: (result.stderr || '').trim() };
}

function gitOrThrow(args, opts) {
  const r = git(args, opts);
  if (r.status !== 0) throw new GitProfileError(`git ${args[0]} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}

/**
 * Run git with stdin attached (so ssh can ask for a passphrase) while both
 * showing and capturing its output, which is needed to explain failures.
 */
export function gitStreaming(args, { cwd = process.cwd(), env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(gitBin(), args, {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['inherit', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (d) => {
      output += d;
      process.stdout.write(d);
    });
    child.stderr.on('data', (d) => {
      output += d;
      process.stderr.write(d);
    });
    child.on('error', (err) => reject(err.code === 'ENOENT' ? notInstalled() : err));
    child.on('close', (status) => resolve({ status, output }));
  });
}

export function isRepo(cwd) {
  return git(['rev-parse', '--is-inside-work-tree'], { cwd }).stdout === 'true';
}

export function requireRepo(cwd) {
  if (!isRepo(cwd)) {
    throw new GitProfileError('This folder is not inside a Git repository.', {
      hint: 'cd into your project folder, or create a repository with "git init".',
    });
  }
}

export function repoRoot(cwd) {
  return gitOrThrow(['rev-parse', '--show-toplevel'], { cwd });
}

export function getConfig(key, { scope = 'local', cwd } = {}) {
  const r = git(['config', `--${scope}`, '--get', key], { cwd });
  return r.status === 0 && r.stdout ? r.stdout : null;
}

export function getAllConfig(key, { cwd } = {}) {
  const r = git(['config', '--get-all', key], { cwd });
  return r.status === 0 && r.stdout ? r.stdout.split(/\r?\n/) : [];
}

export function setConfig(key, value, { scope = 'local', cwd } = {}) {
  gitOrThrow(['config', `--${scope}`, key, value], { cwd });
}

export function unsetConfig(key, { scope = 'local', cwd } = {}) {
  git(['config', `--${scope}`, '--unset-all', key], { cwd });
}

/** Effective identity git will use for the next commit here. */
export function effectiveIdentity(cwd) {
  return {
    name: git(['config', 'user.name'], { cwd }).stdout || null,
    email: git(['config', 'user.email'], { cwd }).stdout || null,
  };
}

export function setIdentity(profile, { scope = 'local', cwd } = {}) {
  setConfig('user.name', profile.name, { scope, cwd });
  setConfig('user.email', profile.email, { scope, cwd });
}

export function currentBranch(cwd) {
  const r = git(['symbolic-ref', '--short', '-q', 'HEAD'], { cwd });
  return r.status === 0 ? r.stdout : null;
}

export function hasCommits(cwd) {
  return git(['rev-parse', '--verify', '-q', 'HEAD'], { cwd }).status === 0;
}

export function isValidBranchName(name, cwd) {
  return git(['check-ref-format', '--branch', name], { cwd }).status === 0;
}

export function localBranchExists(name, cwd) {
  return git(['show-ref', '--verify', '--quiet', `refs/heads/${name}`], { cwd }).status === 0;
}

export function branchSha(name, cwd) {
  return gitOrThrow(['rev-parse', `refs/heads/${name}`], { cwd });
}

export function remoteNames(cwd) {
  const out = git(['remote'], { cwd }).stdout;
  return out ? out.split(/\r?\n/) : [];
}

export function remoteUrl(name, { push = false, cwd } = {}) {
  const args = ['remote', 'get-url', ...(push ? ['--push'] : []), name];
  const r = git(args, { cwd });
  return r.status === 0 ? r.stdout : null;
}

export function setRemoteUrl(name, url, cwd) {
  if (remoteNames(cwd).includes(name)) gitOrThrow(['remote', 'set-url', name, url], { cwd });
  else gitOrThrow(['remote', 'add', name, url], { cwd });
}

export function upstreamRemote(branch, cwd) {
  return getConfig(`branch.${branch}.remote`, { cwd });
}

/** Author emails of commits on `branch` that no remote has yet. */
export function unpushedAuthorEmails(branch, cwd) {
  const r = git(['log', `refs/heads/${branch}`, '--not', '--remotes', '--format=%ae', '-n', '500'], { cwd });
  if (r.status !== 0 || !r.stdout) return [];
  return [...new Set(r.stdout.split(/\r?\n/))];
}

/**
 * After pushing to an explicit URL instead of a remote name, git does not
 * update remote-tracking refs or upstream config. Do what `git push -u
 * <remote>` would have done, but only for the standard fetch layout.
 */
export function recordPushToRemote(remote, branch, sha, cwd) {
  const standard = `+refs/heads/*:refs/remotes/${remote}/*`;
  if (getAllConfig(`remote.${remote}.fetch`, { cwd }).includes(standard)) {
    git(['update-ref', `refs/remotes/${remote}/${branch}`, sha], { cwd });
  }
  if (!getConfig(`branch.${branch}.remote`, { cwd })) {
    setConfig(`branch.${branch}.remote`, remote, { cwd });
    setConfig(`branch.${branch}.merge`, `refs/heads/${branch}`, { cwd });
  }
}

/** `git ls-remote` against a URL to prove it exists and is reachable. */
export function lsRemote(url, { env, cwd } = {}) {
  const r = spawnSync(gitBin(), ['ls-remote', '--heads', url], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['inherit', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 120000,
  });
  if (r.error) {
    if (r.error.code === 'ENOENT') throw notInstalled();
    return { status: 1, output: r.error.message };
  }
  return { status: r.status, output: `${r.stdout || ''}\n${r.stderr || ''}` };
}

// Text that should never be pushed: private keys and common access tokens.
const SECRET_RE =
  '(-----BEGIN ([A-Z]+ )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|npm_[A-Za-z0-9]{36}|AIza[0-9A-Za-z_-]{35}|sk_live_[0-9A-Za-z]{24,}|sk-ant-[A-Za-z0-9_-]{20,}|glpat-[A-Za-z0-9_-]{20,})';
// File names that are almost always private keys or key stores.
const SECRET_NAME_RE = /(^|\/)(id_(rsa|dsa|ecdsa|ed25519)(_sk)?|[^/]*_(rsa|ed25519|ecdsa))$|\.(pem|ppk|p12|pfx|key|keystore|jks)$/i;

// .env files (but not .env.example / .env.sample / .env.template).
const ENV_FILE_RE = /(^|\/)\.env(\.[^/]+)?$/i;
const ENV_EXAMPLE_RE = /\.(example|sample|template|dist)$/i;

// The secret scan reads the whole unpushed history, which can be large on a first push.
const SCAN_MAX_BUFFER = 512 * 1024 * 1024;
// Paths per `git grep` call, to stay under the Windows command-line length limit.
const GREP_BATCH = 200;

/**
 * Look through the commits on `branch` that no remote has yet for private
 * keys and access tokens. Returns [{ file, commit, reason }].
 */
export function findSecrets(branch, cwd) {
  const ref = `refs/heads/${branch}`;
  const findings = [];
  const seen = new Set();
  const add = (f) => {
    const id = `${f.file}|${f.reason}`;
    if (!seen.has(id)) {
      seen.add(id);
      findings.push(f);
    }
  };

  // Every commit being pushed is checked: there is no cap, so the first push of
  // a long history is scanned in full rather than only its newest commits.
  const opts = { cwd, maxBuffer: SCAN_MAX_BUFFER };
  const quiet = ['-c', 'core.quotePath=false'];

  const changed = git([...quiet, 'log', ref, '--not', '--remotes', '--name-only', '--format='], opts);
  const paths = [...new Set(changed.stdout.split(/\r?\n/).filter(Boolean))];
  for (const p of paths) {
    if (SECRET_NAME_RE.test(p) && !p.endsWith('.pub')) add({ file: p, reason: 'file name looks like a private key' });
    else if (ENV_FILE_RE.test(p) && !ENV_EXAMPLE_RE.test(p)) add({ file: p, reason: 'environment file, which usually holds passwords or tokens' });
  }

  // Which files had a secret *added* in the commits being pushed, and in which commit.
  const added = secretsAddedInHistory(ref, quiet, opts);
  if (added.size === 0) return findings;

  // Of those files, which still hold a secret at the tip of the branch.
  const files = [...added.keys()];
  const inTip = new Set();
  for (let i = 0; i < files.length; i += GREP_BATCH) {
    const out = git([...quiet, 'grep', '-I', '-l', '-E', SECRET_RE, ref, '--', ...files.slice(i, i + GREP_BATCH)], opts).stdout;
    for (const line of out.split(/\r?\n/).filter(Boolean)) inTip.add(line.slice(line.indexOf(':') + 1));
  }

  // Report both: secrets still in a file, and secrets that were later deleted
  // but are still in the history being pushed.
  for (const [file, commit] of added) {
    if (inTip.has(file)) add({ file, commit, reason: 'contains a private key or access token' });
    else add({ file, commit, reason: `a private key or token added in commit ${commit} is still in the history` });
  }
  return findings;
}

/**
 * Read the lines added by the unpushed commits that touch a secret, and return
 * Map<file, short commit hash> for each file that gained one (newest commit first).
 * Commits that only *remove* a secret are not counted.
 */
function secretsAddedInHistory(ref, quiet, opts) {
  const log = git(
    [...quiet, 'log', ref, '--not', '--remotes', `-G${SECRET_RE}`, '-p', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--format=%x01%h'],
    opts,
  ).stdout;
  const secret = new RegExp(SECRET_RE);
  const found = new Map();
  let commit = null;
  let file = null;
  let inHeader = false;
  for (const line of log.split(/\r?\n/)) {
    if (line.startsWith('\x01')) {
      commit = line.slice(1);
      file = null;
    } else if (line.startsWith('diff --git ')) {
      inHeader = true;
      file = null;
    } else if (inHeader && line.startsWith('+++ ')) {
      const target = line.slice(4);
      file = target === '/dev/null' ? null : target.replace(/^b\//, '');
    } else if (line.startsWith('@@')) {
      inHeader = false;
    } else if (!inHeader && file && commit && line.startsWith('+') && secret.test(line)) {
      if (!found.has(file)) found.set(file, commit);
    }
  }
  return found;
}
