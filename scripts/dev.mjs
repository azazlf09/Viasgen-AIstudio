import { spawn } from 'node:child_process'
const processes = [spawn(process.execPath, ['server/index.mjs'], { stdio: 'inherit' }), spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' })]
for (const p of processes) p.on('exit', () => processes.forEach(c => c.kill()))
process.on('SIGINT', () => processes.forEach(p => p.kill()))
