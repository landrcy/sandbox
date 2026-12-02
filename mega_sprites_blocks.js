// Hand-Crafted 3D Normal-Mapped Pixel Sprites for Group B: 12 UNIQUE BLOCKS
// Every single block has its OWN organic normal map, surface texture, animation & fractured shards!

(() => {
  const MS = window.MegaSprites;
  if (!MS) return;

  const { cacheGetOrSet, toLocalLight, bakeNormalSprite, buildFromMask, buildVoronoiShards, registerRenderer, registerIcon, registerShards } = MS;

  // =========================================================================
  // BLOCK 13: AMETHYST CRYSTAL GEODE (30x30, rough outer stone -> glowing crystal interior!)
  // =========================================================================
  (() => {
    const SHELL_STONE = [[42, 38, 48], [72, 66, 80], [108, 102, 118], [150, 144, 158]];
    const AMETHYST_RAMP = [[62, 18, 106], [116, 36, 184], [176, 76, 242], [228, 152, 255], [252, 232, 255]];
    const buildStage = (stage) => buildFromMask(30, 30, (x, y) => {
      const dx = x - 14.5, dy = y - 14.5;
      const a = Math.atan2(dy, dx);
      const r = 11.8 + Math.cos(a * 5 + 0.6) * 1.1 + Math.sin(a * 7 - 0.9) * 0.7;
      return dx * dx + dy * dy <= r * r;
    }, (x, y) => {
      const dx = x - 14.5, dy = y - 14.5;
      const dist = Math.hypot(dx, dy);
      const cavR = stage === 0 ? 3.2 : stage === 1 ? 6.8 : 9.4;
      const crystalVein = dist < cavR + Math.sin(Math.atan2(dy, dx) * 6) * 1.4;
      if (crystalVein) {
        // Faceted prismatic amethyst crystals inside geode cavity!
        const facet = Math.sin(x * 1.1 - y * 0.8) * 0.55;
        const nx = (dx / 10) * 0.45 + facet;
        const ny = (dy / 10) * 0.45 - facet;
        return {
          nx, ny, nz: 0.72, ao: 1.12,
          ramp: AMETHYST_RAMP, spec: [255, 248, 255], gloss: 1.18,
        };
      }
      // Rough volcanic crust outside
      const ridge = Math.sin(x * 0.55 + y * 0.3) * 0.30 + Math.cos(x * 0.35 - y * 0.6) * 0.25;
      return {
        nx: (dx / 13) * 0.8 + ridge,
        ny: (dy / 13) * 0.8 - ridge * 0.7,
        nz: 0.65,
        ao: dist < cavR + 2.2 ? 0.52 : 0.96,
        ramp: SHELL_STONE,
      };
    });
    const stages = [buildStage(0), buildStage(1), buildStage(2)];
    registerShards("geode", buildVoronoiShards(30, 30, stages[2], [
      { x: 10, y: 9 }, { x: 20, y: 9 }, { x: 9, y: 19 }, { x: 16, y: 15 }, { x: 21, y: 19 }, { x: 14, y: 23 },
    ], "#240c36"));
    const cache = new Map();
    registerRenderer("geode", (ctx, b, light) => {
      const st = Math.min(2, b.damageStage || 0);
      const loc = toLocalLight(light, b.angle);
      const key = `${st}|${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 192, () => bakeNormalSprite(30, 30, stages[st], loc, [22, 16, 30]));
      ctx.drawImage(c, -15, -15);
    });
    registerIcon("geode", (ctx) => {
      const c = bakeNormalSprite(30, 30, stages[1], toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.08 }, 0), [22, 16, 30]);
      ctx.drawImage(c, 0, 0, 30, 30, 0, 0, 24, 24);
    });
  })();

  // =========================================================================
  // BLOCK 14: STICKY GOLDEN HONEYCOMB BLOCK (28x28, recessed hex pockets + drip!)
  // =========================================================================
  (() => {
    const HONEY_RAMP = [[132, 62, 10], [186, 102, 14], [234, 154, 22], [255, 206, 56], [255, 244, 152]];
    const HEX_CENTERS = [
      [7, 7], [15, 7], [22, 7],
      [11, 14], [19, 14],
      [7, 21], [15, 21], [22, 21],
    ];
    const pixels = buildFromMask(28, 28, (x, y) => {
      if (x < 1 || x > 26 || y < 1 || y > 26) return false;
      // Softly rounded organic waxy corners
      const corner = (x <= 2 || x >= 25) && (y <= 2 || y >= 25);
      return !corner;
    }, (x, y, eL, eR, eT, eB) => {
      let minD = 99, cx = 0, cy = 0;
      for (let k = 0; k < HEX_CENTERS.length; k++) {
        const dx = x - HEX_CENTERS[k][0], dy = y - HEX_CENTERS[k][1];
        // Hexagonal distance metric!
        const hd = Math.max(Math.abs(dx), Math.abs(dx) * 0.5 + Math.abs(dy) * 0.866);
        if (hd < minD) { minD = hd; cx = dx; cy = dy; }
      }
      const inCell = minD < 2.6;
      const onWaxWall = minD >= 2.6 && minD < 3.6;
      let nx = ((x - 13.5) / 14) * 0.42;
      let ny = ((y - 13.5) / 14) * 0.42;
      if (inCell) { nx -= cx * 0.22; ny -= cy * 0.22; }
      if (eL) nx = -0.82; else if (eR) nx = 0.82;
      if (eT) ny = -0.82; else if (eB) ny = 0.82;
      return {
        nx, ny, nz: 0.68,
        ao: inCell ? 0.68 : onWaxWall ? 1.12 : 0.96,
        ramp: HONEY_RAMP, spec: [255, 252, 208], gloss: 1.12, alpha: 226,
      };
    });
    const cache = new Map();
    registerRenderer("honey", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(28, 28, pixels, loc, [64, 30, 8]));
      ctx.drawImage(c, -14, -14);
    });
    registerIcon("honey", (ctx) => {
      const c = bakeNormalSprite(28, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [64, 30, 8]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
    });
  })();

  // =========================================================================
  // BLOCK 15: CARVED VOLCANIC OBSIDIAN (28x28, razor conchoidal glass-stone facets!)
  // =========================================================================
  (() => {
    const OBS_RAMP = [[8, 6, 14], [16, 12, 28], [28, 20, 48], [46, 30, 78], [88, 52, 142]];
    const pixels = buildFromMask(28, 28, (x, y) => x >= 1 && x <= 26 && y >= 1 && y <= 26, (x, y, eL, eR, eT, eB) => {
      // Sharp glassy conchoidal volcanic fractures & deep obsidian sheen
      const f1 = Math.sin((x + y) * 0.42) * 0.48;
      const f2 = Math.cos((x - y * 1.3) * 0.36) * 0.44;
      let nx = ((x - 13.5) / 14) * 0.35 + (f1 > 0.1 ? 0.42 : -0.32);
      let ny = ((y - 13.5) / 14) * 0.35 + (f2 > 0.1 ? 0.38 : -0.36);
      if (eL || x === 2) nx = -0.88; else if (eR || x === 25) nx = 0.88;
      if (eT || y === 2) ny = -0.88; else if (eB || y === 25) ny = 0.88;
      const runeGroove = ((x === 6 || x === 21) && y >= 6 && y <= 21) || ((y === 6 || y === 21) && x >= 6 && x <= 21);
      return {
        nx, ny, nz: 0.62,
        ao: runeGroove ? 0.58 : 1.0,
        ramp: OBS_RAMP, spec: [216, 172, 255], gloss: 1.18,
      };
    });
    const cache = new Map();
    registerRenderer("obsidian", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(28, 28, pixels, loc, [8, 4, 14]));
      ctx.drawImage(c, -14, -14);
    });
    registerIcon("obsidian", (ctx) => {
      const c = bakeNormalSprite(28, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.08 }, 0), [8, 4, 14]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
    });
  })();

  // =========================================================================
  // BLOCK 16: CRAGGY FURNACE COAL BLOCK (28x28, raw anthracitic chunks + ember glow!)
  // =========================================================================
  (() => {
    const COAL_RAMP = [[14, 13, 18], [26, 24, 32], [44, 42, 52], [70, 66, 80], [104, 100, 116]];
    const buildCoalPixels = (burning) => buildFromMask(28, 28, (x, y) => {
      if (x < 1 || x > 26 || y < 1 || y > 26) return false;
      const chip = ((x === 1 || x === 26) && (y <= 3 || y >= 24)) || ((y === 1 || y === 26) && (x <= 3 || x >= 24));
      return !chip;
    }, (x, y, eL, eR, eT, eB) => {
      const crag = Math.sin(x * 0.7 + y * 0.4) * Math.cos(x * 0.35 - y * 0.8);
      if (burning && crag > 0.36 && x > 3 && x < 24 && y > 3 && y < 24) {
        return { emissive: true, rgb: crag > 0.58 ? [255, 224, 84] : [248, 86, 22] };
      }
      let nx = ((x - 13.5) / 14) * 0.5 + Math.sin(x * 0.85 - y * 0.4) * 0.45;
      let ny = ((y - 13.5) / 14) * 0.5 + Math.cos(x * 0.4 + y * 0.9) * 0.45;
      if (eL) nx = -0.82; else if (eR) nx = 0.82;
      if (eT) ny = -0.82; else if (eB) ny = 0.82;
      return { nx, ny, nz: 0.62, ao: crag < -0.35 ? 0.55 : 1.0, ramp: COAL_RAMP, spec: [152, 150, 174], gloss: 0.85 };
    });
    const coldPx = buildCoalPixels(false);
    const hotPx = buildCoalPixels(true);
    const cache = new Map();
    registerRenderer("charcoal", (ctx, b, light, simTime) => {
      const burning = (b.burnFuel || 0) > 0 && b.onFire ? 1 : 0;
      const loc = toLocalLight(light, b.angle);
      const key = `${burning}|${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 192, () => bakeNormalSprite(28, 28, burning ? hotPx : coldPx, loc, [10, 9, 14]));
      ctx.drawImage(c, -14, -14);
      if (burning && (((simTime * 16 + (b.id || 0)) | 0) & 1)) {
        ctx.fillStyle = "#fff6b8";
        ctx.fillRect(-5, -3, 2, 2); ctx.fillRect(4, 3, 2, 2);
      }
    });
    registerIcon("charcoal", (ctx) => {
      const c = bakeNormalSprite(28, 28, hotPx, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [10, 9, 14]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
    });
  })();

  // =========================================================================
  // BLOCK 17: RIBBED STEEL HAZARD OIL DRUM (24x28, 3D cylinder + stamped ribs!)
  // =========================================================================
  (() => {
    const DRUM_ORANGE = [[98, 28, 12], [156, 52, 18], [214, 88, 24], [250, 142, 46], [255, 206, 114]];
    const DRUM_STRIPE = [[26, 22, 32], [46, 40, 56], [72, 66, 86]];
    const pixels = buildFromMask(24, 28, (x, y) => {
      if (y < 1 || y > 26) return false;
      const isRib = y === 2 || y === 9 || y === 18 || y === 25;
      return x >= (isRib ? 2 : 3) && x <= (isRib ? 21 : 20);
    }, (x, y) => {
      const isRib = y === 2 || y === 9 || y === 18 || y === 25;
      const nx = ((x - 11.5) / 9.2) * 0.90; // True 3D cylindrical horizontal normal!
      const ny = isRib ? -0.45 : (y === 10 || y === 19 || y === 3) ? 0.55 : 0.05;
      const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, nx * nx + ny * ny)));
      // Hazard diamond in center (x=8..15, y=11..16)
      const inDiamond = Math.abs(x - 11.5) + Math.abs(y - 13.5) <= 3.6;
      if (inDiamond) {
        const isFlame = Math.abs(x - 11.5) <= 1.2 && y >= 12 && y <= 15;
        return { emissive: true, rgb: isFlame ? [214, 34, 34] : [255, 222, 56] };
      }
      const darkBand = y >= 10 && y <= 17 && (y === 10 || y === 17);
      return {
        nx, ny, nz,
        ao: isRib ? 1.12 : darkBand ? 0.55 : 0.98,
        ramp: darkBand ? DRUM_STRIPE : DRUM_ORANGE,
        spec: [255, 244, 214], gloss: 1.06,
      };
    });
    const cache = new Map();
    registerRenderer("oilbarrel", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(24, 28, pixels, loc, [28, 14, 16]));
      ctx.drawImage(c, -12, -14);
    });
    registerIcon("oilbarrel", (ctx) => {
      const c = bakeNormalSprite(24, 28, pixels, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [28, 14, 16]);
      ctx.drawImage(c, 0, 0, 24, 28, 2, 0, 20, 24);
    });
  })();

  // =========================================================================
  // BLOCK 18: CRACKED VOLCANIC MAGMA BLOCK (28x28, dark basalt + molten lava veins!)
  // =========================================================================
  (() => {
    const BASALT_RAMP = [[22, 16, 20], [40, 28, 32], [66, 44, 46], [96, 62, 58]];
    const buildMagma = (brightPhase) => buildFromMask(28, 28, (x, y) => x >= 1 && x <= 26 && y >= 1 && y <= 26, (x, y, eL, eR, eT, eB) => {
      // Branching molten fissure network
      const v1 = Math.abs((y - 13) - Math.sin(x * 0.35) * 4.2);
      const v2 = Math.abs((x - 14) - Math.cos(y * 0.38) * 3.8);
      const v3 = Math.abs((x + y - 28) * 0.65 - Math.sin(x * 0.5) * 2.0);
      const minV = Math.min(v1, v2, v3);
      if (minV < 1.25 && x > 2 && x < 25 && y > 2 && y < 25) {
        if (minV < 0.55) return { emissive: true, rgb: brightPhase ? [255, 250, 198] : [255, 212, 68] };
        return { emissive: true, rgb: brightPhase ? [255, 114, 24] : [224, 58, 18] };
      }
      let nx = ((x - 13.5) / 14) * 0.45 + Math.sin(x * 0.6) * 0.3;
      let ny = ((y - 13.5) / 14) * 0.45 + Math.cos(y * 0.6) * 0.3;
      if (eL) nx = -0.84; else if (eR) nx = 0.84;
      if (eT) ny = -0.84; else if (eB) ny = 0.84;
      return { nx, ny, nz: 0.66, ao: minV < 2.3 ? 1.15 : 0.92, ramp: BASALT_RAMP };
    });
    const m0 = buildMagma(false), m1 = buildMagma(true);
    const cache = new Map();
    registerRenderer("magma", (ctx, b, light, simTime) => {
      const ph = ((Math.floor(simTime * 5 + (b.id || 0))) & 1);
      const loc = toLocalLight(light, b.angle);
      const key = `${ph}|${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(28, 28, ph ? m1 : m0, loc, [22, 10, 14]));
      ctx.drawImage(c, -14, -14);
    });
    registerIcon("magma", (ctx) => {
      const c = bakeNormalSprite(28, 28, m1, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [22, 10, 14]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
    });
  })();

  // =========================================================================
  // BLOCK 19: LAYERED TEMPLE SANDSTONE (28x28, sedimentary strata + sand_grain!)
  // =========================================================================
  (() => {
    const SAND_WARM = [[116, 78, 42], [164, 118, 66], [212, 166, 98], [244, 206, 138], [255, 238, 190]];
    const SAND_OCHRE = [[96, 62, 34], [142, 96, 52], [188, 136, 76], [224, 178, 112]];
    const pixels = buildFromMask(28, 28, (x, y) => x >= 1 && x <= 26 && y >= 1 && y <= 26, (x, y, eL, eR, eT, eB) => {
      const wave = Math.sin(x * 0.35 + y * 0.15) * 1.1;
      const strata = Math.floor((y + wave) / 5);
      const isSeam = Math.abs(((y + wave) % 5) - 2.5) > 2.15;
      const speck = ((x * 31 + y * 59) & 15) === 0;
      let nx = ((x - 13.5) / 14) * 0.42;
      let ny = ((y - 13.5) / 14) * 0.42 + (isSeam ? 0.55 : 0);
      if (eL) nx = -0.82; else if (eR) nx = 0.82;
      if (eT) ny = -0.82; else if (eB) ny = 0.82;
      return {
        nx, ny, nz: 0.72,
        ao: isSeam ? 0.62 : speck ? 0.78 : 1.0,
        ramp: (strata & 1) === 0 ? SAND_WARM : SAND_OCHRE,
      };
    });
    const grainPx = buildFromMask(7, 7, (x, y) => Math.hypot(x - 3, y - 3) <= 2.3, (x, y) => ({
      nx: (x - 3) / 2.5, ny: (y - 3) / 2.5, nz: 0.72, ramp: SAND_WARM,
    }));
    const cache = new Map();
    const gCache = new Map();
    registerRenderer("sandblock", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(28, 28, pixels, loc, [52, 34, 22]));
      ctx.drawImage(c, -14, -14);
    });
    registerRenderer("sand_grain", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 3)},${Math.round(loc.ly * 3)}`;
      const c = cacheGetOrSet(gCache, key, 48, () => bakeNormalSprite(7, 7, grainPx, loc, [56, 38, 22]));
      ctx.drawImage(c, -3, -3);
    });
    registerIcon("sandblock", (ctx) => {
      const c = bakeNormalSprite(28, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [52, 34, 22]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
    });
  })();

  // =========================================================================
  // BLOCK 20: FACETED OPTICAL RAINBOW PRISM (30x28, equilateral crystal pyramid!)
  // =========================================================================
  (() => {
    const PRISM_GLASS = [[78, 128, 198], [132, 188, 242], [198, 232, 255], [248, 252, 255]];
    const pixels = buildFromMask(30, 28, (x, y) => {
      // Sculpted equilateral optical glass prism silhouette!
      if (y < 2 || y > 25) return false;
      const t = (y - 2) / 23; // 0 at apex, 1 at wide base
      const halfW = 1.4 + t * 12.6;
      return Math.abs(x - 14.5) <= halfW;
    }, (x, y, eL, eR, eT, eB) => {
      const dx = x - 14.5, dy = y - 16;
      // 3 angled optical crystal faces meeting at internal ridge!
      const isLeftFace = dx < 0 && y < 22;
      const isRightFace = dx >= 0 && y < 22;
      let nx = isLeftFace ? -0.64 : isRightFace ? 0.64 : 0;
      let ny = y >= 22 ? 0.72 : -0.35;
      if (eL) nx = -0.9; else if (eR) nx = 0.9;
      if (eB) ny = 0.9;
      // Internal spectral dispersion rainbow band refracting across lower glass core!
      if (Math.abs(dx) < 8 && y >= 13 && y <= 21) {
        const band = Math.floor((y - 13) / 1.8);
        const spectrum = [
          [255, 86, 106], [255, 196, 68], [108, 248, 126], [88, 228, 255], [198, 118, 255],
        ];
        if (Math.abs(dx) < (y - 9) * 0.55 && band >= 0 && band < 5) {
          return { emissive: true, rgb: spectrum[band], alpha: 215 };
        }
      }
      return { nx, ny, nz: 0.68, ramp: PRISM_GLASS, spec: [255, 255, 255], gloss: 1.22, alpha: 205 };
    });
    const cache = new Map();
    registerRenderer("prism", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(30, 28, pixels, loc, [44, 72, 118]));
      ctx.drawImage(c, -15, -14);
    });
    registerIcon("prism", (ctx) => {
      const c = bakeNormalSprite(30, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.08 }, 0), [44, 72, 118]);
      ctx.drawImage(c, 0, 0, 30, 28, 1, 1, 22, 22);
    });
  })();

  // =========================================================================
  // BLOCK 21: SUBLIMATING DRY ICE BLOCK (28x28, frosted indigo-white CO2 crystal!)
  // =========================================================================
  (() => {
    const DRY_RAMP = [[72, 78, 124], [116, 126, 178], [166, 178, 224], [216, 228, 252], [248, 252, 255]];
    const pixels = buildFromMask(28, 28, (x, y) => {
      if (x < 1 || x > 26 || y < 1 || y > 26) return false;
      return !((x === 1 || x === 26) && (y === 1 || y === 26));
    }, (x, y, eL, eR, eT, eB) => {
      // Sublimation frost pores & crisp cold chamfer
      const wave = Math.sin(x * 0.55 - y * 0.45) * 0.28 + Math.cos(x * 0.3 + y * 0.65) * 0.24;
      let nx = ((x - 13.5) / 14) * 0.48 + wave;
      let ny = ((y - 13.5) / 14) * 0.48 - wave;
      if (eL || x === 2) nx = -0.84; else if (eR || x === 25) nx = 0.84;
      if (eT || y === 2) ny = -0.84; else if (eB || y === 25) ny = 0.84;
      const frostSpot = Math.hypot(x - 9, y - 9) < 2.2 || Math.hypot(x - 19, y - 16) < 2.4;
      return {
        nx, ny, nz: 0.68,
        ao: frostSpot ? 1.16 : 0.96,
        ramp: DRY_RAMP, spec: [255, 255, 255], gloss: 1.12, alpha: 242,
      };
    });
    const cache = new Map();
    registerRenderer("dryice", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(28, 28, pixels, loc, [36, 40, 74]));
      ctx.drawImage(c, -14, -14);
    });
    registerIcon("dryice", (ctx) => {
      const c = bakeNormalSprite(28, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [36, 40, 74]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
    });
  })();

  // =========================================================================
  // BLOCK 22: TACTICAL STICKY C4 PACK (24x16, molded putty brick + straps + LCD + LED!)
  // =========================================================================
  (() => {
    const PUTTY_OLIVE = [[44, 52, 42], [68, 82, 62], [102, 118, 90], [142, 160, 126]];
    const STRAP_DARK = [[20, 22, 28], [38, 42, 52], [62, 68, 82]];
    const LCD_CYAN = [[58, 128, 122], [104, 194, 178], [164, 240, 220]];
    const pixels = buildFromMask(24, 16, (x, y) => {
      if (x < 2 || x > 21 || y < 2 || y > 13) return false;
      // Molded twin-brick indentation
      return !((x === 2 || x === 21) && (y === 2 || y === 13));
    }, (x, y, eL, eR, eT, eB) => {
      const isDetonator = x >= 8 && x <= 15 && y >= 3 && y <= 12;
      const isLcd = x >= 9 && x <= 14 && y >= 4 && y <= 6;
      const isStrap = x === 6 || x === 17;
      let nx = ((x - 11.5) / 10) * 0.45;
      let ny = ((y - 7.5) / 6) * 0.55;
      if (eL) nx = -0.82; else if (eR) nx = 0.82;
      if (eT) ny = -0.82; else if (eB) ny = 0.82;
      if (isLcd) return { emissive: true, rgb: x % 2 === 0 ? [126, 224, 198] : [76, 164, 148] };
      return {
        nx, ny, nz: 0.72,
        ao: isStrap ? 0.78 : isDetonator ? 1.06 : 0.96,
        ramp: (isDetonator || isStrap) ? STRAP_DARK : PUTTY_OLIVE,
      };
    });
    const cache = new Map();
    registerRenderer("c4", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(24, 16, pixels, loc, [16, 18, 22]));
      ctx.drawImage(c, -12, -8);
      // Blinking tactical armed LED (blinks faster once stuck to a surface!)
      const rate = b.stickTarget || b.pinned ? 12 : 5;
      const on = ((simTime * rate + (b.id || 0)) | 0) & 1;
      ctx.fillStyle = on ? "#ff243c" : "#62141e";
      ctx.fillRect(-1, 1, 2, 2);
      if (on) { ctx.fillStyle = "#ffc2cc"; ctx.fillRect(-1, 1, 1, 1); }
    });
    registerIcon("c4", (ctx) => {
      const c = bakeNormalSprite(24, 16, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [16, 18, 22]);
      ctx.drawImage(c, 0, 0, 24, 16, 0, 4, 24, 16);
      ctx.fillStyle = "#ff243c"; ctx.fillRect(11, 13, 2, 2);
    });
  })();

  // =========================================================================
  // BLOCK 23: TUNED MAHOGANY MUSIC NOTE BLOCK (28x28, acoustic slots + glowing note!)
  // =========================================================================
  (() => {
    const MAHOGANY_RAMP = [[58, 24, 28], [98, 42, 42], [148, 66, 56], [198, 102, 76], [238, 148, 112]];
    const GOLD_INLAY = [[148, 104, 28], [214, 162, 46], [255, 222, 92], [255, 250, 184]];
    const NOTE_ROWS = [
      "......1111..",
      "......1..1..",
      "......1..1..",
      "......1..1..",
      ".....11..1..",
      "....111.11..",
      "....11..11..",
    ];
    const pixels = buildFromMask(28, 28, (x, y) => x >= 1 && x <= 26 && y >= 1 && y <= 26, (x, y, eL, eR, eT, eB) => {
      // Recessed acoustic speaker grille slits along left/right borders
      const isSlit = (x === 4 || x === 23) && y >= 6 && y <= 21 && (y % 3 !== 0);
      // Musical eighth-note glyph centered at x=8..19, y=10..16
      const nyIdx = y - 10, nxIdx = x - 8;
      const isNote = nyIdx >= 0 && nyIdx < NOTE_ROWS.length && nxIdx >= 0 && nxIdx < NOTE_ROWS[0].length && NOTE_ROWS[nyIdx][nxIdx] === "1";
      let nx = ((x - 13.5) / 14) * 0.44;
      let ny = ((y - 13.5) / 14) * 0.44;
      if (eL || x === 2) nx = -0.84; else if (eR || x === 25) nx = 0.84;
      if (eT || y === 2) ny = -0.84; else if (eB || y === 25) ny = 0.84;
      if (isSlit) return { emissive: true, rgb: [24, 12, 16] };
      if (isNote) return { nx: nx * 0.3, ny: ny * 0.3, nz: 0.9, ao: 1.15, ramp: GOLD_INLAY, spec: [255, 255, 224], gloss: 1.1 };
      return { nx, ny, nz: 0.68, ao: 0.96, ramp: MAHOGANY_RAMP };
    });
    const cache = new Map();
    registerRenderer("noteblock", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(28, 28, pixels, loc, [32, 14, 18]));
      const pop = (b.noteTimer || 0) > 0 ? 1 + (b.noteTimer / 0.25) * 0.14 : 1;
      ctx.save();
      if (pop !== 1) ctx.scale(pop, pop);
      ctx.drawImage(c, -14, -14);
      if ((b.noteTimer || 0) > 0) {
        ctx.fillStyle = "#fff8b8";
        ctx.fillRect(-13, -13, 26, 1); ctx.fillRect(-13, 12, 26, 1);
      }
      ctx.restore();
    });
    registerIcon("noteblock", (ctx) => {
      const c = bakeNormalSprite(28, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [32, 14, 18]);
      ctx.drawImage(c, 0, 0, 28, 28, 2, 2, 20, 20);
      // Crisp unscaled golden eighth-note inlay on icon
      ctx.fillStyle = "#ffe478";
      ctx.fillRect(10, 7, 6, 2);
      ctx.fillRect(10, 8, 1, 7);
      ctx.fillRect(15, 8, 1, 6);
      ctx.fillRect(8, 13, 3, 3);
      ctx.fillRect(13, 12, 3, 3);
    });
  })();

  // =========================================================================
  // BLOCK 24: INDUSTRIAL TESLA BATTERY CELL (22x28, copper cap + glowing plasma gauge!)
  // =========================================================================
  (() => {
    const CASING_STEEL = [[26, 46, 72], [44, 82, 124], [74, 134, 188], [126, 186, 232]];
    const COPPER_CAP = [[104, 48, 22], [164, 84, 34], [224, 132, 54], [255, 196, 114]];
    const pixels = buildFromMask(22, 28, (x, y) => {
      if (y >= 1 && y <= 4 && x >= 7 && x <= 14) return true; // Positive copper terminal nub!
      if (y >= 5 && y <= 26 && x >= 3 && x <= 18) return true; // Cylindrical cell body
      return false;
    }, (x, y) => {
      const nx = ((x - 10.5) / 7.8) * 0.88;
      if (y <= 7) {
        return { nx, ny: y <= 4 ? -0.45 : -0.15, nz: 0.65, ramp: COPPER_CAP, spec: [255, 240, 206], gloss: 1.1 };
      }
      if (y >= 23) {
        return { nx, ny: 0.35, nz: 0.68, ramp: COPPER_CAP, spec: [255, 240, 206], gloss: 1.0 };
      }
      // Recessed glowing cyan charge viewport (x=6..15, y=10..20)
      if (x >= 6 && x <= 15 && y >= 10 && y <= 20) {
        if (x === 6 || x === 15 || y === 10 || y === 20) return { emissive: true, rgb: [16, 26, 42] };
        const isBolt = (y >= 12 && y <= 15 && x === 10) || (y === 15 && x >= 9 && x <= 12) || (y >= 15 && y <= 18 && x === 11);
        if (isBolt) return { emissive: true, rgb: [255, 255, 255] };
        return { emissive: true, rgb: (y & 1) === 0 ? [84, 240, 255] : [40, 186, 244] };
      }
      const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, nx * nx)));
      return { nx, ny: 0.05, nz, ramp: CASING_STEEL, spec: [224, 248, 255], gloss: 1.05 };
    });
    const cache = new Map();
    registerRenderer("battery", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(22, 28, pixels, loc, [18, 16, 28]));
      ctx.drawImage(c, -11, -14);
      if ((((simTime * 12 + (b.id || 0)) | 0) & 3) === 0) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-2, -13, 4, 1);
      }
    });
    registerIcon("battery", (ctx) => {
      const c = bakeNormalSprite(22, 28, pixels, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [18, 16, 28]);
      ctx.drawImage(c, 0, 0, 22, 28, 2, 0, 20, 24);
    });
  })();
})();

