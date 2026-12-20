// Readies site/ to deploy: bundles the built package (dist/index.js) into
// site/lib/sigilcode.js, one minified script that sets the global SGL, which
// the page loads before its own scripts. Run `npm run site`.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'dist', 'index.js');
const lib = join(root, 'site', 'lib');
const out = join(lib, 'sigilcode.js');

if (!existsSync(entry)) {
  console.error('dist/index.js is missing: run `npm run build` first.');
  process.exit(1);
}
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
rmSync(lib, { recursive: true, force: true });
mkdirSync(lib, { recursive: true });
await build({
  entryPoints: [entry],
  outfile: out,
  bundle: true,
  format: 'iife',
  globalName: 'SGL',
  minify: true,
  target: 'es2020',
  banner: { js: `/*! sigilcode ${version}, MIT licence, https://github.com/suryakumar-ravi/sigilcode */` },
  logLevel: 'warning',
});
console.log(`site/ is ready to deploy: site/lib/sigilcode.js (${statSync(out).size} bytes, sigilcode ${version}).`);
