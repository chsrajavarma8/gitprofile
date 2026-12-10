#!/usr/bin/env node
// A stand-in for `ssh git@github.com` used by the integration tests.
// It behaves like GitHub's SSH endpoint closely enough to exercise
// GitProfile end to end without network access or real accounts:
//
//   FAKE_GH_DIR/keys.json    { "<private key path>": "<github username>" }
//   FAKE_GH_DIR/access.json  { "owner/repo": ["collaborator", ...] } (owners always have access)
//   FAKE_GH_DIR/repos/<owner>/<repo>.git   bare repositories
//   FAKE_GH_DIR/log.jsonl    one line per authenticated connection
//   FAKE_GH_OFFLINE=1        simulate no network
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = process.env.FAKE_GH_DIR;
const args = process.argv.slice(2);
let key = null;
let dest = null;
let probe = false;
const command = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '-i') key = args[++i];
  else if (['-o', '-F', '-p', '-l'].includes(a)) i++;
  else if (a === '-G') probe = true;
  else if (a.startsWith('-') && !dest) continue;
  else if (!dest) dest = a;
  else command.push(a);
}

const host = (dest || '').replace(/^[^@]*@/, '');
const realHost = host.startsWith('github.com-') ? 'github.com' : host;

if (probe) {
  console.log(`hostname ${realHost}`);
  process.exit(0);
}
if (process.env.FAKE_GH_OFFLINE === '1' || realHost !== 'github.com') {
  console.error(`ssh: Could not resolve hostname ${host}: No such host is known.`);
  process.exit(255);
}

const readJson = (f, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  } catch {
    return fallback;
  }
};
const norm = (p) => {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
};
const keys = Object.fromEntries(Object.entries(readJson('keys.json', {})).map(([k, v]) => [norm(k), v]));
const user = key ? keys[norm(key)] : undefined;
if (!user) {
  console.error('git@github.com: Permission denied (publickey).');
  process.exit(255);
}

const cmd = command.join(' ');
fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ user, key, host, cmd }) + '\n');

if (!cmd) {
  console.error(`Hi ${user}! You've successfully authenticated, but GitHub does not provide shell access.`);
  process.exit(1);
}

const m = cmd.match(/^(git-receive-pack|git-upload-pack) '\/?([^/']+)\/([^/']+?)(?:\.git)?'$/);
if (!m) {
  console.error(`fake-github: unsupported command ${cmd}`);
  process.exit(1);
}
const [, service, owner, repo] = m;
const bare = path.join(dir, 'repos', owner, `${repo}.git`);
if (!fs.existsSync(bare)) {
  console.error('ERROR: Repository not found.');
  process.exit(1);
}
if (service === 'git-receive-pack') {
  const collaborators = (readJson('access.json', {})[`${owner}/${repo}`] || []).map((u) => u.toLowerCase());
  if (owner.toLowerCase() !== user.toLowerCase() && !collaborators.includes(user.toLowerCase())) {
    console.error(`ERROR: Permission to ${owner}/${repo}.git denied to ${user}.`);
    process.exit(1);
  }
}
const result = spawnSync('git', [service.replace('git-', ''), bare], { stdio: 'inherit' });
process.exit(result.status ?? 1);
