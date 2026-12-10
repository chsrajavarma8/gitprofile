import os from 'node:os';
import path from 'node:path';
import { GitProfileError } from './errors.js';

// GitHub usernames: 1-39 chars, letters/digits/single hyphens, no leading or trailing hyphen.
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const REPO_NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

export function isValidUsername(value) {
  return typeof value === 'string' && USERNAME_RE.test(value);
}

export function assertUsername(value) {
  if (!isValidUsername(value)) {
    throw new GitProfileError(`"${value}" is not a valid GitHub username.`, {
      hint: 'GitHub usernames use letters, numbers and single hyphens (max 39 characters) and cannot start or end with a hyphen.',
    });
  }
  return value;
}

export function isValidEmail(value) {
  return typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value);
}

export function assertEmail(value) {
  if (!isValidEmail(value)) {
    throw new GitProfileError(`"${value}" is not a valid email address.`);
  }
  return value;
}

export function isValidDisplayName(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 100 && !/[\r\n<>]/.test(value);
}

export function assertDisplayName(value) {
  if (!isValidDisplayName(value)) {
    throw new GitProfileError(`"${value}" is not a valid name for commits.`, {
      hint: 'Use 1-100 characters, without line breaks or < >.',
    });
  }
  return value.trim();
}

export function isValidRepoName(value) {
  return typeof value === 'string' && REPO_NAME_RE.test(value) && value !== '.' && value !== '..';
}

/**
 * Cheap branch-name guard that runs before git is asked. It blocks values
 * git would read as an option (leading "-") and obvious garbage; git's own
 * check-ref-format is applied afterwards in the git service.
 */
export function assertBranchShape(value) {
  if (typeof value !== 'string' || value.length === 0 || value.startsWith('-') || /[\s~^:?*[\\]|\.\.|@\{/.test(value)) {
    throw new GitProfileError(`"${value}" is not a valid branch name.`);
  }
  return value;
}

export function assertRemoteName(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(value) || value.startsWith('-')) {
    throw new GitProfileError(`"${value}" is not a valid remote name.`);
  }
  return value;
}

export function expandHome(p) {
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(os.homedir(), p.slice(2));
  return p;
}

/**
 * Parse a GitHub remote into its parts. Accepts:
 *   https://github.com/owner/repo(.git)        https://user@github.com/owner/repo
 *   git@github.com:owner/repo(.git)            git@github.com-alias:owner/repo
 *   ssh://git@github.com[:22]/owner/repo(.git) owner/repo
 * Returns { owner, repo, host, protocol } or null. `host` is the literal host
 * (which may be an SSH alias); callers decide whether it points at GitHub.
 */
export function parseRemote(url) {
  if (typeof url !== 'string') return null;
  const value = url.trim();
  let m;

  if ((m = value.match(/^https?:\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i))) {
    return build(m[1], m[2], m[3], 'https');
  }
  if ((m = value.match(/^ssh:\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i))) {
    return build(m[1], m[2], m[3], 'ssh');
  }
  if ((m = value.match(/^(?:[^@/\s:]+@)?([^/:\s]+):\/?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/))) {
    return build(m[1], m[2], m[3], 'ssh');
  }
  if ((m = value.match(/^([^/\s:]+)\/([^/\s:]+?)(?:\.git)?$/))) {
    return build('github.com', m[1], m[2], 'slug');
  }
  return null;

  function build(host, owner, repo, protocol) {
    if (!isValidUsername(owner) || !isValidRepoName(repo) || !isSafeHost(host)) return null;
    return { host: host.toLowerCase(), owner, repo, protocol };
  }
}

/**
 * A host name or SSH alias that cannot be mistaken for a command-line option
 * (e.g. "-oProxyCommand=...") or carry shell/config syntax: letters, digits,
 * dots, hyphens and underscores, starting with a letter or digit.
 */
export function isSafeHost(host) {
  return typeof host === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,252}$/.test(host);
}

export function isGitHubHost(host) {
  return host === 'github.com' || host === 'www.github.com';
}
