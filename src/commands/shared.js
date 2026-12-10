import * as ssh from '../services/ssh.js';
import { log, style, askConfirm } from '../utils/terminal.js';

/**
 * Add (or update) the `Host github.com-<username>` alias in ~/.ssh/config.
 * Always asks first, keeps a backup, and never touches a Host entry the user
 * wrote themselves.
 */
export async function configureHostAlias(profile, { assumeYes = false } = {}) {
  const plan = ssh.planHostAlias(profile);
  const file = ssh.sshConfigPath();

  if (plan.action === 'none') {
    log.info(`SSH alias ${style.tag(plan.alias)} is already configured.`);
    return true;
  }
  if (plan.action === 'conflict') {
    log.warn(`You already have "Host ${plan.alias}" in ${file}; leaving it unchanged.`);
    log.hint('Make sure it points at this profile\'s key, or remove it and run "gitprofile add" again.');
    return false;
  }

  const verb = { create: 'Create', append: 'Add to', replace: 'Update the GitProfile entry in' }[plan.action];
  log.plain();
  log.plain(`GitProfile can add this SSH alias so ${style.cmd(`git@${plan.alias}:owner/repo.git`)} URLs use this account's key:`);
  log.plain(style.dim(ssh.buildHostBlock(profile).replace(/^/gm, '    ')));
  const ok = await askConfirm(`${verb} ${file}? (a backup is kept)`, { assumeYes, defaultValue: true });
  if (!ok) {
    log.info('Skipped SSH config changes. Pushing still works: gitprofile passes the key to git directly.');
    return false;
  }
  const backup = ssh.writeSshConfig(plan.content);
  log.success(`SSH alias ${style.tag(plan.alias)} configured in ${style.path(file)}`);
  if (backup) log.hint(`Backup of the previous file: ${backup}`);
  return true;
}
