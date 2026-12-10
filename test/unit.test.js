import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isValidUsername, isValidEmail, parseRemote, assertBranchShape } from '../src/utils/validation.js';
import { describeFailure } from '../src/utils/errors.js';
import { gitSshCommand, buildHostBlock } from '../src/services/ssh.js';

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
  it('builds a marked Host block', () => {
    const block = buildHostBlock({ username: 'Octo-Cat', sshKey: '/home/me/.ssh/k' });
    assert.equal(
      block,
      '# >>> gitprofile: octo-cat >>>\nHost github.com-octo-cat\n  HostName github.com\n  User git\n  IdentityFile /home/me/.ssh/k\n  IdentitiesOnly yes\n# <<< gitprofile: octo-cat <<<',
    );
  });
});
