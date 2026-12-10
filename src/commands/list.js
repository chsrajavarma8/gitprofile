import fs from 'node:fs';
import { listProfiles, getDefault, getCurrent, aliasesOf } from '../services/profile.js';
import { log, style } from '../utils/terminal.js';

export async function listCommand(opts = {}) {
  const profiles = listProfiles();
  if (!profiles.length) {
    log.info('You have no GitHub profiles yet.');
    log.plain(`Add one with: ${style.cmd('gitprofile add <your-github-username>')}`);
    return;
  }
  const def = getDefault();
  const current = getCurrent();
  const same = (a, b) => a && b && a.username.toLowerCase() === b.username.toLowerCase();

  log.plain('Your GitHub Profiles:');
  log.plain();
  profiles.forEach((p, i) => {
    const tags = [same(p, def) && 'Default', same(p, current) && 'Current'].filter(Boolean);
    const tagText = tags.length ? ` ${style.tag(`(${tags.join(', ')})`)}` : '';
    const nick = aliasesOf(p).length ? style.dim(` aka ${aliasesOf(p).join(', ')}`) : '';
    log.plain(`${i + 1}. ${style.user(p.username)}${nick}${tagText}`);
    if (opts.verbose !== false) {
      log.plain(style.dim(`   ${p.name} <${p.email}>`));
      const missing = fs.existsSync(p.sshKey) ? '' : '  [missing!]';
      log.plain(style.dim(`   key: ${p.sshKey}${missing}`));
    }
  });
  log.plain();
  log.plain(`Current Profile: ${current ? style.user(current.username) : style.dim('none')}`);
}
