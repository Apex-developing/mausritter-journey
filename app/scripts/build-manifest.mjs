// Збирає public/assets/manifest.json з усіх PNG/JPG/WebP у public/assets (SPEC 9).
// Покладіть файли з іменами на кшталт hero.leader.png, item.weapon.sword.png,
// hex.forest.1.png, hex.forest.1.winter.png, hex.back.png — і запустіть `npm run assets`.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname, basename } from 'node:path';

const root = new URL('../public/assets/', import.meta.url).pathname;
const files = {};
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (['.png', '.jpg', '.jpeg', '.webp'].includes(extname(name).toLowerCase())) {
      files[basename(name, extname(name))] = relative(root, p).split('\\').join('/');
    }
  }
}
walk(root);
const keys = Object.keys(files).sort();
writeFileSync(join(root, 'manifest.json'), JSON.stringify({ version: 1, files: Object.fromEntries(keys.map((k) => [k, files[k]])) }, null, 2) + '\n');
console.log(`manifest.json: ${keys.length} файл(ів)`);
