import { setCurrent } from '../services/profile.js';
import * as git from '../services/git.js';
import { log, style } from '../utils/terminal.js';

/**
 * gitprofile use <username> [--global]
 * Makes the profile current. Inside a repository it also sets that
 * repository's commit identity and links the repository to the profile.
 */
export async function useCommand(username, opts) {
  const profile = setCurrent(username);
  log.success(`Now using ${style.user(profile.username)} <${profile.email}>`);

  if (git.isRepo()) {
    git.setIdentity(profile, { scope: 'local' });
    git.setConfig('gitprofile.profile', profile.username);
    log.step(`This repository will commit as "${profile.name} <${profile.email}>" and push as ${profile.username}.`);
  } else {
    log.step('Not inside a repository: new pushes and connects will default to this profile.');
  }

  if (opts.global) {
    git.setIdentity(profile, { scope: 'global' });
    log.step(`Global git identity set to "${profile.name} <${profile.email}>".`);
  }
}
