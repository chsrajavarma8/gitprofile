import { getCurrent, getDefault } from '../services/profile.js';
import { resolveProfile } from '../services/resolve.js';
import * as git from '../services/git.js';
import { log, style } from '../utils/terminal.js';

export async function currentCommand() {
  const current = getCurrent();
  const def = getDefault();
  if (!current && !def) {
    log.info('You have no GitHub profiles yet.');
    log.plain(`Add one with: ${style.cmd('gitprofile add <your-github-username>')}`);
    return;
  }

  log.plain(`Current Profile: ${current ? `${style.user(current.username)} <${current.email}>` : style.dim('none')}`);
  log.plain(`Default Profile: ${def ? style.user(def.username) : style.dim('none')}`);

  if (!git.isRepo()) return;

  const { profile, source } = resolveProfile();
  const identity = git.effectiveIdentity();
  const linked = git.getConfig('gitprofile.profile');
  const branch = git.currentBranch();
  const remote = (branch && git.upstreamRemote(branch)) || 'origin';
  const url = git.remoteUrl(remote, { push: true });

  log.plain();
  log.plain(style.bold('This repository:'));
  log.plain(`  Linked profile : ${linked ? style.user(linked) : style.dim('not linked (run gitprofile connect <username>)')}`);
  log.plain(`  Push would use : ${style.user(profile.username)} ${style.dim(`(from ${source})`)}`);
  log.plain(`  Commit identity: ${identity.name || '?'} <${identity.email || '?'}>`);
  log.plain(`  Remote ${remote.padEnd(8)}: ${url || style.dim('not set')}`);

  if (identity.email && identity.email.toLowerCase() !== profile.email.toLowerCase()) {
    log.warn(`Commits here use ${identity.email}, but ${profile.username}'s email is ${profile.email}.`);
    log.hint(`Fix it with: gitprofile use ${profile.username}`);
  }
}
