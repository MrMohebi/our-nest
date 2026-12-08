// Renders the app icons from assets/icon.svg. Run: npm run icons
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'web/public/icons');
fs.mkdirSync(out, { recursive: true });

const rounded = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');
// Full-bleed versions for iOS (it rounds corners itself) and Android maskable icons.
const square = rounded.replace(' rx="112"', '');
// Maskable: shrink the artwork into the safe zone.
const maskable = square.replace(/<path/, '<g transform="translate(51 51) scale(.8)"><path').replace('</svg>', '</g></svg>');
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path d="M48 82C47 82 12 60 8 38 5 24 14 12 28 12c9 0 16 5 20 12 4-7 11-12 20-12 14 0 23 12 20 26-4 22-39 44-40 44z" fill="#fff"/></svg>`;

fs.writeFileSync(path.join(out, 'icon.svg'), rounded);
const jobs: [string, string, number][] = [
  [rounded, 'icon-192.png', 192],
  [rounded, 'icon-512.png', 512],
  [maskable, 'maskable-512.png', 512],
  [square, 'apple-touch-icon.png', 180],
  [badge, 'badge-96.png', 96],
];
for (const [svg, name, size] of jobs) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(path.join(out, name));
  console.log('wrote', name);
}
