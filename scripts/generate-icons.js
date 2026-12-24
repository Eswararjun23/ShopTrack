// Pure Node.js PNG icon generator for ShopTrack PWA icons (no external deps)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))]);
}

function makeIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const alpha = a / 255;
    buf[i] = Math.round(r * alpha + buf[i] * (1 - alpha));
    buf[i + 1] = Math.round(g * alpha + buf[i + 1] * (1 - alpha));
    buf[i + 2] = Math.round(b * alpha + buf[i + 2] * (1 - alpha));
    buf[i + 3] = 255;
  };

  // Colors matching ShopTrack palette
  const red = [168, 29, 47];      // #a81d2f
  const white = [255, 255, 255];  // #fff
  const line = [213, 220, 234];   // #d5dcea
  const margin = [217, 98, 111];  // #d9626f
  const green = [23, 107, 69];    // #176b45
  const ink = [23, 33, 58];       // #17213a

  // Fill background with white notebook paper (or red for maskable)
  const bg = maskable ? red : white;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      setPx(x, y, bg[0], bg[1], bg[2]);
    }
  }

  // Draw rounded ledger page inside safe zone
  const pad = maskable ? Math.round(size * 0.16) : Math.round(size * 0.08);
  const r = Math.round(size * 0.12);
  const x0 = pad, y0 = pad, x1 = size - pad, y1 = size - pad;

  const insideRoundRect = (x, y, left, top, right, bottom, rad) => {
    if (x < left || x >= right || y < top || y >= bottom) return false;
    const cx = x < left + rad ? left + rad : x > right - rad ? right - rad : x;
    const cy = y < top + rad ? top + rad : y > bottom - rad ? bottom - rad : y;
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };

  // Red cover border / white notebook sheet
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (insideRoundRect(x, y, x0, y0, x1, y1, r)) {
        setPx(x, y, white[0], white[1], white[2]);
      } else if (!maskable) {
        setPx(x, y, red[0], red[1], red[2]);
      }
    }
  }

  // Ruled horizontal lines
  const step = Math.max(8, Math.round((y1 - y0) / 8));
  const lineThick = Math.max(2, Math.round(size * 0.01));
  for (let ly = y0 + step * 2; ly < y1 - step * 0.5; ly += step) {
    for (let t = 0; t < lineThick; t++) {
      for (let x = x0; x < x1; x++) {
        if (insideRoundRect(x, ly + t, x0, y0, x1, y1, r)) {
          setPx(x, ly + t, line[0], line[1], line[2]);
        }
      }
    }
  }

  // Red vertical margin line
  const mx = x0 + Math.round((x1 - x0) * 0.22);
  const mThick = Math.max(3, Math.round(size * 0.016));
  for (let y = y0; y < y1; y++) {
    for (let t = 0; t < mThick; t++) {
      if (insideRoundRect(mx + t, y, x0, y0, x1, y1, r)) {
        setPx(mx + t, y, margin[0], margin[1], margin[2]);
      }
    }
  }

  // Red header bar at top of ledger
  const hdrH = Math.round((y1 - y0) * 0.22);
  for (let y = y0; y < y0 + hdrH; y++) {
    for (let x = x0; x < x1; x++) {
      if (insideRoundRect(x, y, x0, y0, x1, y1, r)) {
        setPx(x, y, red[0], red[1], red[2]);
      }
    }
  }

  // Draw crisp microphone circle emblem in center of notebook page
  const cx = Math.round(x0 + (x1 - x0) * 0.56);
  const cy = Math.round(y0 + (y1 - y0) * 0.60);
  const btnR = Math.round((x1 - x0) * 0.23);
  for (let y = cy - btnR; y <= cy + btnR; y++) {
    for (let x = cx - btnR; x <= cx + btnR; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= btnR) setPx(x, y, red[0], red[1], red[2]);
    }
  }

  // White microphone glyph inside the red circle
  const mw = Math.max(6, Math.round(btnR * 0.34));
  const mh = Math.round(btnR * 0.52);
  const myTop = cy - Math.round(btnR * 0.42);
  const myBot = myTop + mh;
  for (let y = myTop; y <= myBot; y++) {
    for (let x = cx - mw; x <= cx + mw; x++) {
      if (y < myTop + mw) {
        if (Math.hypot(x - cx, y - (myTop + mw)) <= mw) setPx(x, y, white[0], white[1], white[2]);
      } else if (y > myBot - mw) {
        if (Math.hypot(x - cx, y - (myBot - mw)) <= mw) setPx(x, y, white[0], white[1], white[2]);
      } else {
        setPx(x, y, white[0], white[1], white[2]);
      }
    }
  }
  // Mic arc + stem + base
  const arcR = Math.round(mw * 1.48);
  const arcCy = myBot - mw;
  const stroke = Math.max(3, Math.round(btnR * 0.1));
  for (let y = arcCy; y <= arcCy + arcR + stroke; y++) {
    for (let x = cx - arcR - stroke; x <= cx + arcR + stroke; x++) {
      const d = Math.hypot(x - cx, y - arcCy);
      if (d >= arcR - stroke / 2 && d <= arcR + stroke / 2) {
        setPx(x, y, white[0], white[1], white[2]);
      }
    }
  }
  const stemTop = arcCy + arcR;
  const stemBot = stemTop + Math.round(btnR * 0.22);
  for (let y = stemTop; y <= stemBot; y++) {
    for (let x = cx - Math.round(stroke / 2); x <= cx + Math.round(stroke / 2); x++) {
      setPx(x, y, white[0], white[1], white[2]);
    }
  }
  const baseW = Math.round(mw * 1.15);
  for (let y = stemBot; y <= stemBot + stroke; y++) {
    for (let x = cx - baseW; x <= cx + baseW; x++) {
      setPx(x, y, white[0], white[1], white[2]);
    }
  }

  // Small green accent check dot on header
  const dotR = Math.max(4, Math.round(size * 0.032));
  const dx = x1 - Math.round((x1 - x0) * 0.16);
  const dy = y0 + Math.round(hdrH * 0.5);
  for (let y = dy - dotR; y <= dy + dotR; y++) {
    for (let x = dx - dotR; x <= dx + dotR; x++) {
      if (Math.hypot(x - dx, y - dy) <= dotR) setPx(x, y, white[0], white[1], white[2]);
    }
  }

  // Subtle ink lines on left of mic representing ledger text
  const lineH = Math.max(3, Math.round(size * 0.016));
  for (let i = 0; i < 3; i++) {
    const ty = y0 + hdrH + Math.round(step * (1.2 + i * 1.4));
    const tx0 = mx + mThick + Math.round(size * 0.03);
    const tx1 = cx - btnR - Math.round(size * 0.03);
    if (tx1 > tx0) {
      for (let y = ty; y < ty + lineH; y++) {
        for (let x = tx0; x < tx1; x++) setPx(x, y, ink[0], ink[1], ink[2]);
      }
    }
  }
  // Tiny green dot above first line
  for (let y = y0 + hdrH + Math.round(step * 0.5); y < y0 + hdrH + Math.round(step * 0.5) + lineH; y++) {
    for (let x = x0 + Math.round(size * 0.04); x < mx - Math.round(size * 0.02); x++) {
      setPx(x, y, green[0], green[1], green[2]);
    }
  }

  return encodePNG(size, size, buf);
}

const outDir = path.join(__dirname, '..', 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), makeIcon(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), makeIcon(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), makeIcon(512, true));
console.log('Generated PWA icons in', outDir);
