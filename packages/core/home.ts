import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function defaultHome(homedir = os.homedir()): string {
  return path.join(homedir, '.local', 'share', 'clankutils');
}

export function resolveHome(env: NodeJS.ProcessEnv = process.env, homedir = os.homedir()): string {
  const override = env.CLANKUTILS_HOME?.trim();
  if (override) {
    return path.resolve(override);
  }
  return defaultHome(homedir);
}

export function ensureHome(home = resolveHome()): string {
  fs.mkdirSync(home, { recursive: true });
  return home;
}

export function homeWritable(home = resolveHome()): boolean {
  try {
    ensureHome(home);
    fs.accessSync(home, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
