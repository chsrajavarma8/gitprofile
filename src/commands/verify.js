import fs from 'node:fs';
import { resolveProfile } from '../services/resolve.js';
import * as ssh from '../services/ssh.js';
import { GitProfileError } from '../utils/errors.js';
import { log, style } from '../utils/terminal.js';

export function requireKey(profile) {
  if (!profile.sshKey || !fs.existsSync(profile.sshKey)) {
    throw new GitProfileError(`The SSH key for "${profile.username}" is missing: ${profile.sshKey}`, {
      hint: `Restore the key file, or run "gitprofile remove ${profile.username}" and add the profile again.`,
    });
  }
}

/**
 * Check that GitHub accepts this profile's key AND that the key belongs to
 * the same GitHub account (a key added to the wrong account is a common
 * mistake that would otherwise push as someone else).
 */
export function assertAuthenticatesAs(profile, { host = 'github.com' } = {}) {
  requireKey(profile);
  const result = ssh.testAuthentication(profile, { host });
  if (!result.ok) throw new GitProfileError(result.message, { hint: result.hint });
  if (result.githubUser.toLowerCase() !== profile.username.toLowerCase()) {
    throw new GitProfileError(
      `The key for "${profile.username}" logs in to GitHub as "${result.githubUser}", not "${profile.username}".`,
      {
        hint: `Remove the key from ${result.githubUser}'s GitHub settings and add ${ssh.publicKeyPath(profile.sshKey)} to ${profile.username}'s account instead.`,
      },
    );
  }
  return result;
}

export async function verifyCommand(username) {
  const { profile } = resolveProfile(username);
  log.step(`Connecting to GitHub with ${profile.sshKey} ...`);
  assertAuthenticatesAs(profile);
  log.success(`SSH authentication works: GitHub recognises this key as ${style.user(profile.username)}.`);
}
