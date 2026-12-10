import fs from 'node:fs';
import { Command } from 'commander';
import { GitProfileError } from './utils/errors.js';
import { log, welcome } from './utils/terminal.js';
import { addCommand } from './commands/add.js';
import { useCommand } from './commands/use.js';
import { pushCommand } from './commands/push.js';
import { listCommand } from './commands/list.js';
import { currentCommand } from './commands/current.js';
import { removeCommand } from './commands/remove.js';
import { defaultCommand } from './commands/default.js';
import { connectCommand } from './commands/connect.js';
import { verifyCommand } from './commands/verify.js';
import { aliasCommand } from './commands/alias.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const VERSION = pkg.version;

export function buildProgram() {
  const program = new Command();
  program
    .name('gitprofile')
    .description('Manage multiple GitHub accounts and push with the right one.')
    .version(VERSION, '-v, --version', 'show the version')
    .showHelpAfterError('(run "gitprofile help" for usage)');

  program
    .command('add')
    .description('add a GitHub account with its email and SSH key')
    .argument('<username>', 'GitHub username')
    .option('-e, --email <email>', 'email address for commits')
    .option('-n, --name <name>', 'name shown on commits (default: the username)')
    .option('-k, --key <path>', 'use an existing private SSH key')
    .option('-g, --generate', 'generate a new ed25519 key for this account')
    .option('--no-passphrase', 'generate the key without a passphrase (needed when no terminal can ask for one)')
    .option('-d, --default', 'make this the default profile')
    .option('-a, --alias <nickname>', 'also give the account a nickname, e.g. work')
    .option('--no-ssh-config', 'do not offer to add an SSH alias to ~/.ssh/config')
    .option('-y, --yes', 'answer yes to confirmation prompts (allows editing ~/.ssh/config)')
    .action(addCommand);

  program
    .command('use')
    .description('switch to an account (sets this repository\'s commit identity)')
    .argument('<username>', 'profile to use')
    .option('--global', 'also set the global git user.name and user.email')
    .action(useCommand);

  program
    .command('push')
    .description('push the current repository as a GitHub account')
    .argument('[username]', 'profile to push as (default: linked, current or default profile)')
    .argument('[branch]', 'branch to push (default: the current branch)')
    .option('-r, --remote <name>', 'remote to push to (default: the branch upstream or origin)')
    .option('--https', 'push over HTTPS with your credential manager')
    .option('--ssh', 'push over SSH even if the repository was connected with --https')
    .option('--force-with-lease', 'overwrite the remote branch if nobody else changed it')
    .option('--no-verify', 'skip the check that the key logs in as this account')
    .option('--allow-secrets', 'push even if the commits seem to contain a private key or token')
    .action(pushCommand);

  program
    .command('connect')
    .description('link this repository to an account and set its remote')
    .argument('<username>', 'profile to link')
    .argument('[repo]', 'GitHub repository as owner/repo or URL (default: the existing remote)')
    .option('-r, --remote <name>', 'remote to configure', 'origin')
    .option('--https', 'use an HTTPS remote instead of SSH')
    .option('--no-verify', 'do not contact GitHub to check the repository')
    .action(connectCommand);

  program
    .command('verify')
    .description('check that GitHub accepts the account\'s SSH key')
    .argument('[username]', 'profile to check (default: current)')
    .action(verifyCommand);

  program.command('list').alias('ls').description('list all accounts').action(() => listCommand());
  program.command('current').description('show the active account').action(currentCommand);

  program
    .command('remove')
    .alias('rm')
    .description('remove an account (SSH keys are never deleted)')
    .argument('<username>', 'profile to remove')
    .option('-y, --yes', 'do not ask for confirmation')
    .action(removeCommand);

  program
    .command('alias')
    .description('give an account a nickname, e.g. gitprofile alias my-username work')
    .argument('[username]', 'account to name (or, with --remove, the nickname to remove)')
    .argument('[nickname]', 'the nickname to use instead of the username')
    .option('-r, --remove', 'remove a nickname')
    .addHelpText('after', '\nExamples:\n  gitprofile alias my-username work    then: gitprofile push work\n  gitprofile alias                      list nicknames\n  gitprofile alias --remove work')
    .action(aliasCommand);

  program
    .command('default')
    .description('set the default account')
    .argument('<username>', 'profile to make the default')
    .action(defaultCommand);

  program
    .command('version')
    .description('show the version')
    .action(() => log.plain(`gitprofile v${VERSION}`));

  return program;
}

export async function run(argv = process.argv) {
  try {
    if (argv.length <= 2) {
      welcome();
      return;
    }
    await buildProgram().parseAsync(argv);
  } catch (err) {
    if (err instanceof GitProfileError) {
      log.error(err.message);
      if (err.hint) log.hint(err.hint);
      log.hint('Troubleshooting: https://github.com/chsrajavarma8/gitprofile#troubleshooting');
      process.exitCode = err.exitCode;
    } else if (err && err.name === 'ExitPromptError') {
      log.plain('\nCancelled.');
      process.exitCode = 130;
    } else {
      log.error(`Unexpected error: ${err && err.message ? err.message : err}`);
      log.hint('Please report this at the project\'s GitHub issues page.');
      if (process.env.GITPROFILE_DEBUG) console.error(err);
      process.exitCode = 1;
    }
  }
}
