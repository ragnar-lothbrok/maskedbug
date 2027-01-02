import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const banner = { js: `/*! MaskedBug ${version} | MIT | github.com/ragnar-lothbrok/maskedbug */` };
const common = { bundle: true, minify: true, target: 'es2022', charset: 'ascii', banner, legalComments: 'none' };
await Promise.all([
  build({ ...common, entryPoints: ['src/script.js'], format: 'iife', globalName: 'MaskedBug', outfile: 'dist/maskedbug.min.js' }),
  build({ ...common, entryPoints: ['src/index.js'], format: 'esm', outfile: 'dist/maskedbug.esm.js' }),
]);
// One small file per language. It only registers its texts, so it works as a plain script and as an import.
mkdirSync('dist/lang', { recursive: true });
for (const file of readdirSync('src/lang')) {
  const { default: text } = await import(`./src/lang/${file}`);
  const ascii = JSON.stringify(text).replace(/[^ -~]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  writeFileSync(`dist/lang/${file}`, `${banner.js}\n(globalThis.MaskedBugLang??={})[${JSON.stringify(file.slice(0, -3))}]=${ascii};\n`);
}
for (const file of ['maskedbug.min.js', 'maskedbug.esm.js']) {
  const code = readFileSync(`dist/${file}`);
  console.log(`${file}: ${code.length} bytes, ${gzipSync(code, { level: 9 }).length} gzipped`);
}
