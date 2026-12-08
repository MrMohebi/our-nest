// Puts phone screenshots side by side: node scripts/contact-sheet.ts out.png a.png b.png ...
import sharp from 'sharp';

const [out, ...files] = process.argv.slice(2);
const W = 390;
const H = 844;
const gap = 12;
const tiles = await Promise.all(files.map((f) => sharp(f).resize(W, H, { fit: 'cover', position: 'top' }).png().toBuffer()));
await sharp({ create: { width: files.length * (W + gap) - gap, height: H, channels: 3, background: '#d9cfd2' } })
  .composite(tiles.map((input, i) => ({ input, left: i * (W + gap), top: 0 })))
  .png()
  .toFile(out);
