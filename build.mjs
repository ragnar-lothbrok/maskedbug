import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const banner = { js: `/*! MaskedBug ${version} | MIT | github.com/ragnar-lothbrok/maskedbug */` };
const common = { bundle: true, minify: true, target: 'es2022', charset: 'ascii', banner, legalComments: 'none' };
await Promise.all([
  build({ ...common, entryPoints: ['src/script.js'], format: 'iife', globalName: 'MaskedBug', outfile: 'dist/maskedbug.min.js' }),
  build({ ...common, entryPoints: ['src/index.js'], format: 'esm', outfile: 'dist/maskedbug.esm.js' }),
]);
for (const file of ['maskedbug.min.js', 'maskedbug.esm.js']) {
  const code = readFileSync(`dist/${file}`);
  console.log(`${file}: ${code.length} bytes, ${gzipSync(code, { level: 9 }).length} gzipped`);
}
