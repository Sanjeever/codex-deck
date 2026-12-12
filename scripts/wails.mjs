import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { platformTags } from './go.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tools = join(root, '.tools');
const binary = join(tools, process.platform === 'win32' ? 'wails.exe' : 'wails');
const modulePath = 'github.com/wailsapp/wails/v2';
const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
const env = { ...process.env, [pathKey]: `${tools}${delimiter}${process.env[pathKey] ?? ''}` };

try {
  const version = execFileSync('go', ['list', '-m', '-f', '{{.Version}}', modulePath], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
  const installed =
    existsSync(binary) &&
    execFileSync('go', ['version', '-m', binary], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    })
      .split('\n')
      .some((line) => {
        const [kind, path, installedVersion] = line.trim().split(/\s+/);
        return kind === 'mod' && path === modulePath && installedVersion === version;
      });

  if (!installed) {
    mkdirSync(tools, { recursive: true });
    console.log(`Installing Wails CLI ${version} into .tools`);
    execFileSync('go', ['install', `${modulePath}/cmd/wails@${version}`], {
      cwd: root,
      env: { ...env, GOBIN: tools },
      stdio: 'inherit',
    });
  }

  const args = process.argv.slice(2);
  if (['dev', 'build'].includes(args[0]) && !args.some((arg) => /^-tags(=|$)/.test(arg))) {
    args.push(...platformTags);
  }
  const child = spawn(binary, args, { cwd: root, env, stdio: 'inherit' });
  const interrupt = () => child.kill('SIGINT');
  const terminate = () => child.kill('SIGTERM');
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  child.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on('close', (code, signal) => {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    if (signal) process.kill(process.pid, signal);
    else process.exitCode = code;
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = error.status ?? 1;
}
