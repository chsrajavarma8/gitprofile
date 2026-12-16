import { describe, it } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Keep GitProfile's files for these tests out of the real home folder.
process.env.GITPROFILE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gitprofile-unit-'));
import assert from 'node:assert/strict';
import { isValidUsername, isValidEmail, parseRemote, assertBranchShape } from '../src/utils/validation.js';
import { describeFailure } from '../src/utils/errors.js';
import { gitSshCommand, buildHostBlock, GITHUB_HOST_KEYS, pinnedKnownHostsPath, writeSshConfig, sshConfigPath } from '../src/services/ssh.js';
import { isSafeHost } from '../src/utils/validation.js';
import { resolveExecutable } from '../src/utils/exec.js';
import { findSecrets } from '../src/services/git.js';
import { spawnSync } from 'node:child_process';

describe('validation', () => {
  it('accepts GitHub-style usernames only', () => {
    for (const ok of ['a', 'octocat', 'my-name', 'A1-b2', 'x'.repeat(39)]) assert.ok(isValidUsername(ok), ok);
    for (const bad of ['', '-a', 'a-', 'a--b', 'a_b', 'a b', 'x'.repeat(40), '../x', 'a;rm']) assert.ok(!isValidUsername(bad), bad);
  });

  it('validates emails', () => {
    assert.ok(isValidEmail('me@example.com'));
    assert.ok(isValidEmail('12345+me@users.noreply.github.com'));
    for (const bad of ['me', 'me@', '@x.com', 'a b@x.com', 'a@x', 'a<b>@x.com']) assert.ok(!isValidEmail(bad), bad);
  });

  it('rejects branch names git would treat as options or that are malformed', () => {
    assert.equal(assertBranchShape('feature/x'), 'feature/x');
    for (const bad of ['-f', '--force', 'a..b', 'a b', 'a~1', 'a:b', '']) assert.throws(() => assertBranchShape(bad), bad);
  });
});

describe('parseRemote', () => {
  const cases = {
    'https://github.com/owner/repo.git': ['github.com', 'owner', 'repo', 'https'],
    'https://github.com/owner/repo': ['github.com', 'owner', 'repo', 'https'],
    'https://user1@github.com/owner/my.repo.git': ['github.com', 'owner', 'my.repo', 'https'],
    'git@github.com:owner/repo.git': ['github.com', 'owner', 'repo', 'ssh'],
    'git@github.com-work:owner/repo.git': ['github.com-work', 'owner', 'repo', 'ssh'],
    'ssh://git@github.com/owner/repo.git': ['github.com', 'owner', 'repo', 'ssh'],
    'ssh://git@ssh.github.com:443/owner/repo.git': ['ssh.github.com', 'owner', 'repo', 'ssh'],
    'owner/repo': ['github.com', 'owner', 'repo', 'slug'],
  };
  for (const [url, [host, owner, repo, protocol]] of Object.entries(cases)) {
    it(url, () => assert.deepEqual(parseRemote(url), { host, owner, repo, protocol }));
  }
  it('rejects garbage', () => {
    for (const bad of ['', 'nothing', 'https://github.com/owner', 'owner/repo/extra', 'owner/..', '-x/y']) {
      assert.equal(parseRemote(bad), null, bad);
    }
  });
});

describe('describeFailure', () => {
  const kind = (text) => describeFailure(text, { username: 'u' }).kind;
  it('classifies common git/ssh failures', () => {
    assert.equal(kind('git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.'), 'auth');
    assert.equal(kind('ERROR: Repository not found.\nfatal: Could not read from remote repository.'), 'repo-not-found');
    assert.equal(kind('ERROR: Permission to a/b.git denied to u.'), 'access');
    assert.equal(kind('ssh: Could not resolve hostname github.com: Name or service not known'), 'network');
    assert.equal(kind('ssh: connect to host github.com port 22: Connection timed out'), 'network');
    assert.equal(kind(' ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs'), 'rejected');
    assert.equal(kind('Host key verification failed.'), 'host-key');
    assert.equal(kind('remote: error: GH006: Protected branch update failed'), 'protected');
    assert.equal(kind('fatal: Authentication failed for https://github.com/a/b.git/'), 'https-auth');
    assert.equal(kind('error: src refspec nope does not match any'), 'branch');
    assert.equal(kind('Load key "C:/x/key": incorrect passphrase supplied to decrypt private key\ngit@github.com: Permission denied (publickey).'), 'passphrase');
    assert.equal(kind('fatal: something odd'), 'unknown');
  });
  it('names the account in access errors', () => {
    assert.match(describeFailure('ERROR: Permission to a/b.git denied to someone.').message, /"someone" does not have write access to a\/b/);
  });
});

describe('ssh helpers', () => {
  it('quotes the key path for GIT_SSH_COMMAND, including spaces and quotes', () => {
    const cmd = gitSshCommand("C:\\Users\\Jo O'Neil\\.ssh\\key");
    assert.match(cmd, /^'[^']*ssh(\.exe)?' /i);
    if (process.platform === 'win32') assert.match(cmd, /^'[A-Za-z]:\//, 'absolute ssh path on Windows');
    assert.ok(cmd.includes("'-i' 'C:/Users/Jo O'\\''Neil/.ssh/key' '-o' 'IdentitiesOnly=yes'"), cmd);
  });
  it('builds a marked Host block that pins GitHub host keys', () => {
    const block = buildHostBlock({ username: 'Octo-Cat', sshKey: '/home/me/.ssh/k' });
    const kh = pinnedKnownHostsPath().replace(/\\/g, '/');
    const khValue = /\s/.test(kh) ? `"${kh}"` : kh;
    assert.equal(
      block,
      `# >>> gitprofile: octo-cat >>>\nHost github.com-octo-cat\n  HostName github.com\n  User git\n  IdentityFile /home/me/.ssh/k\n  IdentitiesOnly yes\n  HostKeyAlias github.com\n  UserKnownHostsFile ${khValue}\n  StrictHostKeyChecking yes\n# <<< gitprofile: octo-cat <<<`,
    );
  });
  it('pins GitHub host keys with strict checking on every ssh call', () => {
    const cmd = gitSshCommand('/home/me/.ssh/k');
    assert.ok(cmd.includes("'StrictHostKeyChecking=yes'"), cmd);
    assert.ok(cmd.includes("'HostKeyAlias=github.com'"), cmd);
    assert.match(cmd, /'UserKnownHostsFile="[^"]+known_hosts"'/);
    const written = fs.readFileSync(pinnedKnownHostsPath(), 'utf8').trim().split('\n');
    assert.equal(written.length, 3);
    assert.deepEqual(written.map((l) => l.split(' ')[1]), ['ssh-ed25519', 'ecdsa-sha2-nistp256', 'ssh-rsa']);
    assert.equal(written[0], `github.com ${GITHUB_HOST_KEYS[0]}`);
  });
  it('explains a host key mismatch as a possible interception', () => {
    assert.match(describeFailure('No ED25519 host key is known for github.com and you have requested strict checking.\r\nHost key verification failed.').message, /did not prove it is GitHub/);
  });});

describe('hardening', () => {
  it('rejects remote hosts that ssh could read as an option', () => {
    for (const bad of ['-oProxyCommand=calc:owner/repo', 'ssh://-oProxyCommand=x/owner/repo', 'https://-x/owner/repo']) {
      assert.equal(parseRemote(bad), null, bad);
    }
    assert.ok(isSafeHost('github.com-work'));
    for (const bad of ['-x', '', 'a b', 'a;b', 'a$b']) assert.ok(!isSafeHost(bad), bad);
  });

  it('never runs a program from the current folder or a relative PATH entry', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitprofile-exec-'));
    const name = process.platform === 'win32' ? 'evilprog.exe' : 'evilprog';
    fs.writeFileSync(path.join(dir, name), 'x', { mode: 0o755 });
    const savedPath = process.env.PATH;
    const savedCwd = process.cwd();
    try {
      process.chdir(dir);
      process.env.PATH = `.${path.delimiter}${savedPath}`;
      assert.equal(resolveExecutable('evilprog'), 'evilprog', 'relative PATH entry must be ignored');
      process.env.PATH = `${dir}${path.delimiter}${savedPath}`;
      assert.equal(resolveExecutable('evilprog').toLowerCase(), path.join(dir, name).toLowerCase(), 'absolute PATH entry is used');
    } finally {
      process.chdir(savedCwd);
      process.env.PATH = savedPath;
    }
  });

  it('flags .env files and new token types, but not .env.example', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gitprofile-secrets-'));
    const g = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
    g('init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, '.env'), 'X=1\n');
    fs.writeFileSync(path.join(repo, '.env.example'), 'X=\n');
    fs.writeFileSync(path.join(repo, 'conf.js'), `const t = "npm_${'a'.repeat(36)}";\n`);
    g('add', '.');
    g('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'x');
    const files = findSecrets('main', repo).map((s) => s.file);
    assert.ok(files.includes('.env'), files.join(','));
    assert.ok(files.includes('conf.js'), files.join(','));
    assert.ok(!files.includes('.env.example'), files.join(','));
  });

  it('scans the whole unpushed history and reports deleted secrets too', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gitprofile-history-'));
    const g = (args, input) => spawnSync('git', args, { cwd: repo, input, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
    g(['init', '-q', '-b', 'main']);
    // Build a long history quickly: a token added and deleted in the oldest
    // commits, 600 harmless commits, then a key that is still in a file.
    const token = `npm_${'a'.repeat(36)}\n`;
    const key = `${'-----BEGIN '}OPENSSH PRIVATE KEY-----\nAAAA\n`;
    const blob = (text) => `data ${Buffer.byteLength(text)}\n${text}\n`;
    const commitHead = (n) => `commit refs/heads/main\ncommitter t <t@example.com> ${1700000000 + n} +0000\n${blob(`c${n}`)}`;
    let stream = `${commitHead(0)}M 644 inline old.txt\n${blob(token)}`;
    stream += `${commitHead(1)}D old.txt\n`;
    for (let n = 2; n < 602; n++) stream += `${commitHead(n)}M 644 inline filler.txt\n${blob(`line ${n}\n`)}`;
    stream += `${commitHead(602)}M 644 inline tip.txt\n${blob(key)}`;
    assert.equal(g(['fast-import', '--quiet'], stream).status, 0);

    const found = findSecrets('main', repo);
    const old = found.find((s) => s.file === 'old.txt');
    const tip = found.find((s) => s.file === 'tip.txt');
    assert.ok(old, `secret deleted 600 commits ago is reported: ${JSON.stringify(found)}`);
    assert.match(old.reason, /still in the history/);
    assert.ok(tip, `secret still in a file is reported: ${JSON.stringify(found)}`);
    assert.match(tip.reason, /contains a private key/);
    assert.ok(!found.some((s) => s.file === 'filler.txt'));
  });

  it('writes the ssh config atomically with no temp file left behind', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitprofile-sshcfg-'));
    const saved = process.env.GITPROFILE_SSH_DIR;
    process.env.GITPROFILE_SSH_DIR = dir;
    try {
      writeSshConfig('Host a\n');
      const backup = writeSshConfig('Host b\n');
      assert.equal(fs.readFileSync(sshConfigPath(), 'utf8'), 'Host b\n');
      assert.equal(fs.readFileSync(backup, 'utf8'), 'Host a\n');
      assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
    } finally {
      if (saved === undefined) delete process.env.GITPROFILE_SSH_DIR;
      else process.env.GITPROFILE_SSH_DIR = saved;
    }
  });
});