import { requireProfile, removeProfile } from '../services/profile.js';
import * as ssh from '../services/ssh.js';
import * as git from '../services/git.js';
import { GitProfileError } from '../utils/errors.js';
import { log, style, askConfirm, isInteractive } from '../utils/terminal.js';

/** gitprofile remove <username> [-y]. SSH key files are never deleted. */
export async function removeCommand(username, opts) {
  const profile = requireProfile(username);

  if (!opts.yes) {
    if (!isInteractive()) {
      throw new GitProfileError(`Removing "${profile.username}" needs confirmation.`, { hint: 'Re-run with --yes.' });
    }
    const ok = await askConfirm(`Remove the profile "${profile.username}"? (SSH keys are kept)`, { defaultValue: false });
    if (!ok) {
      log.info('Nothing removed.');
      return;
    }
  }

  const { removed, newDefault } = removeProfile(profile.username);
  log.success(`Removed profile ${style.user(removed.username)}.`);

  const plan = ssh.planRemoveHostAlias(removed.username);
  if (plan) {
    const ok = await askConfirm(`Also remove the "Host ${ssh.hostAlias(removed.username)}" entry GitProfile added to ${ssh.sshConfigPath()}?`, {
      assumeYes: opts.yes,
      defaultValue: true,
    });
    if (ok) {
      const backup = ssh.writeSshConfig(plan.content);
      log.success('Removed the SSH alias.');
      if (backup) log.hint(`Backup of the previous file: ${backup}`);
    } else {
      log.info('SSH config left unchanged.');
    }
  }

  if (git.isRepo() && git.getConfig('gitprofile.profile')?.toLowerCase() === removed.username.toLowerCase()) {
    git.unsetConfig('gitprofile.profile');
    log.step('Unlinked this repository from the removed profile.');
  }

  log.step(`The SSH key was kept: ${removed.sshKey}`);
  if (newDefault) log.step(`Default profile is now ${style.user(newDefault.username)}.`);
}
