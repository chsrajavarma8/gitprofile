import { addAlias, removeAlias, listProfiles, aliasesOf } from '../services/profile.js';
import { GitProfileError } from '../utils/errors.js';
import { log, style } from '../utils/terminal.js';

/**
 * gitprofile alias                       list nicknames
 * gitprofile alias <username> <nickname> add a nickname
 * gitprofile alias --remove <nickname>   remove a nickname
 */
export async function aliasCommand(name, nickname, opts) {
  if (opts.remove) {
    if (!name) throw new GitProfileError('Say which nickname to remove.', { hint: 'For example: gitprofile alias --remove work' });
    const profile = removeAlias(name);
    log.success(`Removed the nickname ${style.tag(name)} from ${style.user(profile.username)}.`);
    return;
  }

  if (!name) {
    const withAliases = listProfiles().filter((p) => aliasesOf(p).length);
    if (!withAliases.length) {
      log.info('You have no nicknames yet.');
      log.plain(`Add one with: ${style.cmd('gitprofile alias <username> <nickname>')}  (for example: gitprofile alias my-username work)`);
      return;
    }
    log.plain('Your nicknames:');
    log.plain();
    for (const p of withAliases) {
      for (const a of aliasesOf(p)) log.plain(`  ${style.tag(a.padEnd(16))} → ${style.user(p.username)}`);
    }
    return;
  }

  if (!nickname) {
    throw new GitProfileError('Give the nickname too.', { hint: `For example: gitprofile alias ${name} work` });
  }
  const { profile, added } = addAlias(name, nickname);
  if (added) log.success(`${style.tag(nickname)} is now a nickname for ${style.user(profile.username)}.`);
  else log.info(`${style.tag(nickname)} is already a nickname for ${style.user(profile.username)}.`);
  log.plain(`Use it anywhere a username goes, for example: ${style.cmd(`gitprofile push ${nickname}`)}`);
}
