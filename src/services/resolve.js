import { getProfile, getCurrent, getDefault, requireProfile, listProfiles } from './profile.js';
import { getConfig, isRepo } from './git.js';
import { GitProfileError } from '../utils/errors.js';

/**
 * Pick the profile a command should act as. Order:
 *   1. the username typed on the command line
 *   2. the profile this repository was connected to (gitprofile connect / use)
 *   3. the current profile (gitprofile use)
 *   4. the default profile (gitprofile default)
 * Returns { profile, source }.
 */
export function resolveProfile(username, { cwd } = {}) {
  if (username) return { profile: requireProfile(username), source: 'argument' };

  if (isRepo(cwd)) {
    const linked = getConfig('gitprofile.profile', { cwd });
    if (linked) {
      const profile = getProfile(linked);
      if (profile) return { profile, source: 'repository' };
    }
  }
  const current = getCurrent();
  if (current) return { profile: current, source: 'current' };
  const def = getDefault();
  if (def) return { profile: def, source: 'default' };

  throw new GitProfileError(
    listProfiles().length ? 'No profile selected.' : 'You have no GitHub profiles yet.',
    { hint: 'Add one with: gitprofile add <your-github-username>' },
  );
}
