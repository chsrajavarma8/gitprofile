import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitProfileError } from './errors.js';

/**
 * Where GitProfile keeps its own settings. Override with GITPROFILE_HOME
 * (used by the test suite, also handy for portable setups).
 */
export function homeDir() {
  return process.env.GITPROFILE_HOME
    ? path.resolve(process.env.GITPROFILE_HOME)
    : path.join(os.homedir(), '.gitprofile');
}

export function configPath() {
  return path.join(homeDir(), 'config.json');
}

/**
 * The SSH directory GitProfile reads and writes (keys and the ssh config).
 * Override with GITPROFILE_SSH_DIR; when overridden, every ssh call is
 * pointed at <dir>/config with -F so the override is consistent.
 */
export function sshDir() {
  return process.env.GITPROFILE_SSH_DIR
    ? path.resolve(process.env.GITPROFILE_SSH_DIR)
    : path.join(os.homedir(), '.ssh');
}

export function sshDirOverridden() {
  return Boolean(process.env.GITPROFILE_SSH_DIR);
}

function emptyConfig() {
  return { version: 1, defaultProfile: null, currentProfile: null, profiles: {} };
}

export function loadConfig() {
  const file = configPath();
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return emptyConfig();
    throw new GitProfileError(`Could not read the GitProfile config file (${file}): ${err.message}`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new GitProfileError(`The GitProfile config file is not valid JSON: ${file}`, {
      hint: 'Fix the file by hand, or move it aside and add your profiles again.',
    });
  }
  if (!data || typeof data !== 'object' || typeof data.profiles !== 'object' || data.profiles === null) {
    throw new GitProfileError(`The GitProfile config file has an unexpected format: ${file}`, {
      hint: 'Move it aside and add your profiles again.',
    });
  }
  return { ...emptyConfig(), ...data };
}

/** Write atomically (temp file + rename) and readable only by the owner. */
export function saveConfig(config) {
  const dir = homeDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = configPath();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // chmod is a no-op on Windows; the file lives in the user's profile folder.
  }
}
