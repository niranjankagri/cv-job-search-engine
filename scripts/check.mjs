// All fast checks at once, each in its own process: node scripts/check.mjs (npm run check)
import { spawn } from 'node:child_process';

const checks = ['format:check', 'lint', 'typecheck', 'test:coverage'];
const run = (name) =>
  new Promise((resolve) => {
    let output = '';
    const child = spawn(`npm run --silent ${name}`, { shell: true });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
    child.on('close', (code) => resolve({ name, code, output }));
  });

const results = await Promise.all(checks.map(run));
for (const { name, code, output } of results) {
  console.log(`${code === 0 ? 'passed' : 'FAILED'}  ${name}`);
  if (code !== 0 || name.startsWith('test')) console.log(output);
}
process.exit(results.some((r) => r.code !== 0) ? 1 : 0);
