// packs the whole site into one HTML file that opens with a double click: no server, no internet
// node gen/standalone.mjs [output.html]
import { build } from 'vite';
import { readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2] || 'Bombelle.html'), tmp = path.resolve('.standalone');
await build({ base: './', logLevel: 'warn', build: { outDir: tmp, emptyOutDir: true, assetsInlineLimit: 1e9, cssCodeSplit: false, modulePreload: false } });
const type = { '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' }, files = {};
for (const f of readdirSync('public')) files[f] = `data:${type[path.extname(f)]};base64,${readFileSync('public/' + f).toString('base64')}`;
let html = readFileSync(tmp + '/index.html', 'utf8'); const used = new Set();
const read = (u) => readFileSync(path.join(tmp, u), 'utf8');
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, u) => `<style>${read(u)}</style>`);
let js = ''; html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, u) => { js += read(u); return ''; });
html = html.replace(/(src|href)="\.\/([\w.-]+)"/g, (m, a, f) => { if (!files[f]) return m; used.add(f); return `${a}="${files[f]}"`; });
const rest = Object.fromEntries(Object.entries(files).filter(([f]) => !used.has(f)));
html = html.replace('</body>', () => `<script>window.__files=${JSON.stringify(rest)}</script>\n<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
if (/(?:src|href)="\.\//.test(html) || /import\s*["']\.\//.test(js)) throw new Error('something is still loaded from outside the file');
writeFileSync(out, html); rmSync(tmp, { recursive: true, force: true }); console.log(out, (html.length / 1e6).toFixed(1) + ' MB');
