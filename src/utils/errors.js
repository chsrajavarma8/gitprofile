/**
 * An error meant to be shown to the user: a plain-language message plus an
 * optional hint telling them what to do next. Anything that is not a
 * GitProfileError is treated as an unexpected bug.
 */
export class GitProfileError extends Error {
  constructor(message, { hint, exitCode = 1 } = {}) {
    super(message);
    this.name = 'GitProfileError';
    this.hint = hint;
    this.exitCode = exitCode;
  }
}

const FINGERPRINTS_URL =
  'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints';

/**
 * Turn raw git/ssh output into a plain-language explanation.
 * `ctx` may carry { username, publicKeyPath, repo, branch } to make hints specific.
 * Returns { kind, message, hint }.
 */
export function describeFailure(output, ctx = {}) {
  const text = String(output || '');
  const who = ctx.username ? `"${ctx.username}"` : 'this account';
  const repo = ctx.repo || 'the repository';
  let m;

  if ((m = text.match(/Permission to (\S+?)(?:\.git)? denied to (\S+?)\.?\s*$/m))) {
    return {
      kind: 'access',
      message: `GitHub account "${m[2]}" does not have write access to ${m[1]}.`,
      hint: `Ask the owner to add ${m[2]} as a collaborator, or push with a different profile.`,
    };
  }
  if (/incorrect passphrase|bad passphrase/i.test(text)) {
    return {
      kind: 'passphrase',
      message: `The passphrase for ${who}'s SSH key was wrong.`,
      hint: `Try again and type the passphrase you chose when the key was created (nothing appears while you type). Test it with: ssh-keygen -y -f "${ctx.keyPath || '<your key>'}"`,
    };
  }
  if (/Permission denied \(publickey/i.test(text)) {
    return {
      kind: 'auth',
      message: `Authentication failed: GitHub did not accept the SSH key for ${who}.`,
      hint: `Add ${ctx.publicKeyPath || 'the public key'} to that GitHub account at https://github.com/settings/ssh/new (as an Authentication Key), then run: gitprofile verify ${ctx.username || ''}`.trim(),
    };
  }
  if (/UNPROTECTED PRIVATE KEY FILE|bad permissions/i.test(text)) {
    return {
      kind: 'key-permissions',
      message: 'SSH refused to use the private key because its file permissions are too open.',
      hint: 'On Linux/macOS run: chmod 600 <your private key>. On Windows, make sure only your user can read the file.',
    };
  }
  if (/Bad owner or permissions on/i.test(text)) {
    return {
      kind: 'config-permissions',
      message: 'SSH refused to read its config file because of its permissions.',
      hint: 'On Linux/macOS run: chmod 600 ~/.ssh/config',
    };
  }
  if (/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED|host key is known for|requested strict checking/i.test(text)) {
    return {
      kind: 'host-key',
      message: "Stopped: the server did not prove it is GitHub (its SSH host key does not match GitHub's official keys).",
      hint: `Someone on this network may be intercepting the connection, so nothing was sent. Try another network. If GitHub has changed its keys (${FINGERPRINTS_URL}), update GitProfile by running the install command again.`,
    };
  }
  if (/Repository not found|does not appear to be a git repository|repository '.*' not found/i.test(text)) {
    return {
      kind: 'repo-not-found',
      message: `Repository not found: ${repo}.`,
      hint: `Check the owner and repository name, and that ${who} can access it. Private repositories look "not found" to accounts without access.`,
    };
  }
  if (/Could not resolve hostname|Could not resolve host|Temporary failure in name resolution|Name or service not known|nodename nor servname|No such host is known/i.test(text)) {
    return {
      kind: 'network',
      message: 'Could not reach GitHub: the host name could not be resolved.',
      hint: 'Check your internet connection, VPN or proxy, then try again.',
    };
  }
  if (/Connection timed out|Operation timed out|timed out|Network is unreachable|Connection refused|Connection reset|Connection closed by|kex_exchange_identification|Failed to connect/i.test(text)) {
    return {
      kind: 'network',
      message: 'Could not connect to GitHub (network error).',
      hint: 'Check your internet connection. If port 22 is blocked, see "SSH over the HTTPS port" in the README troubleshooting section.',
    };
  }
  if (/GH006|protected branch/i.test(text)) {
    return {
      kind: 'protected',
      message: `The branch ${ctx.branch ? `"${ctx.branch}" ` : ''}is protected on GitHub and rejected the push.`,
      hint: 'Push to a different branch and open a pull request.',
    };
  }
  if (/\(fetch first\)|\(non-fast-forward\)|Updates were rejected/i.test(text)) {
    return {
      kind: 'rejected',
      message: 'Push rejected: the remote branch has commits you do not have locally.',
      hint: 'Run "git pull --rebase" and then push again.',
    };
  }
  if (/src refspec .* does not match any/i.test(text)) {
    return {
      kind: 'branch',
      message: `Branch ${ctx.branch ? `"${ctx.branch}" ` : ''}does not exist locally.`,
      hint: 'Check the name with "git branch".',
    };
  }
  if (/Authentication failed|could not read Username|Invalid username or password|terminal prompts disabled/i.test(text)) {
    return {
      kind: 'https-auth',
      message: `HTTPS authentication failed for ${who}.`,
      hint: 'Sign in through your Git credential manager, or switch this repository to SSH with: gitprofile connect <username>',
    };
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const last = lines.filter((l) => /^(fatal|error|ERROR):/i.test(l)).pop() || lines.pop();
  return { kind: 'unknown', message: last ? `Details: ${last}` : 'The operation failed with no output.' };
}
