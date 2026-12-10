import chalk from 'chalk';
import { input, confirm, select } from '@inquirer/prompts';
import { GitProfileError } from './errors.js';

export const log = {
  success: (msg) => console.log(`${chalk.green('✔')} ${msg}`),
  info: (msg) => console.log(`${chalk.cyan('ℹ')} ${msg}`),
  step: (msg) => console.log(`${chalk.dim('→')} ${msg}`),
  warn: (msg) => console.error(`${chalk.yellow('⚠')} ${chalk.yellow(msg)}`),
  error: (msg) => console.error(`${chalk.red('✖')} ${chalk.red(msg)}`),
  hint: (msg) => console.error(`  ${chalk.dim(msg)}`),
  plain: (msg = '') => console.log(msg),
};

export const style = {
  user: (s) => chalk.bold.cyan(s),
  path: (s) => chalk.underline(s),
  cmd: (s) => chalk.green(s),
  dim: (s) => chalk.dim(s),
  bold: (s) => chalk.bold(s),
  tag: (s) => chalk.magenta(s),
};

const RULE = '='.repeat(37);

export function banner() {
  log.plain(chalk.cyan(RULE));
  log.plain(chalk.bold('              GITPROFILE'));
  log.plain('       GitHub Multi-Account Manager');
  log.plain(chalk.cyan(RULE));
}

export function welcome() {
  banner();
  log.plain();
  log.plain('Welcome to GitProfile!');
  log.plain();
  log.plain('Available Commands:');
  log.plain();
  const commands = [
    ['add <username>', 'Add a GitHub account (email + SSH key)'],
    ['use <username>', 'Switch the active account'],
    ['push [username] [branch]', 'Push the current repo as that account'],
    ['connect <username> [repo]', 'Link this repo to an account'],
    ['verify [username]', 'Check SSH authentication with GitHub'],
    ['alias <username> <nickname>', 'Nickname an account: push work'],
    ['list', 'Show all accounts'],
    ['current', 'Show the active account'],
    ['default <username>', 'Set the default account'],
    ['remove <username>', 'Remove an account (keys are kept)'],
    ['help [command]', 'Show help'],
    ['version', 'Show the version'],
  ];
  for (const [cmd, desc] of commands) {
    log.plain(`  ${chalk.green(('gitprofile ' + cmd).padEnd(37))} ${chalk.dim(desc)}`);
  }
  log.plain();
  log.plain(chalk.cyan(RULE));
}

export function isInteractive() {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/**
 * Ask for a yes/no decision. --yes answers yes; without a terminal the
 * safe answer `fallback` is used (defaults to "no"), so scripts never
 * silently modify things.
 */
export async function askConfirm(message, { assumeYes = false, defaultValue = false, fallback = false } = {}) {
  if (assumeYes) return true;
  if (!isInteractive()) return fallback;
  return confirm({ message, default: defaultValue });
}

/** Ask for a text value; without a terminal, fail with a hint naming the flag. */
export async function askInput(message, { defaultValue, validate, flag } = {}) {
  if (!isInteractive()) {
    if (defaultValue !== undefined) return defaultValue;
    throw new GitProfileError(`Missing value: ${message}`, {
      hint: flag ? `Pass it with ${flag}, or run the command in an interactive terminal.` : 'Run the command in an interactive terminal.',
    });
  }
  return input({ message, default: defaultValue, validate });
}

export async function askSelect(message, choices, { flag } = {}) {
  if (!isInteractive()) {
    throw new GitProfileError(`A choice is needed: ${message}`, {
      hint: flag ? `Pass ${flag}, or run the command in an interactive terminal.` : 'Run the command in an interactive terminal.',
    });
  }
  return select({ message, choices });
}
