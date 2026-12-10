import fs from 'node:fs';
import path from 'node:path';

const cache = new Map();

/**
 * Absolute path of a program found on PATH, or the bare name when it is not
 * found (so the caller still gets a normal "not installed" ENOENT error).
 *
 * Why not just spawn('git')? On Windows, process creation looks in the
 * current folder before PATH, so running GitProfile inside a cloned
 * repository that contains a file named git.exe or ssh.exe would run that
 * file. Only absolute PATH entries are searched here, never the current
 * folder or relative entries such as "." (the same applies on Linux/macOS
 * when PATH contains "." or an empty entry).
 */
export function resolveExecutable(name) {
  const key = `${name}\0${process.env.PATH || ''}`;
  if (cache.has(key)) return cache.get(key);

  const win = process.platform === 'win32';
  const dirs = (process.env.PATH || '').split(path.delimiter).map((d) => d.replace(/^"(.*)"$/, '$1')).filter((d) => d && path.isAbsolute(d));
  const exts = win ? (process.env.PATHEXT || '.COM;.EXE').split(';').filter((e) => /^\.(com|exe)$/i.test(e)) : [''];
  if (win && !exts.length) exts.push('.exe');

  let found = name;
  outer: for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext.toLowerCase());
      try {
        const st = fs.statSync(candidate);
        if (!st.isFile()) continue;
        if (!win) fs.accessSync(candidate, fs.constants.X_OK);
        found = candidate;
        break outer;
      } catch {
        // not here
      }
    }
  }
  cache.set(key, found);
  return found;
}
