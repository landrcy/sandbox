// Hand-Crafted 3D Normal-Mapped Pixel Sprites for Group C: 14 UNIQUE STRUCTURES + Group D: 12 POWER ICONS
// Every structure has its OWN bespoke silhouette, 3D normal map, moving mechanical parts & quantized cache!

(() => {
  const MS = window.MegaSprites;
  if (!MS) return;

  const { cacheGetOrSet, toLocalLight, bakeNormalSprite, buildFromMask, registerRenderer, registerIcon } = MS;

  const STEEL_RAMP = [[32, 38, 54], [60, 70, 96], [102, 116, 150], [156, 172, 206], [216, 228, 246]];
  const BRASS_RAMP = [[94, 60, 24], [152, 104, 38], [212, 158, 64], [250, 214, 114]];
  const COPPER_RAMP = [[98, 44, 22], [156, 76, 32], [214, 122, 50], [252, 184, 102]];
  const WOOD_RAMP = [[66, 36, 24], [106, 60, 36], [152, 88, 48], [196, 122, 66], [228, 162, 98]];

  // =========================================================================
  // STRUCTURE 25: AUTO-TRACKING SENTRY TURRET (base tripod + rotating gun head!)
  // =========================================================================
  (() => {
    const basePx = buildFromMask(26, 22, (x, y) => {
      // Flared tripod armored base (y=12..19) + circular turret ring (y=7..13)
      if (y >= 13 && y <= 19) return Math.abs(x - 12.5) <= 7.5 + (y - 13) * 0.7;
      if (y >= 8 && y <= 13) return Math.abs(x - 12.5) <= 6.5;
      return false;
    }, (x, y, eL, eR, eT) => ({
      nx: eL ? -0.82 : eR ? 0.82 : ((x - 12.5) / 11) * 0.68,
      ny: eT ? -0.78 : ((y - 14) / 6) * 0.45,
      nz: 0.68, ramp: STEEL_RAMP, spec: [240, 248, 255], gloss: 1.0,
    }));
    const gunPx = buildFromMask(28, 14, (x, y) => {
      if (x >= 3 && x <= 14 && y >= 2 && y <= 11) return true; // Armored gun breech
      if (x >= 14 && x <= 26 && (y >= 3 && y <= 6 || y >= 8 && y <= 10)) return true; // Twin barrels!
      return false;
    }, (x, y) => {
      const isCollar = x >= 15 && x <= 18;
      const isLens = x >= 6 && x <= 8 && y >= 5 && y <= 7;
      if (isLens) return { emissive: true, rgb: [88, 244, 255] };
      return {
        nx: ((x - 12) / 13) * 0.45,
        ny: ((y - 6.5) / 4.8) * 0.85,
        nz: 0.62,
        ramp: isCollar ? BRASS_RAMP : STEEL_RAMP,
        spec: [244, 250, 255], gloss: 1.05,
      };
    });
    const baseCache = new Map(), gunCache = new Map();
    registerRenderer("turret", (ctx, b, light) => {
      const locB = toLocalLight(light, b.angle || 0);
      const kB = `${Math.round(locB.lx * 5)},${Math.round(locB.ly * 5)},${Math.round(Math.min(1.35, locB.intensity) * 8)}`;
      const cB = cacheGetOrSet(baseCache, kB, 128, () => bakeNormalSprite(26, 22, basePx, locB, [16, 14, 24]));
      ctx.drawImage(cB, -13, -10);
      ctx.fillStyle = b.turretOn !== false ? "#52f47a" : "#ff4252";
      ctx.fillRect(-2, 4, 4, 2);

      const aim = (b.aimAngle || 0) - (b.angle || 0);
      const locG = toLocalLight(light, b.aimAngle || 0);
      const kG = `${Math.round(locG.lx * 5)},${Math.round(locG.ly * 5)},${Math.round(Math.min(1.35, locG.intensity) * 8)}`;
      const cG = cacheGetOrSet(gunCache, kG, 128, () => bakeNormalSprite(28, 14, gunPx, locG, [16, 14, 24]));
      ctx.save();
      ctx.translate(0, -3);
      ctx.rotate(aim);
      ctx.drawImage(cG, -9, -7);
      ctx.restore();
    });
    registerIcon("turret", (ctx) => {
      const cB = bakeNormalSprite(26, 22, basePx, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [16, 14, 24]);
      const cG = bakeNormalSprite(28, 14, gunPx, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [16, 14, 24]);
      ctx.drawImage(cB, 0, 0, 26, 22, 0, 3, 22, 19);
      ctx.save(); ctx.translate(10, 10); ctx.rotate(-0.28); ctx.drawImage(cG, -7, -6, 21, 11); ctx.restore();
    });
  })();

  // =========================================================================
  // STRUCTURE 26: HIGH-VOLTAGE TESLA COIL SPIRE (22x38, copper windings + torus!)
  // =========================================================================
  (() => {
    const TORUS_CYAN = [[34, 84, 134], [62, 148, 214], [116, 218, 255], [228, 252, 255]];
    const pixels = buildFromMask(22, 38, (x, y) => {
      // Sculpted rounded donut torus dome at top (y=2..10)
      if (y >= 2 && y <= 10 && ((x - 10.5) / 8.8) ** 2 + ((y - 6.0) / 4.2) ** 2 <= 1.0) return true;
      // Ceramic insulator rings + copper-wound tapered spire column (y=11..29)
      if (y >= 11 && y <= 29) {
        const ringBulge = (y === 12 || y === 17 || y === 22) ? 1.4 : 0;
        const w = 3.2 + ((y - 11) / 18) * 1.4 + ringBulge;
        return Math.abs(x - 10.5) <= w;
      }
      // Heavy stepped iron pedestal (y=30..36)
      if (y >= 30 && y <= 36) return Math.abs(x - 10.5) <= (y >= 33 ? 9.2 : 7.4);
      return false;
    }, (x, y) => {
      if (y <= 10) {
        const nx = ((x - 10.5) / 8.8) * 0.84;
        const ny = ((y - 6.0) / 4.2) * 0.86;
        return { nx, ny, nz: 0.62, ramp: TORUS_CYAN, spec: [255, 255, 255], gloss: 1.18 };
      }
      if (y >= 30) {
        return { nx: ((x - 10.5) / 9) * 0.72, ny: y === 30 ? -0.7 : 0.25, nz: 0.68, ramp: STEEL_RAMP, spec: [236, 244, 255], gloss: 0.95 };
      }
      const isInsulator = y === 12 || y === 17 || y === 22;
      const nx = ((x - 10.5) / 4.5) * 0.86;
      const wireGroove = (y & 1) === 0 ? 1.08 : 0.76;
      return {
        nx, ny: isInsulator ? -0.45 : 0.05, nz: 0.65,
        ao: isInsulator ? 1.05 : wireGroove,
        ramp: isInsulator ? STEEL_RAMP : COPPER_RAMP,
        spec: [255, 236, 200], gloss: 1.05,
      };
    });
    const cache = new Map();
    registerRenderer("tesla", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(22, 38, pixels, loc, [18, 14, 28]));
      ctx.drawImage(c, -11, -19);
      // Crackling electric corona pixels dancing around the top torus!
      const p = Math.floor(simTime * 18 + (b.id || 0));
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-8 + ((p * 5) % 16), -17 + ((p * 3) % 5), 1, 1);
      ctx.fillStyle = "#68eeff";
      ctx.fillRect(-9 + ((p * 7) % 18), -18 + ((p * 2) % 6), 1, 1);
    });
    registerIcon("tesla", (ctx) => {
      const c = bakeNormalSprite(22, 38, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.08 }, 0), [18, 14, 28]);
      ctx.drawImage(c, 0, 0, 22, 38, 5, 0, 14, 24);
    });
  })();

  // =========================================================================
  // STRUCTURE 27: MOTORIZED CIRCULAR BUZZSAW (36x36, 12 angled curved teeth!)
  // =========================================================================
  (() => {
    const HUB_RED = [[112, 20, 30], [174, 34, 42], [234, 62, 58], [255, 134, 118]];
    const pixels = buildFromMask(36, 36, (x, y) => {
      const dx = x - 17.5, dy = y - 17.5;
      const dist = Math.hypot(dx, dy);
      if (dist <= 13.0) return true;
      if (dist > 17.0) return false;
      // Asymmetric directional sawtooth wave!
      const a = Math.atan2(dy, dx);
      const frac = (((a + Math.PI) / (Math.PI * 2)) * 12) % 1;
      const toothR = 13.0 + (frac < 0.72 ? (frac / 0.72) * 3.8 : 0);
      return dist <= toothR;
    }, (x, y) => {
      const dx = x - 17.5, dy = y - 17.5;
      const dist = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      if (dist <= 4.4) {
        return { nx: dx / 5, ny: dy / 5, nz: 0.78, ramp: HUB_RED, spec: [255, 244, 236], gloss: 1.1 };
      }
      // 4 machined cooling vent slots in the steel disc
      if (dist >= 6.8 && dist <= 9.8 && Math.abs(Math.sin(a * 2)) < 0.22) {
        return { emissive: true, rgb: [22, 18, 30] };
      }
      // Brushed radial steel sheen + razor-bright beveled tooth edge!
      const isEdge = dist > 12.6;
      const nx = (dx / 17) * 0.62;
      const ny = (dy / 17) * 0.62;
      return {
        nx, ny, nz: 0.76,
        ao: isEdge ? 1.22 : (dist > 10.5 ? 0.92 : 1.02),
        ramp: STEEL_RAMP, spec: [250, 254, 255], gloss: isEdge ? 1.2 : 1.0,
      };
    });
    const cache = new Map();
    registerRenderer("saw", (ctx, b, light, simTime) => {
      const turbo = (b.turboTimer || 0) > 0 ? 1 : 0;
      const spin = simTime * (turbo ? 24 : 13);
      const loc = toLocalLight(light, (b.angle || 0) + spin);
      const key = `${turbo}|${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(36, 36, pixels, loc, turbo ? [72, 236, 255] : [18, 14, 24]));
      ctx.save();
      ctx.rotate(spin);
      ctx.drawImage(c, -18, -18);
      ctx.restore();
    });
    registerIcon("saw", (ctx) => {
      const c = bakeNormalSprite(36, 36, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.08 }, 0), [18, 14, 24]);
      ctx.drawImage(c, 0, 0, 36, 36, 0, 0, 24, 24);
    });
  })();

  // =========================================================================
  // STRUCTURE 28: HYDRAULIC BRASS PISTON RAM (housing + telescoping ram plate!)
  // =========================================================================
  (() => {
    const housingPx = buildFromMask(26, 22, (x, y) => x >= 1 && x <= 24 && y >= 2 && y <= 19, (x, y, eL, eR, eT, eB) => {
      const isBrass = x >= 5 && x <= 18 && y >= 4 && y <= 17;
      const isRivet = (x === 3 || x === 22) && (y === 4 || y === 17);
      return {
        nx: eL ? -0.84 : eR ? 0.84 : ((x - 12.5) / 12) * 0.45,
        ny: eT ? -0.84 : eB ? 0.84 : ((y - 10.5) / 9) * 0.65,
        nz: 0.68,
        ao: isRivet ? 1.2 : 0.98,
        ramp: isBrass ? BRASS_RAMP : STEEL_RAMP,
        spec: [255, 250, 228], gloss: 1.05,
      };
    });
    const headPx = buildFromMask(9, 24, (x, y) => x >= 1 && x <= 7 && y >= 1 && y <= 22, (x, y, eL, eR, eT, eB) => ({
      nx: eL ? -0.8 : eR ? 0.88 : 0.1,
      ny: eT ? -0.8 : eB ? 0.8 : ((y - 11.5) / 11) * 0.45,
      nz: 0.72, ramp: BRASS_RAMP, spec: [255, 250, 224], gloss: 1.1,
    }));
    const hCache = new Map(), pCache = new Map();
    registerRenderer("piston", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const cH = cacheGetOrSet(hCache, key, 128, () => bakeNormalSprite(26, 22, housingPx, loc, [18, 14, 24]));
      const cP = cacheGetOrSet(pCache, key, 128, () => bakeNormalSprite(9, 24, headPx, loc, [18, 14, 24]));
      const ext = Math.round(b.pistonExt || 0);
      // Chrome hydraulic connecting rod!
      if (ext > 0) {
        ctx.fillStyle = "#161220"; ctx.fillRect(10, -4, ext + 5, 8);
        ctx.fillStyle = "#8a98b8"; ctx.fillRect(10, -3, ext + 4, 6);
        ctx.fillStyle = "#e6f0ff"; ctx.fillRect(10, -2, ext + 4, 2);
      }
      ctx.drawImage(cH, -13, -11);
      ctx.drawImage(cP, 11 + ext, -12);
    });
    registerIcon("piston", (ctx) => {
      const loc = toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0);
      const cH = bakeNormalSprite(26, 22, housingPx, loc, [18, 14, 24]);
      const cP = bakeNormalSprite(9, 24, headPx, loc, [18, 14, 24]);
      ctx.fillStyle = "#b8c8e8"; ctx.fillRect(14, 10, 5, 4);
      ctx.drawImage(cH, 0, 0, 26, 22, 1, 5, 14, 14);
      ctx.drawImage(cP, 0, 0, 9, 24, 17, 4, 6, 16);
    });
  })();

  // =========================================================================
  // STRUCTURE 29: NEON SPEED BOOST PAD (38x12, chamfered deck + scrolling chevrons!)
  // =========================================================================
  (() => {
    const PAD_CYAN = [[20, 58, 92], [32, 104, 156], [56, 174, 228], [134, 232, 255]];
    const pixels = buildFromMask(38, 12, (x, y) => {
      if (x < 1 || x > 36 || y < 1 || y > 10) return false;
      return !((x === 1 || x === 36) && (y === 1 || y === 10));
    }, (x, y, eL, eR, eT, eB) => {
      const inTrack = x >= 4 && x <= 33 && y >= 3 && y <= 8;
      return {
        nx: eL ? -0.84 : eR ? 0.84 : 0,
        ny: eT ? -0.84 : eB ? 0.84 : 0,
        nz: 0.72,
        ramp: inTrack ? PAD_CYAN : STEEL_RAMP,
        spec: [236, 252, 255], gloss: 1.05,
      };
    });
    const cache = new Map();
    registerRenderer("booster", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(38, 12, pixels, loc, [14, 20, 32]));
      ctx.drawImage(c, -19, -6);
      // Fast glowing speed chevrons racing along +X!
      const scroll = Math.floor(simTime * 34) % 9;
      ctx.fillStyle = "#ffffff";
      for (let px = -14 + scroll; px < 14; px += 9) {
        ctx.fillRect(px - 2, -3, 2, 1);
        ctx.fillRect(px - 1, -2, 2, 1);
        ctx.fillRect(px, -1, 2, 2);
        ctx.fillRect(px - 1, 1, 2, 1);
        ctx.fillRect(px - 2, 2, 2, 1);
      }
    });
    registerIcon("booster", (ctx) => {
      const c = bakeNormalSprite(38, 12, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [14, 20, 32]);
      ctx.drawImage(c, 0, 0, 38, 12, 1, 8, 22, 8);
      ctx.fillStyle = "#0e5878";
      ctx.fillRect(3, 10, 18, 4);
      ctx.fillStyle = "#68f8ff";
      for (const ox of [5, 10, 15]) {
        ctx.fillRect(ox, 10, 2, 1); ctx.fillRect(ox + 1, 11, 2, 2); ctx.fillRect(ox, 13, 2, 1);
      }
      ctx.fillStyle = "#ffffff";
      for (const ox of [6, 11, 16]) ctx.fillRect(ox, 11, 1, 2);
    });
  })();

  // =========================================================================
  // STRUCTURE 30: PLACEABLE MINI GRAVITY ORB (26x26, orbiting accretion + dark core!)
  // =========================================================================
  (() => {
    const ORB_VIOLET = [[48, 14, 88], [98, 28, 168], [166, 68, 238], [234, 162, 255]];
    const ORB_GOLD = [[142, 68, 14], [218, 124, 24], [255, 198, 56], [255, 250, 204]];
    const buildOrb = (repel) => buildFromMask(26, 26, (x, y) => Math.hypot(x - 12.5, y - 12.5) <= 10.2, (x, y) => {
      const dx = x - 12.5, dy = y - 12.5;
      const dist = Math.hypot(dx, dy);
      if (dist <= 5.4) return { emissive: true, rgb: repel ? [255, 254, 240] : [8, 4, 14] };
      if (dist <= 6.8) return { emissive: true, rgb: repel ? [255, 212, 76] : [198, 88, 255] };
      return {
        nx: (dx / 10.5) * 0.85, ny: (dy / 10.5) * 0.85, nz: 0.6,
        ramp: repel ? ORB_GOLD : ORB_VIOLET, spec: [255, 255, 255], gloss: 1.15,
      };
    });
    const pullPx = buildOrb(false), pushPx = buildOrb(true);
    const cache = new Map();
    registerRenderer("blackhole_gen", (ctx, b, light, simTime) => {
      const rep = b.orbRepel ? 1 : 0;
      const loc = toLocalLight(light, 0);
      const key = `${rep}|${Math.round(loc.lx * 4)},${Math.round(loc.ly * 4)}`;
      const c = cacheGetOrSet(cache, key, 64, () => bakeNormalSprite(26, 26, rep ? pushPx : pullPx, loc, rep ? [92, 42, 10] : [36, 10, 62]));
      ctx.drawImage(c, -13, -13);
      // Orbiting pixel ring
      for (let k = 0; k < 8; k++) {
        const a = simTime * (rep ? -6.5 : 6.5) + (k / 8) * Math.PI * 2;
        ctx.fillStyle = rep ? (k % 2 ? "#ffffff" : "#ffe068") : (k % 2 ? "#f2b8ff" : "#b844f4");
        ctx.fillRect(Math.round(Math.cos(a) * 13), Math.round(Math.sin(a) * 13), 2, 1);
      }
    });
    registerIcon("blackhole_gen", (ctx) => {
      const c = bakeNormalSprite(26, 26, pullPx, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [36, 10, 62]);
      ctx.drawImage(c, 0, 0, 26, 26, 1, 1, 22, 22);
    });
  })();

  // =========================================================================
  // STRUCTURE 31: ANTI-GRAVITY LEVITATION PAD (40x12 + upward turquoise column!)
  // =========================================================================
  (() => {
    const EMIT_TEAL = [[18, 76, 84], [32, 136, 146], [68, 212, 208], [174, 255, 246]];
    const pixels = buildFromMask(40, 12, (x, y) => {
      if (x < 1 || x > 38 || y < 2 || y > 10) return false;
      if (y === 2 && (x < 4 || x > 35)) return false;
      return true;
    }, (x, y, eL, eR, eT, eB) => {
      const isLens = y <= 5 && x >= 6 && x <= 33;
      if (isLens && y === 3) return { emissive: true, rgb: [186, 255, 248] };
      return {
        nx: eL ? -0.82 : eR ? 0.82 : 0,
        ny: eT ? -0.84 : eB ? 0.84 : 0,
        nz: 0.72,
        ramp: isLens ? EMIT_TEAL : STEEL_RAMP,
        spec: [242, 255, 254], gloss: 1.1,
      };
    });
    const cache = new Map();
    registerRenderer("antigrav", (ctx, b, light, simTime) => {
      // Rising shimmering levitation scanlines up to 170px!
      const shift = Math.floor(simTime * 48) % 8;
      for (let py = -168; py < -6; py += 6) {
        const alpha = (1 - Math.abs(py) / 176) * 0.24;
        ctx.fillStyle = `rgba(98, 252, 236, ${alpha.toFixed(2)})`;
        ctx.fillRect(-16, py - (shift % 6), 32, 2);
      }
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(40, 12, pixels, loc, [14, 26, 32]));
      ctx.drawImage(c, -20, -6);
    });
    registerIcon("antigrav", (ctx) => {
      ctx.fillStyle = "rgba(98, 252, 236, 0.45)";
      ctx.fillRect(5, 3, 14, 2); ctx.fillRect(6, 7, 12, 2); ctx.fillRect(5, 11, 14, 2);
      const c = bakeNormalSprite(40, 12, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [14, 26, 32]);
      ctx.drawImage(c, 0, 0, 40, 12, 1, 14, 22, 8);
    });
  })();

  // =========================================================================
  // STRUCTURE 32: WIDE ELASTIC TRAMPOLINE (58x14, steel legs + stretched orange mat!)
  // =========================================================================
  (() => {
    const MAT_ORANGE = [[132, 42, 16], [198, 76, 22], [248, 126, 36], [255, 194, 78], [255, 242, 168]];
    const pixels = buildFromMask(58, 14, (x, y) => {
      if (y >= 2 && y <= 8 && x >= 1 && x <= 56) return true; // Stretched bounce bed
      if (y >= 9 && y <= 12 && ((x >= 3 && x <= 7) || (x >= 50 && x <= 54))) return true; // Steel side legs
      return false;
    }, (x, y, eL, eR, eT, eB) => {
      const isLeg = y >= 9;
      const isSpringRim = x <= 5 || x >= 52;
      const isStripe = !isLeg && !isSpringRim && (x === 22 || x === 35);
      return {
        nx: eL ? -0.82 : eR ? 0.82 : ((x - 28.5) / 28) * 0.35,
        ny: eT ? -0.85 : eB ? 0.85 : ((y - 5) / 4) * 0.55,
        nz: 0.72,
        ao: isStripe ? 1.18 : 1.0,
        ramp: (isLeg || isSpringRim) ? STEEL_RAMP : MAT_ORANGE,
        spec: [255, 250, 224], gloss: 0.95,
      };
    });
    const cache = new Map();
    registerRenderer("trampoline", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(58, 14, pixels, loc, [24, 14, 22]));
      const dip = Math.round((b.trampDip || 0) * 3.5);
      ctx.drawImage(c, -29, -7 + dip);
    });
    registerIcon("trampoline", (ctx) => {
      const c = bakeNormalSprite(58, 14, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [24, 14, 22]);
      ctx.drawImage(c, 0, 0, 58, 14, 0, 8, 24, 9);
    });
  })();

  // =========================================================================
  // STRUCTURE 33: WRECKING BALL PENDULUM (anchor bracket + 3D hazard iron wrecking ball!)
  // =========================================================================
  (() => {
    const WRECK_IRON = [[20, 22, 32], [38, 42, 58], [66, 74, 98], [108, 120, 152], [174, 188, 218]];
    const HAZARD_YEL = [[134, 90, 14], [198, 144, 24], [250, 206, 52], [255, 244, 144]];
    const ballPx = buildFromMask(34, 34, (x, y) => {
      const inEye = y >= 1 && y <= 5 && Math.abs(x - 16.5) <= 2.6;
      const inBall = Math.hypot(x - 16.5, y - 18.0) <= 14.2;
      return inEye || inBall;
    }, (x, y) => {
      if (y <= 5) return { nx: (x - 16.5) / 3, ny: -0.5, nz: 0.75, ramp: BRASS_RAMP };
      const dx = (x - 16.5) / 14.2, dy = (y - 18.0) / 14.2;
      const nz = Math.sqrt(Math.max(0.06, 1 - Math.min(0.94, dx * dx + dy * dy)));
      const isBand = Math.abs(y - 18) <= 2 && (((Math.floor(x / 3) + Math.floor(y / 3)) & 1) === 0);
      return { nx: dx * 0.9, ny: dy * 0.9, nz, ramp: isBand ? HAZARD_YEL : WRECK_IRON, spec: [240, 248, 255], gloss: 1.12 };
    });
    const anchorPx = buildFromMask(16, 12, (x, y) => x >= 1 && x <= 14 && y >= 1 && y <= 10, (x, y, eL, eR, eT, eB) => ({
      nx: eL ? -0.8 : eR ? 0.8 : 0, ny: eT ? -0.8 : eB ? 0.8 : 0, nz: 0.72,
      ramp: (x >= 5 && x <= 10 && y >= 4 && y <= 8) ? BRASS_RAMP : STEEL_RAMP,
    }));
    const bCache = new Map(), aCache = new Map();
    registerRenderer("wreck_ball", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(bCache, key, 128, () => bakeNormalSprite(34, 34, ballPx, loc, [14, 12, 20]));
      ctx.drawImage(c, -17, -18);
    });
    registerRenderer("pendulum", (ctx, b, light) => {
      const loc = toLocalLight(light, 0);
      const key = `${Math.round(loc.lx * 4)},${Math.round(loc.ly * 4)}`;
      const c = cacheGetOrSet(aCache, key, 48, () => bakeNormalSprite(16, 12, anchorPx, loc, [16, 14, 22]));
      ctx.drawImage(c, -8, -6);
    });
    registerIcon("pendulum", (ctx) => {
      ctx.fillStyle = "#98a8c6";
      ctx.fillRect(11, 2, 2, 10);
      ctx.fillStyle = "#d89c3c";
      ctx.fillRect(8, 1, 8, 3);
      const c = bakeNormalSprite(34, 34, ballPx, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [14, 12, 20]);
      ctx.drawImage(c, 0, 0, 34, 34, 4, 8, 16, 16);
    });
  })();

  // =========================================================================
  // STRUCTURE 34: BALANCE FULCRUM SEESAW (80x14, oak timber plank + brass pivot!)
  // =========================================================================
  (() => {
    const pixels = buildFromMask(80, 14, (x, y) => {
      if (y >= 3 && y <= 10 && x >= 1 && x <= 78) return true; // Long tapered timber beam
      if (Math.hypot(x - 39.5, y - 6.5) <= 5.6) return true;   // Center brass fulcrum hub
      return false;
    }, (x, y, eL, eR, eT, eB) => {
      const hubD = Math.hypot(x - 39.5, y - 6.5);
      if (hubD <= 5.2) {
        return { nx: (x - 39.5) / 5.5, ny: (y - 6.5) / 5.5, nz: 0.72, ramp: hubD < 2.2 ? STEEL_RAMP : BRASS_RAMP, spec: [255, 250, 220], gloss: 1.1 };
      }
      const isBracket = x <= 5 || x >= 74;
      const grain = Math.sin(x * 0.25 + y * 0.6) * 0.14;
      return {
        nx: eL ? -0.82 : eR ? 0.82 : grain,
        ny: eT ? -0.84 : eB ? 0.84 : ((y - 6.5) / 4) * 0.55,
        nz: 0.72,
        ramp: isBracket ? STEEL_RAMP : WOOD_RAMP,
      };
    });
    const cache = new Map();
    registerRenderer("seesaw", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(80, 14, pixels, loc, [26, 14, 20]));
      ctx.drawImage(c, -40, -7);
    });
    registerIcon("seesaw", (ctx) => {
      const c = bakeNormalSprite(80, 14, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [26, 14, 20]);
      ctx.save(); ctx.translate(12, 12); ctx.rotate(-0.32); ctx.drawImage(c, -11, -3, 22, 6); ctx.restore();
      ctx.fillStyle = "#c88e3a"; ctx.fillRect(10, 14, 4, 6);
    });
  })();

  // =========================================================================
  // STRUCTURE 35: WALL FLAMETHROWER NOZZLE (28x18, crimson fuel canister + brass jet!)
  // =========================================================================
  (() => {
    const FUEL_RED = [[98, 18, 24], [156, 30, 32], [214, 52, 42], [250, 96, 68]];
    const pixels = buildFromMask(28, 18, (x, y) => {
      if (x >= 2 && x <= 17 && y >= 2 && y <= 15) return true; // Pressurized fuel tank
      if (x >= 17 && x <= 26 && y >= 5 && y <= 12) return true; // Brass flame barrel & nozzle
      if (x >= 22 && x <= 25 && (y === 4 || y === 13)) return true; // Flared igniter ring
      return false;
    }, (x, y, eL, eR, eT, eB) => {
      const isNozzle = x >= 17;
      const isStrap = x === 6 || x === 13;
      const ny = ((y - 8.5) / 6.5) * 0.85;
      return {
        nx: eL ? -0.82 : eR ? 0.85 : 0.1,
        ny, nz: Math.sqrt(Math.max(0.1, 1 - Math.min(0.88, ny * ny))),
        ramp: isStrap ? STEEL_RAMP : isNozzle ? BRASS_RAMP : FUEL_RED,
        spec: [255, 244, 214], gloss: 1.05,
      };
    });
    const cache = new Map();
    registerRenderer("flamethrower", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(28, 18, pixels, loc, [26, 12, 16]));
      ctx.drawImage(c, -14, -9);
      // Glowing pilot flame at nozzle tip
      const fl = ((simTime * 22 + (b.id || 0)) | 0) & 1;
      ctx.fillStyle = (b.flameJetTimer || 0) > 0 ? "#ffffff" : fl ? "#ffce38" : "#ff6818";
      ctx.fillRect(13, -1, 2 + fl, 2);
    });
    registerIcon("flamethrower", (ctx) => {
      const c = bakeNormalSprite(28, 18, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [26, 12, 16]);
      ctx.drawImage(c, 0, 0, 28, 18, 0, 4, 22, 15);
      ctx.fillStyle = "#ffbe32"; ctx.fillRect(21, 10, 2, 3);
    });
  })();

  // =========================================================================
  // STRUCTURE 36: COPPER WORKSHOP WATER FAUCET (24x22, curved pipe + red valve!)
  // =========================================================================
  (() => {
    const VALVE_RED = [[116, 18, 28], [182, 32, 42], [244, 68, 66], [255, 148, 134]];
    const pixels = buildFromMask(24, 22, (x, y) => {
      if (x >= 1 && x <= 4 && y >= 5 && y <= 15) return true;  // Wall mounting flange
      if (x >= 4 && x <= 18 && y >= 7 && y <= 13) return true; // Horizontal copper pipe
      if (x >= 14 && x <= 20 && y >= 11 && y <= 19) return true; // Downward spigot spout
      if (x >= 8 && x <= 11 && y >= 4 && y <= 7) return true;  // Valve stem
      if (x >= 5 && x <= 14 && y >= 2 && y <= 4) return true;  // Red cross valve wheel!
      return false;
    }, (x, y) => {
      if (y <= 4) return { nx: (x - 9.5) / 5 * 0.6, ny: -0.6, nz: 0.72, ramp: VALVE_RED, spec: [255, 240, 236], gloss: 1.05 };
      if (x <= 4) return { nx: -0.6, ny: (y - 10) / 5 * 0.6, nz: 0.72, ramp: STEEL_RAMP };
      const isSpout = y > 13;
      const nx = isSpout ? ((x - 17) / 3.5) * 0.85 : 0.05;
      const ny = isSpout ? 0.1 : ((y - 10) / 3.5) * 0.85;
      return { nx, ny, nz: 0.62, ramp: COPPER_RAMP, spec: [255, 242, 214], gloss: 1.1 };
    });
    const cache = new Map();
    registerRenderer("faucet", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(24, 22, pixels, loc, [26, 14, 18]));
      ctx.drawImage(c, -12, -11);
      if (b.faucetOn !== false) {
        const drop = ((simTime * 16) | 0) & 1;
        ctx.fillStyle = "#5ad4ff"; ctx.fillRect(4, 9, 4, 3 + drop);
        ctx.fillStyle = "#e0fbff"; ctx.fillRect(5, 9, 1, 2);
      }
    });
    registerIcon("faucet", (ctx) => {
      const c = bakeNormalSprite(24, 22, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [26, 14, 18]);
      ctx.drawImage(c, 0, 0, 24, 22, 0, 1, 24, 22);
    });
  })();

  // =========================================================================
  // STRUCTURE 37: CAST-IRON WATER DRAIN GRATE (30x12, beveled slotted floor grate!)
  // =========================================================================
  (() => {
    const pixels = buildFromMask(30, 12, (x, y) => x >= 1 && x <= 28 && y >= 1 && y <= 10, (x, y, eL, eR, eT, eB) => {
      const isSlot = y >= 3 && y <= 8 && x >= 4 && x <= 25 && ((x - 4) % 4 < 2);
      if (isSlot) return { emissive: true, rgb: [12, 16, 26] };
      return {
        nx: eL ? -0.82 : eR ? 0.82 : 0,
        ny: eT ? -0.84 : eB ? 0.84 : 0,
        nz: 0.72, ramp: STEEL_RAMP, spec: [232, 242, 255], gloss: 0.95,
      };
    });
    const cache = new Map();
    registerRenderer("drain", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(30, 12, pixels, loc, [12, 14, 22]));
      ctx.drawImage(c, -15, -6);
    });
    registerIcon("drain", (ctx) => {
      const c = bakeNormalSprite(30, 12, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [12, 14, 22]);
      ctx.drawImage(c, 0, 0, 30, 12, 1, 7, 22, 10);
    });
  })();

  // =========================================================================
  // STRUCTURE 38: SPRING-LOADED HINGED TRAPDOOR (50x10, iron-strapped oak hatch!)
  // =========================================================================
  (() => {
    const pixels = buildFromMask(50, 10, (x, y) => x >= 1 && x <= 48 && y >= 1 && y <= 8, (x, y, eL, eR, eT, eB) => {
      const isHinge = x <= 7;
      const isStrap = x === 16 || x === 34 || x >= 45;
      const isPin = Math.hypot(x - 4, y - 4.5) <= 2.2;
      return {
        nx: eL ? -0.82 : eR ? 0.82 : 0,
        ny: eT ? -0.84 : eB ? 0.84 : ((y - 4.5) / 3.5) * 0.45,
        nz: 0.74,
        ramp: isPin ? BRASS_RAMP : (isHinge || isStrap) ? STEEL_RAMP : WOOD_RAMP,
      };
    });
    const cache = new Map();
    registerRenderer("telepad", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(50, 10, pixels, loc, [24, 14, 20]));
      ctx.drawImage(c, -25, -5);
    });
    registerIcon("telepad", (ctx) => {
      const c = bakeNormalSprite(50, 10, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [24, 14, 20]);
      ctx.save(); ctx.translate(4, 10); ctx.rotate(0.45); ctx.drawImage(c, 0, -3, 20, 6); ctx.restore();
    });
  })();

  // =========================================================================
  // SUB-PROJECTILES (Turret Plasma Bolt, Blazing Meteor, Molten Lava Drop, Acid Drop)
  // =========================================================================
  registerRenderer("turret_bolt", (ctx) => {
    ctx.fillStyle = "#2498ff"; ctx.fillRect(-6, -2, 12, 5);
    ctx.fillStyle = "#8cf4ff"; ctx.fillRect(-5, -1, 10, 3);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(-3, -1, 6, 1);
  });

  (() => {
    const METEOR_ROCK = [[38, 20, 22], [74, 34, 28], [128, 52, 32], [198, 86, 36]];
    const mPx = buildFromMask(30, 30, (x, y) => {
      const dx = x - 14.5, dy = y - 14.5;
      const a = Math.atan2(dy, dx);
      return dx * dx + dy * dy <= (11.5 + Math.cos(a * 5) * 1.4 + Math.sin(a * 3) * 1.1) ** 2;
    }, (x, y) => {
      const dx = x - 14.5, dy = y - 14.5;
      const crack = Math.abs(Math.sin(x * 0.45 + y * 0.35)) < 0.14;
      if (crack) return { emissive: true, rgb: [255, 212, 68] };
      return { nx: dx / 13, ny: dy / 13, nz: 0.65, ramp: METEOR_ROCK };
    });
    const mCache = new Map();
    registerRenderer("meteor_rock", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle || 0);
      const key = `${Math.round(loc.lx * 4)},${Math.round(loc.ly * 4)}`;
      const c = cacheGetOrSet(mCache, key, 64, () => bakeNormalSprite(30, 30, mPx, loc, [255, 84, 24]));
      ctx.drawImage(c, -15, -15);
    });
  })();

  registerRenderer("lava_drop", (ctx) => {
    ctx.fillStyle = "#681014"; ctx.fillRect(-5, -4, 10, 8); ctx.fillRect(-4, -5, 8, 10);
    ctx.fillStyle = "#ff4e18"; ctx.fillRect(-4, -3, 8, 6); ctx.fillRect(-3, -4, 6, 8);
    ctx.fillStyle = "#ffce32"; ctx.fillRect(-2, -2, 5, 4);
    ctx.fillStyle = "#fff8c4"; ctx.fillRect(-1, -2, 2, 2);
  });

  registerRenderer("acid_drop", (ctx) => {
    ctx.fillStyle = "#104218"; ctx.fillRect(-4, -3, 8, 6); ctx.fillRect(-3, -4, 6, 8);
    ctx.fillStyle = "#52f444"; ctx.fillRect(-3, -2, 6, 4); ctx.fillRect(-2, -3, 4, 6);
    ctx.fillStyle = "#e4ffc8"; ctx.fillRect(-1, -2, 2, 2);
  });

  // =========================================================================
  // GROUP D: 12 BESPOKE HANDCRAFTED 24x24 PIXEL-ART POWER ICONS!
  // =========================================================================
  function drawPixelMap(ctx, rows, pal, ox = 0, oy = 0) {
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        const col = pal[rows[y][x]];
        if (col) { ctx.fillStyle = col; ctx.fillRect(x + ox, y + oy, 1, 1); }
      }
    }
  }

  // Power 39: Meteor Strike
  registerIcon("meteor", (ctx) => {
    drawPixelMap(ctx, [
      "...............332......",
      ".............34432......",
      "...........345432.......",
      ".........345432.........",
      "........345432..........",
      "......0045432...........",
      ".....0234432............",
      "....0234532.............",
      "...01234420.............",
      "...01123210.............",
      "...01211210.............",
      "....011110..............",
      ".....0000...............",
    ], { "0": "#260e14", "1": "#682824", "2": "#d8441c", "3": "#ff7a20", "4": "#ffd638", "5": "#fffce0" }, 2, 5);
  });

  // Power 40: Roaming Tornado
  registerIcon("tornado", (ctx) => {
    drawPixelMap(ctx, [
      "...0000000000000000.....",
      "..034444444444444320....",
      "...0002222222222000.....",
      ".....034444444320.......",
      "......0022222200........",
      "......034444320.........",
      ".......0022220..........",
      "........034430..........",
      "........00220...........",
      ".......03430............",
      "........020.............",
      ".........030............",
      "..........00............",
    ], { "0": "#182434", "2": "#6ca4c4", "3": "#a6dcf0", "4": "#e8fbff" }, 1, 5);
  });

  // Power 41: Corrosive Acid Spray
  registerIcon("acid", (ctx) => {
    drawPixelMap(ctx, [
      "......00........00......",
      ".....0340......030......",
      "......00........0.......",
      "..........0000..........",
      "........00233200........",
      ".......0234433220.......",
      "......023454322210......",
      ".....02344332234210.....",
      ".....02333222233210.....",
      ".....02222234222110.....",
      "......012223322110......",
      ".......0011111100.......",
      ".........000000.........",
    ], { "0": "#103216", "1": "#228c28", "2": "#4ae43e", "3": "#9eff6e", "4": "#dcffb8", "5": "#ffffff" }, 0, 5);
  });

  // Power 42: Molten Lava Pour
  registerIcon("lava_power", (ctx) => {
    drawPixelMap(ctx, [
      "..........00............",
      ".........0230...........",
      "........023430..........",
      ".......02345420.........",
      "......0123454320........",
      ".....012345543210.......",
      ".....012344432210.......",
      "....01223333222110......",
      "....01222222221110......",
      ".....011222221110.......",
      "......0011111100........",
      "........000000..........",
    ], { "0": "#380c10", "1": "#a81e18", "2": "#f24c18", "3": "#ff9e24", "4": "#ffe648", "5": "#fffce0" }, 1, 6);
  });

  // Power 43: Sonic Shockwave
  registerIcon("shockwave", (ctx) => {
    drawPixelMap(ctx, [
      ".......222222...........",
      ".....22......22.........",
      "....2...3333...2........",
      "...2..33....33..2.......",
      "..2..3..4444..3..2......",
      "..2.3..45554..3..2......",
      "..2.3..45554..3..2......",
      "..2..3..4444..3..2......",
      "...2..33....33..2.......",
      "....2...3333...2........",
      ".....22......22.........",
      ".......222222...........",
    ], { "2": "#2884e8", "3": "#5ce2ff", "4": "#c8fbff", "5": "#ffffff" }, 2, 6);
  });

  // Power 44: Time Freeze Stasis Bubble
  registerIcon("timewarp", (ctx) => {
    drawPixelMap(ctx, [
      "......00000000..........",
      "....003444444300........",
      "...03421111112430.......",
      "..0321111551111230......",
      "..0411111551111140......",
      "..0411111551111140......",
      "..0411111555551140......",
      "..0411111111111140......",
      "..0321111111111230......",
      "...03421111112430.......",
      "....003444444300........",
      "......00000000..........",
    ], { "0": "#122038", "1": "#1e3454", "2": "#3484c8", "3": "#6ce2ff", "4": "#d4fbff", "5": "#ffe668" }, 2, 6);
  });

  // Power 45: Size Ray (Grow / Shrink)
  registerIcon("shrink_grow", (ctx) => {
    drawPixelMap(ctx, [
      "...........0000000000...",
      "...........0344444430...",
      "...........0344554430...",
      "...........0345555430...",
      "...........0344554430...",
      "....222....0344444430...",
      ".....222...0333333330...",
      "..000000...0000000000...",
      "..012210................",
      "..012210................",
      "..011110................",
      "..000000................",
    ], { "0": "#181020", "1": "#2a84c8", "2": "#6ce8ff", "3": "#d88a24", "4": "#ffce38", "5": "#ffffff" }, 1, 6);
  });

  // Power 46: Clone Wand
  registerIcon("clone_ray", (ctx) => {
    drawPixelMap(ctx, [
      ".........000000000......",
      ".........034444430......",
      ".........035544430......",
      ".........034444430......",
      "...000000034444430......",
      "...012222033333330......",
      "...013222000000000......",
      "...012222210............",
      "...012222210............",
      "...011111110............",
      "...000000000............",
    ], { "0": "#1c1028", "1": "#6428a8", "2": "#a654e8", "3": "#d87cff", "4": "#f2b8ff", "5": "#ffffff" }, 2, 6);
  });

  // Power 47: Firework Launcher
  registerIcon("paint_gun", (ctx) => {
    drawPixelMap(ctx, [
      "........1...............",
      "...2....1....3..........",
      "....2...5...3...........",
      "......5.5.5.............",
      ".44..5555555..11........",
      "......5.5.5.............",
      "....3...5...2...........",
      "...3....4....2..........",
      "........4...............",
      ".......000..............",
      ".......060..............",
      ".......060..............",
    ], { "0": "#1c1218", "1": "#ff4458", "2": "#ffda38", "3": "#54e8ff", "4": "#68f25c", "5": "#ffffff", "6": "#d89c4c" }, 3, 6);
  });

  // Power 48: Anti-Grav Brush
  registerIcon("gravity_flip", (ctx) => {
    drawPixelMap(ctx, [
      "........000.............",
      ".......03430............",
      "......0345430...........",
      ".....034454430..........",
      "....02344544320.........",
      "....00003530000.........",
      ".......03530............",
      ".......02420............",
      ".......02420............",
      ".......02320............",
      ".......01210............",
      ".......00000............",
    ], { "0": "#200e34", "1": "#6a24b8", "2": "#a84af0", "3": "#d684ff", "4": "#f0c6ff", "5": "#ffffff" }, 3, 6);
  });

  // Power 49: Steel Chain Tool
  registerIcon("chain_link", (ctx) => {
    drawPixelMap(ctx, [
      "...........000000.......",
      "..........0233320.......",
      "..........0200020.......",
      ".......000020.020.......",
      "......02333220020.......",
      "......02000233320.......",
      "...000020.020000........",
      "..02333220020...........",
      "..02000233320...........",
      "..020.020000............",
      "..0233320...............",
      "..000000................",
    ], { "0": "#161220", "2": "#7b8aa8", "3": "#dce6fa" }, 3, 6);
  });

  // Power 50: Orbital Ion Cannon
  registerIcon("nuke_strike", (ctx) => {
    drawPixelMap(ctx, [
      "......023454320.........",
      "......023454320.........",
      "......023454320.........",
      "......023454320.........",
      "......023454320.........",
      "......023454320.........",
      "......023454320.........",
      "......023454320.........",
      ".....02345554320........",
      "...023455555554320......",
      "..06664455555446660.....",
      "...000000000000000......",
    ], { "0": "#12243c", "2": "#2486e8", "3": "#56d8ff", "4": "#b8f6ff", "5": "#ffffff", "6": "#ffe668" }, 3, 6);
  });
})();

