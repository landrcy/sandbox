// Hand-Crafted 3D Normal-Mapped Pixel Sprites for Group A: 12 UNIQUE OBJECTS
// Each object is built INDIVIDUALLY with its own silhouette, normal map, material ramp, cache & shards!

(() => {
  const MS = window.MegaSprites;
  if (!MS) return;

  const { cacheGetOrSet, toLocalLight, bakeNormalSprite, buildFromMask, buildVoronoiShards, registerRenderer, registerIcon, registerShards } = MS;

  // =========================================================================
  // OBJECT 1: BLACKSMITH CAST-IRON ANVIL (34x24, forged T-horn + beveled face)
  // =========================================================================
  (() => {
    const STEEL_DARK = [[24, 26, 36], [42, 46, 62], [66, 74, 96], [106, 118, 146], [164, 178, 206]];
    const STEEL_FACE = [[44, 50, 68], [76, 86, 110], [122, 136, 166], [176, 192, 222], [226, 236, 250]];
    const SPEC = [245, 250, 255];
    const pixels = buildFromMask(34, 24, (x, y) => {
      // Sculpted anvil silhouette: flat working table (left/mid), tapered bick horn (right), curved waist, flared feet
      if (y >= 3 && y <= 9) {
        if (x >= 2 && x <= 23) return true; // Main face & heel
        if (x > 23 && x <= 32) {
          const t = (x - 23) / 9;
          return y >= 3 + Math.floor(t * 2.2) && y <= 9 - Math.floor(t * 4.5); // Curved forged horn!
        }
      }
      if (y >= 10 && y <= 14) {
        const pinch = Math.abs(y - 12);
        return x >= 9 - pinch && x <= 21 + pinch; // Concave forged waist
      }
      if (y >= 15 && y <= 20) {
        if (y === 20 && x >= 11 && x <= 19) return false; // Arched foot cutout underneath!
        return x >= 5 && x <= 25;
      }
      return false;
    }, (x, y, eL, eR, eT, eB) => {
      const isTopFace = y >= 3 && y <= 6 && x <= 24;
      const isHardieHole = y === 4 && (x === 6 || x === 7);
      let nx = ((x - 15) / 16) * 0.45;
      let ny = ((y - 11) / 11) * 0.55;
      if (eT) ny = -0.88; else if (eB) ny = 0.85;
      if (eL) nx = -0.82; else if (eR) nx = 0.82;
      if (y >= 10 && y <= 14) nx = ((x - 15) / 7) * 0.78; // Cylindrical waist curvature
      if (x > 23) ny = ((y - 5.5) / 3.5) * 0.82;          // Conical horn curvature
      const ao = isHardieHole ? 0.35 : (y === 10 || y === 15) ? 0.68 : 1.0;
      return {
        nx, ny, nz: 0.65, ao,
        gloss: isTopFace ? 1.15 : 0.85,
        ramp: isTopFace ? STEEL_FACE : STEEL_DARK,
        spec: SPEC,
      };
    });
    const cache = new Map();
    registerRenderer("anvil", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(34, 24, pixels, loc, [16, 14, 24]));
      ctx.drawImage(c, -17, -12);
    });
    registerIcon("anvil", (ctx) => {
      const c = bakeNormalSprite(34, 24, pixels, toLocalLight({ lx: -0.45, ly: -0.65, lz: 0.6, intensity: 1.05 }, 0), [16, 14, 24]);
      ctx.drawImage(c, 0, 0, 34, 24, 0, 4, 24, 17);
    });
  })();

  // =========================================================================
  // OBJECT 2: FOLDED PAPER AIRPLANE (30x16, crisp origami crease facets!)
  // =========================================================================
  (() => {
    const PAPER_TOP = [[142, 152, 172], [186, 196, 214], [224, 232, 244], [248, 252, 255]];
    const PAPER_UNDER = [[94, 108, 134], [132, 146, 172], [174, 186, 208], [210, 220, 236]];
    const pixels = buildFromMask(30, 16, (x, y) => {
      // Swept dart paper glider pointing right (+X): tip at (28, 7), tail at x=2
      if (x < 2 || x > 28) return false;
      const t = (x - 2) / 26; // 0 at tail, 1 at nose
      const topY = 2 + t * 5.2;
      const botY = 12 - t * 4.5;
      if (y < Math.floor(topY) || y > Math.ceil(botY)) return false;
      // Cutout notch at rear tail between wing & keel
      if (x <= 5 && y >= 10 && y <= 11) return false;
      return true;
    }, (x, y, eL, eR, eT, eB) => {
      const t = (x - 2) / 26;
      const creaseY = 7.4 + (1 - t) * 0.4;
      const isKeel = y > creaseY + 1.2;
      const isFoldShadow = Math.abs(y - creaseY) < 0.85;
      // Distinct plane normal per origami facet so light glides realistically across folded wings!
      let nx = 0.08, ny = isKeel ? 0.62 : -0.58, nz = 0.78;
      if (eT) ny = -0.82;
      const ao = isFoldShadow ? 0.56 : isKeel ? 0.82 : 1.04;
      return {
        nx, ny, nz, ao,
        ramp: isKeel ? PAPER_UNDER : PAPER_TOP,
        spec: [255, 255, 255],
        gloss: 0.55,
      };
    });
    const cache = new Map();
    registerRenderer("plane", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(30, 16, pixels, loc, [36, 40, 56]));
      ctx.drawImage(c, -15, -8);
      if (b.onFire) {
        const fl = ((simTime * 26) | 0) & 1;
        ctx.fillStyle = fl ? "#fff4a8" : "#ff7420";
        ctx.fillRect(-15 - fl * 2, -2, 5, 4);
      }
    });
    registerIcon("plane", (ctx) => {
      const c = bakeNormalSprite(30, 16, pixels, toLocalLight({ lx: -0.45, ly: -0.65, lz: 0.6, intensity: 1.05 }, 0), [36, 40, 56]);
      ctx.drawImage(c, 0, 0, 30, 16, 0, 5, 24, 14);
    });
  })();

  // =========================================================================
  // OBJECT 3: SCULPTED RUBBER BATH DUCK (26x22, glossy curves + wing + bill!)
  // =========================================================================
  (() => {
    const DUCK_YELLOW = [[142, 86, 14], [198, 134, 18], [244, 188, 28], [255, 224, 66], [255, 248, 162]];
    const DUCK_BILL = [[148, 42, 14], [212, 76, 18], [252, 126, 36], [255, 186, 98]];
    const pixels = buildFromMask(26, 22, (x, y) => {
      // Rounded head centered at (16.5, 7.5), plump floating body at (11, 14.5), upturned tail, orange bill
      const inHead = ((x - 16.5) / 4.8) ** 2 + ((y - 7.2) / 4.6) ** 2 <= 1.0;
      const inBody = ((x - 11.2) / 8.2) ** 2 + ((y - 14.6) / 5.2) ** 2 <= 1.0;
      const inTail = x >= 2 && x <= 6 && y >= 9 && y <= 14 && (y - 9) >= (5 - x) * 0.8;
      const inBill = x >= 20 && x <= 24 && y >= 7 && y <= 10 && !(x === 24 && (y === 7 || y === 10));
      return inHead || inBody || inTail || inBill;
    }, (x, y) => {
      const inBill = x >= 20 && y >= 7 && y <= 10;
      const inHead = ((x - 16.5) / 5.0) ** 2 + ((y - 7.2) / 4.8) ** 2 <= 1.05;
      if (x === 18 && y === 6) return { emissive: true, rgb: [22, 14, 24] };
      if (x === 18 && y === 7) return { emissive: true, rgb: [22, 14, 24] };
      if (x === 17 && y === 6) return { emissive: true, rgb: [255, 255, 255] };
      let nx, ny;
      if (inBill) {
        nx = (x - 20) / 4.5 * 0.6;
        ny = (y - 8.5) / 2.0 * 0.78;
      } else if (inHead && y < 11.5) {
        nx = (x - 16.5) / 4.8 * 0.86;
        ny = (y - 7.2) / 4.6 * 0.86;
      } else {
        nx = (x - 11.2) / 8.2 * 0.82;
        ny = (y - 14.6) / 5.2 * 0.82;
      }
      // Sculpted curved wing ridge on body flank
      const wingDist = Math.hypot((x - 10.5) / 4.5, (y - 15.2) / 2.2);
      const isWingRim = wingDist > 0.78 && wingDist < 1.08 && y > 14;
      const ao = isWingRim ? 0.68 : 1.0;
      return {
        nx, ny, nz: Math.sqrt(Math.max(0.1, 1 - Math.min(0.9, nx * nx + ny * ny))),
        ao, gloss: 1.08,
        ramp: inBill ? DUCK_BILL : DUCK_YELLOW,
        spec: [255, 254, 232],
      };
    });
    const cache = new Map();
    registerRenderer("duck", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(26, 22, pixels, loc, [42, 22, 16]));
      ctx.drawImage(c, -13, -11);
    });
    registerIcon("duck", (ctx) => {
      const c = bakeNormalSprite(26, 22, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [42, 22, 16]);
      ctx.drawImage(c, 0, 0, 26, 22, 0, 2, 24, 20);
    });
  })();

  // =========================================================================
  // OBJECT 4: GLOWING ALCHEMICAL POTION FLASK (22x26 + VORONOI GLASS SHARDS!)
  // =========================================================================
  (() => {
    const FLASK_GLASS = [[64, 108, 146], [108, 174, 212], [174, 228, 248], [238, 252, 255]];
    const ELIXIR_MAG = [[116, 18, 98], [178, 34, 152], [234, 72, 212], [255, 146, 244], [255, 224, 255]];
    const CORK_RAMP = [[94, 54, 30], [148, 92, 50], [198, 136, 78], [234, 180, 118]];
    const pixels = buildFromMask(22, 26, (x, y) => {
      const inCork = x >= 9 && x <= 12 && y >= 2 && y <= 5;
      const inRim = x >= 7 && x <= 14 && y >= 5 && y <= 6;
      const inNeck = x >= 8 && x <= 13 && y >= 6 && y <= 10;
      const inBulb = ((x - 10.5) / 8.2) ** 2 + ((y - 17.2) / 7.2) ** 2 <= 1.0;
      return inCork || inRim || inNeck || inBulb;
    }, (x, y) => {
      if (y <= 4) {
        const nx = (x - 10.5) / 2.2 * 0.7;
        return { nx, ny: -0.35, nz: 0.7, ramp: CORK_RAMP, alpha: 255 };
      }
      const inBulb = ((x - 10.5) / 7.4) ** 2 + ((y - 17.2) / 6.4) ** 2 <= 1.0;
      const inLiquid = inBulb && y >= 15;
      const isMeniscus = inBulb && y === 15;
      const nx = ((x - 10.5) / (y <= 10 ? 3.2 : 8.2)) * 0.85;
      const ny = y <= 10 ? -0.15 : ((y - 17.2) / 7.2) * 0.82;
      const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, nx * nx + ny * ny)));
      if (isMeniscus) return { emissive: true, rgb: [255, 206, 255], alpha: 240 };
      if (inLiquid) {
        const bubble = (x === 8 && y === 19) || (x === 13 && y === 17);
        if (bubble) return { emissive: true, rgb: [255, 244, 255], alpha: 245 };
        return { nx, ny, nz, ramp: ELIXIR_MAG, spec: [255, 240, 255], gloss: 1.05, alpha: 235 };
      }
      return { nx, ny, nz, ramp: FLASK_GLASS, spec: [255, 255, 255], gloss: 1.12, alpha: 170 };
    });
    registerShards("potion", buildVoronoiShards(22, 26, pixels, [
      { x: 10, y: 6 }, { x: 6, y: 15 }, { x: 15, y: 15 }, { x: 7, y: 21 }, { x: 14, y: 21 }, { x: 11, y: 18 },
    ], "#26102e"));
    const cache = new Map();
    registerRenderer("potion", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(22, 26, pixels, loc, [30, 18, 42]));
      ctx.drawImage(c, -11, -13);
      // Tiny animated rising bubble sparkle inside the elixir
      const by = 20 - (Math.floor(simTime * 5 + (b.id || 0)) % 5);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, by - 13, 1, 1);
    });
    registerIcon("potion", (ctx) => {
      const c = bakeNormalSprite(22, 26, pixels, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [30, 18, 42]);
      ctx.drawImage(c, 0, 0, 22, 26, 2, 0, 20, 24);
    });
  })();

  // =========================================================================
  // OBJECT 5: MOTORIZED ROVER WHEEL (28x28, 3D knobby tire + spoked brass hub)
  // =========================================================================
  (() => {
    const TIRE_RAMP = [[18, 18, 26], [34, 34, 46], [56, 56, 72], [84, 86, 106]];
    const HUB_RAMP = [[52, 60, 82], [90, 102, 132], [142, 156, 188], [202, 214, 236]];
    const BRASS_RAMP = [[112, 74, 28], [174, 122, 46], [232, 180, 74], [255, 230, 138]];
    const pixels = buildFromMask(28, 28, (x, y) => {
      const dx = x - 13.5, dy = y - 13.5;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      // 12 sculpted knobby rubber tire lugs around circumference!
      const lug = Math.cos(ang * 12) > 0.25 ? 0.85 : 0;
      return dist <= 12.1 + lug;
    }, (x, y) => {
      const dx = x - 13.5, dy = y - 13.5;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      let nx = (dx / 13) * 0.72, ny = (dy / 13) * 0.72;
      if (dist <= 3.6) {
        return { nx: dx / 4, ny: dy / 4, nz: 0.8, ramp: BRASS_RAMP, spec: [255, 250, 224], gloss: 1.05 };
      }
      if (dist <= 7.8) {
        const spoke = Math.abs(Math.sin(ang * 3)) < 0.28;
        if (!spoke && dist > 4.2 && dist < 7.0) {
          return { nx: 0, ny: 0, nz: 1, ao: 0.45, ramp: TIRE_RAMP }; // Recessed spoke cavity
        }
        return { nx: nx * 0.6, ny: ny * 0.6, nz: 0.82, ramp: HUB_RAMP, spec: [238, 246, 255], gloss: 0.98 };
      }
      // Curved rubber tire torus sidewall normal!
      const rimT = (dist - 10.2) / 2.6;
      const invD = dist > 0.1 ? 1 / dist : 0;
      nx = (dx * invD) * rimT * 0.85;
      ny = (dy * invD) * rimT * 0.85;
      const tread = ((Math.floor((ang + Math.PI) * 6 / Math.PI) & 1) === 0 && dist > 11.4) ? 1.12 : 0.92;
      return { nx, ny, nz: 0.65, ao: tread, ramp: TIRE_RAMP };
    });
    const cache = new Map();
    registerRenderer("wheel", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const turbo = (b.turboTimer || 0) > 0 ? 1 : 0;
      const key = `${turbo}|${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 192, () => bakeNormalSprite(28, 28, pixels, loc, turbo ? [72, 232, 255] : [14, 12, 20]));
      ctx.drawImage(c, -14, -14);
    });
    registerIcon("wheel", (ctx) => {
      const c = bakeNormalSprite(28, 28, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [14, 12, 20]);
      ctx.drawImage(c, 0, 0, 28, 28, 1, 1, 22, 22);
    });
  })();

  // =========================================================================
  // OBJECT 6: STRIPED FIREWORK BOTTLE ROCKET (30x16, 3D cylinder + swept fins)
  // =========================================================================
  (() => {
    const RED_RAMP = [[106, 16, 28], [168, 26, 38], [224, 48, 48], [255, 96, 82], [255, 178, 158]];
    const WHITE_RAMP = [[132, 128, 138], [182, 178, 184], [224, 218, 214], [252, 246, 236]];
    const FIN_RAMP = [[94, 22, 34], [152, 32, 44], [210, 58, 62], [248, 114, 102]];
    const pixels = buildFromMask(30, 16, (x, y) => {
      if (x >= 5 && x <= 21 && y >= 4 && y <= 11) return true; // Cylindrical tube
      if (x > 21 && x <= 28) {
        const t = (x - 21) / 7;
        return Math.abs(y - 7.5) <= (1 - t) * 4.2; // Pointed nose cone!
      }
      if (x >= 2 && x <= 8) {
        // Swept tail fins
        const fT = (x - 2) / 6;
        if (y >= 1 + Math.floor(fT * 2.5) && y <= 4) return true;
        if (y >= 11 && y <= 14 - Math.floor(fT * 2.5)) return true;
      }
      return false;
    }, (x, y) => {
      const isCone = x > 21;
      const isFin = y < 4 || y > 11;
      const ny = ((y - 7.5) / 4.2) * 0.86;
      const nx = isCone ? 0.52 : isFin ? -0.25 : 0.05;
      const stripe = !isCone && !isFin && (((x - 5) >> 2) & 1) === 1;
      return {
        nx, ny, nz: Math.sqrt(Math.max(0.1, 1 - Math.min(0.88, nx * nx + ny * ny))),
        ramp: isFin ? FIN_RAMP : stripe ? WHITE_RAMP : RED_RAMP,
        spec: [255, 248, 238], gloss: 0.92,
      };
    });
    const cache = new Map();
    registerRenderer("rocket", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 192, () => bakeNormalSprite(30, 16, pixels, loc, [26, 14, 22]));
      ctx.drawImage(c, -15, -8);
      if (b.rocketLit) {
        const fl = ((simTime * 32) | 0) & 1;
        ctx.fillStyle = "#ff5a1c"; ctx.fillRect(-19 - fl * 3, -3, 7 + fl * 3, 6);
        ctx.fillStyle = "#ffd638"; ctx.fillRect(-16 - fl * 2, -2, 5 + fl * 2, 4);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(-13, -1, 3, 2);
      }
    });
    registerIcon("rocket", (ctx) => {
      const c = bakeNormalSprite(30, 16, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [26, 14, 22]);
      ctx.save(); ctx.translate(12, 12); ctx.rotate(-0.68); ctx.drawImage(c, -12, -6, 24, 13); ctx.restore();
    });
  })();

  // =========================================================================
  // OBJECT 7: ATOMIC MINI NUKE WARHEAD (24x28, fat-man teardrop casing + tail fins!)
  // =========================================================================
  (() => {
    const NUKE_YELLOW = [[126, 86, 14], [182, 132, 20], [234, 186, 32], [255, 224, 72], [255, 248, 168]];
    const NUKE_STEEL = [[26, 28, 38], [46, 50, 66], [76, 84, 108], [122, 134, 162]];
    const NUKE_HAZARD = [[24, 20, 28], [40, 36, 48], [62, 56, 72]];
    const pixels = buildFromMask(24, 28, (x, y) => {
      // Boxed stabilizer tail assembly at top (y=2..8)
      if (y >= 2 && y <= 8 && x >= 4 && x <= 19) {
        if (y <= 6 && (x === 8 || x === 15)) return false; // Cutout slots in tail shroud
        return true;
      }
      // Sculpted fat-man warhead egg hull (y=8..25)
      return ((x - 11.5) / 8.8) ** 2 + ((y - 16.5) / 9.2) ** 2 <= 1.0;
    }, (x, y) => {
      if (y <= 7) {
        const nx = ((x - 11.5) / 8) * 0.65;
        return { nx, ny: -0.42, nz: 0.72, ramp: NUKE_STEEL, spec: [232, 242, 255], gloss: 0.9 };
      }
      const nx = ((x - 11.5) / 8.8) * 0.85;
      const ny = ((y - 16.5) / 9.2) * 0.80;
      const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.90, nx * nx + ny * ny)));
      // Hazard black stripe band + atomic trefoil emblem!
      const isBand = (y >= 9 && y <= 11) || (y >= 22 && y <= 23);
      const dx = x - 11.5, dy = y - 16.5;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const isTrefoil = dist >= 1.8 && dist <= 4.3 && Math.sin(ang * 3) > 0.25;
      const isCenterDot = dist < 1.2;
      if (isCenterDot) return { emissive: true, rgb: [255, 58, 52] };
      return {
        nx, ny, nz,
        ramp: (isBand || isTrefoil) ? NUKE_HAZARD : NUKE_YELLOW,
        spec: [255, 252, 224], gloss: 1.05,
      };
    });
    const cache = new Map();
    registerRenderer("nuke", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(24, 28, pixels, loc, [18, 14, 22]));
      ctx.drawImage(c, -12, -14);
      if ((b.fuseTimer || 0) > 0) {
        const fl = ((simTime * 22) | 0) & 1;
        ctx.fillStyle = fl ? "#ffffff" : "#ff3040";
        ctx.fillRect(-2, 1, 4, 4);
      }
    });
    registerIcon("nuke", (ctx) => {
      const c = bakeNormalSprite(24, 28, pixels, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [18, 14, 22]);
      ctx.drawImage(c, 0, 0, 24, 28, 2, 0, 20, 24);
    });
  })();

  // =========================================================================
  // OBJECT 8: BRASS PINEAPPLE CLUSTER BOMB (24x24, 3D waffle-studded grenade + lever)
  // =========================================================================
  (() => {
    const BRASS_DARK = [[74, 52, 24], [116, 82, 34], [164, 118, 48], [216, 168, 72], [252, 222, 134]];
    const LEVER_STEEL = [[46, 52, 68], [86, 98, 124], [142, 158, 188], [204, 218, 240]];
    const pixels = buildFromMask(24, 24, (x, y) => {
      const inBody = ((x - 11.5) / 7.8) ** 2 + ((y - 13.5) / 8.2) ** 2 <= 1.0;
      const inNeck = x >= 9 && x <= 14 && y >= 3 && y <= 6;
      const inLever = (x >= 14 && x <= 19 && y >= 4 && y <= 6) || (x >= 18 && x <= 20 && y >= 6 && y <= 13);
      return inBody || inNeck || inLever;
    }, (x, y) => {
      const inBody = ((x - 11.5) / 7.8) ** 2 + ((y - 13.5) / 8.2) ** 2 <= 1.0;
      const isLever = !inBody || y <= 5;
      if (isLever) {
        return { nx: (x - 14) / 6 * 0.6, ny: -0.5, nz: 0.72, ramp: LEVER_STEEL, spec: [242, 248, 255], gloss: 1.0 };
      }
      // 3D pineapple-grenade waffle studs!
      const nx = ((x - 11.5) / 7.8) * 0.82;
      const ny = ((y - 13.5) / 8.2) * 0.82;
      const gx = ((x - 4) % 4) - 1.5;
      const gy = ((y - 6) % 4) - 1.5;
      const inGroove = Math.abs(gx) > 1.2 || Math.abs(gy) > 1.2;
      const bNx = nx + (inGroove ? 0 : gx * 0.25);
      const bNy = ny + (inGroove ? 0 : gy * 0.25);
      const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, bNx * bNx + bNy * bNy)));
      return {
        nx: bNx, ny: bNy, nz,
        ao: inGroove ? 0.48 : 1.06,
        ramp: BRASS_DARK, spec: [255, 246, 206], gloss: 1.04,
      };
    });
    const cache = new Map();
    function drawClusterCore(ctx, b, light, simTime, scale) {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(24, 24, pixels, loc, [22, 16, 20]));
      ctx.save();
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.drawImage(c, -12, -12);
      if ((b.fuseTimer || 0) > 0 && (((simTime * 28) | 0) & 1)) {
        ctx.fillStyle = "#fff8b8"; ctx.fillRect(-1, -11, 3, 3);
        ctx.fillStyle = "#ff4e24"; ctx.fillRect(-2, -10, 1, 1); ctx.fillRect(2, -10, 1, 1);
      }
      ctx.restore();
    }
    registerRenderer("cluster", (ctx, b, light, simTime) => drawClusterCore(ctx, b, light, simTime, 1));
    registerRenderer("mini_bomb", (ctx, b, light, simTime) => drawClusterCore(ctx, b, light, simTime, 0.58));
    registerIcon("cluster", (ctx) => {
      const c = bakeNormalSprite(24, 24, pixels, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [22, 16, 20]);
      ctx.drawImage(c, 0, 0);
    });
  })();

  // =========================================================================
  // OBJECT 9: SPECKLED MYSTERY EGG (20x24 + 5 VORONOI EGGSHELL SHARDS!)
  // =========================================================================
  (() => {
    const SHELL_CREAM = [[140, 122, 108], [186, 168, 148], [228, 212, 190], [250, 240, 222], [255, 252, 244]];
    const SPOT_TEAL = [[34, 98, 124], [58, 156, 186], [108, 212, 234], [186, 246, 255]];
    const SPOT_GOLD = [[148, 86, 22], [208, 134, 34], [248, 186, 58], [255, 232, 134]];
    const pixels = buildFromMask(20, 24, (x, y) => {
      const dy = (y - 12.2) / 9.4;
      if (dy < -1 || dy > 1) return false;
      // Authentic asymmetric egg ovoid curve (narrower top crown, fuller lower belly)
      const rx = 7.4 * (1 + dy * 0.16 - dy * dy * 0.08);
      const dx = (x - 9.5) / rx;
      return dx * dx + dy * dy <= 1.0;
    }, (x, y) => {
      const dy = (y - 12.2) / 9.4;
      const rx = 7.4 * (1 + dy * 0.16);
      const nx = ((x - 9.5) / rx) * 0.88;
      const ny = dy * 0.85;
      const nz = Math.sqrt(Math.max(0.06, 1 - Math.min(0.94, nx * nx + ny * ny)));
      const d1 = Math.hypot(x - 7, y - 9);
      const d2 = Math.hypot(x - 13, y - 14);
      const d3 = Math.hypot(x - 8, y - 17);
      const d4 = Math.hypot(x - 12, y - 8);
      const ramp = (d1 < 1.8 || d2 < 2.0) ? SPOT_TEAL : (d3 < 1.9 || d4 < 1.5) ? SPOT_GOLD : SHELL_CREAM;
      return { nx, ny, nz, ramp, spec: [255, 255, 252], gloss: 1.04 };
    });
    registerShards("egg", buildVoronoiShards(20, 24, pixels, [
      { x: 10, y: 6 }, { x: 6, y: 12 }, { x: 14, y: 12 }, { x: 7, y: 18 }, { x: 13, y: 18 },
    ], "#2e2226"));
    const cache = new Map();
    registerRenderer("egg", (ctx, b, light) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(20, 24, pixels, loc, [38, 28, 34]));
      ctx.drawImage(c, -10, -12);
    });
    registerIcon("egg", (ctx) => {
      const c = bakeNormalSprite(20, 24, pixels, toLocalLight({ lx: -0.5, ly: -0.55, lz: 0.66, intensity: 1.05 }, 0), [38, 28, 34]);
      ctx.drawImage(c, 0, 0, 20, 24, 2, 0, 20, 24);
    });
  })();

  // =========================================================================
  // OBJECT 10: WROUGHT-IRON & BRASS GLOW LANTERN (20x26 + FLICKERING FLAME!)
  // =========================================================================
  (() => {
    const BRASS_RAMP = [[92, 58, 24], [148, 98, 38], [208, 152, 62], [250, 212, 114]];
    const IRON_RAMP = [[28, 30, 42], [54, 60, 78], [92, 102, 128], [148, 162, 192]];
    const pixels = buildFromMask(20, 26, (x, y) => {
      // Arched carry bail handle at top
      const handleD = Math.hypot(x - 9.5, y - 4.5);
      if (y <= 5 && handleD >= 2.2 && handleD <= 3.7) return true;
      // Flared chimney cap (y=5..8)
      if (y >= 5 && y <= 8 && Math.abs(x - 9.5) <= 2.5 + (y - 5) * 1.4) return true;
      // Tapered glass chamber & iron cage (y=9..19)
      if (y >= 9 && y <= 19 && Math.abs(x - 9.5) <= 6.2 - Math.abs(y - 14) * 0.14) return true;
      // Flared brass pedestal base (y=20..23)
      if (y >= 20 && y <= 23 && Math.abs(x - 9.5) <= 6.8 + (y - 20) * 0.25) return true;
      return false;
    }, (x, y) => {
      const isCageBar = y >= 9 && y <= 19 && (Math.abs(x - 9.5) > 5.0 || x === 9 || x === 10 && y === 14);
      if (y <= 5) return { nx: 0, ny: -0.6, nz: 0.8, ramp: IRON_RAMP };
      if (y <= 8 || y >= 20) {
        return { nx: ((x - 9.5) / 7) * 0.82, ny: y <= 8 ? -0.45 : 0.45, nz: 0.65, ramp: BRASS_RAMP, spec: [255, 248, 208], gloss: 1.05 };
      }
      if (isCageBar && Math.abs(x - 9.5) > 5.0) {
        return { nx: x < 9.5 ? -0.8 : 0.8, ny: 0, nz: 0.6, ramp: IRON_RAMP };
      }
      // Warm glowing glass belly (self-lit warm amber!)
      const d = Math.hypot((x - 9.5) / 4.8, (y - 14.5) / 5.0);
      const rgb = d < 0.36 ? [255, 252, 214] : d < 0.68 ? [255, 204, 58] : [240, 114, 28];
      return { emissive: true, rgb };
    });
    registerShards("lantern", buildVoronoiShards(20, 26, pixels, [
      { x: 10, y: 7 }, { x: 6, y: 14 }, { x: 14, y: 14 }, { x: 10, y: 21 },
    ], "#1c1218"));
    const cache = new Map();
    registerRenderer("lantern", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 5)},${Math.round(loc.ly * 5)},${Math.round(Math.min(1.35, loc.intensity) * 8)}`;
      const c = cacheGetOrSet(cache, key, 128, () => bakeNormalSprite(20, 26, pixels, loc, [22, 14, 20]));
      ctx.drawImage(c, -10, -13);
      const fl = ((simTime * 14 + (b.id || 0)) | 0) & 1;
      ctx.fillStyle = fl ? "#ffffff" : "#ffe678";
      ctx.fillRect(-1, -1 - fl, 2, 3);
    });
    registerIcon("lantern", (ctx) => {
      const c = bakeNormalSprite(20, 26, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [22, 14, 20]);
      ctx.drawImage(c, 0, 0, 20, 26, 2, 0, 20, 24);
    });
  })();

  // =========================================================================
  // OBJECT 11: LATHED BRASS GYROSCOPE TOP (26x26, spinning flywheel + steel needle)
  // =========================================================================
  (() => {
    const BRASS_RAMP = [[94, 60, 22], [156, 108, 38], [218, 166, 62], [254, 222, 118], [255, 250, 204]];
    const STEEL_RAMP = [[46, 54, 74], [92, 106, 138], [154, 170, 204], [218, 230, 248]];
    const pixels = buildFromMask(26, 26, (x, y) => {
      // Vertical steel spindle & needle point
      if (y >= 2 && y <= 23 && Math.abs(x - 12.5) <= (y > 19 ? (24 - y) * 0.35 : 1.4)) return true;
      // Wide lathed brass flywheel disc (y=8..15)
      if (y >= 8 && y <= 15 && ((x - 12.5) / 10.6) ** 2 + ((y - 11.5) / 3.8) ** 2 <= 1.0) return true;
      // Outer gimbal stabilizing ring outline
      const rd = Math.hypot(x - 12.5, y - 11.5);
      if (rd >= 7.8 && rd <= 9.2 && y >= 5 && y <= 18) return true;
      return false;
    }, (x, y) => {
      const inDisc = y >= 8 && y <= 15 && ((x - 12.5) / 10.6) ** 2 + ((y - 11.5) / 3.8) ** 2 <= 1.0;
      if (inDisc) {
        const nx = ((x - 12.5) / 10.6) * 0.72;
        const ny = ((y - 11.5) / 3.8) * 0.85;
        const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.90, nx * nx + ny * ny)));
        const groove = y === 11 || y === 12;
        return { nx, ny, nz, ao: groove ? 0.72 : 1.06, ramp: BRASS_RAMP, spec: [255, 254, 232], gloss: 1.15 };
      }
      const nx = ((x - 12.5) / 9) * 0.75;
      const ny = ((y - 11.5) / 9) * 0.65;
      return { nx, ny, nz: 0.72, ramp: STEEL_RAMP, spec: [242, 248, 255], gloss: 1.0 };
    });
    const cache = new Map();
    registerRenderer("gyro", (ctx, b, light, simTime) => {
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(26, 26, pixels, loc, [22, 16, 24]));
      ctx.drawImage(c, -13, -13);
      // Fast spinning specular sheen zipping across flywheel!
      const sx = Math.round(Math.sin(simTime * (b.gyroSpin || 26)) * 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sx - 1, -2, 2, 3);
    });
    registerIcon("gyro", (ctx) => {
      const c = bakeNormalSprite(26, 26, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [22, 16, 24]);
      ctx.drawImage(c, 0, 0, 26, 26, 0, 0, 24, 24);
    });
  })();

  // =========================================================================
  // OBJECT 12: HOVERING PIXEL SAUCER UFO (32x18, glass dome + metallic disc + tractor beam!)
  // =========================================================================
  (() => {
    const HULL_SILVER = [[44, 52, 72], [82, 94, 124], [134, 150, 184], [194, 210, 238], [238, 246, 255]];
    const DOME_EMERALD = [[22, 94, 78], [40, 156, 126], [84, 224, 178], [166, 255, 224]];
    const pixels = buildFromMask(32, 18, (x, y) => {
      const inDome = y <= 9 && ((x - 15.5) / 6.8) ** 2 + ((y - 9.0) / 6.8) ** 2 <= 1.0;
      const inDisc = ((x - 15.5) / 14.2) ** 2 + ((y - 10.6) / 4.2) ** 2 <= 1.0;
      const inPod = y >= 13 && y <= 15 && Math.abs(x - 15.5) <= 6.5;
      return inDome || inDisc || inPod;
    }, (x, y) => {
      const inDome = y < 8 && ((x - 15.5) / 6.5) ** 2 + ((y - 9.0) / 6.5) ** 2 <= 1.0;
      if (inDome) {
        const nx = ((x - 15.5) / 6.5) * 0.85;
        const ny = ((y - 9.0) / 6.5) * 0.85;
        const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, nx * nx + ny * ny)));
        return { nx, ny, nz, ramp: DOME_EMERALD, spec: [242, 255, 248], gloss: 1.15 };
      }
      const nx = ((x - 15.5) / 14.2) * 0.82;
      const ny = ((y - 10.6) / 4.2) * 0.85;
      const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(0.90, nx * nx + ny * ny)));
      const seam = y === 10;
      return { nx, ny, nz, ao: seam ? 0.68 : 1.02, ramp: HULL_SILVER, spec: [250, 252, 255], gloss: 1.08 };
    });
    const cache = new Map();
    registerRenderer("ufo", (ctx, b, light, simTime) => {
      if (!b.ufoCrashed) {
        // Animated scanline emerald tractor beam projecting downward!
        ctx.save();
        const scroll = Math.floor(simTime * 28) % 6;
        for (let py = 7; py < 88; py += 3) {
          const half = Math.round(5 + (py / 88) * 22);
          const alpha = (1 - py / 92) * (0.18 + 0.08 * ((py + scroll) % 6 === 0 ? 1 : 0));
          ctx.fillStyle = `rgba(92, 255, 168, ${alpha.toFixed(2)})`;
          ctx.fillRect(-half, py, half * 2, 2);
        }
        ctx.restore();
      }
      const loc = toLocalLight(light, b.angle);
      const key = `${Math.round(loc.lx * 6)},${Math.round(loc.ly * 6)},${Math.round(Math.min(1.35, loc.intensity) * 10)}`;
      const c = cacheGetOrSet(cache, key, 160, () => bakeNormalSprite(32, 18, pixels, loc, [18, 16, 28]));
      ctx.drawImage(c, -16, -9);
      // Blinking chase lights around saucer equator
      const phase = Math.floor(simTime * 9) % 4;
      const cols = ["#ff4e6a", "#58f6ff", "#ffe848", "#74ff8e"];
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = b.ufoCrashed ? "#2e2838" : cols[(k + phase) % 4];
        ctx.fillRect(-10 + k * 6, 1, 2, 2);
      }
    });
    registerIcon("ufo", (ctx) => {
      const c = bakeNormalSprite(32, 18, pixels, toLocalLight({ lx: -0.45, ly: -0.60, lz: 0.66, intensity: 1.05 }, 0), [18, 16, 28]);
      ctx.drawImage(c, 0, 0, 32, 18, 0, 5, 24, 14);
    });
  })();
})();

