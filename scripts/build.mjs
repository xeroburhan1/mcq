import * as esbuild from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('public/assets', { recursive: true });
const opts = {
  entryPoints: { app: 'src/main.jsx' },
  outdir: 'public/assets',
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: !process.argv.includes('--watch'),
  sourcemap: false,
  target: 'es2020',
  jsx: 'automatic',
  loader: { '.css': 'css' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
  entryNames: '[name]',
  chunkNames: 'chunks/[name]-[hash]',
};
// pdf.js worker is copied as a standalone file and loaded lazily by the question studio
try {
  fs.copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'public/assets/pdf.worker.min.mjs');
} catch { console.warn('pdf worker not found (PDF upload will be disabled)'); }

if (process.argv.includes('--watch')) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
} else {
  await esbuild.build(opts);
}
