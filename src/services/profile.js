import { loadConfig, saveConfig } from '../utils/config.js';
import { GitProfileError } from '../utils/errors.js';
import { isValidUsername } from '../utils/validation.js';

// GitHub usernames are case-insensitive, so profiles are keyed by lowercase
// name while keeping the spelling the user typed for display.
const keyOf = (username) => username.toLowerCase();

const aliasesOf = (profile) => (Array.isArray(profile.aliases) ? profile.aliases : []);

export function listProfiles() {
  const config = loadConfig();
  return Object.values(config.profiles).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

/** Look up a profile by its exact GitHub username only. */
export function getProfile(username) {
  if (!username) return null;
  const config = loadConfig();
  return config.profiles[keyOf(username)] || null;
}

/** Look up a profile by GitHub username or by one of its nicknames. */
export function findProfile(name) {
  if (!name) return null;
  const config = loadConfig();
  const key = keyOf(name);
  if (config.profiles[key]) return config.profiles[key];
  return Object.values(config.profiles).find((p) => aliasesOf(p).some((a) => keyOf(a) === key)) || null;
}

export function requireProfile(name) {
  if (!isValidUsername(name)) {
    throw new GitProfileError(`"${name}" is not a valid username or nickname.`, {
      hint: 'Type the name only (letters, numbers and single hyphens), without < > or spaces.',
    });
  }
  const profile = findProfile(name);
  if (!profile) {
    const names = listProfiles().map((p) => (aliasesOf(p).length ? `${p.username} (${aliasesOf(p).join(', ')})` : p.username));
    throw new GitProfileError(`No profile or nickname named "${name}".`, {
      hint: names.length
        ? `Known profiles: ${names.join(', ')}. Add a new one with: gitprofile add ${name}`
        : `You have no profiles yet. Add one with: gitprofile add ${name}`,
    });
  }
  return profile;
}

/** The profile that already uses `name` as its username or a nickname, if any. */
function ownerOfName(config, name) {
  const key = keyOf(name);
  if (config.profiles[key]) return { profile: config.profiles[key], asAlias: false };
  const profile = Object.values(config.profiles).find((p) => aliasesOf(p).some((a) => keyOf(a) === key));
  return profile ? { profile, asAlias: true } : null;
}

export function addProfile(profile, { makeDefault = false } = {}) {
  const config = loadConfig();
  const key = keyOf(profile.username);
  const taken = ownerOfName(config, profile.username);
  if (taken && !taken.asAlias) {
    throw new GitProfileError(`A profile named "${taken.profile.username}" already exists.`, {
      hint: `Remove it first with: gitprofile remove ${profile.username}`,
    });
  }
  if (taken && taken.asAlias) {
    throw new GitProfileError(`"${profile.username}" is already a nickname for ${taken.profile.username}.`, {
      hint: `Remove the nickname first with: gitprofile alias --remove ${profile.username}`,
    });
  }
  config.profiles[key] = { ...profile, aliases: [], createdAt: profile.createdAt || new Date().toISOString() };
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

/** Give a profile a nickname, so `gitprofile push <nickname>` works. */
export function addAlias(name, alias) {
  if (!isValidUsername(alias)) {
    throw new GitProfileError(`"${alias}" is not a valid nickname.`, {
      hint: 'Use letters, numbers and single hyphens, for example: work, personal, school-1',
    });
  }
  const profile = requireProfile(name);
  const config = loadConfig();
  const target = config.profiles[keyOf(profile.username)];
  const taken = ownerOfName(config, alias);
  if (taken) {
    if (taken.profile === target && taken.asAlias) return { profile: target, added: false };
    throw new GitProfileError(
      taken.asAlias
        ? `"${alias}" is already a nickname for ${taken.profile.username}.`
        : `"${alias}" is already the username of a profile.`,
      { hint: taken.asAlias ? `Remove it first with: gitprofile alias --remove ${alias}` : 'Choose a different nickname.' },
    );
  }
  target.aliases = [...aliasesOf(target), alias];
  saveConfig(config);
  return { profile: target, added: true };
}

/** Remove a nickname. Returns the profile it belonged to. */
export function removeAlias(alias) {
  const config = loadConfig();
  const key = keyOf(alias);
  const profile = Object.values(config.profiles).find((p) => aliasesOf(p).some((a) => keyOf(a) === key));
  if (!profile) {
    throw new GitProfileError(`No nickname named "${alias}".`, { hint: 'See your nicknames with: gitprofile alias' });
  }
  profile.aliases = aliasesOf(profile).filter((a) => keyOf(a) !== key);
  saveConfig(config);
  return profile;
}

export function setDefault(name) {
  const profile = requireProfile(name);
  const config = loadConfig();
  config.defaultProfile = keyOf(profile.username);
  saveConfig(config);
  return profile;
}

export function setCurrent(name) {
  const profile = requireProfile(name);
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

export { aliasesOf };

/** Find a profile already using this private key (keys are compared case-insensitively on Windows). */
export function findProfileByKey(keyPath) {
  const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  return listProfiles().find((p) => p.sshKey && norm(p.sshKey) === norm(keyPath)) || null;
}
