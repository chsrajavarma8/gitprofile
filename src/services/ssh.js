import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { sshDir, sshDirOverridden, homeDir } from '../utils/config.js';
import { GitProfileError, describeFailure } from '../utils/errors.js';
import { resolveExecutable } from '../utils/exec.js';

const toPosix = (p) => p.replace(/\\/g, '/');
const shQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * The ssh program plus any fixed leading arguments. GITPROFILE_SSH_BIN may
 * name another ssh binary, or hold a JSON array such as ["node","fake-ssh.js"]
 * (the test suite uses this to stand in for GitHub).
 */
// GitHub's official SSH host keys. Checked on 2026-12-10 against both
// https://api.github.com/meta and the fingerprints GitHub publishes at
// https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints
//   ED25519 SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU
//   ECDSA   SHA256:p2QAMXNIC1TJYWeIOttrVc98/R1BUFWu3/LiyKgUfQM
//   RSA     SHA256:uNiVztksCsDhcc0u9e8BujQXVUpKZIDTMczCvj3tD2s
export const GITHUB_HOST_KEYS = [
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl',
  'ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBEmKSENjQEezOmxkZMy7opKgwFB9nkt5YRrYMjNuG5N87uRgg6CLrbo5wAdT/y6v0mKV0U2w0WZ2YB/++Tpockg=',
  'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQCj7ndNxQowgcQnjshcLrqPEiiphnt+VTTvDP6mHBL9j1aNUkY4Ue1gvwnGLVlOhGeYrnZaMgRK6+PKCUXaDbC7qtbW8gIkhL7aGCsOr/C56SJMy/BCZfxd1nWzAOxSDPgVsmerOBYfNqltV9/hWCqBywINIR+5dIg6JTJ72pcEpEjcYgXkE2YEFXV1JHnsKgbLWNlhScqb2UmyRkQyytRLtL+38TGxkxCflmO+5Z8CSSNY7GidjMIZ7Q4zMjA2n1nGrlTDkzwDCsw+wqFPGQA179cnfGWOWRVruj16z6XyvxvjJwbz0wQZ75XK5tKSb7FNyeIEs4TT4jk+S4dhPeAUC5y+bDYirYgM4GC7uEnztnZyaVWQ7B381AK4Qdrwt51ZqExKbQpTUNn+EjqoTwvqNj4kqx5QUCI0ThS/YkOxJCXmPUWZbhjpCg56i+2aB6CmK2JGhn57K5mj0MNdBXA4/WnwH6XoPWJzK5Nyu2zB3nAZp+S5hpQs+p1vN1/wsjk=',
];

export const pinnedKnownHostsPath = () => path.join(homeDir(), 'known_hosts');

/**
 * Write GitHub's official host keys to GitProfile's own known_hosts file.
 * Every ssh call GitProfile makes checks GitHub's server against these keys
 * only (StrictHostKeyChecking=yes), so there is no "trust this host?" prompt
 * and a fake GitHub server is refused instead of trusted.
 */
export function ensurePinnedKnownHosts() {
  const file = pinnedKnownHostsPath();
  const content = GITHUB_HOST_KEYS.map((k) => `github.com ${k}`).join('\n') + '\n';
  let current = null;
  try {
    current = fs.readFileSync(file, 'utf8');
  } catch {
    // not written yet
  }
  if (current !== content) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, content, { mode: 0o600 });
  }
  return file;
}

/** ssh options that pin GitHub's host keys. */
export function hostKeyOptions() {
  const file = toPosix(ensurePinnedKnownHosts());
  return [
    '-o', 'StrictHostKeyChecking=yes',
    '-o', 'HostKeyAlias=github.com',
    '-o', `UserKnownHostsFile="${file}"`,
    '-o', 'UpdateHostKeys=no',
  ];
}

/**
 * Full path of the ssh program on PATH. On Windows this matters: Git for
 * Windows runs GIT_SSH_COMMAND through its own shell, where a bare "ssh" is
 * Git's bundled copy, not the Windows OpenSSH that `gitprofile verify` uses.
 * The two can behave differently (Git's copy often cannot show a passphrase
 * prompt in PowerShell, and does not use the Windows ssh-agent), so verify
 * would pass while push fails. Using the same absolute path for both keeps
 * them identical.
 */
export function findSsh() {
  // Absolute path from PATH only, never the current folder (see utils/exec.js).
  return resolveExecutable('ssh');
}

export function sshBaseCommand() {
  const override = process.env.GITPROFILE_SSH_BIN;
  let base = [findSsh()];
  if (override) {
    try {
      base = override.trim().startsWith('[') ? JSON.parse(override) : [override];
    } catch {
      throw new GitProfileError('GITPROFILE_SSH_BIN is not valid JSON.', { hint: 'Unset it, or set it to an ssh path or a JSON array such as ["ssh"].' });
    }
    if (!Array.isArray(base) || !base.length || !base.every((a) => typeof a === 'string' && a)) {
      throw new GitProfileError('GITPROFILE_SSH_BIN must be a program path or a JSON array of strings.');
    }
  }
  if (sshDirOverridden()) base = [...base, '-F', sshConfigPath()];
  base = [...base, ...hostKeyOptions()];
  // Without a terminal nobody can answer a passphrase or host-key prompt:
  // fail immediately instead of hanging.
  if (!process.stdin.isTTY) base = [...base, '-o', 'BatchMode=yes'];
  return base;
}

/** Value for GIT_SSH_COMMAND: ssh with exactly this profile's key. */
export function gitSshCommand(keyPath) {
  const argv = [...sshBaseCommand(), '-i', toPosix(keyPath), '-o', 'IdentitiesOnly=yes'];
  return argv.map((a, i) => (i === 0 ? shQuote(toPosix(a)) : shQuote(a))).join(' ');
}

// ---------------------------------------------------------------- keys

export function defaultKeyPath(username) {
  return path.join(sshDir(), `gitprofile_${username.toLowerCase()}_ed25519`);
}

export const publicKeyPath = (keyPath) => `${keyPath}.pub`;

export function readPublicKey(keyPath) {
  try {
    return fs.readFileSync(publicKeyPath(keyPath), 'utf8').trim();
  } catch {
    return null;
  }
}

/** Private keys in the SSH directory that have a matching .pub file. */
export function findExistingKeys() {
  let entries;
  try {
    entries = fs.readdirSync(sshDir());
  } catch {
    return [];
  }
  return entries
    .filter((f) => f.endsWith('.pub'))
    .map((f) => path.join(sshDir(), f.slice(0, -4)))
    .filter((p) => fs.existsSync(p) && fs.statSync(p).isFile());
}

/**
 * Create a new ed25519 key with ssh-keygen. Refuses if anything already
 * exists at that path, so an existing key can never be overwritten.
 */
export function generateKey(keyPath, email, { passphrase = true } = {}) {
  if (fs.existsSync(keyPath) || fs.existsSync(publicKeyPath(keyPath))) {
    throw new GitProfileError(`A key already exists at ${keyPath}; GitProfile never overwrites SSH keys.`, {
      hint: 'Use it with --key, or choose another path.',
    });
  }
  fs.mkdirSync(path.dirname(keyPath), { recursive: true, mode: 0o700 });
  const args = ['-t', 'ed25519', '-C', email, '-f', keyPath];
  if (!passphrase) args.push('-N', '');
  const result = spawnSync(resolveExecutable('ssh-keygen'), args, { stdio: passphrase ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
  if (result.error) {
    throw new GitProfileError('Could not run ssh-keygen. Is OpenSSH installed?', {
      hint: process.platform === 'win32'
        ? 'Install it from Settings > System > Optional features > OpenSSH Client, or use Git for Windows.'
        : 'Install the OpenSSH client with your package manager.',
    });
  }
  if (result.status !== 0 || !fs.existsSync(keyPath)) {
    throw new GitProfileError('ssh-keygen did not create the key.', { hint: String(result.stderr || '').trim() || undefined });
  }
  return keyPath;
}

/** POSIX only: a private key readable by group/others is refused by ssh. */
export function keyPermissionProblem(keyPath) {
  if (process.platform === 'win32') return null;
  const mode = fs.statSync(keyPath).mode & 0o777;
  return mode & 0o077 ? mode.toString(8).padStart(3, '0') : null;
}

export function restrictKeyPermissions(keyPath) {
  fs.chmodSync(keyPath, 0o600);
}

// ---------------------------------------------------------- ssh config

export const sshConfigPath = () => path.join(sshDir(), 'config');
export const hostAlias = (username) => `github.com-${username.toLowerCase()}`;
const beginMarker = (username) => `# >>> gitprofile: ${username.toLowerCase()} >>>`;
const endMarker = (username) => `# <<< gitprofile: ${username.toLowerCase()} <<<`;
const ANY_BLOCK_RE = /# >>> gitprofile: [^\n]*>>>[\s\S]*?# <<< gitprofile: [^\n]*<<<\r?\n?/g;

function readSshConfig() {
  try {
    return fs.readFileSync(sshConfigPath(), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw new GitProfileError(`Could not read ${sshConfigPath()}: ${err.message}`);
  }
}

function formatConfigPath(p) {
  const s = toPosix(p);
  return /\s/.test(s) ? `"${s}"` : s;
}

export function buildHostBlock(profile, eol = '\n') {
  return [
    beginMarker(profile.username),
    `Host ${hostAlias(profile.username)}`,
    '  HostName github.com',
    '  User git',
    `  IdentityFile ${formatConfigPath(profile.sshKey)}`,
    '  IdentitiesOnly yes',
    '  HostKeyAlias github.com',
    `  UserKnownHostsFile ${formatConfigPath(pinnedKnownHostsPath())}`,
    '  StrictHostKeyChecking yes',
    endMarker(profile.username),
  ].join(eol);
}

function findBlock(content, username) {
  const start = content.indexOf(beginMarker(username));
  if (start === -1) return null;
  const endIdx = content.indexOf(endMarker(username), start);
  if (endIdx === -1) return null;
  return { start, end: endIdx + endMarker(username).length };
}

/** True when the user defined `Host <alias>` themselves, outside GitProfile's blocks. */
function hostDefinedByUser(content, alias) {
  const stripped = content.replace(ANY_BLOCK_RE, '');
  return stripped.split(/\r?\n/).some((line) => {
    const m = line.match(/^\s*Host\s+(.+)$/i);
    return m && m[1].trim().split(/\s+/).some((pattern) => pattern.toLowerCase() === alias);
  });
}

/**
 * Work out what adding this profile's Host alias would do, without touching
 * anything. action: 'none' | 'create' | 'append' | 'replace' | 'conflict'.
 */
export function planHostAlias(profile) {
  const content = readSshConfig();
  const alias = hostAlias(profile.username);
  if (content === null) {
    return { action: 'create', alias, content: buildHostBlock(profile) + '\n' };
  }
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const block = buildHostBlock(profile, eol);
  const found = findBlock(content, profile.username);
  if (found) {
    if (content.slice(found.start, found.end) === block) return { action: 'none', alias };
    return { action: 'replace', alias, content: content.slice(0, found.start) + block + content.slice(found.end) };
  }
  if (hostDefinedByUser(content, alias)) return { action: 'conflict', alias };
  let base = content;
  if (base.length && !base.endsWith(eol)) base += eol;
  if (base.length) base += eol;
  return { action: 'append', alias, content: base + block + eol };
}

/** Plan removal of this profile's block; null when there is none. */
export function planRemoveHostAlias(username) {
  const content = readSshConfig();
  if (content === null) return null;
  const found = findBlock(content, username);
  if (!found) return null;
  let before = content.slice(0, found.start);
  let after = content.slice(found.end).replace(/^\r?\n/, '');
  before = before.replace(/(\r?\n)(\r?\n)+$/, '$1');
  return { content: before + after };
}

/** Write a new ssh config, keeping a timestamped backup of the old one. */
export function writeSshConfig(newContent) {
  const file = sshConfigPath();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let backup = null;
  if (fs.existsSync(file)) {
    backup = `${file}.gitprofile-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
    fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
  }
  // Write to a temporary file first, then swap it in, so a crash or a full
  // disk can never leave a half-written ~/.ssh/config behind.
  const tmp = `${file}.gitprofile-${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, newContent, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
    throw new GitProfileError(`Could not write ${file}: ${err.message}`, backup ? { hint: `Your previous file is saved at ${backup}` } : {});
  }
  try { fs.chmodSync(file, 0o600); } catch { /* no-op on Windows */ }
  return backup;
}

/** Whether `Host github.com-<username>` exists in the ssh config (ours or the user's). */
export function hostAliasConfigured(username) {
  const content = readSshConfig();
  if (content === null) return false;
  return Boolean(findBlock(content, username)) || hostDefinedByUser(content, hostAlias(username));
}

/** Ask ssh which real host name an alias points at (`ssh -G`). */
export function resolveSshHost(host) {
  const [bin, ...rest] = sshBaseCommand();
  const result = spawnSync(bin, [...rest, '-G', host], { encoding: 'utf8', timeout: 10000 });
  if (result.status !== 0) return host;
  const m = String(result.stdout).match(/^hostname\s+(\S+)/m);
  return m ? m[1].toLowerCase() : host;
}

// ------------------------------------------------------ authentication

/**
 * Run `ssh -T git@github.com` with only this profile's key. GitHub answers
 * "Hi <user>! You've successfully authenticated" and exits 1 on success.
 */
export function testAuthentication(profile, { host = 'github.com' } = {}) {
  const [bin, ...rest] = sshBaseCommand();
  const args = [...rest, '-T', '-i', profile.sshKey, '-o', 'IdentitiesOnly=yes', '-o', 'ConnectTimeout=15', `git@${host}`];
  // stdin stays attached so ssh can ask for a key passphrase or host-key confirmation.
  const result = spawnSync(bin, args, { stdio: ['inherit', 'pipe', 'pipe'], encoding: 'utf8', timeout: 120000 });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new GitProfileError('Could not run ssh. Is the OpenSSH client installed?');
    }
    if (result.error.code === 'ETIMEDOUT') {
      return {
        ok: false,
        kind: 'timeout',
        message: 'SSH did not finish within 2 minutes.',
        hint: 'If ssh asked to trust github.com or for a key passphrase, answer it in the terminal. Otherwise check your network connection.',
      };
    }
    return { ok: false, ...describeFailure(result.error.message, { username: profile.username }) };
  }
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const m = output.match(/Hi ([A-Za-z0-9-]+)! You've successfully authenticated/);
  if (m) return { ok: true, githubUser: m[1] };
  return {
    ok: false,
    ...describeFailure(output, { username: profile.username, keyPath: profile.sshKey, publicKeyPath: publicKeyPath(profile.sshKey) }),
  };
}
