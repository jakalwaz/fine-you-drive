import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({ entryPoints: [at('../src/main.js')], outfile: at('../site/game.js'), bundle: true, minify: true, format: 'esm', target: 'es2023', legalComments: 'none' });
