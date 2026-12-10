import { loadConfig, saveConfig } from '../utils/config.js';
import { GitProfileError } from '../utils/errors.js';
import { assertUsername } from '../utils/validation.js';

// GitHub usernames are case-insensitive, so profiles are keyed by lowercase
// name while keeping the spelling the user typed for display.
const keyOf = (username) => username.toLowerCase();

export function listProfiles() {
  const config = loadConfig();
  return Object.values(config.profiles).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

export function getProfile(username) {
  if (!username) return null;
  const config = loadConfig();
  return config.profiles[keyOf(username)] || null;
}

export function requireProfile(username) {
  assertUsername(username);
  const profile = getProfile(username);
  if (!profile) {
    const names = listProfiles().map((p) => p.username);
    throw new GitProfileError(`No profile named "${username}".`, {
      hint: names.length
        ? `Known profiles: ${names.join(', ')}. Add a new one with: gitprofile add ${username}`
        : `You have no profiles yet. Add one with: gitprofile add ${username}`,
    });
  }
  return profile;
}

export function addProfile(profile, { makeDefault = false } = {}) {
  const config = loadConfig();
  const key = keyOf(profile.username);
  if (config.profiles[key]) {
    throw new GitProfileError(`A profile named "${config.profiles[key].username}" already exists.`, {
      hint: `Remove it first with: gitprofile remove ${profile.username}`,
    });
  }
  config.profiles[key] = { ...profile, createdAt: profile.createdAt || new Date().toISOString() };
  const isFirst = Object.keys(config.profiles).length === 1;
  if (makeDefault || isFirst || !config.defaultProfile) config.defaultProfile = key;
  if (isFirst || !config.currentProfile) config.currentProfile = key;
  saveConfig(config);
  return config.profiles[key];
}

export function removeProfile(username) {
  const config = loadConfig();
  const key = keyOf(username);
  const removed = config.profiles[key];
  if (!removed) return null;
  delete config.profiles[key];
  const remaining = Object.keys(config.profiles);
  if (config.defaultProfile === key) config.defaultProfile = remaining[0] || null;
  if (config.currentProfile === key) config.currentProfile = config.defaultProfile;
  saveConfig(config);
  return { removed, newDefault: config.defaultProfile ? config.profiles[config.defaultProfile] : null };
}

export function setDefault(username) {
  const profile = requireProfile(username);
  const config = loadConfig();
  config.defaultProfile = keyOf(profile.username);
  saveConfig(config);
  return profile;
}

export function setCurrent(username) {
  const profile = requireProfile(username);
  const config = loadConfig();
  config.currentProfile = keyOf(profile.username);
  saveConfig(config);
  return profile;
}

export function getDefault() {
  const config = loadConfig();
  return config.defaultProfile ? config.profiles[config.defaultProfile] || null : null;
}

export function getCurrent() {
  const config = loadConfig();
  return config.currentProfile ? config.profiles[config.currentProfile] || null : null;
}

/** Find a profile already using this private key (keys are compared case-insensitively on Windows). */
export function findProfileByKey(keyPath) {
  const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  return listProfiles().find((p) => p.sshKey && norm(p.sshKey) === norm(keyPath)) || null;
}
