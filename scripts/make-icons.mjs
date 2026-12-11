// Generates all app icons from one vector symbol. Run: node scripts/make-icons.mjs
import sharp from 'sharp';
import fs from 'node:fs';

// Cooking Assist app icon: the "skillet" glyph from the Figma icon set (02 · Icons → icon/skillet),
// white on primary green, as on the activation sheet's app badge. Not a play button: it must not look like YouTube.
const GREEN = '#245C45';
const WHITE = '#FFFFFF';

// icon/skillet on its 24 px grid: circle (9,13) r6 + handle M15 10 L22 5, stroke 2. Scaled ×40 around (580,540).
const symbol = (stroke) => `
  <g fill="none" stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round" stroke-width="80">
    <circle cx="460" cy="580" r="240"/>
    <path d="M700 460 L980 260"/>
  </g>`;

const place = (scale) => `<g transform="translate(512 512) scale(${scale}) translate(-580 -540)">`;

const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}${inner}</svg>`;

const out = async (name, s, size = 1024) => {
  await sharp(Buffer.from(s)).resize(size, size).png().toFile(`assets/${name}`);
  console.log('wrote', name);
};

await out('icon.png', svg(`${place(0.72)}${symbol(WHITE)}</g>`, GREEN));
await out('android-icon-foreground.png', svg(`${place(0.62)}${symbol(WHITE)}</g>`));
await out('android-icon-background.png', svg('', GREEN));
await out('android-icon-monochrome.png', svg(`${place(0.62)}${symbol('#FFFFFF')}</g>`));
await out('splash-icon.png', svg(`<rect x="92" y="92" width="840" height="840" rx="230" fill="${GREEN}"/>${place(0.72)}${symbol(WHITE)}</g>`));
await out('favicon.png', svg(`${place(0.8)}${symbol(WHITE)}</g>`, GREEN), 96);
fs.mkdirSync('docs', { recursive: true });
