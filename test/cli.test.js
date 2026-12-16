// End-to-end tests: run the real CLI against real git, real ssh-keygen and a
// fake GitHub SSH endpoint (test/helpers/fake-github-ssh.mjs). Nothing here
// touches your real ~/.ssh, ~/.gitprofile or global git config.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(root, 'bin', 'gitprofile.js');
const FAKE = path.join(root, 'test', 'helpers', 'fake-github-ssh.mjs');

let tmp, env, gh, sshDir, home;

function cli(args, { cwd = tmp, extraEnv = {} } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, env: { ...env, ...extraEnv }, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

function gitIn(cwd, args) {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function commit(cwd, file, { as } = {}) {
  fs.writeFileSync(path.join(cwd, file), `${file} ${Date.now()}\n`);
  gitIn(cwd, ['add', file]);
  const id = as ? ['-c', `user.name=${as}`, '-c', `user.email=${as}`] : [];
  gitIn(cwd, [...id, 'commit', '-q', '-m', `add ${file}`]);
}

function bareRepo(owner, repo) {
  const p = path.join(gh, 'repos', owner, `${repo}.git`);
  fs.mkdirSync(p, { recursive: true });
  gitIn(p, ['init', '-q', '--bare']);
  return p;
}

function registerKey(username, keyPath) {
  const f = path.join(gh, 'keys.json');
  const keys = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  keys[keyPath] = username;
  fs.writeFileSync(f, JSON.stringify(keys));
}

const profiles = () => JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8'));
const lastLog = () => JSON.parse(fs.readFileSync(path.join(gh, 'log.jsonl'), 'utf8').trim().split('\n').pop());
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const keyOf = (u) => path.join(sshDir, `gitprofile_${u}_ed25519`);

const ORIGINAL_SSH_CONFIG = 'Host myserver\n  HostName example.org\n  User me\n';

describe('gitprofile CLI', () => {
  let work;
  let existingKeyHash;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gitprofile-test-'));
    home = path.join(tmp, 'home');
    sshDir = path.join(tmp, 'ssh');
    gh = path.join(tmp, 'github');
    fs.mkdirSync(sshDir);
    fs.mkdirSync(gh);
    const gitconfig = path.join(tmp, 'gitconfig');
    fs.writeFileSync(gitconfig, '[init]\n\tdefaultBranch = main\n');

    env = { ...process.env };
    for (const k of ['GIT_SSH', 'GIT_SSH_COMMAND', 'GIT_DIR', 'GIT_WORK_TREE']) delete env[k];
    Object.assign(env, {
      GITPROFILE_HOME: home,
      GITPROFILE_SSH_DIR: sshDir,
      GITPROFILE_SSH_BIN: JSON.stringify([process.execPath, FAKE]),
      FAKE_GH_DIR: gh,
      GIT_CONFIG_GLOBAL: gitconfig,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_SSH_VARIANT: 'ssh',
      GIT_TERMINAL_PROMPT: '0',
      NO_COLOR: '1',
    });

    // Pre-existing SSH setup that must survive untouched.
    fs.writeFileSync(path.join(sshDir, 'config'), ORIGINAL_SSH_CONFIG);
    fs.writeFileSync(path.join(sshDir, 'id_existing'), 'not a real key\n');
    existingKeyHash = sha256(path.join(sshDir, 'id_existing'));

    work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    gitIn(work, ['init', '-q']);
  });

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('shows the welcome screen and version', () => {
    const r = cli([]);
    assert.equal(r.code, 0);
    assert.match(r.out, /GITPROFILE/);
    assert.match(r.out, /gitprofile push \[username\]/);
    const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    assert.ok(cli(['version']).out.includes(`gitprofile v${version}`));
    assert.ok(cli(['--version']).out.includes(version));
  });

  it('1. adds two GitHub accounts with generated keys and SSH aliases', () => {
    let r = cli(['add', 'user1', '--email', 'user1@example.com', '--name', 'User One', '--generate', '--no-passphrase', '--yes']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Profile user1 added/);
    assert.match(r.out, /ssh-ed25519 /, 'prints the public key');
    assert.doesNotMatch(r.out, /PRIVATE KEY/, 'never prints the private key');

    r = cli(['add', 'user2', '--email', 'user2@example.com', '--generate', '--no-passphrase', '--yes']);
    assert.equal(r.code, 0, r.out);

    assert.ok(fs.existsSync(keyOf('user1')) && fs.existsSync(`${keyOf('user1')}.pub`));
    assert.ok(fs.existsSync(keyOf('user2')));
    const cfg = profiles();
    assert.equal(cfg.profiles.user1.email, 'user1@example.com');
    assert.equal(cfg.profiles.user1.name, 'User One');
    assert.equal(cfg.profiles.user2.name, 'user2', 'name defaults to username');
    assert.equal(cfg.defaultProfile, 'user1', 'first profile becomes the default');
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(path.join(home, 'config.json')).mode & 0o777, 0o600);
      assert.equal(fs.statSync(keyOf('user1')).mode & 0o777, 0o600);
    }

    const list = cli(['list']).out;
    assert.match(list, /1\. user1 \(Default, Current\)/);
    assert.match(list, /2\. user2/);
    assert.match(list, /Current Profile: user1/);

    registerKey('user1', keyOf('user1'));
    registerKey('user2', keyOf('user2'));
  });

  it('9. preserves the existing SSH config and keys', () => {
    const config = fs.readFileSync(path.join(sshDir, 'config'), 'utf8');
    assert.ok(config.startsWith(ORIGINAL_SSH_CONFIG), 'original content kept at the top');
    assert.match(config, /Host github\.com-user1\n  HostName github\.com\n  User git\n  IdentityFile .*gitprofile_user1_ed25519\n  IdentitiesOnly yes/);
    assert.match(config, /Host github\.com-user2/);
    assert.equal(sha256(path.join(sshDir, 'id_existing')), existingKeyHash);
    const backups = fs.readdirSync(sshDir).filter((f) => f.includes('.gitprofile-') && f.endsWith('.bak'));
    assert.ok(backups.length >= 1, 'a backup of the ssh config was made');
  });

  it('refuses duplicate profiles, reused keys and bad input', () => {
    let r = cli(['add', 'user1', '--email', 'x@example.com', '--generate', '--yes']);
    assert.equal(r.code, 1);
    assert.match(r.out, /already exists/);

    r = cli(['add', 'user9', '--email', 'x@example.com', '--key', keyOf('user1'), '--yes']);
    assert.equal(r.code, 1);
    assert.match(r.out, /already used by the profile "user1"/);

    r = cli(['add', 'bad_name', '--email', 'x@example.com']);
    assert.equal(r.code, 1);
    assert.match(r.out, /not a valid GitHub username/);

    r = cli(['add', 'user9', '--email', 'not-an-email']);
    assert.equal(r.code, 1);
    assert.match(r.out, /not a valid email/);

    r = cli(['add', 'user9']);
    assert.equal(r.code, 1, 'no terminal: missing email is an error, not a hang');
    assert.match(r.out, /--email/);

    r = cli(['add', 'user9', '--email', 'x@example.com', '--generate', '--yes']);
    assert.equal(r.code, 1, 'no terminal: never silently create a key without a passphrase');
    assert.match(r.out, /--no-passphrase/);
    assert.ok(!fs.existsSync(keyOf('user9')));

    r = cli(['add', 'user9', '--email', 'x@example.com', '--key', path.join(sshDir, 'nope')]);
    assert.equal(r.code, 1);
    assert.match(r.out, /SSH key not found/);
  });

  it('never edits a Host entry the user wrote', () => {
    const cfgFile = path.join(sshDir, 'config');
    fs.appendFileSync(cfgFile, '\nHost github.com-user4\n  HostName github.com\n  IdentityFile ~/.ssh/mine\n');
    const before = fs.readFileSync(cfgFile, 'utf8');
    const r = cli(['add', 'user4', '--email', 'u4@example.com', '--generate', '--no-passphrase', '--yes']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /leaving it unchanged/);
    assert.equal(fs.readFileSync(cfgFile, 'utf8'), before);
    assert.equal(cli(['remove', 'user4', '--yes']).code, 0);
  });

  it('does not change the SSH config without permission', () => {
    const cfgFile = path.join(sshDir, 'config');
    const before = fs.readFileSync(cfgFile, 'utf8');
    const r = cli(['add', 'user5', '--email', 'u5@example.com', '--generate', '--no-passphrase']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Skipped SSH config changes/);
    assert.equal(fs.readFileSync(cfgFile, 'utf8'), before);
    assert.equal(cli(['remove', 'user5', '--yes']).code, 0);
  });

  it('verifies SSH authentication and reports the GitHub account', () => {
    const r = cli(['verify', 'user1']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /recognises this key as user1/);
  });

  it('8. handles a missing repository on connect without changing the remote', () => {
    gitIn(work, ['remote', 'add', 'origin', 'https://github.com/user1/proj.git']);
    const r = cli(['connect', 'user1', 'user1/does-not-exist'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /Repository not found: user1\/does-not-exist/);
    assert.equal(gitIn(work, ['remote', 'get-url', 'origin']), 'https://github.com/user1/proj.git');
  });

  it('reports "no commits to push" in an empty repository', () => {
    const r = cli(['push', 'user1'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /no commits to push/);
  });

  it('3. pushes with the first account (HTTPS remote pushed over SSH)', () => {
    bareRepo('user1', 'proj');
    commit(work, 'a.txt', { as: 'someone@else.com' });
    const r = cli(['push', 'user1'], { cwd: work });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Pushed main to user1\/proj as user1/);
    assert.match(r.out, /authored as someone@else\.com/, 'warns about commits with another identity');
    assert.equal(lastLog().user, 'user1');
    const bare = path.join(gh, 'repos', 'user1', 'proj.git');
    assert.equal(gitIn(bare, ['rev-parse', 'main']), gitIn(work, ['rev-parse', 'main']));
    // Tracking ref and upstream were recorded like a normal `git push -u origin`.
    assert.equal(gitIn(work, ['rev-parse', 'origin/main']), gitIn(work, ['rev-parse', 'main']));
    assert.equal(gitIn(work, ['config', 'branch.main.remote']), 'origin');
    // Local identity was set for future commits.
    assert.equal(gitIn(work, ['config', '--local', 'user.email']), 'user1@example.com');

    const again = cli(['push', 'user1'], { cwd: work });
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /already up to date/);
  });

  it('10. commits use the correct author identity after switching', () => {
    commit(work, 'b.txt');
    assert.equal(gitIn(work, ['log', '-1', '--format=%an <%ae>']), 'User One <user1@example.com>');

    const r = cli(['use', 'user2'], { cwd: work });
    assert.equal(r.code, 0, r.out);
    commit(work, 'c.txt');
    assert.equal(gitIn(work, ['log', '-1', '--format=%an <%ae>']), 'user2 <user2@example.com>');
  });

  it('2. switches between accounts', () => {
    assert.match(cli(['current']).out, /Current Profile: user2/);
    const inRepo = cli(['current'], { cwd: work }).out;
    assert.match(inRepo, /Push would use : user2 \(from repository\)/);
    assert.equal(cli(['use', 'user1']).code, 0);
    assert.match(cli(['current']).out, /Current Profile: user1/);
    // The repository stays linked to user2 until switched there.
    assert.match(cli(['current'], { cwd: work }).out, /Push would use : user2/);
  });

  it('reports missing write access for an account that is not a collaborator', () => {
    const r = cli(['push', 'user2'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /"user2" does not have write access to user1\/proj/);
  });

  it('4. pushes with the second account', () => {
    fs.writeFileSync(path.join(gh, 'access.json'), JSON.stringify({ 'user1/proj': ['user2'] }));
    let r = cli(['push', 'user2'], { cwd: work });
    assert.equal(r.code, 0, r.out);
    assert.equal(lastLog().user, 'user2');

    // Connect a second repository owned by user2 through its SSH alias.
    bareRepo('user2', 'other');
    const repo2 = path.join(tmp, 'work2');
    fs.mkdirSync(repo2);
    gitIn(repo2, ['init', '-q']);
    r = cli(['connect', 'user2', 'https://github.com/user2/other'], { cwd: repo2 });
    assert.equal(r.code, 0, r.out);
    assert.equal(gitIn(repo2, ['remote', 'get-url', 'origin']), 'git@github.com-user2:user2/other.git');
    commit(repo2, 'x.txt');
    assert.equal(gitIn(repo2, ['log', '-1', '--format=%ae']), 'user2@example.com');

    r = cli(['push'], { cwd: repo2 });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /as user2 \(profile from repository\)/);
    const log = lastLog();
    assert.equal(log.user, 'user2');
    assert.equal(log.host, 'github.com-user2');
    assert.equal(gitIn(path.join(gh, 'repos', 'user2', 'other.git'), ['rev-parse', 'main']), gitIn(repo2, ['rev-parse', 'HEAD']));
  });

  it('pushes using a nickname instead of the username', () => {
    let r = cli(['alias', 'user2', 'work']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /work is now a nickname for user2/);
    assert.match(cli(['list']).out, /user2 aka work/);
    assert.match(cli(['alias']).out, /work\s+→ user2/);

    commit(work, 'nick.txt');
    r = cli(['push', 'work'], { cwd: work });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /as user2/);
    assert.equal(lastLog().user, 'user2');
    assert.equal(cli(['verify', 'work']).code, 0, 'other commands accept nicknames too');

    r = cli(['alias', 'user1', 'work']);
    assert.equal(r.code, 1);
    assert.match(r.out, /already a nickname for user2/);
    r = cli(['alias', 'user1', 'user2']);
    assert.equal(r.code, 1);
    assert.match(r.out, /already the username/);
    r = cli(['alias', 'user1', 'bad_nick']);
    assert.equal(r.code, 1);
    assert.match(r.out, /not a valid nickname/);
    r = cli(['add', 'work', '--email', 'x@example.com', '--generate', '--yes']);
    assert.equal(r.code, 1);
    assert.match(r.out, /already a nickname for user2/);

    // A rejected --alias must leave everything as it was: no profile, no key.
    const addWith = (user, alias) =>
      cli(['add', user, '--email', `${user}@example.com`, '--generate', '--no-passphrase', '--no-ssh-config', '--yes', '--alias', alias]);
    for (const [user, alias, message] of [
      ['bob', 'not valid!', /not a valid nickname/],
      ['amy', 'user1', /already taken by user1/],
      ['amy', 'Amy', /same as the username/],
    ]) {
      r = addWith(user, alias);
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, message);
      assert.doesNotMatch(r.out, /Profile .* added/);
      assert.equal(profiles().profiles[user], undefined, `${user} must not be saved`);
      assert.ok(!fs.existsSync(keyOf(user)), `no key is generated for ${user}`);
    }

    r = cli(['alias', '--remove', 'work']);
    assert.equal(r.code, 0, r.out);
    r = cli(['push', 'work'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /No profile or nickname named "work"/);
  });

  it('supports an explicit branch and rejects invalid ones', () => {
    gitIn(work, ['branch', 'feature/x']);
    let r = cli(['push', 'user2', 'feature/x'], { cwd: work });
    assert.equal(r.code, 0, r.out);
    assert.equal(
      gitIn(path.join(gh, 'repos', 'user1', 'proj.git'), ['rev-parse', 'feature/x']),
      gitIn(work, ['rev-parse', 'feature/x']),
    );

    r = cli(['push', 'user2', 'no-such-branch'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /Branch "no-such-branch" does not exist/);

    r = cli(['push', 'user2', '--upload-pack=evil'], { cwd: work });
    assert.equal(r.code, 1);
  });

  it('refuses to push private keys and tokens', () => {
    const before = gitIn(work, ['rev-parse', 'HEAD']);
    // A blocked push must not change who the repository commits as.
    gitIn(work, ['config', 'user.email', 'unchanged@example.com']);
    const keyHeader = '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----';
    const keyFooter = '-----END ' + 'OPENSSH PRIVATE KEY-----';

    fs.writeFileSync(path.join(work, 'leak.txt'), `${keyHeader}\nAAAA\n${keyFooter}\n`);
    gitIn(work, ['add', 'leak.txt']);
    gitIn(work, ['commit', '-q', '-m', 'oops']);
    let r = cli(['push', 'user2'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /private key or token: leak\.txt/);
    assert.equal(gitIn(work, ['config', 'user.email']), 'unchanged@example.com', 'identity is not changed by a blocked push');

    gitIn(work, ['rm', '-q', 'leak.txt']);
    gitIn(work, ['commit', '-q', '-m', 'remove it again']);
    r = cli(['push', 'user2'], { cwd: work });
    assert.equal(r.code, 1, 'a key deleted in a later commit is still in the history');
    assert.match(r.out, /still in the history/);

    gitIn(work, ['reset', '-q', '--hard', before]);
    fs.writeFileSync(path.join(work, 'settings.txt'), `token=ghp_${'a1B2'.repeat(9)}\n`);
    gitIn(work, ['add', 'settings.txt']);
    gitIn(work, ['commit', '-q', '-m', 'token']);
    r = cli(['push', 'user2'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /settings\.txt/);

    gitIn(work, ['reset', '-q', '--hard', before]);
    fs.writeFileSync(path.join(work, 'id_ed25519'), 'not really a key\n');
    gitIn(work, ['add', 'id_ed25519']);
    gitIn(work, ['commit', '-q', '-m', 'key file']);
    r = cli(['push', 'user2'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /id_ed25519 \(file name looks like a private key\)/);

    gitIn(work, ['switch', '-q', '-c', 'fixtures']);
    r = cli(['push', 'user2', 'fixtures', '--allow-secrets'], { cwd: work });
    assert.equal(r.code, 0, r.out);
    gitIn(work, ['switch', '-q', 'main']);
    gitIn(work, ['reset', '-q', '--hard', before]);
  });

  it('rejects unknown profiles', () => {
    const r = cli(['push', 'ghost'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /No profile or nickname named "ghost"/);
    assert.match(r.out, /Known profiles: user1, user2/);
  });

  it('7. handles authentication errors', () => {
    let r = cli(['add', 'user3', '--email', 'u3@example.com', '--generate', '--no-passphrase', '--yes', '--alias', 'temp']);
    assert.match(r.out, /Nickname temp added/);
    assert.equal(r.code, 0, r.out);

    // Key not on any GitHub account.
    r = cli(['push', 'user3'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /Authentication failed: GitHub did not accept the SSH key for "user3"/);
    assert.match(r.out, /github\.com\/settings\/ssh\/new/);

    // Key added to the wrong GitHub account: refuse instead of pushing as someone else.
    registerKey('user1', keyOf('user3'));
    r = cli(['push', 'user3'], { cwd: work });
    assert.equal(r.code, 1);
    assert.match(r.out, /logs in to GitHub as "user1", not "user3"/);
    assert.notEqual(gitIn(work, ['config', 'user.email']), 'u3@example.com', 'identity is not changed by a failed push');

    r = cli(['verify', 'user3']);
    assert.equal(r.code, 1);
  });

  it('reports network problems', () => {
    const r = cli(['push', 'user2'], { cwd: work, extraEnv: { FAKE_GH_OFFLINE: '1' } });
    assert.equal(r.code, 1);
    assert.match(r.out, /Could not reach GitHub/);
  });

  it('refuses non-GitHub remotes', () => {
    const other = path.join(tmp, 'work3');
    fs.mkdirSync(other);
    gitIn(other, ['init', '-q']);
    commit(other, 'f.txt', { as: 'u@example.com' });
    gitIn(other, ['remote', 'add', 'origin', 'https://gitlab.com/someone/thing.git']);
    const r = cli(['push', 'user1'], { cwd: other });
    assert.equal(r.code, 1);
    assert.match(r.out, /does not point at github\.com/);
  });

  it('5. changes the default account', () => {
    const r = cli(['default', 'user2']);
    assert.equal(r.code, 0, r.out);
    assert.equal(profiles().defaultProfile, 'user2');
    assert.match(cli(['list']).out, /2\. user2 \(Default\)/);
  });

  it('6. removes an account but keeps its key, and cleans its SSH alias', () => {
    let r = cli(['remove', 'user3']);
    assert.equal(r.code, 1, 'no terminal and no --yes: refuses');
    assert.match(r.out, /--yes/);

    r = cli(['remove', 'user3', '--yes']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Removed profile user3/);
    assert.ok(fs.existsSync(keyOf('user3')), 'key file is kept');
    assert.doesNotMatch(cli(['alias']).out, /temp/, 'nicknames go with the removed profile');
    assert.equal(profiles().profiles.user3, undefined);
    const config = fs.readFileSync(path.join(sshDir, 'config'), 'utf8');
    assert.doesNotMatch(config, /github\.com-user3/);
    assert.match(config, /github\.com-user1/);
    assert.ok(config.startsWith(ORIGINAL_SSH_CONFIG));

    r = cli(['remove', 'user2', '--yes']);
    assert.equal(r.code, 0);
    assert.equal(profiles().defaultProfile, 'user1', 'default moves to a remaining profile');
  });
});
