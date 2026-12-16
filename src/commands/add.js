import fs from 'node:fs';
import path from 'node:path';
import { addProfile, findProfile, findProfileByKey, addAlias } from '../services/profile.js';
import * as ssh from '../services/ssh.js';
import { GitProfileError } from '../utils/errors.js';
import {
  assertUsername,
  assertEmail,
  assertDisplayName,
  isValidEmail,
  isValidDisplayName,
  isValidUsername,
  expandHome,
} from '../utils/validation.js';
import { log, style, askInput, askSelect, askConfirm, isInteractive } from '../utils/terminal.js';
import { configureHostAlias } from './shared.js';

/**
 * gitprofile add <username> [--email] [--name] [--key <path> | --generate]
 *                [--no-passphrase] [--default] [--no-ssh-config] [-y]
 */
export async function addCommand(username, opts) {
  assertUsername(username);
  const existing = findProfile(username);
  if (existing) {
    throw new GitProfileError(
      existing.username.toLowerCase() === username.toLowerCase()
        ? `A profile named "${username}" already exists.`
        : `"${username}" is already a nickname for ${existing.username}.`,
      { hint: `See your profiles with "gitprofile list". To start over, remove it first with "gitprofile remove ${existing.username}".` },
    );
  }
  // Check the nickname before generating a key or saving anything, so a bad
  // --alias leaves everything as it was.
  if (opts.alias !== undefined) {
    if (!isValidUsername(opts.alias)) {
      throw new GitProfileError(`"${opts.alias}" is not a valid nickname.`, {
        hint: 'Use letters, numbers and single hyphens, for example: work, personal, school-1',
      });
    }
    if (opts.alias.toLowerCase() === username.toLowerCase()) {
      throw new GitProfileError(`The nickname "${opts.alias}" is the same as the username.`, {
        hint: 'Choose a different nickname, or leave out --alias.',
      });
    }
    const taken = findProfile(opts.alias);
    if (taken) {
      throw new GitProfileError(`The nickname "${opts.alias}" is already taken by ${taken.username}.`, {
        hint: 'Choose a different nickname.',
      });
    }
  }

  const email = opts.email
    ? assertEmail(opts.email)
    : await askInput(`Email address for ${username} (used in commits):`, {
        flag: '--email <email>',
        validate: (v) => isValidEmail(v) || 'Enter a valid email address',
      });

  const name = opts.name
    ? assertDisplayName(opts.name)
    : (await askInput('Name shown on your commits:', {
        defaultValue: username,
        validate: (v) => isValidDisplayName(v) || 'Use 1-100 characters, no line breaks',
      })).trim();

  const sshKey = await chooseKey(username, email, opts);

  const other = findProfileByKey(sshKey);
  if (other) {
    throw new GitProfileError(`That SSH key is already used by the profile "${other.username}".`, {
      hint: 'GitHub allows each SSH key on only one account. Use --generate to create a separate key.',
    });
  }

  const insecureMode = ssh.keyPermissionProblem(sshKey);
  if (insecureMode) {
    ssh.restrictKeyPermissions(sshKey);
    log.info(`Tightened permissions on ${sshKey} from ${insecureMode} to 600 (ssh refuses keys others can read).`);
  }

  const profile = { username, name, email, sshKey };
  if (opts.sshConfig !== false) await configureHostAlias(profile, { assumeYes: opts.yes });

  const saved = addProfile(profile, { makeDefault: Boolean(opts.default) });
  log.success(`Profile ${style.user(saved.username)} added.`);
  if (opts.alias !== undefined) {
    addAlias(saved.username, opts.alias);
    log.success(`Nickname ${style.tag(opts.alias)} added: you can run "gitprofile push ${opts.alias}".`);
  }

  printPublicKeyInstructions(saved);

  if (isInteractive() && !opts.yes) {
    const now = await askConfirm('Have you added the key to GitHub? Test the connection now?', { defaultValue: false });
    if (now) {
      const { verifyCommand } = await import('./verify.js');
      await verifyCommand(saved.username, {});
      return;
    }
  }
  log.plain(`When the key is on GitHub, check it with: ${style.cmd(`gitprofile verify ${saved.username}`)}`);
}

async function chooseKey(username, email, opts) {
  if (opts.key && opts.generate) {
    throw new GitProfileError('Use either --key or --generate, not both.');
  }
  if (opts.key) return existingKey(opts.key);
  if (opts.generate) return generateOrReuse(username, email, opts);

  const keys = ssh.findExistingKeys().filter((k) => !findProfileByKey(k));
  const choice = await askSelect(
    'Which SSH key should this account use?',
    [
      { name: 'Generate a new key for this account (recommended)', value: '__generate__' },
      ...keys.map((k) => ({ name: `Use existing key ${k}`, value: k })),
      { name: 'Enter the path to another key', value: '__path__' },
    ],
    { flag: '--generate or --key <path>' },
  );
  if (choice === '__generate__') return generateOrReuse(username, email, opts);
  if (choice === '__path__') {
    const p = await askInput('Path to the private key:', { validate: (v) => v.trim().length > 0 || 'Enter a path' });
    return existingKey(p);
  }
  return existingKey(choice);
}

function existingKey(input) {
  let keyPath = path.resolve(expandHome(input.trim()));
  if (keyPath.endsWith('.pub')) keyPath = keyPath.slice(0, -4);
  if (!fs.existsSync(keyPath)) {
    throw new GitProfileError(`SSH key not found: ${keyPath}`, {
      hint: 'Pass the path of the private key (the file without .pub), or use --generate.',
    });
  }
  if (!fs.statSync(keyPath).isFile()) throw new GitProfileError(`Not a file: ${keyPath}`);
  const head = fs.readFileSync(keyPath, 'utf8').slice(0, 80);
  if (/^ssh-|^ecdsa-/.test(head)) {
    throw new GitProfileError(`${keyPath} looks like a public key.`, { hint: 'Pass the private key file (without .pub).' });
  }
  if (!fs.existsSync(ssh.publicKeyPath(keyPath))) {
    log.warn(`No public key found at ${ssh.publicKeyPath(keyPath)}. You will need it to add the key to GitHub.`);
    log.hint(`Recreate it with: ssh-keygen -y -f "${keyPath}" > "${keyPath}.pub"`);
  }
  log.info(`Using existing key ${style.path(keyPath)} (it will not be modified).`);
  return keyPath;
}

function generateOrReuse(username, email, opts) {
  const keyPath = ssh.defaultKeyPath(username);
  if (fs.existsSync(keyPath)) {
    log.info(`A key already exists at ${style.path(keyPath)}; reusing it instead of overwriting.`);
    return keyPath;
  }
  const passphrase = opts.passphrase !== false;
  if (passphrase && !isInteractive()) {
    throw new GitProfileError('A new key needs a passphrase, but there is no terminal to type it in.', {
      hint: 'Run the command in a normal terminal window, or pass --no-passphrase to create a key without one (anyone who copies the key file could then use it).',
    });
  }
  if (passphrase) log.step('Creating a new ed25519 key. You can protect it with a passphrase (recommended) or leave it empty.');
  ssh.generateKey(keyPath, email, { passphrase });
  log.success(`Created SSH key ${style.path(keyPath)}`);
  return keyPath;
}

export function printPublicKeyInstructions(profile) {
  const pub = ssh.readPublicKey(profile.sshKey);
  log.plain();
  log.plain(style.bold(`Add this public key to the GitHub account "${profile.username}":`));
  log.plain();
  log.plain(pub ? `  ${pub}` : style.dim(`  (public key file ${ssh.publicKeyPath(profile.sshKey)} not found)`));
  log.plain();
  log.plain(`  1. Sign in to GitHub as ${style.user(profile.username)}`);
  log.plain('  2. Open https://github.com/settings/ssh/new');
  log.plain('  3. Paste the key above (it starts with "ssh-"), give it a title, and save');
  log.plain(style.dim('  Only the .pub file is ever shown. Your private key never leaves this computer.'));
  log.plain();
}
