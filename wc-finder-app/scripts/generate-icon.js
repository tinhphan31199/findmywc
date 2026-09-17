// Sinh icon Flushy (PNG) bằng Node thuần — không cần dependency.
// Chạy:  node scripts/generate-icon.js   (từ thư mục wc-finder-app)
// Ra:    assets/icon.png (1024, nền teal) + assets/logo.png (512, nền trong suốt)
//
// Concept: mascot toilet mặt cười (giống ToiletGlyph trong app) đặt trên
// tile đồ chơi trắng + mái hiên teal đậm — cùng họ marker toy blocks.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// ---------- Bảng màu theme ----------
const TEAL = [25, 184, 176, 255]; // #19B8B0 primary
const DEEP = [8, 127, 131, 255]; // #087F83 primaryDark
const DEEPER = [6, 95, 99, 255]; // #065F63 primaryDeep
const AQUA = [191, 237, 234, 255]; // #BFEDEA
const WHITE = [255, 255, 255, 255];
const BLUSH = [255, 158, 187, 255]; // #FF9EBB

// ---------- Canvas RGBA ----------
function makeCanvas(w, h, bg) {
  const buf = Buffer.alloc(w * h * 4);
  if (bg) {
    for (let i = 0; i < w * h; i++) {
      buf[i * 4] = bg[0];
      buf[i * 4 + 1] = bg[1];
      buf[i * 4 + 2] = bg[2];
      buf[i * 4 + 3] = bg[3];
    }
  }
  return { w, h, buf };
}

function blend(dst, i, src) {
  const a = src[3] / 255;
  const inv = 1 - a;
  dst[i] = Math.round(src[0] * a + dst[i] * inv);
  dst[i + 1] = Math.round(src[1] * a + dst[i + 1] * inv);
  dst[i + 2] = Math.round(src[2] * a + dst[i + 2] * inv);
  dst[i + 3] = 255;
}

function px(c, x, y, color) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  blend(c.buf, (y * c.w + x) * 4, color);
}

function fillCircle(c, cx, cy, r, color) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) px(c, x, y, color);
    }
  }
}

function fillRect(c, x0, y0, x1, y1, color) {
  for (let y = Math.round(y0); y < Math.round(y1); y++) {
    for (let x = Math.round(x0); x < Math.round(x1); x++) px(c, x, y, color);
  }
}

// Hình chữ nhật bo góc đặc. Nếu strokeW > 0: vẽ viền bằng cách vẽ khối
// ngoài màu viền rồi vẽ khối trong (co lại) màu nền.
function roundRect(c, x, y, w, h, r, fill, strokeW, stroke) {
  const draw = (ox, oy, ow, oh, orad, col) => {
    const x0 = ox;
    const y0 = oy;
    const x1 = ox + ow;
    const y1 = oy + oh;
    for (let py = Math.floor(y0); py < Math.ceil(y1); py++) {
      for (let px0 = Math.floor(x0); px0 < Math.ceil(x1); px0++) {
        const dx = Math.max(x0 + orad - px0, 0, px0 - (x1 - orad));
        const dy = Math.max(y0 + orad - py, 0, py - (y1 - orad));
        const inside =
          (px0 >= x0 + orad && px0 <= x1 - orad) ||
          (py >= y0 + orad && py <= y1 - orad) ||
          dx * dx + dy * dy <= orad * orad;
        if (inside) px(c, px0, py, col);
      }
    }
  };
  if (strokeW > 0) draw(x, y, w, h, r, stroke);
  draw(x + strokeW, y + strokeW, w - strokeW * 2, h - strokeW * 2, Math.max(r - strokeW, 1), fill);
}

// Vòng tròn rỗng (viền dày).
function ring(c, cx, cy, r, w, color) {
  for (let y = Math.floor(cy - r - w); y <= Math.ceil(cy + r + w); y++) {
    for (let x = Math.floor(cx - r - w); x <= Math.ceil(cx + r + w); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - r) <= w / 2) px(c, x, y, color);
    }
  }
}

// Cung tròn dày (miệng cười): góc tính theo radian, 0 = hướng 3h.
function arc(c, cx, cy, r, a0, a1, w, color) {
  const steps = Math.max(24, Math.ceil(r * 1.2));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    fillCircle(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r, w / 2, color);
  }
}

// ---------- Mascot toilet trên tile trắng ----------
// tileX, tileY: góc trái-trên tile; S: cạnh tile.
function drawMascot(c, tileX, tileY, S) {
  const u = S / 620;
  const R = (v) => v * u;
  // Tile trắng.
  roundRect(c, tileX, tileY, S, S, R(150), WHITE, 0, WHITE);
  // Mái hiên teal đậm gác lên mép trên tile.
  roundRect(c, tileX + R(30), tileY - R(52), R(560), R(76), R(38), DEEPER, R(10), WHITE);
  // Két nước (aqua, viền teal).
  const tx = tileX + R(130);
  const ty = tileY + R(88);
  roundRect(c, tx, ty, R(360), R(170), R(60), AQUA, R(22), DEEP);
  // Mắt.
  fillCircle(c, tx + R(118), ty + R(85), R(22), DEEPER);
  fillCircle(c, tx + R(242), ty + R(85), R(22), DEEPER);
  // Má hồng.
  const cheek = (cx) => {
    for (let y = -R(22); y <= R(22); y++) {
      for (let x = -R(34); x <= R(34); x++) {
        if ((x * x) / (34 * 34 * u * u) + (y * y) / (22 * 22 * u * u) <= 1) {
          px(c, cx + x, ty + R(140) + y, BLUSH);
        }
      }
    }
  };
  cheek(tx + R(76));
  cheek(tx + R(284));
  // Miệng cười: cung dưới (30°..150°).
  arc(c, tx + R(180), ty + R(118), R(45), Math.PI / 6, (Math.PI * 5) / 6, R(20), DEEPER);
  // Nắp ngồi teal.
  roundRect(c, tileX + R(120), tileY + R(268), R(380), R(70), R(35), TEAL, 0, TEAL);
  // Thân bồn (trắng, viền teal, đáy bo lớn).
  const bx = tileX + R(150);
  const by = tileY + R(328);
  const bw = R(320);
  const bh = R(200);
  const brad = R(90);
  for (let py = Math.floor(by); py < Math.ceil(by + bh); py++) {
    for (let px0 = Math.floor(bx); px0 < Math.ceil(bx + bw); px0++) {
      const inTop = py < by + brad;
      const dx = Math.max(bx + brad - px0, 0, px0 - (bx + bw - brad));
      const dy = inTop ? 0 : py - (by + bh - brad);
      if (inTop || dx * dx + dy * dy <= brad * brad) {
        // Viền: pixel nào gần mép ngoài 22u thì tô teal.
        const ex = Math.min(px0 - bx, bx + bw - px0);
        const ey = Math.min(py - by, by + bh - py);
        const m = 22 * u;
        const isEdge = inTop
          ? ex < m || ey < m
          : brad - Math.hypot(dx, dy) < m || ex < m;
        px(c, px0, py, isEdge ? DEEP : WHITE);
      }
    }
  }
  // Chân đế teal đậm.
  roundRect(c, tileX + R(190), tileY + R(538), R(240), R(60), R(30), DEEPER, 0, DEEPER);
}

// ---------- Encode PNG (RGBA8, không interlace) ----------
function crcTable() {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
}
const CRC_T = crcTable();
function crc(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const cs = Buffer.alloc(4);
  cs.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, cs]);
}
function encodePNG(c) {
  const raw = Buffer.alloc((c.w * 4 + 1) * c.h);
  for (let y = 0; y < c.h; y++) {
    raw[y * (c.w * 4 + 1)] = 0;
    c.buf.copy(raw, y * (c.w * 4 + 1) + 1, y * c.w * 4, (y + 1) * c.w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.w, 0);
  ihdr.writeUInt32BE(c.h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- Render ----------
function renderIcon(S) {
  const c = makeCanvas(S, S, DEEP);
  const k = S / 1024;
  const dot = (r) => Math.max(Math.round(r * k), 1);
  fillCircle(c, 880 * k, 140 * k, 260 * k, [25, 184, 176, 70]);
  fillCircle(c, 120 * k, 900 * k, 300 * k, [255, 255, 255, 22]);
  fillCircle(c, 900 * k, 880 * k, 140 * k, [25, 184, 176, 50]);
  drawMascot(c, 202 * k, 202 * k, 620 * k);
  return c;
}

function main() {
  const dir = path.join(__dirname, "..", "assets");

  // icon.png 1024: nền deep teal + họa tiết tròn phẳng + mascot giữa.
  fs.writeFileSync(path.join(dir, "icon.png"), encodePNG(renderIcon(1024)));
  console.log("wrote assets/icon.png");

  // Android mipmap: vẽ trực tiếp từng density cho nét (thay file .webp cũ
  // bằng .png cùng tên resource — Android tìm theo tên, không theo đuôi).
  const densities = [
    ["mdpi", 48],
    ["hdpi", 72],
    ["xhdpi", 96],
    ["xxhdpi", 144],
    ["xxxhdpi", 192],
  ];
  const resDir = path.join(__dirname, "..", "android", "app", "src", "main", "res");
  for (const [d, px] of densities) {
    const png = encodePNG(renderIcon(px));
    for (const name of ["ic_launcher", "ic_launcher_round", "ic_launcher_foreground"]) {
      fs.writeFileSync(path.join(resDir, `mipmap-${d}`, `${name}.png`), png);
      for (const ext of [".webp"]) {
        const old = path.join(resDir, `mipmap-${d}`, `${name}${ext}`);
        if (fs.existsSync(old)) fs.unlinkSync(old);
      }
    }
    console.log(`wrote mipmap-${d} (${px}px)`);
  }

  // iOS AppIcon 1024.
  const iosIcon = path.join(
    __dirname, "..", "ios", "WCFinder", "Images.xcassets",
    "AppIcon.appiconset", "App-Icon-1024x1024@1x.png",
  );
  fs.writeFileSync(iosIcon, encodePNG(renderIcon(1024)));
  console.log("wrote iOS AppIcon");

  // logo.png 512: nền trong suốt, chỉ tile + mascot (dùng trong app).
  {
    const c = makeCanvas(512, 512, [0, 0, 0, 0]);
    // Bóng đổ elip dưới tile.
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        const dx = (x - 256) / 190;
        const dy = (y - 470) / 26;
        if (dx * dx + dy * dy <= 1) px(c, x, y, [6, 95, 99, 45]);
      }
    }
    drawMascot(c, 56, 36, 400);
    fs.writeFileSync(path.join(dir, "logo.png"), encodePNG(c));
    console.log("wrote assets/logo.png");
  }
}

main();
