// Readies site/ to deploy: copies the built package (dist/*.js) into
// site/lib/, where the pages import it as ES modules. Run `npm run site`.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const lib = join(root, 'site', 'lib');

if (!existsSync(join(dist, 'index.js'))) {
  console.error('dist/index.js is missing: run `npm run build` first.');
  process.exit(1);
}
rmSync(lib, { recursive: true, force: true });
mkdirSync(lib, { recursive: true });
const files = readdirSync(dist).filter((f) => f.endsWith('.js'));
for (const f of files) cpSync(join(dist, f), join(lib, f));
console.log(`site/ is ready to deploy: ${files.length} modules copied to site/lib/.`);
