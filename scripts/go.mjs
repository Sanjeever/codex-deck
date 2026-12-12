import { execFileSync } from 'node:child_process';

export const platformTags = process.platform === 'linux' ? ['-tags', 'webkit2_41'] : [];

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2);
  execFileSync('go', [command, ...platformTags, ...args, './...'], { stdio: 'inherit' });
}
