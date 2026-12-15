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
// Everything after the `<!-- art -->` marker is artwork; before it, the defs and the full-bleed background.
const maskable = square.replace('<!-- art -->', '<g transform="translate(51 51) scale(.8)">').replace('</svg>', '</g></svg>');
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

// Sources for the native apps (`npx capacitor-assets generate --android --ios` turns them into every size).
const art = square.slice(square.indexOf('<!-- art -->'), square.lastIndexOf('</svg>'));
const defs = square.slice(square.indexOf('<defs>'), square.indexOf('</defs>') + 7);
const wrap = (body: string, bg = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${bg}${body}</svg>`;
// Android adaptive icons show only the middle ~61%: keep the artwork inside it.
const foreground = wrap(`<g transform="translate(97 97) scale(.62)">${art}</g>`);
const background = wrap('', '<rect width="512" height="512" fill="url(#bg)"/>');
const native: [string, string, number][] = [
  [square, 'icon-only.png', 1024],
  [foreground, 'icon-foreground.png', 1024],
  [background, 'icon-background.png', 1024],
];
for (const [svg, name, size] of native) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(path.join(root, 'assets', name));
  console.log('wrote assets/' + name);
}
for (const [name, color] of [['splash.png', '#fbf7f4'], ['splash-dark.png', '#110d14']] as const) {
  const logo = await sharp(Buffer.from(rounded)).resize(560, 560).png().toBuffer();
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: color } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(path.join(root, 'assets', name));
  console.log('wrote assets/' + name);
}
