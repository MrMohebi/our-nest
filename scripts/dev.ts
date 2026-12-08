// Runs the API server (port 8787, restarts on change) and the Vite dev server (port 5173) together.
import { spawn } from 'node:child_process';

const procs = [
  spawn('node', ['--watch', '--disable-warning=ExperimentalWarning', 'server/index.ts'], {
    stdio: 'inherit',
    env: { ...process.env, PORT: '8787', SCHEDULER: process.env.SCHEDULER ?? 'true' },
  }),
  spawn('npx', ['vite'], { stdio: 'inherit' }),
];
const stop = () => procs.forEach((p) => p.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => (stop(), process.exit(code ?? 0)));
