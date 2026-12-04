// Renders the iOS app icon and splash screens from the 🍌 artwork in apps/web/public/banana.svg.
// Run: npm -w @banana/mobile run assets
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';

const here = (p) => new URL(p, import.meta.url);
const banana = await readFile(here('../../web/public/banana.svg'));
const xcassets = here('../ios/App/App/Assets.xcassets/');
const glyph = (size) => sharp(banana, { density: 1200 }).resize(size, size).png().toBuffer();

// Icon: the PWA's maskable look (warm glow on the hero black), full-bleed and opaque as the App Store requires.
const S = 1024;
const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  <defs><radialGradient id="g" cx="50%" cy="46%" r="50%"><stop offset="0" stop-color="#4A3D1C"/><stop offset=".55" stop-color="#211D13"/><stop offset="1" stop-color="#15130E"/></radialGradient></defs>
  <rect width="${S}" height="${S}" fill="url(#g)"/></svg>`);
const g = 600;
await sharp(bg).composite([{ input: await glyph(g), left: (S - g) / 2 + 8, top: (S - g) / 2 + 8 }])
  .flatten({ background: '#15130E' }).removeAlpha().png()
  .toFile(new URL('AppIcon.appiconset/AppIcon-1024.png', xcassets).pathname);
await writeFile(new URL('AppIcon.appiconset/Contents.json', xcassets), JSON.stringify({
  images: [{ filename: 'AppIcon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
  info: { author: 'xcode', version: 1 },
}, null, 2) + '\n');

// Splash: the banana on the paper colour, light and dark, centred (the storyboard aspect-fills a 2732 square).
const Z = 2732, b = 520;
const splash = async (paper, file) => sharp({ create: { width: Z, height: Z, channels: 3, background: paper } })
  .composite([{ input: await glyph(b), left: (Z - b) / 2, top: (Z - b) / 2 }]).removeAlpha().png()
  .toFile(new URL(`Splash.imageset/${file}`, xcassets).pathname);
await splash('#FBF8F1', 'splash-light.png');
await splash('#0D0C09', 'splash-dark.png');
await writeFile(new URL('Splash.imageset/Contents.json', xcassets), JSON.stringify({
  images: [
    { idiom: 'universal', filename: 'splash-light.png', scale: '1x' },
    { idiom: 'universal', filename: 'splash-dark.png', scale: '1x', appearances: [{ appearance: 'luminosity', value: 'dark' }] },
  ],
  info: { author: 'xcode', version: 1 },
}, null, 2) + '\n');
console.log('icon and splash written');
