import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const banner = { js: '/*! BugCapsule 0.1.0 | MIT | github.com/ragnar-lothbrok/bugcapsule */' };
const common = { bundle: true, minify: true, target: 'es2022', charset: 'utf8', banner, legalComments: 'none' };
await Promise.all([
  build({ ...common, entryPoints: ['src/script.js'], format: 'iife', globalName: 'BugCapsule', outfile: 'dist/bugcapsule.min.js' }),
  build({ ...common, entryPoints: ['src/index.js'], format: 'esm', outfile: 'dist/bugcapsule.esm.js' }),
]);
for (const file of ['bugcapsule.min.js', 'bugcapsule.esm.js']) {
  const code = readFileSync(`dist/${file}`);
  console.log(`${file}: ${code.length} bytes, ${gzipSync(code, { level: 9 }).length} gzipped`);
}
