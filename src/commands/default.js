import { setDefault } from '../services/profile.js';
import { log, style } from '../utils/terminal.js';

export async function defaultCommand(username) {
  const profile = setDefault(username);
  log.success(`${style.user(profile.username)} is now the default profile.`);
}
