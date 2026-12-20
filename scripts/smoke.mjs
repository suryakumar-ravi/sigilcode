// Packs the package as npm would publish it, installs the tarball into a new
// project and uses it there: an ES import, and a require() where Node can
// require ES modules. Run `npm run build` first, then `npm run smoke`.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'sigilcode-smoke-'));
const run = (cmd, args, cwd = dir) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

try {
  const tgz = run('npm', ['pack', '--silent', '--pack-destination', dir], root).trim().split('\n').pop();
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'smoke', private: true, type: 'module' }));
  run('npm', ['install', '--silent', '--no-audit', '--no-fund', join(dir, tgz)]);

  // Draw a code, photograph it, and read it back, all from the installed package.
  writeFileSync(
    join(dir, 'use.mjs'),
    `import { hash01, numberPayload, rasterize, render, scanDesign, shoot, toSvg, EVERYDAY } from 'sigilcode';
import pkg from 'sigilcode/package.json' with { type: 'json' };
const layout = { rings: [{ r: 0.45, n: 17 }, { r: 0.62, n: 19 }, { r: 0.79, n: 24 }], big: 0.06, small: 0.026, words: 1, k: 5, mask: Array.from({ length: 60 }, (_, i) => (hash01(500 + i) < 0.5 ? 1 : 0)) };
for (const anchor of [{ outer: 1.25, clear: 0.3 }, { shape: 'square', outer: 1.25, clear: 0.25 }]) {
  const design = { layout, anchor, payload: numberPayload(layout) };
  const drawing = render(design, 0xc0ffe);
  if (!toSvg(drawing).startsWith('<svg')) throw new Error('no SVG');
  const photo = shoot(rasterize(drawing, { size: 600 }), { ...EVERYDAY, tilt: 0.3, spin: 1 }, { seed: 2 });
  const read = scanDesign(photo, design, { quick: true }).read;
  if (read?.value !== 0xc0ffe) throw new Error('read ' + JSON.stringify(read));
}
console.log('import ok', pkg.version);
`,
  );
  process.stdout.write(run('node', ['use.mjs']));

  // Node 20.19+ and 22.12+ can require() an ES module.
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19)) {
    writeFileSync(join(dir, 'use.cjs'), `const s = require('sigilcode'); if (typeof s.render !== 'function') throw new Error('no render'); console.log('require ok');\n`);
    process.stdout.write(run('node', ['use.cjs']));
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
