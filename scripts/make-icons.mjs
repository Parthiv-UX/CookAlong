// Generates all app icons from one vector symbol. Run: node scripts/make-icons.mjs
import sharp from 'sharp';
import fs from 'node:fs';

const TOMATO = '#D5472B';
const CREAM = '#FFF6E6';

const symbol = (fill, play) => `
  <g>
    <rect x="690" y="508" width="250" height="66" rx="33" fill="${fill}" transform="rotate(-16 700 540)"/>
    <circle cx="470" cy="540" r="252" fill="${fill}"/>
    <path d="M412 428 L412 652 Q412 668 426 660 L606 552 Q620 540 606 528 L426 420 Q412 412 412 428 Z" fill="${play}"/>
  </g>`;

const place = (scale) => `<g transform="translate(512 512) scale(${scale}) translate(-580 -540)">`;

const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}${inner}</svg>`;

const out = async (name, s, size = 1024) => {
  await sharp(Buffer.from(s)).resize(size, size).png().toFile(`assets/${name}`);
  console.log('wrote', name);
};

await out('icon.png', svg(`${place(0.95)}${symbol(CREAM, TOMATO)}</g>`, TOMATO));
await out('android-icon-foreground.png', svg(`${place(0.66)}${symbol(CREAM, TOMATO)}</g>`));
await out('android-icon-background.png', svg('', TOMATO));
await out('android-icon-monochrome.png', svg(`${place(0.66)}${symbol('#FFFFFF', '#000000')}</g>`.replace('fill="#000000"', 'fill="#000000" opacity="0"')));
await out('splash-icon.png', svg(`<circle cx="512" cy="512" r="420" fill="${TOMATO}"/>${place(0.78)}${symbol(CREAM, TOMATO)}</g>`));
await out('favicon.png', svg(`${place(0.95)}${symbol(CREAM, TOMATO)}</g>`, TOMATO), 96);
fs.mkdirSync('docs', { recursive: true });
