// Procedural pixel-art sprite engine for Pixel Toybox Sandbox
// Features:
//  - 3D Normal-Mapped Dynamic Lighting for EVERY object:
//      * Chiseled Ceramic Pots (3 crack stages + glowing fire-inside-pot interior for Fire Pots!)
//      * 2-Layer Dithered Bouncy Balls (dynamic squash & stretch)
//      * Wooden Crates (live 1px burning + darker charcoal-grey charred wood + 3D beveled frame lighting!)
//      * Heavy Iron Blocks (3D riveted steel bevels + metallic specular sheen!)
//      * Coil Spring Pads (lit dynamically from scene lights!)
//  - True Voronoi-sliced ceramic pot shards
//  - Overhead hanging pixel-art workshop lamp (ON / OFF)

window.Sprites = (() => {
  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  }

  function cacheGetOrSet(map, key, maxEntries, builder) {
    let val = map.get(key);
    if (val) return val;
    const cap = maxEntries < 256 ? 256 : maxEntries;
    if (map.size >= cap) {
      map.delete(map.keys().next().value);
    }
    val = builder();
    map.set(key, val);
    return val;
  }

  function renderMap(rows, palette) {
    const h = rows.length;
    const w = rows[0].length;
    const { c, ctx } = makeCanvas(w, h);
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        const col = palette[row[x]];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return c;
  }

  // Helper: transform world light vector into local rotated object frame (quantized for 99.9% sprite cache hits!)
  function toLocalLight(light, angle) {
    const wlx = light ? light.lx : 0.0;
    const wly = light ? light.ly : -0.75;
    const wlz = light ? light.lz : 0.66;
    const rawInt = light ? light.intensity : 1.0;

    const c = Math.cos(-angle);
    const s = Math.sin(-angle);
    const lx = Math.round((wlx * c - wly * s) * 2.5) * 0.4;
    const ly = Math.round((wlx * s + wly * c) * 2.5) * 0.4;
    const lz = wlz;
    const intensity = Math.round(Math.min(1.32, rawInt) * 3) / 3;

    let hx = lx, hy = ly, hz = lz + 1.0;
    const hLen = Math.hypot(hx, hy, hz) || 1;
    return { lx, ly, lz, hx: hx / hLen, hy: hy / hLen, hz: hz / hLen, intensity };
  }

  function pickDitheredRamp(ramp, val, x, y) {
    const clamped = Math.max(0, Math.min(1, val));
    const scaled = clamped * (ramp.length - 1);
    let idx = Math.floor(scaled);
    const frac = scaled - idx;
    if (idx < ramp.length - 1) {
      if (frac > 0.72) idx += 1;
      else if (frac > 0.28 && ((x + y) & 1) === 0) idx += 1;
    }
    return ramp[idx];
  }

  // =========================================================================
  // 1. CHISELED 32x32 CERAMIC POT + GLOWING FIRE-IN-POT + SPLIT SHARDS
  // =========================================================================
  const POT_PALETTE = {
    ".": null,
    "0": "#24141a",
    "1": "#442222",
    "2": "#6a3026",
    "3": "#94452e",
    "4": "#bc603a",
    "5": "#db824e",
    "6": "#f2ac70",
    "7": "#ffe0b8",
    "k": "#1c0e14",
  };

  const POT_BASE_ROWS = [
    "................................",
    "................................",
    "......00000000000000000000......",
    ".....0666666665555555444330.....",
    "....067655444444444444433320....",
    "....056542111111111111123320....",
    "....055421100000000001112320....",
    "....045421000000000000112320....",
    "....044432111111111111223320....",
    "....034555444444444433333220....",
    ".....0234444444444333332220.....",
    ".....0222223333333322222110.....",
    "....034444444444433333222110....",
    "...04566554444444433333221110...",
    "...04577655444444433333221110...",
    "...03222222222222222211111110...",
    "...04555555554444444433332210...",
    "...04424442444244423331333120...",
    "...04252425242524242313131210...",
    "...03454445444544443332333210...",
    "...02222222222222222211111110...",
    "...03555555544444444333322110...",
    "...03444444444443333322211110...",
    "...02344444444433333222211110...",
    "...02334444443333332222111110...",
    "...02233333333332222221111110...",
    "....012222222222222211111110....",
    ".....0111222222222111111110.....",
    "......00111111111111111100......",
    "........0000000000000000........",
    "................................",
    "................................",
  ];

  function applyCracks(rows, coords) {
    const out = rows.map((r) => r.split(""));
    for (const [x, y] of coords) {
      if (out[y] && out[y][x] && out[y][x] !== ".") {
        out[y][x] = "k";
      }
    }
    return out.map((r) => r.join(""));
  }

  const CRACK_1 = [
    [18, 9], [19, 10], [18, 11], [19, 12], [20, 13], [19, 14], [19, 15], [20, 16], [21, 17],
  ];
  const CRACK_2 = [
    ...CRACK_1,
    [20, 18], [19, 19], [18, 20], [18, 21], [19, 22], [18, 23],
    [10, 12], [11, 13], [11, 14], [12, 15], [13, 16], [12, 17], [11, 18], [12, 19], [11, 20], [10, 21],
    [16, 13], [17, 13],
  ];

  const potSprites = [
    renderMap(POT_BASE_ROWS, POT_PALETTE),
    renderMap(applyCracks(POT_BASE_ROWS, CRACK_1), POT_PALETTE),
    renderMap(applyCracks(POT_BASE_ROWS, CRACK_2), POT_PALETTE),
  ];

  const POT_RAMP_RGB = [
    [68, 34, 34],
    [106, 48, 38],
    [148, 69, 46],
    [188, 96, 58],
    [219, 130, 78],
    [242, 172, 112],
  ];
  const POT_SPEC_RGB = [255, 224, 184];
  const POT_OUTLINE_RGB = [36, 20, 26];
  const POT_CRACK_RGB = [28, 14, 20];

  function buildPotNormalPixels(rows) {
    const pixels = [];
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const ch = rows[y][x];
        if (ch === ".") continue;

        // Hollow interior mouth cavity (including the pitch-black "0" pit inside y=6..7, x=10..21!)
        if (y >= 5 && y <= 8 && x >= 7 && x <= 24 && (ch === "0" || ch === "1" || (y >= 6 && y <= 7 && ch === "2" && x >= 8 && x <= 23))) {
          const depth = ch === "0" ? 1.0 : ch === "1" ? 0.65 : 0.35;
          pixels.push({ x, y, kind: "interior", depth, nx: (15.5 - x) * 0.04, ny: 0.4, nz: 0.5 });
          continue;
        }
        if (ch === "0") {
          pixels.push({ x, y, kind: "outline" });
          continue;
        }
        if (ch === "k") {
          pixels.push({ x, y, kind: "crack" });
          continue;
        }

        const u = Math.max(-1, Math.min(1, (x - 15.5) / 11.8));
        let nx = Math.sign(u) * Math.pow(Math.abs(u), 1.32) * 0.88;
        let ny = 0.0;
        let ao = 1.0;
        let gloss = 0.85;
        let nearMouth = false;

        if (y <= 10) {
          ny = (y - 6.2) / 4.2;
          if (y <= 4) {
            ny = -0.72;
            gloss = 1.05;
            nearMouth = x >= 6 && x <= 25;
          } else if (y >= 9) {
            ny = 0.32;
            nearMouth = x >= 7 && x <= 24;
          } else {
            nearMouth = true;
          }
          if (y >= 5 && y <= 8 && x >= 6 && x <= 25 && (x <= 9 || x >= 22)) {
            ao = 0.92;
          }
        } else if (y === 11) {
          ny = 0.45;
          ao = 0.62;
          gloss = 0.35;
        } else if (y <= 14) {
          ny = -0.52 + (y - 12) * 0.18;
          gloss = 1.12;
        } else if (y <= 21) {
          ny = 0.0;
          gloss = 0.45;
          if (y === 15 || y === 20) {
            ny = 0.68;
            ao = 0.58;
            gloss = 0.15;
          } else if (y === 16 || y === 21) {
            ny = -0.48;
            ao = 1.06;
            gloss = 0.72;
          } else {
            const isNotch =
              (y === 17 && (ch === "2" || ch === "1")) ||
              (y === 18 && (ch === "2" || ch === "1"));
            const isBevel =
              (y === 18 && (ch === "5" || ch === "4" || ch === "3") && x > 5 && x < 26 && (rows[17][x] === "2" || rows[17][x] === "1")) ||
              (y === 19 && (ch === "5" || ((rows[18][x] === "5" || rows[18][x] === "4" || rows[18][x] === "3") && (rows[17][x] === "2" || rows[17][x] === "1"))));
            if (isNotch) {
              ny = 0.72; ao = 0.55; gloss = 0.12;
            } else if (isBevel) {
              ny = -0.52; ao = 1.08; gloss = 0.65;
            }
          }
        } else if (y <= 24) {
          ny = (y - 21) * 0.12;
          gloss = 0.65;
        } else {
          ny = 0.42 + (y - 25) * 0.18;
          ao = 0.85 - (y - 25) * 0.08;
          gloss = 0.35;
        }

        const nxy2 = nx * nx + ny * ny;
        const nz = nxy2 < 0.96 ? Math.sqrt(1 - nxy2) : 0.2;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        pixels.push({
          x, y, kind: "clay",
          nx: nx * invLen, ny: ny * invLen, nz: nz * invLen,
          ao, gloss, nearMouth,
        });
      }
    }
    return pixels;
  }

  const potNormalStages = [
    buildPotNormalPixels(POT_BASE_ROWS),
    buildPotNormalPixels(applyCracks(POT_BASE_ROWS, CRACK_1)),
    buildPotNormalPixels(applyCracks(POT_BASE_ROWS, CRACK_2)),
  ];

  const potCache = new Map();

  // Draw dynamically lit pot (cached by quantized local light -> 30x faster with lots of pots!)
  function drawLitPot(ctx, x, y, angle, damageStage, light, isFirePot = false, time = 0) {
    const stage = damageStage || 0;
    const { lx, ly, lz, hx, hy, hz, intensity } = toLocalLight(light, angle);
    const flickerTick = isFirePot ? (Math.floor(time * 14) & 3) : 0;
    const key = `${stage}|${isFirePot ? 1 : 0}|${flickerTick}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(potCache, key, 192, () => {
      const { c, ctx: pctx } = makeCanvas(32, 32);
      const img = pctx.createImageData(32, 32);
      const data = img.data;
      const pixels = potNormalStages[stage] || potNormalStages[0];

      for (let i = 0; i < pixels.length; i++) {
        const p = pixels[i];
        const off = (p.y * 32 + p.x) * 4;
        let rgb;

        if (p.kind === "outline") {
          rgb = POT_OUTLINE_RGB;
        } else if (p.kind === "crack") {
          rgb = POT_CRACK_RGB;
        } else if (p.kind === "interior") {
          if (isFirePot) {
            const distCenter = Math.abs(p.x - 15.5) / 7.5;
            const wave = Math.sin(p.x * 0.9 + flickerTick * 1.57 + p.y * 0.6) * 0.22;
            const heat = p.depth * (1.15 - distCenter * 0.55) + wave;
            if (heat > 0.85) rgb = [255, 248, 200];
            else if (heat > 0.58) rgb = [255, 198, 46];
            else if (heat > 0.34) rgb = [244, 102, 28];
            else rgb = [184, 38, 36];
          } else {
            const bounce = (p.nx * lx + p.ny * ly + p.nz * lz) * intensity;
            rgb = bounce > 0.35 && p.depth < 0.9 ? POT_RAMP_RGB[0] : POT_CRACK_RGB;
          }
        } else {
          const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz) * p.ao;
          const ndoth = p.nx * hx + p.ny * hy + p.nz * hz;

          let innerGlow = 0;
          if (isFirePot && p.nearMouth) {
            const dMouth = Math.abs(p.x - 15.5) / 11.0;
            innerGlow = Math.max(0, (1 - dMouth * 0.7) * (0.34 + ((p.x + flickerTick) & 1) * 0.08));
          }

          if (intensity > 0.32 && p.gloss >= 0.85 && ndoth * p.gloss > 0.935) {
            rgb = POT_SPEC_RGB;
          } else {
            const litVal = Math.max(
              0,
              Math.min(1, (ndotl * 0.56 + 0.48) * Math.min(1.18, 0.28 + intensity * 0.85) + innerGlow)
            );
            rgb = pickDitheredRamp(POT_RAMP_RGB, litVal, p.x, p.y);
          }
        }

        data[off] = rgb[0];
        data[off + 1] = rgb[1];
        data[off + 2] = rgb[2];
        data[off + 3] = 255;
      }

      pctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -16, -16);
    ctx.restore();
  }

  // Slice the ACTUAL 32x32 chiseled pot into 7 chunky, interlocking fractured pieces
  function buildSplitPotShards() {
    const seeds = [
      { x: 10, y: 6  },
      { x: 22, y: 7  },
      { x: 7,  y: 16 },
      { x: 16, y: 15 },
      { x: 25, y: 16 },
      { x: 10, y: 25 },
      { x: 22, y: 25 },
    ];

    const owner = Array.from({ length: 32 }, () => new Int8Array(32).fill(-1));
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if (POT_BASE_ROWS[y][x] === ".") continue;
        const jitterX = Math.sin(y * 0.9 + x * 0.4) * 1.4;
        const jitterY = Math.cos(x * 0.8 - y * 0.5) * 1.4;
        let best = 0;
        let bestD = Infinity;
        for (let k = 0; k < seeds.length; k++) {
          const dx = (x + jitterX) - seeds[k].x;
          const dy = (y + jitterY) - seeds[k].y;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = k; }
        }
        owner[y][x] = best;
      }
    }

    const pieces = [];
    for (let k = 0; k < seeds.length; k++) {
      let minX = 32, maxX = -1, minY = 32, maxY = -1;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          if (owner[y][x] === k) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX) continue;

      const pw = (maxX - minX + 1) + 2;
      const ph = (maxY - minY + 1) + 2;
      const { c, ctx } = makeCanvas(pw, ph);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (owner[y][x] !== k) continue;
          const ch = POT_BASE_ROWS[y][x];
          const px = x - minX + 1;
          const py = y - minY + 1;
          const onFracture =
            (x > 0 && owner[y][x - 1] !== k && owner[y][x - 1] !== -1) ||
            (x < 31 && owner[y][x + 1] !== k && owner[y][x + 1] !== -1) ||
            (y > 0 && owner[y - 1][x] !== k && owner[y - 1][x] !== -1) ||
            (y < 31 && owner[y + 1][x] !== k && owner[y + 1][x] !== -1);

          ctx.fillStyle = onFracture ? "#24141a" : POT_PALETTE[ch];
          ctx.fillRect(px, py, 1, 1);
        }
      }

      const cx = (minX + maxX + 1) * 0.5;
      const cy = (minY + maxY + 1) * 0.5;
      const r = Math.max(3.5, Math.min(pw, ph) * 0.42);
      pieces.push({ canvas: c, ox: cx - 16, oy: cy - 16, r });
    }
    return pieces;
  }

  const potShardPieces = buildSplitPotShards();

  // =========================================================================
  // 2. 2-LAYER DITHERED BOUNCY BALLS (Lit dynamically from real light sources)
  // =========================================================================
  const BALL_PALETTES = {
    red:    { outline: "#2c0e22", shade2: "#761434", shade1: "#b82240", base: "#f44c54", spec: "#ffeee4" },
    cyan:   { outline: "#0e1c2e", shade2: "#16466e", shade1: "#207ea8", base: "#38c8e8", spec: "#e6fbff" },
    lime:   { outline: "#122618", shade2: "#225c30", shade1: "#3c9c3c", base: "#6ee058", spec: "#eaffdc" },
    purple: { outline: "#1e0e2e", shade2: "#501c78", shade1: "#8034b4", base: "#b864f4", spec: "#f6e6ff" },
  };

  const ballCache = new Map();

  function drawDitheredBall(ctx, cx, cy, baseR, sx, sy, angle, colorKey, light) {
    const pal = BALL_PALETTES[colorKey] || BALL_PALETTES.red;
    const lx = light ? light.lx : 0.0;
    const ly = light ? light.ly : -0.75;
    const lz = light ? light.lz : 0.66;
    const intensity = light ? light.intensity : 1.0;

    // Fast cached path for resting / un-squashed balls (1 drawImage instead of ~500 fillRects!)
    if (Math.abs(sx - 1) < 0.025 && Math.abs(sy - 1) < 0.025) {
      const rKey = Math.round(baseR * 2);
      const key = `${colorKey}|${rKey}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;
      const entry = cacheGetOrSet(ballCache, key, 192, () => {
        const padR = Math.ceil(baseR) + 2;
        const dim = padR * 2 + 1;
        const { c, ctx: bctx } = makeCanvas(dim, dim);
        let hx = lx, hy = ly, hz = lz + 1.0;
        const hLen = Math.hypot(hx, hy, hz) || 1;
        hx /= hLen; hy /= hLen; hz /= hLen;
        const invR = 1 / baseR;
        const inside = new Uint8Array(dim * dim);
        for (let j = 0; j < dim; j++) {
          const lny = (j - padR) * invR;
          const lny2 = lny * lny;
          for (let i = 0; i < dim; i++) {
            const lnx = (i - padR) * invR;
            if (lnx * lnx + lny2 <= 1.0) inside[j * dim + i] = 1;
          }
        }
        for (let j = 0; j < dim; j++) {
          const lny = (j - padR) * invR;
          for (let i = 0; i < dim; i++) {
            const idx = j * dim + i;
            if (inside[idx]) {
              const lnx = (i - padR) * invR;
              const nz = Math.sqrt(Math.max(0, 1.0 - (lnx * lnx + lny * lny)));
              const ndotl = (lnx * lx + lny * ly + nz * lz) * Math.min(1.25, intensity);
              const ndoth = lnx * hx + lny * hy + nz * hz;
              const checker = ((i + j) & 1) === 0;
              let col;
              if (intensity > 0.30 && ndoth > 0.952) col = pal.spec;
              else if (ndotl > 0.42) col = pal.base;
              else if (ndotl > 0.22) col = checker ? pal.base : pal.shade1;
              else if (ndotl > 0.0) col = pal.shade1;
              else if (ndotl > -0.20) col = checker ? pal.shade1 : pal.shade2;
              else col = pal.shade2;
              bctx.fillStyle = col;
              bctx.fillRect(i, j, 1, 1);
            } else {
              if (
                (i > 0 && inside[idx - 1]) ||
                (i < dim - 1 && inside[idx + 1]) ||
                (j > 0 && inside[idx - dim]) ||
                (j < dim - 1 && inside[idx + dim])
              ) {
                bctx.fillStyle = pal.outline;
                bctx.fillRect(i, j, 1, 1);
              }
            }
          }
        }
        return { c, padR };
      });
      ctx.drawImage(entry.c, Math.round(cx) - entry.padR, Math.round(cy) - entry.padR);
      return;
    }

    const rx = baseR * sx;
    const ry = baseR * sy;
    const maxR = Math.ceil(Math.max(rx, ry)) + 2;
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const cosA = Math.cos(-angle);
    const sinA = Math.sin(-angle);

    let hx = lx, hy = ly, hz = lz + 1.0;
    const hLen = Math.hypot(hx, hy, hz) || 1;
    hx /= hLen; hy /= hLen; hz /= hLen;

    const minX = icx - maxR, maxX = icx + maxR;
    const minY = icy - maxR, maxY = icy + maxR;
    const w = maxX - minX + 1, h = maxY - minY + 1;

    const inside = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) {
      const dy = (minY + j) - cy;
      for (let i = 0; i < w; i++) {
        const dx = (minX + i) - cx;
        const lnx = (dx * cosA - dy * sinA) / rx;
        const lny = (dx * sinA + dy * cosA) / ry;
        if (lnx * lnx + lny * lny <= 1.0) inside[j * w + i] = 1;
      }
    }

    for (let j = 0; j < h; j++) {
      const py = minY + j;
      const dy = py - cy;
      for (let i = 0; i < w; i++) {
        const idx = j * w + i;
        const px = minX + i;
        if (inside[idx]) {
          const dx = px - cx;
          const lnx = (dx * cosA - dy * sinA) / rx;
          const lny = (dx * sinA + dy * cosA) / ry;
          const nz = Math.sqrt(Math.max(0, 1.0 - (lnx * lnx + lny * lny)));
          const wnx = lnx * cosA + lny * sinA;
          const wny = -lnx * sinA + lny * cosA;

          const ndotl = (wnx * lx + wny * ly + nz * lz) * Math.min(1.25, intensity);
          const ndoth = wnx * hx + wny * hy + nz * hz;
          const checker = ((px + py) & 1) === 0;

          let col;
          if (intensity > 0.30 && ndoth > 0.952) col = pal.spec;
          else if (ndotl > 0.42) col = pal.base;
          else if (ndotl > 0.22) col = checker ? pal.base : pal.shade1;
          else if (ndotl > 0.0) col = pal.shade1;
          else if (ndotl > -0.20) col = checker ? pal.shade1 : pal.shade2;
          else col = pal.shade2;
          ctx.fillStyle = col;
          ctx.fillRect(px, py, 1, 1);
        } else {
          const left = i > 0 && inside[idx - 1];
          const right = i < w - 1 && inside[idx + 1];
          const up = j > 0 && inside[idx - w];
          const down = j < h - 1 && inside[idx + w];
          if (left || right || up || down) {
            ctx.fillStyle = pal.outline;
            ctx.fillRect(px, py, 1, 1);
          }
        }
      }
    }
  }

  // =========================================================================
  // 3. DYNAMIC NORMAL-MAPPED WOODEN CRATE (28x28) + LIVE 1PX BURNING / DARK GREY CHAR!
  // =========================================================================
  const WOOD_RAMP_RGB = [
    [66, 36, 24],   // Deep wood shadow
    [106, 60, 36],  // Dark timber
    [152, 88, 48],  // Mid timber
    [196, 122, 66], // Lit timber
    [228, 162, 98], // Bright edge highlight
  ];
  // Darker, noticeably greyer ashy charcoal palette for burnt wood pixels!
  const CHAR_RAMP_RGB = [
    [16, 17, 20],   // Deep soot charcoal
    [26, 28, 33],   // Dark charcoal grey
    [40, 43, 50],   // Ashy burnt grey
    [58, 62, 70],   // Lit ash highlight
  ];
  const CRATE_OUTLINE_RGB = [36, 20, 26];
  const CRATE_NAIL_RGB = [78, 74, 88];

  function buildCrateNormalMap() {
    const s = 28;
    const pixels = new Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const border = x === 0 || y === 0 || x === s - 1 || y === s - 1;
        const isNail = (x === 2 || x === s - 3) && (y === 2 || y === s - 3);
        const frame = x <= 4 || y <= 4 || x >= s - 5 || y >= s - 5;
        const innerSeam =
          ((x === 4 || x === s - 5) && y >= 4 && y <= s - 5) ||
          ((y === 4 || y === s - 5) && x >= 4 && x <= s - 5);
        const diag = Math.abs((x - 5) - (y - 5)) <= 1 && x >= 5 && x <= s - 6 && y >= 5 && y <= s - 6;

        let nx = (x - 13.5) / 14.0 * 0.45;
        let ny = (y - 13.5) / 14.0 * 0.45;
        let ao = 1.0;

        if (x === 1) nx = -0.82;
        else if (x === s - 2) nx = 0.82;
        if (y === 1) ny = -0.82;
        else if (y === s - 2) ny = 0.82;

        if (innerSeam) {
          ao = 0.62;
        } else if (!frame && !diag) {
          // Recessed inner planks
          ao = (y - 5) % 6 === 0 ? 0.56 : 0.78;
          if (y === 5) ny = 0.55;
          if (y === s - 6) ny = -0.55;
          if (x === 5) nx = 0.55;
          if (x === s - 6) nx = -0.55;
        } else if (diag) {
          ao = 0.96;
        }

        const nxy2 = nx * nx + ny * ny;
        const nz = nxy2 < 0.94 ? Math.sqrt(1 - nxy2) : 0.25;
        const inv = 1 / Math.hypot(nx, ny, nz);
        pixels[y * s + x] = {
          border,
          isNail,
          nx: nx * inv,
          ny: ny * inv,
          nz: nz * inv,
          ao,
        };
      }
    }
    return pixels;
  }

  const crateNormals = buildCrateNormalMap();
  const crateIntactCache = new Map();

  function renderCratePixelsToImageData(data, lx, ly, lz, intensity, st, fuel, wet, tick) {
    const s = 28;
    const intScale = Math.min(1.18, 0.28 + intensity * 0.85);
    for (let py = 0; py < s; py++) {
      for (let px = 0; px < s; px++) {
        const i = py * s + px;
        const off = i << 2;
        const p = crateNormals[i];
        const burnState = st ? st[i] : 0;

        // State 3 = broken-off plank / crumbled chunk -> transparent hole!
        if (burnState === 3) {
          data[off + 3] = 0;
          continue;
        }

        let brokenEdge = false;
        if (st) {
          if (
            (px > 0 && st[i - 1] === 3) ||
            (px < s - 1 && st[i + 1] === 3) ||
            (py > 0 && st[i - s] === 3) ||
            (py < s - 1 && st[i + s] === 3)
          ) {
            brokenEdge = true;
          }
        }

        let rgb;
        if (burnState === 1) {
          const f = fuel ? fuel[i] : 1.0;
          const flick = (i * 19 + tick) & 3;
          if (f > 2.8 && flick === 0) rgb = [255, 246, 190];
          else if (f > 1.7) rgb = [255, 188, 44];
          else if (f > 0.75) rgb = [240, 90, 26];
          else rgb = [165, 32, 28];
        } else if (p.border || brokenEdge) {
          rgb = burnState === 2 ? [14, 15, 18] : CRATE_OUTLINE_RGB;
        } else if (p.isNail && burnState === 0) {
          rgb = CRATE_NAIL_RGB;
        } else {
          const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz) * p.ao;
          const litVal = Math.max(0, Math.min(1, (ndotl * 0.58 + 0.46) * intScale));
          rgb = pickDitheredRamp(burnState === 2 ? CHAR_RAMP_RGB : WOOD_RAMP_RGB, litVal, px, py);
        }

        let r = rgb[0], g = rgb[1], b = rgb[2];
        if (wet && wet[i] > 0.25 && burnState !== 1) {
          r = Math.round(r * 0.72);
          g = Math.round(g * 0.78);
          b = Math.min(255, Math.round(b * 0.94) + 12);
        }
        data[off] = r;
        data[off + 1] = g;
        data[off + 2] = b;
        data[off + 3] = 255;
      }
    }
  }

  function drawLitCrate(ctx, x, y, angle, crateBody, light, time = 0) {
    const { lx, ly, lz, intensity } = toLocalLight(light, angle);
    const qLightKey = `${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;
    const isClean =
      !crateBody ||
      (crateBody.burningCount === 0 &&
        crateBody.charredCount === 0 &&
        crateBody.missingCount === 0 &&
        (crateBody.wetCount || 0) === 0);

    let drawCanvas;
    if (isClean) {
      drawCanvas = cacheGetOrSet(crateIntactCache, qLightKey, 192, () => {
        const { c, ctx: cctx } = makeCanvas(28, 28);
        const img = cctx.createImageData(28, 28);
        renderCratePixelsToImageData(img.data, lx, ly, lz, intensity, null, null, null, 0);
        cctx.putImageData(img, 0, 0);
        return c;
      });
    } else {
      const tick = crateBody.burningCount > 0 ? Math.floor(time * 14) : 0;
      const bKey = `${crateBody.woodVersion || 0}|${qLightKey}|${tick}`;
      if (!crateBody._cache) {
        const pair = makeCanvas(28, 28);
        crateBody._cache = { c: pair.c, ctx: pair.ctx, img: pair.ctx.createImageData(28, 28) };
      }
      if (crateBody._cacheKey !== bKey) {
        renderCratePixelsToImageData(
          crateBody._cache.img.data,
          lx, ly, lz, intensity,
          crateBody.woodState,
          crateBody.woodFuel,
          crateBody.woodWet,
          tick
        );
        crateBody._cache.ctx.putImageData(crateBody._cache.img, 0, 0);
        crateBody._cacheKey = bKey;
      }
      drawCanvas = crateBody._cache.c;
    }

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(drawCanvas, -14, -14);
    ctx.restore();
  }

  // Render an exact falling plank/chunk sprite from detached crate pixels [{x, y, state}]
  function buildDetachedWoodChunk(coords) {
    if (!coords || coords.length === 0) return null;
    let minX = 28, maxX = -1, minY = 28, maxY = -1;
    for (const pt of coords) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const w = (maxX - minX + 1) + 2;
    const h = (maxY - minY + 1) + 2;
    const { c, ctx } = makeCanvas(w, h);
    const mask = new Uint8Array(w * h);
    let hasBurning = false;

    for (const pt of coords) {
      const lx = pt.x - minX + 1;
      const ly = pt.y - minY + 1;
      mask[ly * w + lx] = 1;
      const p = crateNormals[pt.y * 28 + pt.x];
      if (pt.state === 1) {
        hasBurning = true;
        ctx.fillStyle = "#ff9628";
      } else if (pt.state === 2) {
        ctx.fillStyle = ((pt.x + pt.y) & 1) === 0 ? "#2a2d34" : "#1d1f24";
      } else if (p && p.isNail) {
        ctx.fillStyle = "#483842";
      } else {
        // Real plank grain & beveled shading matching the intact crate!
        const litVal = p ? Math.max(0, Math.min(1, ((p.nx * -0.45 + p.ny * -0.55 + p.nz * 0.70) * p.ao) * 0.58 + 0.48)) : 0.58;
        const rgb = pickDitheredRamp(WOOD_RAMP_RGB, litVal, pt.x, pt.y);
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      }
      ctx.fillRect(lx, ly, 1, 1);
    }

    // Crisp 1px dark fracture outline around the broken chunk
    ctx.fillStyle = "#121318";
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (mask[idx]) continue;
        if (
          (x > 0 && mask[idx - 1]) ||
          (x < w - 1 && mask[idx + 1]) ||
          (y > 0 && mask[idx - w]) ||
          (y < h - 1 && mask[idx + w])
        ) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    const cx = (minX + maxX + 1) * 0.5;
    const cy = (minY + maxY + 1) * 0.5;
    return {
      canvas: c,
      ox: cx - 14,
      oy: cy - 14,
      r: Math.max(2.5, Math.min(w, h) * 0.42),
      onFire: hasBurning,
    };
  }

  // Split ALL remaining pixels of a burnt/broken crate into 6-7 real jagged wood/charcoal chunks!
  function splitLiveCrateIntoChunks(crate) {
    const s = crate.woodSize || 28;
    const st = crate.woodState;
    const seeds = [
      { x: 6, y: 6 }, { x: 21, y: 6 },
      { x: 14, y: 13 },
      { x: 5, y: 18 }, { x: 22, y: 18 },
      { x: 9, y: 24 }, { x: 20, y: 24 },
    ];
    const buckets = seeds.map(() => []);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const v = st ? st[y * s + x] : 0;
        if (v === 3) continue; // Already crumbled away
        const jx = Math.sin(y * 1.1 + x * 0.5) * 1.6;
        const jy = Math.cos(x * 0.9 - y * 0.6) * 1.6;
        let best = 0, bestD = Infinity;
        for (let k = 0; k < seeds.length; k++) {
          const dx = (x + jx) - seeds[k].x;
          const dy = (y + jy) - seeds[k].y;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = k; }
        }
        buckets[best].push({ x, y, state: v });
      }
    }
    const pieces = [];
    for (const b of buckets) {
      if (b.length >= 3) {
        const pc = buildDetachedWoodChunk(b);
        if (pc) pieces.push(pc);
      }
    }
    return pieces;
  }

  // Static icon version of crate for dock
  const crateSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitCrate(ctx, 14, 14, 0, null, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 }, 0);
    return c;
  })();

  // =========================================================================
  // 4. DYNAMIC NORMAL-MAPPED HEAVY IRON BLOCK (28x28)
  // =========================================================================
  const IRON_RAMP_RGB = [
    [34, 39, 54],    // Deep shadowed iron
    [60, 68, 90],    // Dark steel
    [94, 106, 134],  // Mid brushed steel
    [142, 156, 186], // Lit steel
    [198, 210, 232], // Bright steel bevel
  ];
  const IRON_SPEC_RGB = [236, 244, 255];
  const IRON_OUTLINE_RGB = [18, 18, 30];

  function buildIronNormalMap() {
    const s = 28;
    const pixels = new Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const border = x === 0 || y === 0 || x === s - 1 || y === s - 1;
        let nx = (x - 13.5) / 14.0 * 0.50;
        let ny = (y - 13.5) / 14.0 * 0.50;
        let ao = 1.0;
        let gloss = 0.92;

        // Sharp chamfered outer steel bevel
        if (x === 1 || x === 2) nx = -0.84;
        else if (x === s - 2 || x === s - 3) nx = 0.84;
        if (y === 1 || y === 2) ny = -0.84;
        else if (y === s - 2 || y === s - 3) ny = 0.84;

        // Recessed center panel groove
        const inGroove =
          ((x === 5 || x === s - 6) && y >= 5 && y <= s - 6) ||
          ((y === 5 || y === s - 6) && x >= 5 && x <= s - 6);
        if (inGroove) {
          ao = 0.54;
          gloss = 0.25;
        } else if (x > 5 && x < s - 6 && y > 5 && y < s - 6) {
          ao = 0.88;
        }

        // Raised steel corner rivets
        for (const [rx, ry] of [[3, 3], [s - 4, 3], [3, s - 4], [s - 4, s - 4]]) {
          if (x === rx && y === ry) { nx = -0.4; ny = -0.4; ao = 1.18; gloss = 1.15; }
          else if (x === rx + 1 && y === ry + 1) { ao = 0.45; gloss = 0.2; }
        }

        const nxy2 = nx * nx + ny * ny;
        const nz = nxy2 < 0.94 ? Math.sqrt(1 - nxy2) : 0.25;
        const inv = 1 / Math.hypot(nx, ny, nz);
        pixels[y * s + x] = { border, nx: nx * inv, ny: ny * inv, nz: nz * inv, ao, gloss };
      }
    }
    return pixels;
  }

  const ironNormals = buildIronNormalMap();
  const ironCache = new Map();

  function drawLitIron(ctx, x, y, angle, light) {
    const { lx, ly, lz, hx, hy, hz, intensity } = toLocalLight(light, angle);
    const key = `${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;
    const cached = cacheGetOrSet(ironCache, key, 192, () => {
      const s = 28;
      const { c, ctx: ictx } = makeCanvas(s, s);
      const img = ictx.createImageData(s, s);
      const data = img.data;
      const intScale = Math.min(1.20, 0.26 + intensity * 0.88);

      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          const i = py * s + px;
          const off = i << 2;
          const p = ironNormals[i];
          let rgb;

          if (p.border) {
            rgb = IRON_OUTLINE_RGB;
          } else {
            const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz) * p.ao;
            const ndoth = p.nx * hx + p.ny * hy + p.nz * hz;
            if (intensity > 0.34 && ndoth * p.gloss > 0.94) {
              rgb = IRON_SPEC_RGB;
            } else {
              const litVal = Math.max(0, Math.min(1, (ndotl * 0.62 + 0.44) * intScale));
              rgb = pickDitheredRamp(IRON_RAMP_RGB, litVal, px, py);
            }
          }

          data[off] = rgb[0];
          data[off + 1] = rgb[1];
          data[off + 2] = rgb[2];
          data[off + 3] = 255;
        }
      }

      ictx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -14, -14);
    ctx.restore();
  }

  const ironSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitIron(ctx, 14, 14, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  // =========================================================================
  // 5. DYNAMICALLY LIT COIL SPRING PAD (32x16)
  // =========================================================================
  const SPRING_RED_RAMP = [
    [118, 20, 52],
    [184, 34, 64],
    [244, 76, 84],
    [255, 190, 46],
  ];
  const springScratch = makeCanvas(32, 16);

  function drawLitSpring(ctx, x, y, angle, compressed, light) {
    const sctx = springScratch.ctx;
    sctx.clearRect(0, 0, 32, 16);
    const { lx, ly, intensity } = toLocalLight(light, angle);
    const topY = compressed ? 5 : 1;

    // Steel base plate (lit side tracks real light direction!)
    sctx.fillStyle = "#181420";
    sctx.fillRect(2, 12, 28, 4);
    for (let px = 3; px < 29; px++) {
      const u = (px - 15.5) / 13.0;
      const lit = Math.max(0, Math.min(1, (u * lx * 0.6 - ly * 0.4 + 0.5) * Math.min(1.15, 0.3 + intensity * 0.8)));
      const col = pickDitheredRamp(IRON_RAMP_RGB, lit, px, 13);
      sctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      sctx.fillRect(px, 13, 1, 2);
    }

    // Coil spring
    sctx.fillStyle = "#221a28";
    sctx.fillRect(8, topY + 4, 16, 12 - (topY + 4));
    for (let py = topY + 5; py < 12; py += 2) {
      for (let px = 9; px < 23; px++) {
        const u = (px - 15.5) / 7.0;
        const lit = Math.max(0, Math.min(1, (u * lx * 0.55 + 0.55) * Math.min(1.15, 0.3 + intensity * 0.8)));
        const col = pickDitheredRamp(IRON_RAMP_RGB, lit, px, py);
        sctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        sctx.fillRect(px, py, 1, 1);
      }
    }

    // Red dithered bumper cap (dynamically shaded!)
    sctx.fillStyle = "#2c0e22";
    sctx.fillRect(1, topY, 30, 6);
    for (let py = topY + 1; py < topY + 5; py++) {
      const ny = py === topY + 1 ? -0.75 : py === topY + 4 ? 0.75 : 0;
      for (let px = 2; px < 30; px++) {
        const nx = ((px - 15.5) / 14.0) * 0.75;
        const lit = Math.max(0, Math.min(1, (nx * lx + ny * ly + 0.55) * Math.min(1.15, 0.3 + intensity * 0.8)));
        const col = pickDitheredRamp(SPRING_RED_RAMP, lit, px, py);
        sctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        sctx.fillRect(px, py, 1, 1);
      }
    }

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(springScratch.c, -16, -8);
    ctx.restore();
  }

  const springIdle = (() => {
    const { c, ctx } = makeCanvas(32, 16);
    drawLitSpring(ctx, 16, 8, 0, false, { lx: -0.5, ly: -0.6, lz: 0.6, intensity: 1.0 });
    return c;
  })();

  // =========================================================================
  // 5B. 3D NORMAL-MAPPED FACETED EARTH BOULDER (30x30, 3 VARIANTS + ROCK SHARDS)
  // =========================================================================
  const ROCK_RAMP_RGB = [
    [40, 36, 44],   // Deep shadow granite
    [68, 63, 72],   // Dark slate
    [104, 98, 106], // Mid granite
    [146, 138, 144],// Lit stone facet
    [192, 184, 182],// Bright rock edge
  ];
  const MOSS_RAMP_RGB = [
    [32, 58, 36],
    [54, 96, 50],
    [88, 138, 66],
    [128, 174, 88],
  ];
  const ROCK_OUTLINE_RGB = [20, 17, 24];
  const ROCK_CRACK_RGB = [26, 22, 28];

  function buildRockNormalVariant(variant) {
    const s = 30;
    const half = 14.5;
    const inside = new Uint8Array(s * s);
    const seedA = 1.1 + variant * 2.17;
    const seedB = 0.7 + variant * 1.63;

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = x - half;
        const dy = y - half;
        const ang = Math.atan2(dy, dx);
        // Faceted angular polygon-like boulder silhouette (organic jagged stone!)
        const facet =
          Math.cos(ang * 5 + seedA) * 1.15 +
          Math.sin(ang * 3 - seedB) * 1.05 +
          Math.cos(ang * 7 + seedA * 1.7) * 0.55;
        const maxR = 11.4 + facet;
        if (dx * dx + dy * dy <= maxR * maxR) {
          inside[y * s + x] = 1;
        }
      }
    }

    const pixels = [];
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const idx = y * s + x;
        if (!inside[idx]) {
          // 1px dark rock outline
          if (
            (x > 0 && inside[idx - 1]) ||
            (x < s - 1 && inside[idx + 1]) ||
            (y > 0 && inside[idx - s]) ||
            (y < s - 1 && inside[idx + s])
          ) {
            pixels.push({ x, y, kind: "outline" });
          }
          continue;
        }
        const dx = (x - half) / 13.0;
        const dy = (y - half) / 13.0;
        // Chiseled flat stone facets via quantized angular noise
        const ridge = Math.sin(x * 0.48 + y * 0.25 + seedA) * 0.28 + Math.cos(x * 0.28 - y * 0.52 + seedB) * 0.24;
        let nx = dx * 0.82 + ridge;
        let ny = dy * 0.82 - ridge * 0.75;
        const nxy2 = nx * nx + ny * ny;
        const nz = nxy2 < 0.92 ? Math.sqrt(1 - nxy2) : 0.28;
        const inv = 1 / Math.hypot(nx, ny, nz);
        const speck = ((x * 29 + y * 53 + variant * 19) & 15);
        const ao = speck === 0 ? 0.78 : speck === 15 ? 1.14 : 0.96 + ridge * 0.22;
        // Subtle earthy moss patches near top facet
        const isMoss = dy < -0.22 && Math.sin(x * 0.7 + seedB) + Math.cos(y * 0.9 + seedA) > 0.75;
        // Deterministic crack masks for damage stages 1 & 2
        const c1 = Math.abs((x - 14) - (y - 10) * 0.6 + Math.sin(y * 0.8) * 1.1) < 0.65 && y >= 7 && y <= 20;
        const c2 = Math.abs((x - 15) + (y - 16) * 0.75 + Math.cos(x * 0.7) * 1.1) < 0.65 && x >= 7 && x <= 23;
        pixels.push({ x, y, kind: "stone", nx: nx * inv, ny: ny * inv, nz: nz * inv, ao, isMoss, c1, c2 });
      }
    }
    return pixels;
  }

  const rockNormalVariants = [
    buildRockNormalVariant(0),
    buildRockNormalVariant(1),
    buildRockNormalVariant(2),
  ];
  const rockCache = new Map();

  function drawLitRock(ctx, x, y, angle, damageStage, variant, light) {
    const vIdx = (variant || 0) % 3;
    const stage = damageStage || 0;
    const { lx, ly, lz, intensity } = toLocalLight(light, angle);
    const key = `${vIdx}|${stage}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(rockCache, key, 192, () => {
      const { c, ctx: rctx } = makeCanvas(30, 30);
      const img = rctx.createImageData(30, 30);
      const data = img.data;
      const pixels = rockNormalVariants[vIdx];
      const intScale = Math.min(1.22, 0.28 + intensity * 0.86);

      for (let i = 0; i < pixels.length; i++) {
        const p = pixels[i];
        const off = (p.y * 30 + p.x) * 4;
        let rgb;
        if (p.kind === "outline") {
          rgb = ROCK_OUTLINE_RGB;
        } else if ((stage >= 1 && p.c1) || (stage >= 2 && p.c2)) {
          rgb = ROCK_CRACK_RGB;
        } else {
          const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz) * p.ao;
          const litVal = Math.max(0, Math.min(1, (ndotl * 0.64 + 0.44) * intScale));
          rgb = pickDitheredRamp(p.isMoss ? MOSS_RAMP_RGB : ROCK_RAMP_RGB, litVal, p.x, p.y);
        }
        data[off] = rgb[0];
        data[off + 1] = rgb[1];
        data[off + 2] = rgb[2];
        data[off + 3] = 255;
      }
      rctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -15, -15);
    ctx.restore();
  }

  // Pre-build 6 chunky jagged granite shards for when an Earth Boulder shatters!
  const rockShardPieces = (() => {
    const seeds = [
      { x: 10, y: 9 }, { x: 20, y: 10 },
      { x: 8, y: 17 }, { x: 16, y: 15 }, { x: 22, y: 18 },
      { x: 14, y: 22 },
    ];
    const pixels = rockNormalVariants[0];
    const buckets = seeds.map(() => []);
    for (const p of pixels) {
      if (p.kind !== "stone") continue;
      let best = 0, bestD = Infinity;
      for (let k = 0; k < seeds.length; k++) {
        const d = (p.x - seeds[k].x) ** 2 + (p.y - seeds[k].y) ** 2;
        if (d < bestD) { bestD = d; best = k; }
      }
      buckets[best].push(p);
    }
    const pieces = [];
    for (const b of buckets) {
      if (b.length < 4) continue;
      let minX = 30, maxX = -1, minY = 30, maxY = -1;
      for (const p of b) {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      }
      const pw = maxX - minX + 3, ph = maxY - minY + 3;
      const { c, ctx: pctx } = makeCanvas(pw, ph);
      const mask = new Uint8Array(pw * ph);
      for (const p of b) {
        const lx = p.x - minX + 1, ly = p.y - minY + 1;
        mask[ly * pw + lx] = 1;
        const litVal = Math.max(0, Math.min(1, ((p.nx * -0.45 + p.ny * -0.55 + p.nz * 0.70) * p.ao) * 0.62 + 0.46));
        const rgb = pickDitheredRamp(p.isMoss ? MOSS_RAMP_RGB : ROCK_RAMP_RGB, litVal, p.x, p.y);
        pctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        pctx.fillRect(lx, ly, 1, 1);
      }
      pctx.fillStyle = "#141118";
      for (let y = 0; y < ph; y++) {
        for (let x = 0; x < pw; x++) {
          const i = y * pw + x;
          if (mask[i]) continue;
          if ((x > 0 && mask[i - 1]) || (x < pw - 1 && mask[i + 1]) || (y > 0 && mask[i - pw]) || (y < ph - 1 && mask[i + pw])) {
            pctx.fillRect(x, y, 1, 1);
          }
        }
      }
      pieces.push({
        canvas: c,
        ox: (minX + maxX + 1) * 0.5 - 15,
        oy: (minY + maxY + 1) * 0.5 - 15,
        r: Math.max(3.5, Math.min(pw, ph) * 0.42),
      });
    }
    return pieces;
  })();

  const rockIconSprite = (() => {
    const { c, ctx } = makeCanvas(30, 30);
    drawLitRock(ctx, 15, 15, 0, 0, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  // =========================================================================
  // 5C. 3D NORMAL-MAPPED EXPLOSIVE TNT CRATE (28x28)
  // =========================================================================
  const TNT_RED_RAMP = [
    [98, 18, 28],
    [154, 28, 36],
    [206, 44, 44],
    [244, 78, 62],
    [255, 142, 114],
  ];
  const TNT_LABEL_PIXELS = (() => {
    // Crisp 3x5 pixel letters "T N T" centered inside the red band (x=7..20, y=11..15)
    const rows = [
      "111.1..1.111",
      ".1..11.1..1.",
      ".1..1.11..1.",
      ".1..1..1..1.",
      ".1..1..1..1.",
    ];
    const set = new Set();
    for (let ry = 0; ry < rows.length; ry++) {
      for (let rx = 0; rx < rows[ry].length; rx++) {
        if (rows[ry][rx] === "1") set.add((11 + ry) * 28 + (8 + rx));
      }
    }
    return set;
  })();
  const tntCache = new Map();

  function drawLitTNT(ctx, x, y, angle, fuseTimer, light, simTime) {
    const { lx, ly, lz, intensity } = toLocalLight(light, angle);
    const blink = fuseTimer > 0 && Math.sin(simTime * (18 + (1 - Math.min(1, fuseTimer)) * 38)) > 0.1 ? 1 : 0;
    const key = `${blink}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(tntCache, key, 192, () => {
      const s = 28;
      const { c, ctx: tctx } = makeCanvas(s, s);
      const img = tctx.createImageData(s, s);
      const data = img.data;
      const intScale = Math.min(1.22, 0.28 + intensity * 0.86);

      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          const i = py * s + px;
          const off = i << 2;
          const p = crateNormals[i];
          let rgb;

          if (p.border) {
            rgb = CRATE_OUTLINE_RGB;
          } else if (blink && (px > 1 && px < s - 2 && py > 1 && py < s - 2)) {
            rgb = TNT_LABEL_PIXELS.has(i) ? [255, 255, 255] : [255, 226, 152];
          } else if (TNT_LABEL_PIXELS.has(i)) {
            const litVal = Math.min(1, 0.72 + intensity * 0.3);
            rgb = [Math.round(255 * litVal), Math.round(246 * litVal), Math.round(224 * litVal)];
          } else if (py >= 7 && py <= 20 && px >= 2 && px <= 25) {
            // Red painted TNT band with wood grain normal bevels
            const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz) * p.ao;
            const litVal = Math.max(0, Math.min(1, (ndotl * 0.62 + 0.44) * intScale));
            rgb = pickDitheredRamp(TNT_RED_RAMP, litVal, px, py);
          } else if ((px === 3 || px === 4 || px === s - 4 || px === s - 5) && (py === 3 || py === 4 || py === s - 4 || py === s - 5)) {
            const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz);
            rgb = pickDitheredRamp(IRON_RAMP_RGB, Math.max(0, Math.min(1, (ndotl * 0.6 + 0.5) * intScale)), px, py);
          } else {
            const ndotl = (p.nx * lx + p.ny * ly + p.nz * lz) * p.ao;
            const litVal = Math.max(0, Math.min(1, (ndotl * 0.64 + 0.42) * intScale));
            rgb = pickDitheredRamp(WOOD_RAMP_RGB, litVal, px, py);
          }
          data[off] = rgb[0];
          data[off + 1] = rgb[1];
          data[off + 2] = rgb[2];
          data[off + 3] = 255;
        }
      }
      tctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -14, -14);
    // Cute corner fuse sticking out the top center!
    ctx.fillStyle = "#180e14";
    ctx.fillRect(-1, -18, 3, 4);
    ctx.fillStyle = "#d8c49a";
    ctx.fillRect(0, -17, 1, 3);
    if (fuseTimer > 0) {
      const flick = ((simTime * 28) | 0) & 1;
      ctx.fillStyle = flick ? "#fff8ce" : "#ffc62e";
      ctx.fillRect(-1, -20, 3, 3);
      ctx.fillStyle = "#ff5c24";
      ctx.fillRect(-2, -19, 1, 1);
      ctx.fillRect(2, -19, 1, 1);
    }
    ctx.restore();
  }

  const tntIconSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitTNT(ctx, 14, 14, 0, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 }, 0);
    return c;
  })();

  const tntShardPieces = (() => {
    const pieces = [];
    for (let k = 0; k < 6; k++) {
      const isRed = k % 2 === 0;
      const pw = 6 + (k % 3);
      const ph = 5 + ((k + 1) % 3);
      const { c, ctx: pctx } = makeCanvas(pw, ph);
      pctx.fillStyle = "#1a0e14";
      pctx.fillRect(0, 0, pw, ph);
      pctx.fillStyle = isRed ? "#cc2c34" : "#9c5e36";
      pctx.fillRect(1, 1, pw - 2, ph - 2);
      pctx.fillStyle = isRed ? "#f46c58" : "#cf8a4e";
      pctx.fillRect(1, 1, pw - 3, 1);
      pieces.push({
        canvas: c,
        ox: ((k % 3) - 1) * 7,
        oy: (Math.floor(k / 3) - 0.5) * 9,
        r: Math.max(3, Math.min(pw, ph) * 0.45),
      });
    }
    return pieces;
  })();

  // =========================================================================
  // 5D. TRANSLUCENT CRYSTAL GLASS BLOCK (28x28) + 8 GLASS SHARDS
  // =========================================================================
  const glassCache = new Map();

  function drawLitGlass(ctx, x, y, angle, damageStage, light) {
    const stage = damageStage || 0;
    const { lx, ly, intensity } = toLocalLight(light, angle);
    const key = `${stage}|${Math.round(lx * 5)},${Math.round(ly * 5)},${Math.round(Math.min(1.35, intensity) * 8)}`;

    const cached = cacheGetOrSet(glassCache, key, 192, () => {
      const s = 28;
      const { c, ctx: gctx } = makeCanvas(s, s);
      const img = gctx.createImageData(s, s);
      const data = img.data;
      const glintShift = Math.round((lx - ly) * 4);
      const litBoost = Math.min(1.18, 0.45 + intensity * 0.72);

      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          const off = (py * s + px) << 2;
          const border = px === 0 || py === 0 || px === s - 1 || py === s - 1;
          const bevel = px === 1 || py === 1 || px === s - 2 || py === s - 2;
          const c1 = stage >= 1 && (
            (Math.abs((px - 7) - (py - 4) * 0.75) < 0.72 && py >= 4 && py <= 18) ||
            (Math.abs((px - 15) + (py - 12) * 0.5) < 0.65 && py >= 9 && py <= 20)
          );
          const c2 = stage >= 2 && (
            (Math.abs((px - 20) + (py - 6) * 0.85) < 0.75 && py >= 5 && py <= 23) ||
            (Math.abs((py - 18) - (px - 6) * 0.35) < 0.65 && px >= 5 && px <= 22)
          );

          if (border) {
            data[off] = Math.round(86 * litBoost);
            data[off + 1] = Math.round(156 * litBoost);
            data[off + 2] = Math.round(184 * litBoost);
            data[off + 3] = 225;
          } else if (c1 || c2) {
            data[off] = 232;
            data[off + 1] = 250;
            data[off + 2] = 255;
            data[off + 3] = 235;
          } else if (bevel) {
            const topSide = (px === 1 && lx <= 0.3) || (py === 1 && ly <= 0.3);
            data[off] = topSide ? Math.min(255, Math.round(216 * litBoost)) : Math.round(118 * litBoost);
            data[off + 1] = topSide ? Math.min(255, Math.round(248 * litBoost)) : Math.round(202 * litBoost);
            data[off + 2] = topSide ? 255 : Math.round(230 * litBoost);
            data[off + 3] = topSide ? 210 : 165;
          } else {
            const diag = px + py - glintShift;
            const isGlint = (diag >= 12 && diag <= 15) || (diag >= 19 && diag <= 20) || (diag >= 36 && diag <= 37);
            if (isGlint) {
              data[off] = Math.min(255, Math.round(224 * litBoost));
              data[off + 1] = Math.min(255, Math.round(252 * litBoost));
              data[off + 2] = 255;
              data[off + 3] = 172;
            } else {
              const checker = ((px + py) & 1) === 0;
              data[off] = Math.round((checker ? 132 : 98) * litBoost);
              data[off + 1] = Math.round((checker ? 218 : 186) * litBoost);
              data[off + 2] = Math.round((checker ? 242 : 218) * litBoost);
              data[off + 3] = 96;
            }
          }
        }
      }
      gctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -14, -14);
    ctx.restore();
  }

  const glassIconSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitGlass(ctx, 14, 14, 0, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  const glassShardPieces = (() => {
    const shapes = [
      [[0,2],[3,0],[6,3],[2,5]],
      [[1,0],[5,1],[6,4],[2,6],[0,3]],
      [[0,1],[4,0],[7,2],[3,4]],
      [[1,0],[4,2],[3,6],[0,4]],
      [[0,2],[3,0],[5,4],[1,5]],
      [[2,0],[6,1],[5,5],[0,3]],
      [[0,0],[4,1],[6,4],[2,5]],
      [[1,1],[5,0],[4,5],[0,4]],
    ];
    return shapes.map((pts, idx) => {
      const { c, ctx: pctx } = makeCanvas(8, 8);
      pctx.fillStyle = "rgba(156, 232, 250, 0.85)";
      pctx.beginPath();
      pctx.moveTo(pts[0][0] + 0.5, pts[0][1] + 0.5);
      for (let i = 1; i < pts.length; i++) pctx.lineTo(pts[i][0] + 0.5, pts[i][1] + 0.5);
      pctx.closePath();
      pctx.fill();
      pctx.fillStyle = "rgba(240, 252, 255, 0.95)";
      pctx.fillRect(pts[0][0] + 1, pts[0][1], 2, 1);
      pctx.fillRect(pts[1][0], pts[1][1] + 1, 1, 2);
      const ang = (idx / shapes.length) * Math.PI * 2;
      return {
        canvas: c,
        ox: Math.cos(ang) * 7.5,
        oy: Math.sin(ang) * 7.5,
        r: 3.4,
      };
    });
  })();

  // =========================================================================
  // 5E. 3D NORMAL-MAPPED FROSTED ICE BLOCK (28x28) + 6 ICE SHARDS
  // =========================================================================
  const ICE_RAMP_RGB = [
    [54, 110, 166],
    [88, 158, 214],
    [136, 206, 244],
    [194, 236, 254],
    [238, 252, 255],
  ];
  const ICE_OUTLINE_RGB = [26, 56, 94];
  const iceCache = new Map();

  function drawLitIce(ctx, x, y, angle, damageStage, light) {
    const stage = damageStage || 0;
    const { lx, ly, lz, hx, hy, hz, intensity } = toLocalLight(light, angle);
    const key = `${stage}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(iceCache, key, 192, () => {
      const s = 28;
      const { c, ctx: ictx } = makeCanvas(s, s);
      const img = ictx.createImageData(s, s);
      const data = img.data;
      const intScale = Math.min(1.22, 0.34 + intensity * 0.84);

      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          const i = py * s + px;
          const off = i << 2;
          const border = px === 0 || py === 0 || px === s - 1 || py === s - 1;
          const crack1 = stage >= 1 && Math.abs((px - 10) - (py - 6) * 0.55) < 0.7 && py >= 5 && py <= 20;
          const crack2 = stage >= 2 && Math.abs((px - 18) + (py - 12) * 0.7) < 0.7 && py >= 6 && py <= 23;

          if (border) {
            data[off] = ICE_OUTLINE_RGB[0];
            data[off + 1] = ICE_OUTLINE_RGB[1];
            data[off + 2] = ICE_OUTLINE_RGB[2];
            data[off + 3] = 245;
          } else if (crack1 || crack2) {
            data[off] = 246;
            data[off + 1] = 254;
            data[off + 2] = 255;
            data[off + 3] = 250;
          } else {
            let nx = ((px - 13.5) / 14) * 0.45 + Math.sin(px * 0.4 + py * 0.25) * 0.16;
            let ny = ((py - 13.5) / 14) * 0.45 - Math.cos(px * 0.25 - py * 0.45) * 0.16;
            if (px === 1 || px === 2) nx = -0.82;
            else if (px === s - 2 || px === s - 3) nx = 0.82;
            if (py === 1 || py === 2) ny = -0.82;
            else if (py === s - 2 || py === s - 3) ny = 0.82;
            const nxy2 = nx * nx + ny * ny;
            const nz = nxy2 < 0.94 ? Math.sqrt(1 - nxy2) : 0.25;
            const inv = 1 / Math.hypot(nx, ny, nz);
            nx *= inv; ny *= inv; const nnz = nz * inv;

            const ndotl = nx * lx + ny * ly + nnz * lz;
            const ndoth = nx * hx + ny * hy + nnz * hz;
            let rgb;
            if (intensity > 0.30 && (ndoth > 0.945 || (px + py === 11 && px >= 3 && py >= 3 && px <= 9))) {
              rgb = [250, 255, 255];
            } else {
              const litVal = Math.max(0, Math.min(1, (ndotl * 0.60 + 0.50) * intScale));
              rgb = pickDitheredRamp(ICE_RAMP_RGB, litVal, px, py);
            }
            data[off] = rgb[0];
            data[off + 1] = rgb[1];
            data[off + 2] = rgb[2];
            data[off + 3] = 228;
          }
        }
      }
      ictx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -14, -14);
    ctx.restore();
  }

  const iceIconSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitIce(ctx, 14, 14, 0, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  const iceShardPieces = (() => {
    const pieces = [];
    for (let k = 0; k < 6; k++) {
      const pw = 7 + (k % 2);
      const ph = 6 + ((k + 1) % 2);
      const { c, ctx: pctx } = makeCanvas(pw, ph);
      pctx.fillStyle = "#1d406b";
      pctx.fillRect(1, 0, pw - 2, ph);
      pctx.fillRect(0, 1, pw, ph - 2);
      pctx.fillStyle = "#8fd4f6";
      pctx.fillRect(1, 1, pw - 2, ph - 2);
      pctx.fillStyle = "#eefcff";
      pctx.fillRect(1, 1, pw - 3, 2);
      const ang = (k / 6) * Math.PI * 2;
      pieces.push({
        canvas: c,
        ox: Math.cos(ang) * 7,
        oy: Math.sin(ang) * 7,
        r: 3.8,
      });
    }
    return pieces;
  })();

  // =========================================================================
  // 5F. 3D NORMAL-MAPPED HORSESHOE MAGNET (26x26)
  // =========================================================================
  const MAG_BLUE_RAMP = [
    [26, 48, 108],
    [40, 82, 168],
    [62, 126, 224],
    [114, 174, 248],
    [186, 222, 255],
  ];
  const magnetCache = new Map();

  function drawLitMagnet(ctx, x, y, angle, boosted, light) {
    const { lx, ly, lz, intensity } = toLocalLight(light, angle);
    const bFlag = boosted ? 1 : 0;
    const key = `${bFlag}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(magnetCache, key, 192, () => {
      const s = 26;
      const { c, ctx: mctx } = makeCanvas(s, s);
      const img = mctx.createImageData(s, s);
      const data = img.data;
      const inside = new Uint8Array(s * s);
      const cx = 12.5;
      const cy = 13.5;

      // Horseshoe U shape: top arch + two vertical legs pointing down!
      for (let py = 1; py < s - 1; py++) {
        for (let px = 1; px < s - 1; px++) {
          let inU = false;
          if (py <= 13) {
            const dx = px - cx;
            const dy = py - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 <= 11.2 * 11.2 && d2 >= 4.4 * 4.4) inU = true;
          } else if (py <= 23) {
            if ((px >= 2 && px <= 8) || (px >= 17 && px <= 23)) inU = true;
          }
          if (inU) inside[py * s + px] = 1;
        }
      }

      const intScale = Math.min(1.22, 0.30 + intensity * 0.85);
      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          const i = py * s + px;
          const off = i << 2;
          if (!inside[i]) {
            if (
              (px > 0 && inside[i - 1]) ||
              (px < s - 1 && inside[i + 1]) ||
              (py > 0 && inside[i - s]) ||
              (py < s - 1 && inside[i + s])
            ) {
              data[off] = bFlag ? 74 : 20;
              data[off + 1] = bFlag ? 228 : 16;
              data[off + 2] = bFlag ? 255 : 28;
              data[off + 3] = 255;
            }
            continue;
          }
          const nx = ((px - cx) / 11) * 0.72;
          const ny = ((py - cy) / 11) * 0.72;
          const nz = Math.sqrt(Math.max(0.12, 1 - nx * nx - ny * ny));
          const ndotl = nx * lx + ny * ly + nz * lz;
          const litVal = Math.max(0, Math.min(1, (ndotl * 0.62 + 0.48) * intScale));
          let rgb;
          if (py >= 19) {
            // Shiny brushed steel tips at bottom of horseshoe legs
            rgb = pickDitheredRamp(IRON_RAMP_RGB, Math.min(1, litVal + (bFlag ? 0.25 : 0.14)), px, py);
          } else if (px < 13) {
            rgb = pickDitheredRamp(TNT_RED_RAMP, litVal, px, py);
          } else {
            rgb = pickDitheredRamp(MAG_BLUE_RAMP, litVal, px, py);
          }
          data[off] = rgb[0];
          data[off + 1] = rgb[1];
          data[off + 2] = rgb[2];
          data[off + 3] = 255;
        }
      }
      mctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -13, -13);
    ctx.restore();
  }

  const magnetIconSprite = (() => {
    const { c, ctx } = makeCanvas(26, 26);
    drawLitMagnet(ctx, 13, 13, 0, false, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  // =========================================================================
  // 5G. 3D NORMAL-MAPPED HELIUM BALLOON (24x28 + SWAYING PIXEL STRING!)
  // =========================================================================
  const balloonCache = new Map();

  function drawLitBalloon(ctx, x, y, angle, colorName, light, simTime, vx = 0) {
    const pal = BALL_PALETTES[colorName] || BALL_PALETTES.red;
    const { lx, ly, lz, hx, hy, hz, intensity } = toLocalLight(light, angle);
    const key = `${colorName}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(balloonCache, key, 256, () => {
      const w = 24, h = 28;
      const { c, ctx: bctx } = makeCanvas(w, h);
      const inside = new Uint8Array(w * h);
      const cx = 11.5, cy = 11.5;

      for (let py = 1; py < h - 3; py++) {
        for (let px = 1; px < w - 1; px++) {
          const dy = (py - cy) / 10.6;
          // Pear-shaped balloon taper toward bottom knot
          const taper = dy > 0 ? 1 - dy * 0.24 : 1 + dy * 0.05;
          const dx = (px - cx) / (9.2 * taper);
          if (dx * dx + dy * dy <= 1.0) inside[py * w + px] = 1;
        }
      }
      // Cute tied rubber knot at bottom
      inside[23 * w + 11] = 1;
      inside[23 * w + 12] = 1;
      inside[24 * w + 10] = 1;
      inside[24 * w + 11] = 1;
      inside[24 * w + 12] = 1;
      inside[24 * w + 13] = 1;

      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const i = py * w + px;
          if (inside[i]) {
            const nx = (px - cx) / 9.2;
            const ny = (py - cy) / 10.6;
            const nz = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, nx * nx + ny * ny)));
            const ndotl = (nx * lx + ny * ly + nz * lz) * Math.min(1.25, intensity);
            const ndoth = nx * hx + ny * hy + nz * hz;
            const checker = ((px + py) & 1) === 0;
            let col;
            if (py >= 23) col = pal.shade2;
            else if (intensity > 0.28 && ndoth > 0.935) col = pal.spec;
            else if (ndotl > 0.40) col = pal.base;
            else if (ndotl > 0.18) col = checker ? pal.base : pal.shade1;
            else if (ndotl > -0.05) col = pal.shade1;
            else if (ndotl > -0.25) col = checker ? pal.shade1 : pal.shade2;
            else col = pal.shade2;
            bctx.fillStyle = col;
            bctx.fillRect(px, py, 1, 1);
          } else if (
            (px > 0 && inside[i - 1]) ||
            (px < w - 1 && inside[i + 1]) ||
            (py > 0 && inside[i - w]) ||
            (py < h - 1 && inside[i + w])
          ) {
            bctx.fillStyle = pal.outline;
            bctx.fillRect(px, py, 1, 1);
          }
        }
      }
      return c;
    });

    ctx.save();
    // Dangling swaying pixel string underneath the balloon
    const sway = Math.sin(simTime * 5.2 + x * 0.08) * 2.5 - Math.max(-6, Math.min(6, vx * 0.035));
    const knotX = Math.round(x - Math.sin(angle) * 12);
    const knotY = Math.round(y + Math.cos(angle) * 12);
    ctx.fillStyle = "rgba(235, 224, 212, 0.72)";
    for (let s = 1; s <= 13; s++) {
      const t = s / 13;
      const sx = Math.round(knotX + sway * t * t + Math.sin(simTime * 6 + s * 0.45) * 0.8 * t);
      ctx.fillRect(sx, knotY + s, 1, 1);
    }

    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -12, -13);
    ctx.restore();
  }

  const balloonIconSprite = (() => {
    const { c, ctx } = makeCanvas(24, 28);
    drawLitBalloon(ctx, 12, 12, 0, "red", { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 }, 0, 0);
    return c;
  })();

  // =========================================================================
  // 5H. 3D NORMAL-MAPPED IVORY DOMINO TILE (10x32)
  // =========================================================================
  const IVORY_RAMP_RGB = [
    [118, 108, 102],
    [164, 152, 140],
    [208, 198, 182],
    [238, 230, 214],
    [255, 250, 240],
  ];
  const DOMINO_OUTLINE_RGB = [24, 18, 28];
  const dominoCache = new Map();

  function drawLitDomino(ctx, x, y, angle, pipSeed, light) {
    const pIdx = (pipSeed || 0) % 4;
    const { lx, ly, lz, intensity } = toLocalLight(light, angle);
    const key = `${pIdx}|${Math.round(lx * 6)},${Math.round(ly * 6)},${Math.round(Math.min(1.35, intensity) * 10)}`;

    const cached = cacheGetOrSet(dominoCache, key, 192, () => {
      const w = 10, h = 32;
      const { c, ctx: dctx } = makeCanvas(w, h);
      const img = dctx.createImageData(w, h);
      const data = img.data;
      const intScale = Math.min(1.22, 0.30 + intensity * 0.86);

      // Classic domino pip coordinates (2x2 dots)
      const pipSets = [
        [[4, 7], [4, 21], [4, 25]],
        [[3, 5], [6, 11], [3, 20], [6, 26]],
        [[4, 8], [3, 20], [6, 20], [3, 26], [6, 26]],
        [[3, 5], [6, 5], [3, 11], [6, 11], [4, 23]],
      ];
      const pips = pipSets[pIdx];

      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const off = (py * w + px) << 2;
          const border = px === 0 || py === 0 || px === w - 1 || py === h - 1;
          let rgb;
          if (border) {
            rgb = DOMINO_OUTLINE_RGB;
          } else if (py === 15 || py === 16) {
            // Gold/brass center divider bar
            rgb = py === 15 ? [216, 174, 86] : [132, 92, 42];
          } else {
            let isPip = false;
            for (let k = 0; k < pips.length; k++) {
              if (px >= pips[k][0] && px <= pips[k][0] + 1 && py >= pips[k][1] && py <= pips[k][1] + 1) {
                isPip = true;
                break;
              }
            }
            if (isPip) {
              rgb = [34, 26, 42];
            } else {
              let nx = ((px - 4.5) / 5) * 0.55;
              let ny = ((py - 15.5) / 16) * 0.45;
              if (px === 1) nx = -0.82; else if (px === w - 2) nx = 0.82;
              if (py === 1) ny = -0.82; else if (py === h - 2) ny = 0.82;
              const nz = Math.sqrt(Math.max(0.15, 1 - Math.min(0.85, nx * nx + ny * ny)));
              const ndotl = nx * lx + ny * ly + nz * lz;
              const litVal = Math.max(0, Math.min(1, (ndotl * 0.62 + 0.48) * intScale));
              rgb = pickDitheredRamp(IVORY_RAMP_RGB, litVal, px, py);
            }
          }
          data[off] = rgb[0];
          data[off + 1] = rgb[1];
          data[off + 2] = rgb[2];
          data[off + 3] = 255;
        }
      }
      dctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -5, -16);
    ctx.restore();
  }

  const dominoIconSprite = (() => {
    const { c, ctx } = makeCanvas(10, 32);
    drawLitDomino(ctx, 5, 16, 0, 1, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  // =========================================================================
  // 5I. TRANSLUCENT JIGGLY SLIME CUBE (26x26 & 16x16 MINI-SLIMES!)
  // =========================================================================
  const SLIME_RAMP_RGB = [
    [22, 108, 44],
    [40, 168, 58],
    [82, 224, 78],
    [154, 248, 128],
    [228, 255, 206],
  ];
  const slimeCache = new Map();

  function drawLitSlime(ctx, x, y, w, h, angle, sx, sy, light, simTime) {
    const size = Math.round(w);
    const { lx, ly, lz, hx, hy, hz, intensity } = toLocalLight(light, angle);
    const key = `${size}|${Math.round(lx * 5)},${Math.round(ly * 5)},${Math.round(Math.min(1.35, intensity) * 8)}`;

    const cached = cacheGetOrSet(slimeCache, key, 192, () => {
      const s = size;
      const { c, ctx: sctx } = makeCanvas(s, s);
      const img = sctx.createImageData(s, s);
      const data = img.data;
      const half = (s - 1) * 0.5;
      const intScale = Math.min(1.22, 0.36 + intensity * 0.82);

      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          // Rounded jelly corners
          const corner =
            (px === 0 || px === s - 1) && (py <= 1 || py >= s - 2) ||
            (py === 0 || py === s - 1) && (px <= 1 || px >= s - 2);
          if (corner) continue;

          const off = (py * s + px) << 2;
          const border =
            px === 0 || py === 0 || px === s - 1 || py === s - 1 ||
            ((px === 1 || px === s - 2) && (py === 1 || py === s - 2));
          if (border) {
            data[off] = 16;
            data[off + 1] = 68;
            data[off + 2] = 34;
            data[off + 3] = 235;
            continue;
          }

          const nx = ((px - half) / half) * 0.72;
          const ny = ((py - half) / half) * 0.72;
          const nz = Math.sqrt(Math.max(0.10, 1 - Math.min(0.90, nx * nx + ny * ny)));
          const ndotl = nx * lx + ny * ly + nz * lz;
          const ndoth = nx * hx + ny * hy + nz * hz;
          const distCore = Math.hypot(px - half, py - half) / half;

          let rgb;
          let alpha = distCore < 0.56 ? 215 : 178;
          if (intensity > 0.28 && ndoth > 0.935) {
            rgb = [242, 255, 232];
            alpha = 242;
          } else {
            const coreDark = distCore < 0.45 ? -0.14 : 0.06;
            const litVal = Math.max(0, Math.min(1, (ndotl * 0.62 + 0.48 + coreDark) * intScale));
            rgb = pickDitheredRamp(SLIME_RAMP_RGB, litVal, px, py);
          }
          data[off] = rgb[0];
          data[off + 1] = rgb[1];
          data[off + 2] = rgb[2];
          data[off + 3] = alpha;
        }
      }
      sctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.scale(sx || 1, sy || 1);
    const half = Math.floor(size * 0.5);
    ctx.drawImage(cached, -half, -half);
    // Cute suspended pixel bubbles inside the jelly!
    const bob = Math.sin(simTime * 4.2 + x * 0.1) * 1.1;
    ctx.fillStyle = "rgba(232, 255, 212, 0.85)";
    ctx.fillRect(Math.round(-half * 0.35), Math.round(-half * 0.25 + bob), 2, 2);
    if (size >= 22) {
      ctx.fillRect(Math.round(half * 0.25), Math.round(half * 0.2 - bob), 2, 1);
      ctx.fillStyle = "rgba(20, 74, 34, 0.85)";
      // Tiny cute slime eyes!
      ctx.fillRect(-4, -2, 2, 2);
      ctx.fillRect(2, -2, 2, 2);
      ctx.fillStyle = "#e8ffd8";
      ctx.fillRect(-4, -2, 1, 1);
      ctx.fillRect(2, -2, 1, 1);
    }
    ctx.restore();
  }

  const slimeIconSprite = (() => {
    const { c, ctx } = makeCanvas(26, 26);
    drawLitSlime(ctx, 13, 13, 24, 24, 0, 1, 1, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 }, 0);
    return c;
  })();

  // =========================================================================
  // 5J. ARTICULATED WOODEN WORKSHOP DUMMY RAGDOLL (HEAD, TORSO, ARMS, LEGS)
  // =========================================================================
  const DUMMY_WOOD_RAMP = [
    [110, 68, 42],
    [156, 102, 62],
    [198, 140, 88],
    [232, 182, 124],
    [252, 220, 168],
  ];
  const DUMMY_TUNIC_RAMP = [
    [42, 72, 98],
    [62, 108, 142],
    [92, 152, 188],
    [142, 198, 224],
  ];
  const ragHeadCache = new Map();
  const ragTorsoCache = new Map();
  const ragLimbCache = new Map();

  function drawLitRagdollPart(ctx, b, light) {
    const { lx, ly, lz, intensity } = toLocalLight(light, b.angle);
    const lKey = `${Math.round(lx * 5)},${Math.round(ly * 5)},${Math.round(Math.min(1.35, intensity) * 8)}`;
    const intScale = Math.min(1.22, 0.32 + intensity * 0.84);

    if (b.type === "rag_head") {
      const cached = cacheGetOrSet(ragHeadCache, lKey, 128, () => {
        const s = 15;
        const { c, ctx: hctx } = makeCanvas(s, s);
        const img = hctx.createImageData(s, s);
        const data = img.data;
        const inside = new Uint8Array(s * s);
        for (let py = 1; py < s - 1; py++) {
          for (let px = 1; px < s - 1; px++) {
            const dx = (px - 7) / 6.1;
            const dy = (py - 7) / 6.3;
            if (dx * dx + dy * dy <= 1.0) inside[py * s + px] = 1;
          }
        }
        for (let py = 0; py < s; py++) {
          for (let px = 0; px < s; px++) {
            const i = py * s + px;
            const off = i << 2;
            if (!inside[i]) {
              if ((px > 0 && inside[i - 1]) || (px < s - 1 && inside[i + 1]) || (py > 0 && inside[i - s]) || (py < s - 1 && inside[i + s])) {
                data[off] = 28; data[off + 1] = 16; data[off + 2] = 22; data[off + 3] = 255;
              }
              continue;
            }
            const nx = (px - 7) / 6.1;
            const ny = (py - 7) / 6.3;
            const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, nx * nx + ny * ny)));
            const lit = Math.max(0, Math.min(1, ((nx * lx + ny * ly + nz * lz) * 0.62 + 0.46) * intScale));
            const isEye = (py === 6 || py === 7) && (px === 5 || px === 9);
            const isBand = py === 4;
            const rgb = isEye ? [26, 18, 28] : isBand ? [184, 58, 54] : pickDitheredRamp(DUMMY_WOOD_RAMP, lit, px, py);
            data[off] = rgb[0]; data[off + 1] = rgb[1]; data[off + 2] = rgb[2]; data[off + 3] = 255;
          }
        }
        hctx.putImageData(img, 0, 0);
        return c;
      });
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(b.angle);
      ctx.drawImage(cached, -7, -7);
      ctx.restore();
      return;
    }

    if (b.type === "rag_torso") {
      const cached = cacheGetOrSet(ragTorsoCache, lKey, 128, () => {
        const w = 12, h = 16;
        const { c, ctx: tctx } = makeCanvas(w, h);
        const img = tctx.createImageData(w, h);
        const data = img.data;
        for (let py = 0; py < h; py++) {
          for (let px = 0; px < w; px++) {
            const off = (py * w + px) << 2;
            const border = px === 0 || py === 0 || px === w - 1 || py === h - 1;
            let rgb;
            if (border) {
              rgb = [26, 16, 22];
            } else {
              const nx = ((px - 5.5) / 5.5) * 0.68;
              const ny = ((py - 7.5) / 7.5) * 0.45;
              const nz = Math.sqrt(Math.max(0.15, 1 - Math.min(0.85, nx * nx + ny * ny)));
              const lit = Math.max(0, Math.min(1, ((nx * lx + ny * ly + nz * lz) * 0.62 + 0.48) * intScale));
              const isBelt = py === 11 || py === 12;
              const isBuckle = isBelt && (px === 5 || px === 6);
              if (isBuckle) rgb = [242, 198, 76];
              else if (isBelt) rgb = [56, 34, 28];
              else rgb = pickDitheredRamp(DUMMY_TUNIC_RAMP, lit, px, py);
            }
            data[off] = rgb[0]; data[off + 1] = rgb[1]; data[off + 2] = rgb[2]; data[off + 3] = 255;
          }
        }
        tctx.putImageData(img, 0, 0);
        return c;
      });
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(b.angle);
      ctx.drawImage(cached, -6, -8);
      ctx.restore();
      return;
    }

    // Arms & Legs
    const isLeg = b.type === "rag_leg";
    const key = `${isLeg ? "L" : "A"}|${lKey}`;
    const cached = cacheGetOrSet(ragLimbCache, key, 160, () => {
      const w = 6, h = isLeg ? 14 : 13;
      const { c, ctx: lctx } = makeCanvas(w, h);
      const img = lctx.createImageData(w, h);
      const data = img.data;
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const off = (py * w + px) << 2;
          const border = px === 0 || py === 0 || px === w - 1 || py === h - 1;
          let rgb;
          if (border) {
            rgb = [26, 16, 22];
          } else {
            const nx = ((px - 2.5) / 2.5) * 0.72;
            const ny = ((py - h * 0.5) / (h * 0.5)) * 0.35;
            const nz = Math.sqrt(Math.max(0.15, 1 - Math.min(0.85, nx * nx + ny * ny)));
            const lit = Math.max(0, Math.min(1, ((nx * lx + ny * ly + nz * lz) * 0.62 + 0.46) * intScale));
            if (isLeg && py >= h - 4) rgb = [68, 42, 34]; // Cute leather boots
            else if (py === 5 || py === 6) rgb = [110, 120, 146]; // Steel hinge band
            else rgb = pickDitheredRamp(DUMMY_WOOD_RAMP, lit, px, py);
          }
          data[off] = rgb[0]; data[off + 1] = rgb[1]; data[off + 2] = rgb[2]; data[off + 3] = 255;
        }
      }
      lctx.putImageData(img, 0, 0);
      return c;
    });
    ctx.save();
    ctx.translate(Math.round(b.x), Math.round(b.y));
    ctx.rotate(b.angle);
    ctx.drawImage(cached, -3, isLeg ? -7 : -6);
    ctx.restore();
  }

  // =========================================================================
  // 5K. PLACEABLE BRASS & STEEL WIND FAN (24x28, 4-FRAME SPINNING BLADES!)
  // =========================================================================
  const BRASS_RAMP_RGB = [
    [98, 66, 30],
    [152, 108, 46],
    [206, 158, 68],
    [248, 212, 118],
  ];
  const fanScratch = makeCanvas(24, 28);

  function drawLitFan(ctx, x, y, angle, turbo, light, simTime) {
    const fctx = fanScratch.ctx;
    fctx.clearRect(0, 0, 24, 28);
    const { lx, ly, intensity } = toLocalLight(light, angle);
    const intScale = Math.min(1.22, 0.34 + intensity * 0.82);

    // Rear motor housing (left half x=1..12)
    fctx.fillStyle = turbo ? "#36c8ff" : "#18121e";
    fctx.fillRect(1, 5, 13, 18);
    for (let py = 6; py <= 21; py++) {
      const ny = (py - 13.5) / 8;
      const lit = Math.max(0, Math.min(1, (-lx * 0.4 + ny * ly * 0.6 + 0.5) * intScale));
      const col = pickDitheredRamp(IRON_RAMP_RGB, lit, 6, py);
      fctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      fctx.fillRect(2, py, 11, 1);
    }
    // Brass vent grille stripes on motor
    fctx.fillStyle = "#261a14";
    fctx.fillRect(4, 9, 6, 2);
    fctx.fillRect(4, 13, 6, 2);
    fctx.fillRect(4, 17, 6, 2);

    // Flared brass nozzle shroud (x=12..19, y=1..26)
    fctx.fillStyle = turbo ? "#54e4ff" : "#1a1018";
    fctx.fillRect(12, 1, 9, 26);
    for (let py = 2; py <= 25; py++) {
      const ny = (py - 13.5) / 12;
      const lit = Math.max(0, Math.min(1, (lx * 0.3 + ny * ly * 0.6 + 0.55) * intScale));
      const col = pickDitheredRamp(BRASS_RAMP_RGB, lit, 15, py);
      fctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      fctx.fillRect(13, py, 7, 1);
    }
    // Dark inner wind tunnel barrel
    fctx.fillStyle = "#14101c";
    fctx.fillRect(17, 3, 4, 22);

    // Spinning pixel fan blades at the nozzle mouth (x=19..22)!
    const speed = turbo ? 36 : 16;
    const phase = Math.floor(simTime * speed) % 4;
    const bladeCol = turbo ? "#b8fbff" : "#d8eef8";
    const bladeHi = turbo ? "#ffffff" : "#90d8f0";
    fctx.fillStyle = "#283044";
    fctx.fillRect(19, 12, 3, 4); // Central rotor hub
    fctx.fillStyle = bladeCol;
    if (phase === 0) {
      fctx.fillRect(20, 3, 2, 8);
      fctx.fillRect(20, 17, 2, 8);
    } else if (phase === 1) {
      fctx.fillRect(20, 5, 2, 6);
      fctx.fillRect(20, 15, 2, 6);
      fctx.fillStyle = bladeHi;
      fctx.fillRect(21, 9, 2, 3);
      fctx.fillRect(21, 16, 2, 3);
    } else if (phase === 2) {
      fctx.fillRect(20, 8, 3, 4);
      fctx.fillRect(20, 16, 3, 4);
    } else {
      fctx.fillRect(20, 4, 2, 6);
      fctx.fillRect(20, 18, 2, 6);
      fctx.fillStyle = bladeHi;
      fctx.fillRect(21, 11, 2, 6);
    }

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(fanScratch.c, -12, -14);
    ctx.restore();
  }

  const fanIconSprite = (() => {
    const { c, ctx } = makeCanvas(24, 28);
    drawLitFan(ctx, 12, 14, 0, false, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 }, 0);
    return c;
  })();

  // =========================================================================
  // 5L. PAIRED ORANGE & CYAN PIXEL PORTAL GATES (12x40)
  // =========================================================================
  function drawLitPortal(ctx, x, y, angle, color, simTime) {
    const isOrange = color === "orange";
    const outerCol = isOrange ? "#ff6818" : "#1c8eff";
    const midCol = isOrange ? "#ffc236" : "#5ae8ff";
    const hiCol = isOrange ? "#fff6c8" : "#e6feff";
    const voidCol = isOrange ? "#240a14" : "#081428";

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);

    // Oval aperture drawn pixel-by-pixel for crisp retro vortex!
    const rx = 5, ry = 19;
    for (let py = -ry; py <= ry; py++) {
      const ny = py / ry;
      const maxX = Math.sqrt(Math.max(0, 1 - ny * ny)) * rx;
      const ix = Math.round(maxX);
      if (ix <= 0) continue;
      ctx.fillStyle = outerCol;
      ctx.fillRect(-ix - 1, py, (ix + 1) * 2 + 1, 1);
      if (ix >= 2) {
        ctx.fillStyle = midCol;
        ctx.fillRect(-ix, py, ix * 2 + 1, 1);
      }
      if (ix >= 3) {
        ctx.fillStyle = voidCol;
        ctx.fillRect(-(ix - 2), py, (ix - 2) * 2 + 1, 1);
      }
    }

    // Animated orbiting pixel sparks along the portal rim!
    for (let k = 0; k < 7; k++) {
      const a = simTime * (isOrange ? 6.5 : -6.5) + (k / 7) * Math.PI * 2;
      const sx = Math.round(Math.cos(a) * rx);
      const sy = Math.round(Math.sin(a) * (ry - 1));
      ctx.fillStyle = k % 2 === 0 ? hiCol : midCol;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Subtle exit-direction chevron nub on the +X face
    ctx.fillStyle = hiCol;
    ctx.fillRect(rx + 2, -2, 1, 5);
    ctx.fillRect(rx + 3, -1, 1, 3);
    ctx.fillRect(rx + 4, 0, 1, 1);
    ctx.restore();
  }

  // =========================================================================
  // 5M. MOTORIZED CONVEYOR BELT, SPINNER, PINBALL BUMPER, CANNON, SPIKES, SPONGE
  // =========================================================================
  function drawLitConveyor(ctx, x, y, w, h, angle, turbo, light, simTime) {
    const hw = Math.round(w * 0.5);
    const hh = Math.round(h * 0.5);
    const rw = hw * 2;
    const rh = hh * 2;
    const speed = turbo ? 76 : 36;
    const scroll = Math.floor(simTime * speed) % 8;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);

    // Outer dark steel frame
    ctx.fillStyle = turbo ? "#26a8e8" : "#14101a";
    ctx.fillRect(-hw, -hh, rw, rh);
    // Dark rubber tread belt
    ctx.fillStyle = "#2b2a36";
    ctx.fillRect(-hw + 1, -hh + 1, rw - 2, rh - 2);
    // Lit top tread highlight strip
    ctx.fillStyle = light && light.intensity > 0.45 ? "#48485c" : "#363544";
    ctx.fillRect(-hw + 2, -hh + 1, rw - 4, 2);
    // Steel side girder rails
    ctx.fillStyle = "#6c7692";
    ctx.fillRect(-hw + 3, -1, rw - 6, 2);

    // Scrolling directional chevron arrows (>>>) along the belt!
    ctx.fillStyle = turbo ? "#74f0ff" : "#ffbe2e";
    for (let px = -hw + 6 + scroll; px < hw - 6; px += 8) {
      ctx.fillRect(px - 2, -hh + 2, 2, 1);
      ctx.fillRect(px - 1, -hh + 3, 2, 1);
      ctx.fillRect(px, -hh + 4, 2, 1);
      ctx.fillRect(px - 1, -hh + 5, 2, 1);
      ctx.fillRect(px - 2, -hh + 6, 2, 1);
    }

    // Spinning steel rollers at left & right belt ends
    const rPhase = Math.floor(simTime * (turbo ? 24 : 12)) & 1;
    for (const rx of [-hw + 4, hw - 4]) {
      ctx.fillStyle = "#181420";
      ctx.fillRect(rx - 3, -3, 6, 6);
      ctx.fillStyle = "#9aa8c4";
      ctx.fillRect(rx - 2, -2, 4, 4);
      ctx.fillStyle = "#e8f2ff";
      if (rPhase === 0) {
        ctx.fillRect(rx - 2, 0, 4, 1);
      } else {
        ctx.fillRect(rx, -2, 1, 4);
      }
    }
    ctx.restore();
  }

  function drawLitSpinner(ctx, x, y, w, h, angle, turbo, light) {
    const hw = Math.round(w * 0.5);
    const hh = Math.round(h * 0.5);
    const lit = light ? light.intensity : 1.0;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);

    // Steel rotor bar outline & body
    ctx.fillStyle = turbo ? "#48e2ff" : "#16121e";
    ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
    ctx.fillStyle = lit > 0.4 ? "#7b88a8" : "#545d74";
    ctx.fillRect(-hw + 1, -hh + 1, hw * 2 - 2, hh * 2 - 2);
    ctx.fillStyle = lit > 0.4 ? "#c4d2ea" : "#808ca6";
    ctx.fillRect(-hw + 1, -hh + 1, hw * 2 - 2, 2);
    ctx.fillStyle = "#3c4358";
    ctx.fillRect(-hw + 1, hh - 3, hw * 2 - 2, 2);

    // Caution hazard stripes on blade tips!
    const tipCol = turbo ? "#74f4ff" : "#ffbe2e";
    for (const sx of [-hw + 2, -hw + 8, hw - 12, hw - 6]) {
      ctx.fillStyle = tipCol;
      ctx.fillRect(sx, -hh + 2, 4, hh * 2 - 4);
    }

    // Raised brass central gear hub
    ctx.fillStyle = "#1a1018";
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = "#c88e3a";
    ctx.fillRect(-6, -6, 12, 12);
    ctx.fillStyle = "#f8d474";
    ctx.fillRect(-5, -5, 10, 3);
    ctx.fillStyle = "#6e4620";
    ctx.fillRect(-5, 3, 10, 2);
    // Center bolt
    ctx.fillStyle = "#dce6f8";
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }

  const bumperCache = new Map();

  function drawLitBumper(ctx, x, y, r, hitTimer, light) {
    const active = hitTimer > 0 ? 1 : 0;
    const rad = Math.round(r) + (active ? 2 : 0);
    const { lx, ly, intensity } = toLocalLight(light, 0);
    const key = `${rad}|${active}|${Math.round(lx * 4)},${Math.round(ly * 4)},${Math.round(Math.min(1.35, intensity) * 8)}`;

    const cached = cacheGetOrSet(bumperCache, key, 128, () => {
      const dim = (rad + 2) * 2 + 1;
      const mid = rad + 2;
      const { c, ctx: bctx } = makeCanvas(dim, dim);
      const img = bctx.createImageData(dim, dim);
      const data = img.data;
      const intScale = Math.min(1.25, 0.40 + intensity * 0.80);

      for (let py = 0; py < dim; py++) {
        for (let px = 0; px < dim; px++) {
          const dx = px - mid;
          const dy = py - mid;
          const dist = Math.hypot(dx, dy);
          if (dist > rad + 1.2) continue;
          const off = (py * dim + px) << 2;
          let rgb;
          if (dist > rad - 0.2) {
            rgb = [24, 14, 24]; // Crisp dark outer rim
          } else if (dist > rad - 3.2) {
            // Gleaming steel bumper ring
            const lit = Math.max(0, Math.min(1, ((dx / rad) * lx + (dy / rad) * ly) * 0.55 + 0.58));
            rgb = pickDitheredRamp(active ? BRASS_RAMP_RGB : IRON_RAMP_RGB, lit * intScale, px, py);
          } else if (dist < 4.4) {
            // Bright gold/white arcade star cap
            rgb = active ? [255, 255, 240] : [255, 212, 76];
          } else {
            // Glowing ruby arcade dome (flashes blazing gold-orange when hit!)
            const nx = (dx / rad) * 0.85;
            const ny = (dy / rad) * 0.85;
            const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
            const ndotl = nx * lx + ny * ly + nz * 0.66;
            const lit = Math.max(0, Math.min(1, (ndotl * 0.60 + 0.52) * intScale));
            rgb = active
              ? pickDitheredRamp([[244, 122, 34], [255, 186, 56], [255, 236, 140], [255, 255, 240]], lit, px, py)
              : pickDitheredRamp(TNT_RED_RAMP, lit, px, py);
          }
          data[off] = rgb[0]; data[off + 1] = rgb[1]; data[off + 2] = rgb[2]; data[off + 3] = 255;
        }
      }
      bctx.putImageData(img, 0, 0);
      return { c, mid };
    });

    ctx.drawImage(cached.c, Math.round(x) - cached.mid, Math.round(y) - cached.mid);
  }

  const cannonScratch = makeCanvas(34, 24);

  function drawLitCannon(ctx, x, y, angle, recoil, light) {
    const cctx = cannonScratch.ctx;
    cctx.clearRect(0, 0, 34, 24);
    const { lx, ly, intensity } = toLocalLight(light, angle);
    const intScale = Math.min(1.22, 0.34 + intensity * 0.84);
    const shift = Math.round((recoil || 0) * 4);

    // Tapered cast-iron cannon barrel pointing right (+X)
    const bx0 = 5 - shift;
    cctx.fillStyle = "#120e18";
    cctx.fillRect(bx0 - 1, 3, 25, 18);
    // Round breech knob at rear
    cctx.fillRect(bx0 - 4, 8, 4, 8);
    cctx.fillStyle = "#5c667e";
    cctx.fillRect(bx0 - 3, 9, 3, 6);

    for (let py = 4; py <= 19; py++) {
      const ny = (py - 11.5) / 8;
      const lit = Math.max(0, Math.min(1, (ny * ly * 0.65 + 0.45) * intScale));
      const col = pickDitheredRamp(IRON_RAMP_RGB, lit * 0.72, 12, py);
      cctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      cctx.fillRect(bx0, py, 23, 1);
    }

    // Gleaming brass reinforcing rings + flared muzzle rim
    for (const rx of [bx0 + 4, bx0 + 14, bx0 + 21]) {
      const rw = rx === bx0 + 21 ? 4 : 3;
      const ry0 = rx === bx0 + 21 ? 2 : 3;
      const rh = rx === bx0 + 21 ? 20 : 18;
      cctx.fillStyle = "#1a1014";
      cctx.fillRect(rx - 1, ry0, rw + 2, rh);
      for (let py = ry0 + 1; py < ry0 + rh - 1; py++) {
        const ny = (py - 11.5) / 9;
        const lit = Math.max(0, Math.min(1, (ny * ly * 0.65 + 0.56) * intScale));
        const col = pickDitheredRamp(BRASS_RAMP_RGB, lit, rx, py);
        cctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        cctx.fillRect(rx, py, rw, 1);
      }
    }

    // Dark cannon muzzle bore opening
    cctx.fillStyle = "#0e0a12";
    cctx.fillRect(bx0 + 24, 5, 2, 14);

    // Wooden mount wheel/pivot hub in center
    cctx.fillStyle = "#1c1014";
    cctx.fillRect(10, 14, 10, 9);
    cctx.fillStyle = "#8a5230";
    cctx.fillRect(11, 15, 8, 7);
    cctx.fillStyle = "#d49052";
    cctx.fillRect(11, 15, 8, 2);
    cctx.fillStyle = "#f2c868";
    cctx.fillRect(14, 17, 2, 2);

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cannonScratch.c, -17, -12);
    ctx.restore();
  }

  const cannonballCache = new Map();

  function drawLitCannonball(ctx, x, y, r, light) {
    const rad = Math.round(r);
    const { lx, ly, lz, hx, hy, hz, intensity } = toLocalLight(light, 0);
    const key = `${rad}|${Math.round(lx * 5)},${Math.round(ly * 5)},${Math.round(Math.min(1.35, intensity) * 8)}`;
    const cached = cacheGetOrSet(cannonballCache, key, 128, () => {
      const dim = (rad + 2) * 2 + 1;
      const mid = rad + 2;
      const { c, ctx: bctx } = makeCanvas(dim, dim);
      const img = bctx.createImageData(dim, dim);
      const data = img.data;
      const intScale = Math.min(1.22, 0.25 + intensity * 0.85);
      for (let py = 0; py < dim; py++) {
        for (let px = 0; px < dim; px++) {
          const dx = (px - mid) / rad;
          const dy = (py - mid) / rad;
          const d2 = dx * dx + dy * dy;
          if (d2 > 1.25) continue;
          const off = (py * dim + px) << 2;
          let rgb;
          if (d2 > 0.96) {
            rgb = [14, 12, 20];
          } else {
            const nz = Math.sqrt(Math.max(0.05, 1 - d2));
            const ndotl = dx * lx + dy * ly + nz * lz;
            const ndoth = dx * hx + dy * hy + nz * hz;
            if (intensity > 0.30 && ndoth > 0.93) rgb = [228, 238, 255];
            else rgb = pickDitheredRamp(IRON_RAMP_RGB, Math.max(0, Math.min(1, (ndotl * 0.58 + 0.34) * intScale)), px, py);
          }
          data[off] = rgb[0]; data[off + 1] = rgb[1]; data[off + 2] = rgb[2]; data[off + 3] = 255;
        }
      }
      bctx.putImageData(img, 0, 0);
      return { c, mid };
    });
    ctx.drawImage(cached.c, Math.round(x) - cached.mid, Math.round(y) - cached.mid);
  }

  // Spikes (`14x28`, base on -X side, 5 razor metallic spikes pointing along +X!)
  const spikesCache = new Map();

  function drawLitSpikes(ctx, x, y, angle, light) {
    const { lx, ly, intensity } = toLocalLight(light, angle);
    const key = `${Math.round(lx * 4)},${Math.round(ly * 4)},${Math.round(Math.min(1.35, intensity) * 8)}`;
    const cached = cacheGetOrSet(spikesCache, key, 128, () => {
      const w = 14, h = 28;
      const { c, ctx: sctx } = makeCanvas(w, h);
      const intScale = Math.min(1.22, 0.34 + intensity * 0.84);
      // Heavy riveted base plate on left (x=0..4)
      sctx.fillStyle = "#14101a";
      sctx.fillRect(0, 0, 5, h);
      sctx.fillStyle = "#5c647c";
      sctx.fillRect(1, 1, 3, h - 2);
      sctx.fillStyle = "#98a6c4";
      sctx.fillRect(1, 1, 1, h - 2);
      // 5 razor-sharp metallic pixel spikes pointing right (+X)
      for (let k = 0; k < 5; k++) {
        const cy = 3 + k * 5.5;
        for (let px = 4; px < w; px++) {
          const t = (px - 4) / (w - 5);
          const half = Math.max(0, Math.round((1 - t) * 2.4));
          for (let dy = -half; dy <= half; dy++) {
            const py = Math.round(cy + dy);
            if (py < 0 || py >= h) continue;
            const isEdge = Math.abs(dy) === half || px === w - 1;
            if (isEdge && px < w - 1 && dy > 0) {
              sctx.fillStyle = "#1c1826";
            } else {
              const lit = Math.max(0, Math.min(1, ((dy < 0 ? 0.82 : 0.42) + lx * 0.25 - ly * 0.2) * intScale));
              const col = pickDitheredRamp(IRON_RAMP_RGB, Math.min(1, lit + t * 0.22), px, py);
              sctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
            }
            sctx.fillRect(px, py, 1, 1);
          }
        }
      }
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -7, -14);
    ctx.restore();
  }

  // Absorbent Porous Sea Sponge (`28x28`, shifts from fluffy dry yellow to wet heavy ochre!)
  const SPONGE_DRY_RAMP = [
    [144, 104, 24],
    [194, 150, 36],
    [234, 196, 56],
    [254, 232, 102],
    [255, 248, 174],
  ];
  const SPONGE_WET_RAMP = [
    [76, 56, 20],
    [112, 86, 30],
    [152, 120, 42],
    [190, 158, 66],
    [224, 198, 114],
  ];
  const SPONGE_PORES = [
    [6, 6, 2], [18, 7, 2], [11, 13, 3], [21, 15, 2], [7, 20, 2], [16, 21, 2], [22, 22, 1], [13, 5, 1],
  ];
  const spongeCache = new Map();

  function drawLitSponge(ctx, x, y, angle, wetFrac, light) {
    const wStep = Math.round(Math.max(0, Math.min(1, wetFrac || 0)) * 3);
    const { lx, ly, lz, intensity } = toLocalLight(light, angle);
    const key = `${wStep}|${Math.round(lx * 5)},${Math.round(ly * 5)},${Math.round(Math.min(1.35, intensity) * 8)}`;
    const cached = cacheGetOrSet(spongeCache, key, 192, () => {
      const s = 28;
      const { c, ctx: sctx } = makeCanvas(s, s);
      const img = sctx.createImageData(s, s);
      const data = img.data;
      const intScale = Math.min(1.22, 0.34 + intensity * 0.84);
      const wetT = wStep / 3;

      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          // Soft rounded sponge corners
          if ((px === 0 || px === s - 1) && (py === 0 || py === s - 1)) continue;
          const off = (py * s + px) << 2;
          const border = px === 0 || py === 0 || px === s - 1 || py === s - 1;
          if (border) {
            data[off] = Math.round(68 - wetT * 26);
            data[off + 1] = Math.round(46 - wetT * 18);
            data[off + 2] = 18;
            data[off + 3] = 255;
            continue;
          }
          let inPore = false;
          let poreEdge = false;
          for (let k = 0; k < SPONGE_PORES.length; k++) {
            const d = Math.hypot(px - SPONGE_PORES[k][0], py - SPONGE_PORES[k][1]);
            if (d < SPONGE_PORES[k][2] - 0.3) { inPore = true; break; }
            if (d < SPONGE_PORES[k][2] + 0.7) poreEdge = true;
          }
          const nx = ((px - 13.5) / 14) * 0.52 + (poreEdge ? -0.35 : 0);
          const ny = ((py - 13.5) / 14) * 0.52 + (poreEdge ? -0.35 : 0);
          const nz = Math.sqrt(Math.max(0.15, 1 - Math.min(0.85, nx * nx + ny * ny)));
          const ndotl = nx * lx + ny * ly + nz * lz;
          const lit = Math.max(0, Math.min(1, (ndotl * 0.62 + (inPore ? 0.10 : 0.48)) * intScale));
          const dRgb = pickDitheredRamp(SPONGE_DRY_RAMP, lit, px, py);
          const wRgb = pickDitheredRamp(SPONGE_WET_RAMP, lit, px, py);
          let r = Math.round(dRgb[0] + (wRgb[0] - dRgb[0]) * wetT);
          let g = Math.round(dRgb[1] + (wRgb[1] - dRgb[1]) * wetT);
          let b = Math.round(dRgb[2] + (wRgb[2] - dRgb[2]) * wetT);
          // Glistening water droplets inside pores when soggy!
          if (wetT > 0.35 && inPore && ((px + py) & 3) === 0) {
            r = 104; g = 216; b = 248;
          }
          data[off] = r; data[off + 1] = g; data[off + 2] = b; data[off + 3] = 255;
        }
      }
      sctx.putImageData(img, 0, 0);
      return c;
    });

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.drawImage(cached, -14, -14);
    ctx.restore();
  }

  const bumperIconSprite = (() => {
    const { c, ctx } = makeCanvas(34, 34);
    drawLitBumper(ctx, 17, 17, 13, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  const cannonIconSprite = (() => {
    const { c, ctx } = makeCanvas(34, 24);
    drawLitCannon(ctx, 17, 12, -0.25, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  const spikesIconSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitSpikes(ctx, 14, 18, -Math.PI * 0.5, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  const spongeIconSprite = (() => {
    const { c, ctx } = makeCanvas(28, 28);
    drawLitSponge(ctx, 14, 14, 0, 0, { lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.0 });
    return c;
  })();

  // =========================================================================
  // 6. OVERHEAD HANGING WORKSHOP LAMP (34x18, ON & OFF)
  // =========================================================================
  const LAMP_PAL_ON = {
    ".": null, "0": "#140e18", "1": "#2e2838", "2": "#4d465c", "3": "#7c7692",
    "4": "#a89878", "5": "#ffbe38", "6": "#ffea98", "7": "#fffcf0",
  };
  const LAMP_PAL_OFF = {
    ".": null, "0": "#140e18", "1": "#262030", "2": "#3d374a", "3": "#5b556e",
    "4": "#685c50", "5": "#3a3846", "6": "#525060", "7": "#6c6a7a",
  };
  const LAMP_ROWS = [
    "...............0000...............",
    "...............0230...............",
    "................00................",
    "...............0230...............",
    "................00................",
    "..............004400..............",
    ".............04444440.............",
    "...........000223322000...........",
    ".........0022233332211100.........",
    ".......00223333222211111100.......",
    ".....002233322222111111111100.....",
    "....02233222211111111111111110....",
    "...0000000000000000000000000000...",
    "....05555666677777766665555550....",
    "........0556677777766550..........",
    "..........056677776650............",
    "............05566550..............",
    "..............0000................",
  ];
  const lampOnSprite = renderMap(LAMP_ROWS, LAMP_PAL_ON);
  const lampOffSprite = renderMap(LAMP_ROWS, LAMP_PAL_OFF);

  // Small stylized flame icon for dock buttons
  const fireIcon = (() => {
    const { c, ctx } = makeCanvas(24, 24);
    const circles = [
      [12, 16, 6.5, "#2a0c18"], [12, 11, 4.8, "#2a0c18"], [10, 14, 4.5, "#2a0c18"], [14, 14, 4.5, "#2a0c18"], [12, 7, 3.0, "#2a0c18"],
      [12, 16, 5.4, "#c42430"], [12, 11, 3.8, "#c42430"], [10, 14, 3.6, "#c42430"], [14, 14, 3.6, "#c42430"], [12, 7, 2.0, "#c42430"],
      [12, 16, 4.2, "#f4661c"], [12, 12, 2.8, "#f4661c"], [11, 15, 2.6, "#f4661c"], [13, 15, 2.6, "#f4661c"],
      [12, 17, 2.8, "#ffc62e"], [12, 14, 1.8, "#ffc62e"],
      [12, 18, 1.5, "#fff8ce"],
    ];
    for (const [cx, cy, r, col] of circles) {
      ctx.fillStyle = col;
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return c;
  })();

  // =========================================================================
  // 7. DOCK TOOL ICONS (24x24)
  // =========================================================================
  function renderDockIcons() {
    document.querySelectorAll("canvas.tool-icon").forEach((el) => {
      const icon = el.dataset.icon;
      const ctx = el.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 24, 24);

      if (icon === "grab") {
        const hand = [
          "........000.............",
          ".......05550............",
          ".......05550............",
          ".......0555000..........",
          ".......0555055000.......",
          "....00.05550550550......",
          "...05500555055055000....",
          "...055505555555550550...",
          "....05555555555555550...",
          "....06555555555555560...",
          ".....0655555555555660...",
          ".....066555555555660....",
          "......0666555556660.....",
          ".......06666666660......",
          "........000000000.......",
        ];
        const pal = { "0": "#1a0f16", "5": "#fff4e6", "6": "#c8b8b0" };
        for (let y = 0; y < hand.length; y++) {
          for (let x = 0; x < hand[y].length; x++) {
            if (pal[hand[y][x]]) { ctx.fillStyle = pal[hand[y][x]]; ctx.fillRect(x, y + 4, 1, 1); }
          }
        }
      } else if (icon === "ball") {
        drawDitheredBall(ctx, 12, 12, 8.2, 1, 1, 0, "red", { lx: -0.45, ly: -0.55, lz: 0.70, intensity: 1.0 });
      } else if (icon === "pot") {
        ctx.drawImage(potSprites[0], 0, 0, 32, 32, 0, 0, 24, 24);
      } else if (icon === "firepot") {
        ctx.drawImage(fireIcon, 0, 0, 24, 24, 4, -2, 16, 16);
        ctx.drawImage(potSprites[0], 0, 0, 32, 32, 2, 7, 20, 18);
      } else if (icon === "fireball") {
        ctx.drawImage(fireIcon, 0, 0);
      } else if (icon === "lightning") {
        // Crisp 24x24 pixel-art jagged electric lightning bolt + sparks
        const bolt = [
          ".............0000000....",
          "............03444430....",
          "...........03455430.....",
          "....2.....03455430......",
          ".........03455430....2..",
          "........03455430........",
          ".......034554300000.....",
          "......0345554444430.....",
          ".....0345555555430......",
          ".....023444455430.......",
          "......0000034530.....4..",
          "..........034530........",
          "...4.....034540.........",
          "........034530..........",
          ".......034530...........",
          "......034530....2.......",
          ".....034530.............",
          "....034430..............",
          "....03330...............",
          "....0220................",
          "....000.................",
        ];
        const pal = {
          "0": "#120d22",
          "2": "#2892f2",
          "3": "#56e4ff",
          "4": "#ffe868",
          "5": "#ffffff",
        };
        for (let y = 0; y < bolt.length; y++) {
          for (let x = 0; x < bolt[y].length; x++) {
            const c = pal[bolt[y][x]];
            if (c) { ctx.fillStyle = c; ctx.fillRect(x, y + 1, 1, 1); }
          }
        }
      } else if (icon === "water") {
        // Crisp pixel-art water droplet + wave crest icon
        const drop = [
          "...........00...........",
          "..........0330..........",
          ".........034430.........",
          "........03454330........",
          ".......0345543220.......",
          "......034543322220......",
          ".....03443322222110.....",
          "....0344322222211110....",
          "....0343222222111110....",
          "...034322222211111110...",
          "...033222222111111110...",
          "...022222221111111110...",
          "...022222211111111110...",
          "....0222211111111110....",
          "....0122111111111100....",
          ".....0111111111110......",
          "......00111111100.......",
          "........0000000.........",
        ];
        const pal = { "0": "#12365e", "1": "#195c9e", "2": "#2892d8", "3": "#56cef5", "4": "#b4f0ff", "5": "#f0feff" };
        for (let y = 0; y < drop.length; y++) {
          for (let x = 0; x < drop[y].length; x++) {
            const col = pal[drop[y][x]];
            if (col) { ctx.fillStyle = col; ctx.fillRect(x, y + 3, 1, 1); }
          }
        }
      } else if (icon === "wind") {
        // Crisp 24x24 pixel-art swirling wind gusts
        const wind = [
          "........................",
          ".........0000...........",
          "........034430..........",
          ".......03400330.........",
          "......0340..0430........",
          "..00003430..0340........",
          ".03444430...0340........",
          ".023333000003430........",
          "..0000023444430.........",
          "........000000..........",
          "....000000000000000.....",
          "...03444444444444330....",
          "...02222222222233430....",
          "....0000000000000340....",
          "...............03430....",
          "......0000000003430.....",
          ".....0344444444330......",
          ".....022333333300.......",
          "......000000000.........",
          "........................",
        ];
        const pal = { "0": "#122634", "2": "#5ea8c4", "3": "#9ce6f0", "4": "#eaffff" };
        for (let y = 0; y < wind.length; y++) {
          for (let x = 0; x < wind[y].length; x++) {
            const c = pal[wind[y][x]];
            if (c) { ctx.fillStyle = c; ctx.fillRect(x, y + 2, 1, 1); }
          }
        }
      } else if (icon === "earth") {
        ctx.drawImage(rockIconSprite, 0, 0, 30, 30, 0, 0, 24, 24);
      } else if (icon === "tnt") {
        ctx.drawImage(tntIconSprite, 0, 0, 28, 28, 2, 2, 20, 20);
      } else if (icon === "glass") {
        ctx.drawImage(glassIconSprite, 0, 0, 28, 28, 2, 2, 20, 20);
      } else if (icon === "ice") {
        ctx.drawImage(iceIconSprite, 0, 0, 28, 28, 2, 2, 20, 20);
      } else if (icon === "magnet") {
        ctx.drawImage(magnetIconSprite, 0, 0, 26, 26, 1, 1, 22, 22);
      } else if (icon === "balloon") {
        ctx.drawImage(balloonIconSprite, 0, 0, 24, 28, 2, 0, 20, 24);
      } else if (icon === "domino") {
        ctx.save();
        ctx.translate(12, 12);
        ctx.rotate(-0.28);
        ctx.drawImage(dominoIconSprite, 0, 0, 10, 32, -4, -11, 8, 22);
        ctx.restore();
      } else if (icon === "ragdoll") {
        // Cute 24x24 pixel-art wooden workshop dummy icon!
        const dummy = [
          ".........00000..........",
          "........0344430.........",
          "........0304030.........",
          "........0233320.........",
          ".........00000..........",
          ".....0000666660000......",
          "....034306777603430.....",
          "....023206666602320.....",
          "....023205565502320.....",
          "....000008898800000.....",
          "........0555550.........",
          "........0000000.........",
          ".......0340.0340........",
          ".......0230.0230........",
          ".......0230.0230........",
          ".......0110.0110........",
          ".......0000.0000........",
        ];
        const pal = {
          "0": "#1a1016", "1": "#482a22", "2": "#9c663e", "3": "#c68c58", "4": "#f0c890",
          "5": "#3e6c8e", "6": "#5c98bc", "7": "#8ec6e0", "8": "#38221c", "9": "#f2c64c",
        };
        for (let y = 0; y < dummy.length; y++) {
          for (let x = 0; x < dummy[y].length; x++) {
            const c = pal[dummy[y][x]];
            if (c) { ctx.fillStyle = c; ctx.fillRect(x, y + 3, 1, 1); }
          }
        }
      } else if (icon === "slime") {
        ctx.drawImage(slimeIconSprite, 0, 0, 26, 26, 1, 1, 22, 22);
      } else if (icon === "fan") {
        ctx.drawImage(fanIconSprite, 0, 0, 24, 28, 1, 0, 22, 24);
      } else if (icon === "portal") {
        // Paired Orange & Cyan glowing pixel portals side-by-side!
        ctx.save();
        ctx.scale(0.55, 0.55);
        ctx.clearRect(0, 0, 44, 44);
        drawLitPortal(ctx, 13, 22, 0, "orange", 0.3);
        drawLitPortal(ctx, 31, 22, Math.PI, "cyan", 0.3);
        ctx.restore();
      } else if (icon === "conveyor") {
        drawLitConveyor(ctx, 12, 12, 22, 10, 0, false, { intensity: 1.0 }, 0.1);
      } else if (icon === "spinner") {
        ctx.save();
        ctx.scale(0.42, 0.42);
        drawLitSpinner(ctx, 28, 28, 52, 10, -0.55, false, { intensity: 1.0 });
        ctx.restore();
      } else if (icon === "bumper") {
        ctx.drawImage(bumperIconSprite, 0, 0, 34, 34, 1, 1, 22, 22);
      } else if (icon === "cannon") {
        ctx.drawImage(cannonIconSprite, 0, 0, 34, 24, 0, 3, 24, 18);
      } else if (icon === "spikes") {
        ctx.drawImage(spikesIconSprite, 0, 0, 28, 28, 0, 0, 24, 24);
      } else if (icon === "sponge") {
        ctx.drawImage(spongeIconSprite, 0, 0, 28, 28, 2, 2, 20, 20);
      } else if (icon === "freeze") {
        // Crisp 24x24 pixel-art frosty ice snowflake crystal!
        const flake = [
          "...........44...........",
          "..........3443..........",
          "......3....33....3......",
          ".....343...33...343.....",
          "......343.2442.343......",
          ".......3423443243.......",
          "...33...23444432...33...",
          "..34432234455443223443..",
          "..34444445555554444443..",
          "..34432234455443223443..",
          "...33...23444432...33...",
          ".......3423443243.......",
          "......343.2442.343......",
          ".....343...33...343.....",
          "......3....33....3......",
          "..........3443..........",
          "...........44...........",
        ];
        const pal = { "2": "#3688d6", "3": "#78e2ff", "4": "#cef8ff", "5": "#ffffff" };
        for (let y = 0; y < flake.length; y++) {
          for (let x = 0; x < flake[y].length; x++) {
            const c = pal[flake[y][x]];
            if (c) { ctx.fillStyle = c; ctx.fillRect(x, y + 3, 1, 1); }
          }
        }
      } else if (icon === "laser") {
        // Crisp 24x24 pixel-art ruby laser emitter shooting a bright beam!
        ctx.fillStyle = "#18101c";
        ctx.fillRect(2, 13, 9, 9);
        ctx.fillStyle = "#6c7692";
        ctx.fillRect(3, 14, 7, 7);
        ctx.fillStyle = "#c8d4e8";
        ctx.fillRect(3, 14, 7, 2);
        ctx.fillStyle = "#ff2442";
        ctx.fillRect(8, 15, 3, 3);
        // Diagonal glowing ruby beam up-right
        for (let i = 0; i < 13; i++) {
          const bx = 10 + i;
          const by = 15 - i;
          ctx.fillStyle = "#ff2048";
          ctx.fillRect(bx - 1, by, 3, 3);
          ctx.fillStyle = "#ff98a8";
          ctx.fillRect(bx, by + 1, 2, 1);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(bx, by + 1, 1, 1);
        }
      } else if (icon === "blackhole") {
        // Swirling cosmic purple/magenta/white pixel-art Black Hole singularity!
        const bh = [
          "........333.............",
          "......322223............",
          ".....221112233..........",
          "....21100001223...4.....",
          "...210000000122.........",
          "...2000000000122........",
          "..31000000000012........",
          "..310000000000013.......",
          "..210000000000013.......",
          ".4210000000000013.......",
          "..210000000000012.......",
          "..310000000000012.......",
          "...21000000000122.......",
          "...2210000000122........",
          "....32110000112.........",
          ".....322111122..........",
          ".......322223.....3.....",
          ".........333............",
        ];
        const pal = { "0": "#09040e", "1": "#6a20b8", "2": "#c64cf4", "3": "#f2a4ff", "4": "#ffffff" };
        for (let y = 0; y < bh.length; y++) {
          for (let x = 0; x < bh[y].length; x++) {
            const c = pal[bh[y][x]];
            if (c) { ctx.fillStyle = c; ctx.fillRect(x + 2, y + 3, 1, 1); }
          }
        }
      } else if (icon === "crate") {
        ctx.drawImage(crateSprite, 0, 0, 28, 28, 2, 2, 20, 20);
      } else if (icon === "iron") {
        ctx.drawImage(ironSprite, 0, 0, 28, 28, 2, 2, 20, 20);
      } else if (icon === "spring") {
        ctx.drawImage(springIdle, 0, 0, 32, 16, 0, 6, 24, 12);
      } else if (icon === "ramp") {
        ctx.save();
        ctx.translate(12, 12);
        ctx.rotate(-0.45);
        ctx.fillStyle = "#24141a"; ctx.fillRect(-10, -4, 20, 8);
        ctx.fillStyle = "#d48c4e"; ctx.fillRect(-9, -3, 18, 2);
        ctx.fillStyle = "#a66236"; ctx.fillRect(-9, -1, 18, 2);
        ctx.fillStyle = "#6a3c24"; ctx.fillRect(-9, 1, 18, 2);
        ctx.restore();
      } else if (icon === "erase") {
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = "#2c0e22"; ctx.fillRect(5 + i, 5 + i, 4, 4); ctx.fillRect(16 - i, 5 + i, 4, 4);
        }
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = "#ff5a66"; ctx.fillRect(6 + i, 6 + i, 2, 2); ctx.fillRect(17 - i, 6 + i, 2, 2);
        }
      } else if (window.MegaSprites) {
        window.MegaSprites.renderIcon(ctx, icon);
      }
    });
  }

  return {
    potSprites,
    potShardPieces,
    drawLitPot,
    drawLitCrate,
    buildDetachedWoodChunk,
    splitLiveCrateIntoChunks,
    drawLitIron,
    drawLitSpring,
    drawLitRock,
    rockShardPieces,
    drawLitTNT,
    tntShardPieces,
    drawLitGlass,
    glassShardPieces,
    drawLitIce,
    iceShardPieces,
    drawLitMagnet,
    drawLitBalloon,
    drawLitDomino,
    drawLitSlime,
    drawLitRagdollPart,
    drawLitFan,
    drawLitPortal,
    drawLitConveyor,
    drawLitSpinner,
    drawLitBumper,
    drawLitCannon,
    drawLitCannonball,
    drawLitSpikes,
    drawLitSponge,
    drawDitheredBall,
    lampOnSprite,
    lampOffSprite,
    crateSprite,
    ironSprite,
    springIdle,
    BALL_PALETTES,
    renderDockIcons,
  };
})();
