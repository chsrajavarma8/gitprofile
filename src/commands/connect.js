import { requireProfile } from '../services/profile.js';
import * as git from '../services/git.js';
import * as ssh from '../services/ssh.js';
import { GitProfileError, describeFailure } from '../utils/errors.js';
import { parseRemote, isGitHubHost, assertRemoteName } from '../utils/validation.js';
import { log, style } from '../utils/terminal.js';
import { requireKey, assertAuthenticatesAs } from './verify.js';

/** Resolve a remote URL or owner/repo to { owner, repo } on GitHub, or throw. */
export function githubTarget(value, what) {
  const target = parseRemote(value);
  if (!target) {
    throw new GitProfileError(`${what} "${value}" is not a GitHub repository.`, {
      hint: 'Use owner/repo, https://github.com/owner/repo.git or git@github.com:owner/repo.git',
    });
  }
  if (target.protocol === 'slug') return { ...target, sshHost: null };
  const onGitHub =
    isGitHubHost(target.host) || (target.protocol === 'ssh' && isGitHubHost(ssh.resolveSshHost(target.host)));
  if (!onGitHub) {
    throw new GitProfileError(`${what} "${value}" does not point at github.com.`, {
      hint: 'GitProfile manages GitHub accounts only.',
    });
  }
  return { ...target, sshHost: target.protocol === 'ssh' ? target.host : null };
}

/**
 * gitprofile connect <username> [repo] [--remote <name>] [--https] [--no-verify]
 * Links this repository to a profile: checks the repository exists and is
 * reachable with that account, then points the remote at it.
 */
export async function connectCommand(username, repoArg, opts) {
  git.requireRepo();
  const profile = requireProfile(username);
  const remote = assertRemoteName(opts.remote || 'origin');
  const transport = opts.https ? 'https' : 'ssh';

  let target;
  if (repoArg) {
    target = githubTarget(repoArg, 'Repository');
  } else {
    const url = git.remoteUrl(remote);
    if (!url) {
      throw new GitProfileError(`This repository has no remote named "${remote}".`, {
        hint: `Tell GitProfile which GitHub repository to use: gitprofile connect ${profile.username} owner/repo`,
      });
    }
    target = githubTarget(url, `Remote "${remote}"`);
  }
  const slug = `${target.owner}/${target.repo}`;

  if (transport === 'ssh') requireKey(profile);

  if (opts.verify !== false) {
    log.step(`Checking that ${slug} exists and ${profile.username} can reach it ...`);
    let check;
    if (transport === 'ssh') {
      assertAuthenticatesAs(profile);
      check = git.lsRemote(`git@github.com:${slug}.git`, { env: { GIT_SSH_COMMAND: ssh.gitSshCommand(profile.sshKey) } });
    } else {
      check = git.lsRemote(`https://${profile.username}@github.com/${slug}.git`);
    }
    if (check.status !== 0) {
      const f = describeFailure(check.output, {
        username: profile.username,
        repo: slug,
        keyPath: profile.sshKey,
        publicKeyPath: ssh.publicKeyPath(profile.sshKey),
      });
      throw new GitProfileError(f.message, { hint: f.hint });
    }
    log.success(`Repository ${style.bold(slug)} found.`);
  }

  const newUrl =
    transport === 'https'
      ? `https://${profile.username}@github.com/${slug}.git`
      : ssh.hostAliasConfigured(profile.username)
        ? `git@${ssh.hostAlias(profile.username)}:${slug}.git`
        : `git@github.com:${slug}.git`;

  const oldUrl = git.remoteUrl(remote);
  git.setRemoteUrl(remote, newUrl);
  git.setConfig('gitprofile.profile', profile.username);
  git.setConfig('gitprofile.transport', transport);
  git.setIdentity(profile, { scope: 'local' });

  log.success(`Connected this repository to ${style.user(profile.username)}.`);
  if (oldUrl && oldUrl !== newUrl) log.step(`Remote "${remote}": ${style.dim(oldUrl)} → ${newUrl}`);
  else log.step(`Remote "${remote}": ${newUrl}`);
  log.step(`Commits here will use "${profile.name} <${profile.email}>".`);
  if (git.getAllConfig(`remote.${remote}.pushurl`).length) {
    log.warn(`Remote "${remote}" also has a separate pushurl configured; git pushes there. Remove it with: git config --unset-all remote.${remote}.pushurl`);
  }
  if (transport === 'https') {
    log.hint('HTTPS pushes sign in through your Git credential manager; the username in the URL tells it which account to use.');
  }
  log.plain(`Push with: ${style.cmd('gitprofile push')}  ${style.dim(`(or gitprofile push ${profile.username})`)}`);
}
