import { resolveProfile } from '../services/resolve.js';
import * as git from '../services/git.js';
import * as ssh from '../services/ssh.js';
import { GitProfileError, describeFailure } from '../utils/errors.js';
import { assertBranchShape, assertRemoteName } from '../utils/validation.js';
import { log, style } from '../utils/terminal.js';
import { requireKey, assertAuthenticatesAs } from './verify.js';
import { githubTarget } from './connect.js';

/**
 * gitprofile push [username] [branch] [--remote <name>] [--https|--ssh]
 *                 [--force-with-lease] [--no-verify]
 */
export async function pushCommand(usernameArg, branchArg, opts) {
  git.requireRepo();
  const { profile, source } = resolveProfile(usernameArg);

  if (!git.hasCommits()) {
    throw new GitProfileError('There are no commits to push yet.', {
      hint: `Create one first: gitprofile use ${profile.username}, then git add . and git commit -m "First commit"`,
    });
  }

  const branch = branchArg || git.currentBranch();
  if (!branch) {
    throw new GitProfileError('You are not on a branch (detached HEAD).', {
      hint: `Name the branch to push: gitprofile push ${profile.username} <branch>`,
    });
  }
  assertBranchShape(branch);
  if (!git.isValidBranchName(branch)) throw new GitProfileError(`"${branch}" is not a valid branch name.`);
  if (!git.localBranchExists(branch)) {
    throw new GitProfileError(`Branch "${branch}" does not exist in this repository.`, {
      hint: 'List your branches with "git branch".',
    });
  }

  const remote = assertRemoteName(opts.remote || git.upstreamRemote(branch) || 'origin');
  if (!git.remoteNames().includes(remote)) {
    throw new GitProfileError(`This repository has no remote named "${remote}".`, {
      hint: `Link it to GitHub with: gitprofile connect ${profile.username} owner/repo`,
    });
  }
  const target = githubTarget(git.remoteUrl(remote, { push: true }), `Remote "${remote}"`);
  const slug = `${target.owner}/${target.repo}`;
  const transport = opts.https ? 'https' : opts.ssh ? 'ssh' : git.getConfig('gitprofile.transport') || 'ssh';

  log.step(`Pushing ${style.bold(branch)} to ${style.bold(slug)} as ${style.user(profile.username)} ${style.dim(`(profile from ${source})`)}`);

  const secrets = git.findSecrets(branch);
  if (secrets.length && !opts.allowSecrets) {
    const list = secrets.slice(0, 10).map((s) => `${s.file} (${s.reason})`).join('; ');
    throw new GitProfileError(`Stopped: the commits you are pushing contain what looks like a private key or token: ${list}.`, {
      hint: 'Nothing was pushed. Remove the file from your commits (git rm --cached <file>, add it to .gitignore, then fix the commit, e.g. git commit --amend). If it really is safe (for example a test fixture), push with --allow-secrets.',
    });
  }

  const foreign = git.unpushedAuthorEmails(branch).filter((e) => e.toLowerCase() !== profile.email.toLowerCase());
  if (foreign.length) {
    log.warn(`Some commits being pushed were authored as ${foreign.join(', ')}, not ${profile.email}.`);
    log.hint('GitHub shows them under that email. To re-author the last commit: git commit --amend --reset-author --no-edit');
  }

  const upstreamFlag = git.upstreamRemote(branch) ? [] : ['-u'];
  const extra = opts.forceWithLease ? ['--force-with-lease'] : [];
  const refspec = `refs/heads/${branch}:refs/heads/${branch}`;
  const ctx = { username: profile.username, repo: slug, branch, keyPath: profile.sshKey, publicKeyPath: ssh.publicKeyPath(profile.sshKey) };
  let result;

  if (transport === 'https') {
    if (target.protocol !== 'https') {
      throw new GitProfileError(`Remote "${remote}" uses SSH, but HTTPS was requested.`, {
        hint: `Switch it with: gitprofile connect ${profile.username} --https`,
      });
    }
    result = await git.gitStreaming(['push', ...upstreamFlag, ...extra, remote, refspec]);
  } else {
    requireKey(profile);
    const mode = ssh.keyPermissionProblem(profile.sshKey);
    if (mode) {
      ssh.restrictKeyPermissions(profile.sshKey);
      log.info(`Tightened permissions on ${profile.sshKey} from ${mode} to 600.`);
    }
    // Confirm which GitHub account this key logs in as before anything is sent.
    if (opts.verify !== false) assertAuthenticatesAs(profile, { host: target.sshHost || 'github.com' });

    const env = { GIT_SSH_COMMAND: ssh.gitSshCommand(profile.sshKey) };
    if (target.sshHost) {
      result = await git.gitStreaming(['push', ...upstreamFlag, ...extra, remote, refspec], { env });
    } else {
      // HTTPS remote, pushed over SSH: send to the SSH URL, then update tracking refs ourselves.
      const sha = git.branchSha(branch);
      result = await git.gitStreaming(['push', ...extra, `git@github.com:${slug}.git`, refspec], { env });
      if (result.status === 0) git.recordPushToRemote(remote, branch, sha);
    }
  }

  if (result.status !== 0) {
    const f = describeFailure(result.output, ctx);
    throw new GitProfileError(`Push failed. ${f.message}`, { hint: f.hint });
  }

  // Only now that the push worked: future commits in this repository use the
  // profile's identity. A blocked or failed push leaves the repository as it was.
  git.setIdentity(profile, { scope: 'local' });

  if (/Everything up-to-date/i.test(result.output)) {
    log.success(`Nothing new to push: ${slug} ${branch} is already up to date.`);
  } else {
    log.success(`Pushed ${style.bold(branch)} to ${style.bold(slug)} as ${style.user(profile.username)}.`);
  }
}
