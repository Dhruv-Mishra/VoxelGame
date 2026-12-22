// Bundle the parts of three.js the game uses into assets/vendor/three-<rev>-<hash>.js (minified ESM, tree-shaken). `npm install && node tools/vendor.mjs`
// Serving it from our own origin removes the CDN round trips and the import map (Safari before 16.4 has none, so iOS 15/16.3 showed a blank page).
// The export list is read from src/ (every `THREE.Name`), so run this again after using a new three class. tools/build.mjs inserts the
// file name wherever the shell / prologue say %%THREE%%.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src'), out = path.join(root, 'assets', 'vendor');
const names = new Set(['REVISION', 'Frustum', 'Raycaster', 'WebGLRenderTarget']);
for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) for (const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/\bTHREE\.([A-Za-z_]\w*)/g)) names.add(m[1]);
const threeDir = path.join(root, 'node_modules', 'three');
const real = await import(new URL('file:///' + path.join(threeDir, 'build', 'three.module.js').replace(/\\/g, '/')));
const missing = [...names].filter((n) => !(n in real));
if (missing.length) console.warn('not in three ' + real.REVISION + ' (left out): ' + missing.join(', '));
const list = [...names].filter((n) => n in real).sort();
// One source patch: a plain mesh may carry _multiDrawStarts / Counts / Count (02-voxel uses them to skip the quad directions that
// face away from the camera). three only takes that path for BatchedMesh, which would also pull in its batching shader variant.
const patches = [[/if \( object\.isBatchedMesh \) \{(\s+)if \( ! extensions\.get\( 'WEBGL_multi_draw' \) \) \{/, "if ( object.isBatchedMesh || object._multiDrawCount !== undefined ) {$1if ( ! extensions.get( 'WEBGL_multi_draw' ) ) {"]];
const patchPlugin = { name: 'patch-three', setup(b) {
  b.onLoad({ filter: /WebGLRenderer\.js$/ }, (args) => {
    let code = fs.readFileSync(args.path, 'utf8');
    for (const [re, to] of patches) { if (!re.test(code)) throw new Error('three patch no longer applies: ' + re); code = code.replace(re, to); }
    return { contents: code, loader: 'js' };
  });
} };
const entry = `export { ${list.join(', ')} } from ${JSON.stringify(path.join(threeDir, 'src', 'Three.js'))};\nexport { mergeGeometries } from ${JSON.stringify(path.join(threeDir, 'examples', 'jsm', 'utils', 'BufferGeometryUtils.js'))};`;
const r = await esbuild.build({ stdin: { contents: entry, resolveDir: root, loader: 'js' }, bundle: true, minify: true, format: 'esm', target: 'es2020', write: false, legalComments: 'none', plugins: [patchPlugin], alias: { three: path.join(threeDir, 'src', 'Three.js') },
  banner: { js: '/* three.js r' + real.REVISION + ' (tree-shaken) | MIT License | Copyright 2010-2026 three.js authors | threejs.org */' } });
const code = r.outputFiles[0].text, hash = crypto.createHash('sha1').update(code).digest('hex').slice(0, 8), name = `three-r${real.REVISION}-${hash}.js`;
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (/^three-.*\.js$/.test(f) && f !== name) fs.unlinkSync(path.join(out, f));
fs.writeFileSync(path.join(out, name), code);
console.log('vendor', name, (code.length / 1024).toFixed(0) + ' KB,', list.length, 'exports');