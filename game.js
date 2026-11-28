// Main Game Loop:
//  - Strict delta-time (dt) simulation across physics, 2D fire heat-map, wood burning, & audio
//  - Whip-slowdown release Fireball (`5`): wind up fast, slow down / snap-stop to launch momentum firebolts!
//  - Explosive Fire Pots with radial fire blasts & flaming ceramic shards
//  - Full dynamic multi-source lighting on EVERYTHING (balls, pots, fire pots, crates, iron, springs, ramps, room)
//  - Pure pixel-art 4x4 Bayer-dithered lighting & fire glow

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const stageWrap = document.getElementById("stage-wrap");
  const smashCountEl = document.getElementById("smash-count");
  const btnLamp = document.getElementById("btn-lamp");
  const btnGravity = document.getElementById("btn-gravity");
  const btnSlowmo = document.getElementById("btn-slowmo");
  const btnPause = document.getElementById("btn-pause");
  const btnMute = document.getElementById("btn-mute");
  const btnClear = document.getElementById("btn-clear");
  const saveSlotsEl = document.getElementById("save-slots");
  const btnPotSwap = document.getElementById("btn-pot-swap");
  const potMainIcon = document.getElementById("pot-main-icon");
  const potCornerIcon = document.getElementById("pot-corner-icon");
  const potSwapLabel = document.getElementById("pot-swap-label");

  const PIXEL_SCALE = 2;
  const FLOOR_HEIGHT = 22;

  let world = null;
  let activeTool = "grab";
  let potVariant = "pot";
  const PLACEABLE_TOOLS = new Set(["ball", "pot", "firepot", "crate", "iron", "spring"]);
  let placePreview = null;
  let ballColor = "red";
  const BALL_COLORS = ["red", "cyan", "lime", "purple"];
  let lampOn = true;
  let slowMo = false;
  let paused = false;
  const GRAV_MODES = [
    { label: "GRAV: 1x", g: 540 },
    { label: "GRAV: LOW", g: 180 },
    { label: "GRAV: 0G", g: 0 },
    { label: "GRAV: 2x", g: 1020 },
  ];
  let gravIdx = 0;

  const pointer = {
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    inside: false,
    down: false,
    button: 0,
  };

  // Whip-slowdown fire release tracker: charges while moving fast, FIRES when you slow down / snap!
  const whip = {
    armed: false,
    peakSpeed: 0,
    peakVx: 0,
    peakVy: 0,
    cooldown: 0,
  };

  let dragState = null;
  let rampDraft = null;
  let rampThickness = 10;

  let bgCanvas = null;

  // 2D Simulated Fire Heat-Map (strict fixed-dt stepped!)
  let fireCanvas = null;
  let fireCtx = null;
  let fireImgData = null;
  let heatA = null;
  let heatB = null;
  let flowX = null;
  let flowY = null;
  let heatStepAccum = 0;
  let heatLightsCache = [];
  let totalHeatEnergy = 0;

  // Launched flaming fire projectiles carrying cursor throw momentum
  const fireBolts = [];
  let cursorSparkAccum = 0;
  let auraClock = 0;

  // 4x4 Bayer-dithered lighting buffers
  let lightCanvas = null;
  let lightCtx = null;
  let lightImgData = null;
  let lightBuf = null;
  let warmBuf = null;
  let lampGlowBuf = null;

  // =========================================================================
  // ZERO-LAG COHESIVE PIXEL-ART WATER ENGINE
  //  - O(N) Spatial-Hashed Clavet Double-Density Relaxation (460 particles, ~0.25 ms!)
  //  - Half-res continuous scalar density field + horizontal surface smoothing
  //    + 1px meniscus crest interpolation (ZERO weird blobby circles!)
  //  - Two-way rigid body splashes, buoyancy (wood/balls float, iron sinks),
  //    watertight ramps, & fire extinguishing with rising pixel steam!
  // =========================================================================
  const MAX_WATER = 460;
  const W_CELL = 8;
  const W_H = 8.4; // Fluid interaction radius
  const W_H2 = W_H * W_H;
  const W_INV_H = 1 / W_H;
  const wxArr = new Float32Array(MAX_WATER);
  const wyArr = new Float32Array(MAX_WATER);
  const wvxArr = new Float32Array(MAX_WATER);
  const wvyArr = new Float32Array(MAX_WATER);
  const wpxArr = new Float32Array(MAX_WATER);
  const wpyArr = new Float32Array(MAX_WATER);
  const wNext = new Int16Array(MAX_WATER);
  const wNeighIdx = new Int16Array(96);
  const wNeighQ = new Float32Array(96);
  const wNeighDx = new Float32Array(96);
  const wNeighDy = new Float32Array(96);
  let waterCount = 0;
  let waterPourAccum = 0;
  const steamPuffs = [];

  let wGridW = 0;
  let wGridH = 0;
  let wCellHead = null;

  // Cohesive fluid scalar field (W/2 x H/2) + dedicated crisp offscreen canvas
  let waterCanvas = null;
  let waterCtx = null;
  let waterImgData = null;
  let wfW = 0;
  let wfH = 0;
  let waterField = null;
  let waterSmooth = null;
  let waterVelField = null;
  let waterDirty = false;
  let wLastX0 = 0, wLastY0 = 0, wLastX1 = 0, wLastY1 = 0;

  const BAYER_4X4 = [
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ];

  // Crisp stepped pixel-art fire heat-map LUT
  const HEAT_LUT = new Uint8Array(256 * 4);
  for (let h = 0; h < 256; h++) {
    const o = h * 4;
    if (h < 18) {
      HEAT_LUT[o] = 0; HEAT_LUT[o + 1] = 0; HEAT_LUT[o + 2] = 0; HEAT_LUT[o + 3] = 0;
    } else if (h < 36) {
      HEAT_LUT[o] = 36; HEAT_LUT[o + 1] = 22; HEAT_LUT[o + 2] = 32; HEAT_LUT[o + 3] = 110;
    } else if (h < 68) {
      HEAT_LUT[o] = 126; HEAT_LUT[o + 1] = 22; HEAT_LUT[o + 2] = 38; HEAT_LUT[o + 3] = 215;
    } else if (h < 115) {
      HEAT_LUT[o] = 198; HEAT_LUT[o + 1] = 38; HEAT_LUT[o + 2] = 46; HEAT_LUT[o + 3] = 255;
    } else if (h < 168) {
      HEAT_LUT[o] = 244; HEAT_LUT[o + 1] = 104; HEAT_LUT[o + 2] = 28; HEAT_LUT[o + 3] = 255;
    } else if (h < 216) {
      HEAT_LUT[o] = 255; HEAT_LUT[o + 1] = 198; HEAT_LUT[o + 2] = 46; HEAT_LUT[o + 3] = 255;
    } else {
      HEAT_LUT[o] = 255; HEAT_LUT[o + 1] = 248; HEAT_LUT[o + 2] = 204; HEAT_LUT[o + 3] = 255;
    }
  }

  function initOffscreenLayers(w, h) {
    fireCanvas = document.createElement("canvas");
    fireCanvas.width = w;
    fireCanvas.height = h;
    fireCtx = fireCanvas.getContext("2d");
    fireImgData = fireCtx.createImageData(w, h);

    heatA = new Float32Array(w * h);
    heatB = new Float32Array(w * h);
    flowX = new Float32Array(w * h);
    flowY = new Float32Array(w * h);

    lightCanvas = document.createElement("canvas");
    lightCanvas.width = w;
    lightCanvas.height = h;
    lightCtx = lightCanvas.getContext("2d");
    lightImgData = lightCtx.createImageData(w, h);
    lightBuf = new Uint8Array(w * h);
    warmBuf = new Uint8Array(w * h);
    lampGlowBuf = new Uint8Array(w * h);

    wGridW = Math.ceil(w / W_CELL) + 1;
    wGridH = Math.ceil(h / W_CELL) + 1;
    wCellHead = new Int16Array(wGridW * wGridH);

    waterCanvas = document.createElement("canvas");
    waterCanvas.width = w;
    waterCanvas.height = h;
    waterCtx = waterCanvas.getContext("2d");
    waterImgData = waterCtx.createImageData(w, h);
    wfW = Math.ceil(w * 0.5);
    wfH = Math.ceil(h * 0.5);
    waterField = new Uint16Array(wfW * wfH);
    waterSmooth = new Uint16Array(wfW * wfH);
    waterVelField = new Float32Array(wfW * wfH);
    waterDirty = false;
  }

  function buildRoomBackground(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const bctx = c.getContext("2d");
    bctx.imageSmoothingEnabled = false;

    const floorY = h - FLOOR_HEIGHT;

    bctx.fillStyle = "#231d2e";
    bctx.fillRect(0, 0, w, floorY);

    const brickW = 24;
    const brickH = 12;
    for (let row = 0; row * brickH < floorY; row++) {
      const y = row * brickH;
      const offset = (row % 2) * (brickW / 2);
      for (let x = -brickW; x < w + brickW; x += brickW) {
        const bx = x + offset;
        const hash = ((row * 37 + Math.floor(x / brickW) * 17) & 7);
        const base = hash === 0 ? "#2e273d" : hash === 3 ? "#292336" : "#272133";
        bctx.fillStyle = base;
        bctx.fillRect(bx + 1, y + 1, brickW - 2, brickH - 2);
        bctx.fillStyle = "#352d46";
        bctx.fillRect(bx + 1, y + 1, brickW - 2, 1);
      }
    }

    bctx.fillStyle = "#120d18";
    bctx.fillRect(0, floorY - 5, w, 5);
    bctx.fillStyle = "#44344c";
    bctx.fillRect(0, floorY - 4, w, 1);
    bctx.fillStyle = "#302438";
    bctx.fillRect(0, floorY - 3, w, 2);

    bctx.fillStyle = "#120d18";
    bctx.fillRect(0, 0, 6, h);
    bctx.fillRect(w - 6, 0, 6, h);
    bctx.fillStyle = "#422c2a";
    bctx.fillRect(1, 0, 4, h);
    bctx.fillRect(w - 5, 0, 4, h);
    bctx.fillStyle = "#62423a";
    bctx.fillRect(4, 0, 1, h);
    bctx.fillRect(w - 5, 0, 1, h);

    bctx.fillStyle = "#120d18";
    bctx.fillRect(0, 0, w, 6);
    bctx.fillStyle = "#422c2a";
    bctx.fillRect(0, 1, w, 4);
    bctx.fillStyle = "#62423a";
    bctx.fillRect(0, 4, w, 1);

    bctx.fillStyle = "#140c12";
    bctx.fillRect(0, floorY, w, 2);
    bctx.fillStyle = "#7a4c32";
    bctx.fillRect(0, floorY + 2, w, 3);
    bctx.fillStyle = "#99603e";
    bctx.fillRect(0, floorY + 2, w, 1);
    bctx.fillStyle = "#563427";
    bctx.fillRect(0, floorY + 5, w, FLOOR_HEIGHT - 5);

    for (let x = 12; x < w; x += 36) {
      bctx.fillStyle = "#2c1816";
      bctx.fillRect(x, floorY + 2, 1, FLOOR_HEIGHT - 2);
      bctx.fillStyle = "#8a5838";
      bctx.fillRect(x + 1, floorY + 2, 1, 3);
    }
    for (let y = floorY + 6; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (y > floorY + 12 && ((x + y) & 1) === 0) {
          bctx.fillStyle = "#3a221d";
          bctx.fillRect(x, y, 1, 1);
        }
      }
    }

    return c;
  }

  function resizeCanvas() {
    const rect = stageWrap.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width / PIXEL_SCALE));
    const h = Math.max(200, Math.floor(rect.height / PIXEL_SCALE));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = false;
    bgCanvas = buildRoomBackground(w, h);
    initOffscreenLayers(w, h);

    if (!world) {
      world = Physics.createWorld(w, h, FLOOR_HEIGHT);
      world.onSmash = (count) => {
        smashCountEl.textContent = String(count);
      };
      world.onHeatEmit = (wx, wy, amt, vx, vy) => {
        injectHeat(wx, wy, 2.5, amt, vx * 0.015, vy * 0.015);
      };
      world.onFireExplosion = (ex, ey) => {
        spawnFirePotExplosion(ex, ey);
      };
      loadPreset("pyramid");
    } else {
      const oldFloor = world.floorY;
      world.width = w;
      world.height = h;
      world.floorY = h - FLOOR_HEIGHT;
      const dy = world.floorY - oldFloor;
      for (const b of world.bodies) {
        if (b.isStatic || b.pinned) b.y += dy;
        b.x = Math.max(16, Math.min(w - 16, b.x));
        b.y = Math.min(world.floorY - 12, b.y);
      }
    }
  }

  // =========================================================================
  // 2D SIMULATED FIRE HEAT-MAP, BIG FIRE POT EXPLOSION, & WHIP-RELEASE BOLTS
  // =========================================================================
  function injectHeat(cx, cy, radius, amount, fx = 0, fy = 0) {
    if (!heatA) return;
    const w = fireCanvas.width;
    const h = fireCanvas.height;
    const r = Math.max(1, radius);
    const r2 = r * r;
    const x0 = Math.max(7, Math.floor(cx - r));
    const x1 = Math.min(w - 8, Math.ceil(cx + r));
    const y0 = Math.max(7, Math.floor(cy - r));
    const y1 = Math.min(world ? world.floorY - 1 : h - 8, Math.ceil(cy + r));

    const cfx = Math.max(-5.5, Math.min(5.5, fx));
    const cfy = Math.max(-5.5, Math.min(5.5, fy));

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;
      const rowOff = y * w;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy2;
        if (d2 > r2) continue;
        const fall = 1 - Math.sqrt(d2) / r;
        const idx = rowOff + x;
        const add = amount * (0.45 + 0.55 * fall) * (0.78 + Math.random() * 0.44);
        const nextH = heatA[idx] + add;
        heatA[idx] = nextH > 255 ? 255 : nextH;
        if (cfx !== 0 || cfy !== 0) {
          flowX[idx] = flowX[idx] * 0.4 + cfx * fall;
          flowY[idx] = flowY[idx] * 0.4 + cfy * fall;
        }
      }
    }
  }

  function launchFireBolt(x, y, vx, vy, power) {
    if (fireBolts.length > 52) fireBolts.shift();
    fireBolts.push({
      x,
      y,
      vx,
      vy,
      r: 3.2 + power * 2.6,
      life: 0.42 + power * 0.42 + Math.random() * 0.14,
      maxLife: 0.84,
      power,
      bounces: 0,
    });
  }

  // Big fiery radial explosion right where a Fire Pot shatters!
  function spawnFirePotExplosion(ex, ey) {
    // Huge white-hot fireball burst in the simulated heat-map!
    injectHeat(ex, ey, 22, 255, 0, -2.5);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      injectHeat(ex + dx * 10, ey + dy * 10, 11, 255, dx * 4.2, dy * 4.2 - 1.5);
      // Launch radial blazing firebolts outward from the pot explosion!
      const spd = 165 + Math.random() * 195;
      launchFireBolt(ex + dx * 6, ey + dy * 6, dx * spd, dy * spd - 45, 0.85);
    }
    // Fiery spark shower
    for (let k = 0; k < 18; k++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 180;
      world.particles.push({
        kind: "fire_spark",
        x: ex + (Math.random() - 0.5) * 10,
        y: ey + (Math.random() - 0.5) * 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 65,
        life: 0.30 + Math.random() * 0.35,
        maxLife: 0.65,
        size: Math.random() < 0.5 ? 2 : 1,
      });
    }
  }

  // Release a focused burst of momentum-carrying firebolts + heat wave at the END of a fast whip!
  function releaseWhipFire(boosted) {
    const spd = whip.peakSpeed;
    const dirX = whip.peakVx / (spd || 1);
    const dirY = whip.peakVy / (spd || 1);
    const armThreshold = boosted ? 175 : 230;
    const power = Math.min(1.0, Math.max(0.15, (spd - armThreshold) / 480));

    Sfx.play("fire_rumble", 0.32 + power * 0.55, 0.85 + power * 0.22);
    Sfx.play("fire_whoosh", 0.28 + power * 0.52, 0.92 + power * 0.22);

    // Directional heat surge right off the cursor
    injectHeat(
      pointer.x,
      pointer.y,
      8 + power * 4,
      255,
      dirX * (3.2 + power * 2.5),
      dirY * (3.2 + power * 2.5)
    );

    // Launch a focused cluster of firebolts carrying the exact peak whip momentum!
    const count = (boosted ? 4 : 3) + Math.floor(power * 3);
    for (let i = 0; i < count; i++) {
      const cone = (Math.random() - 0.5) * (0.28 + power * 0.14);
      const cs = Math.cos(cone), sn = Math.sin(cone);
      const bdx = dirX * cs - dirY * sn;
      const bdy = dirX * sn + dirY * cs;
      const boltSpd = Math.min(680, spd * (boosted ? 1.25 : 1.08)) * (0.82 + Math.random() * 0.34);
      launchFireBolt(
        pointer.x + dirX * (4 + i * 2) + (Math.random() - 0.5) * 6,
        pointer.y + dirY * (4 + i * 2) + (Math.random() - 0.5) * 6,
        bdx * boltSpd,
        bdy * boltSpd,
        power
      );
    }

    // Crisp burst of trailing fire sparks carrying momentum
    const sparkCount = 6 + Math.floor(power * 8);
    for (let k = 0; k < sparkCount; k++) {
      const cone = (Math.random() - 0.5) * 0.45;
      const cs = Math.cos(cone), sn = Math.sin(cone);
      const sdx = dirX * cs - dirY * sn;
      const sdy = dirX * sn + dirY * cs;
      const sSpd = Math.min(600, spd * (0.65 + Math.random() * 0.65));
      world.particles.push({
        kind: "fire_spark",
        x: pointer.x + (Math.random() - 0.5) * 6,
        y: pointer.y + (Math.random() - 0.5) * 6,
        vx: sdx * sSpd,
        vy: sdy * sSpd,
        life: 0.24 + power * 0.24 + Math.random() * 0.15,
        maxLife: 0.63,
        size: Math.random() < 0.45 ? 2 : 1,
      });
    }

    whip.armed = false;
    whip.peakSpeed = 0;
    whip.cooldown = 0.12;
  }

  function updateFireSystem(dt) {
    if (dt <= 0) return;
    auraClock += dt;
    if (whip.cooldown > 0) whip.cooldown = Math.max(0, whip.cooldown - dt);

    // Strict delta-time pointer velocity tracking
    if (pointer.inside) {
      const instVx = (pointer.x - pointer.prevX) / Math.max(dt, 0.004);
      const instVy = (pointer.y - pointer.prevY) / Math.max(dt, 0.004);
      const blend = 1 - Math.exp(-26 * dt);
      pointer.vx += (instVx - pointer.vx) * blend;
      pointer.vy += (instVy - pointer.vy) * blend;
      pointer.speed = Math.hypot(pointer.vx, pointer.vy);
    } else {
      const decay = Math.exp(-14 * dt);
      pointer.vx *= decay;
      pointer.vy *= decay;
      pointer.speed = Math.hypot(pointer.vx, pointer.vy);
      whip.armed = false;
      whip.peakSpeed = 0;
    }
    pointer.prevX = pointer.x;
    pointer.prevY = pointer.y;

    // 1. Fireball Tool (`5`): cursor aura + whip-slowdown release!
    if (activeTool === "fireball" && pointer.inside) {
      const boosted = pointer.down && pointer.button === 0;
      const chargeScale = whip.armed ? Math.min(1.45, 1 + (whip.peakSpeed - 200) / 700) : 1.0;
      const cursorR = (boosted ? 7.2 : 5.0) * chargeScale;
      const momFx = pointer.vx * 0.010;
      const momFy = pointer.vy * 0.010 - 1.1;

      injectHeat(pointer.x, pointer.y, cursorR, boosted ? 255 : 225, momFx, momFy);
      for (let k = 0; k < (boosted ? 3 : 2); k++) {
        const a = auraClock * 5.2 + k * 2.2 + Math.random() * 0.8;
        const d = (boosted ? 6.0 : 4.0) * (0.5 + Math.random() * 0.55);
        injectHeat(pointer.x + Math.cos(a) * d, pointer.y + Math.sin(a) * d, boosted ? 3.2 : 2.3, 210, momFx, momFy);
      }

      world.applyFireImpulse(
        pointer.x,
        pointer.y,
        pointer.vx * 0.35,
        pointer.vy * 0.35 - 20,
        cursorR + 4,
        boosted ? 2.2 : 0.8,
        dt
      );

      // Moderate sparks around cursor
      cursorSparkAccum += dt * (boosted ? 24 : 11);
      while (cursorSparkAccum >= 1) {
        cursorSparkAccum -= 1;
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.random() * (boosted ? 7 : 4.5);
        world.particles.push({
          kind: "fire_spark",
          x: pointer.x + Math.cos(ang) * dist,
          y: pointer.y + Math.sin(ang) * dist,
          vx: pointer.vx * 0.35 + (Math.random() - 0.5) * 28,
          vy: pointer.vy * 0.35 - 42 - Math.random() * 36,
          life: 0.20 + Math.random() * 0.22,
          maxLife: 0.42,
          size: Math.random() < 0.3 ? 2 : 1,
        });
      }

      // WHIP-SLOWDOWN RELEASE LOGIC:
      // 1) Arm & track peak momentum while moving fast
      // 2) Fire ONLY once you slow down (decelerate below 65% of peak speed) or snap-turn!
      const armThreshold = boosted ? 175 : 230;
      if (whip.cooldown <= 0) {
        if (pointer.speed >= armThreshold) {
          if (!whip.armed || pointer.speed >= whip.peakSpeed) {
            whip.armed = true;
            whip.peakSpeed = pointer.speed;
            whip.peakVx = pointer.vx;
            whip.peakVy = pointer.vy;
          } else {
            // Check slowdown OR sharp direction snap!
            const dot = (pointer.vx * whip.peakVx + pointer.vy * whip.peakVy) /
              (Math.max(1, pointer.speed) * Math.max(1, whip.peakSpeed));
            if (pointer.speed < whip.peakSpeed * 0.68 || dot < 0.35) {
              releaseWhipFire(boosted);
            }
          }
        } else if (whip.armed) {
          // Speed dropped below threshold -> snap release the charged fire throw!
          releaseWhipFire(boosted);
        }
      }
    } else {
      whip.armed = false;
      whip.peakSpeed = 0;
    }

    // 2. Step launched firebolts (strict dt!)
    const fy = world ? world.floorY : 300;
    const w = world ? world.width : 400;
    const boltDrag = Math.pow(0.955, dt * 60);
    for (let i = fireBolts.length - 1; i >= 0; i--) {
      const fb = fireBolts[i];
      fb.life -= dt;
      if (fb.life <= 0) {
        fireBolts.splice(i, 1);
        continue;
      }

      const prevX = fb.x;
      const prevY = fb.y;
      fb.vx *= boltDrag;
      fb.vy = fb.vy * boltDrag - 42 * dt;
      fb.x += fb.vx * dt;
      fb.y += fb.vy * dt;

      const frac = Math.min(1, fb.life / fb.maxLife);
      const trailSteps = Math.max(1, Math.min(4, Math.ceil(Math.hypot(fb.x - prevX, fb.y - prevY) / 3)));
      for (let s = 0; s < trailSteps; s++) {
        const u = s / trailSteps;
        const tx = prevX + (fb.x - prevX) * u;
        const ty = prevY + (fb.y - prevY) * u;
        injectHeat(tx, ty, fb.r * (0.55 + 0.55 * frac), 245 * frac + 65, fb.vx * 0.012, fb.vy * 0.012);
      }

      if (Math.random() < dt * 22) {
        world.particles.push({
          kind: "fire_spark",
          x: fb.x + (Math.random() - 0.5) * 4,
          y: fb.y + (Math.random() - 0.5) * 4,
          vx: fb.vx * 0.45 + (Math.random() - 0.5) * 40,
          vy: fb.vy * 0.45 - 22 + (Math.random() - 0.5) * 30,
          life: 0.16 + Math.random() * 0.20,
          maxLife: 0.36,
          size: Math.random() < 0.35 ? 2 : 1,
        });
      }

      world.applyFireImpulse(fb.x, fb.y, fb.vx, fb.vy, fb.r + 7, 8.2 + fb.power * 7.2, dt);

      let hitWall = false;
      if (fb.y + fb.r > fy) { fb.y = fy - fb.r; fb.vy = -Math.abs(fb.vy) * 0.45 - 20; fb.vx *= 0.8; hitWall = true; }
      if (fb.y < 8) { fb.y = 8; fb.vy = Math.abs(fb.vy) * 0.4; hitWall = true; }
      if (fb.x < 8) { fb.x = 8; fb.vx = Math.abs(fb.vx) * 0.45; hitWall = true; }
      if (fb.x > w - 8) { fb.x = w - 8; fb.vx = -Math.abs(fb.vx) * 0.45; hitWall = true; }
      if (hitWall) {
        fb.bounces++;
        injectHeat(fb.x, fb.y, fb.r * 1.4, 240, fb.vx * 0.015, -2.0);
        if (fb.bounces > 2) fb.life *= 0.45;
      }
    }

    // 3. Strict fixed-timestep 2D Fire Heat-Map simulation (identical at any refresh rate & Slow-Mo!)
    heatStepAccum += dt;
    const simStep = 1 / 32;
    let steps = 0;
    while (heatStepAccum >= simStep && steps < 3) {
      heatStepAccum -= simStep;
      stepFireHeatMap();
      steps++;
    }

    // Ambient fireplace crackle/roar scaled smoothly with dt!
    let burnPixels = 0;
    let firePots = 0;
    for (const b of world.bodies) {
      if (b.type === "crate") burnPixels += b.burningCount || 0;
      else if (b.type === "firepot" && b.onFire) firePots++;
    }
    const cursorHeat = (activeTool === "fireball" && pointer.inside) ? (pointer.down ? 0.65 : 0.32) : 0;
    const ambience = Math.min(1.0, firePots * 0.22 + burnPixels * 0.010 + cursorHeat + fireBolts.length * 0.08);
    Sfx.updateFireAmbience(ambience, dt);
  }

  // =========================================================================
  // WATER SIMULATION (O(N) Clavet Double-Density Relaxation + Fire/Body Coupling)
  // =========================================================================
  function spawnWaterDrop(x, y, vx, vy) {
    let idx;
    if (waterCount < MAX_WATER) {
      idx = waterCount++;
    } else {
      // Recycle oldest drop gently so pouring never stalls
      idx = Math.floor(Math.random() * MAX_WATER);
    }
    wxArr[idx] = x;
    wyArr[idx] = y;
    wpxArr[idx] = x;
    wpyArr[idx] = y;
    wvxArr[idx] = vx;
    wvyArr[idx] = vy;
  }

  function eraseWaterNear(cx, cy, radius) {
    const r2 = radius * radius;
    for (let i = waterCount - 1; i >= 0; i--) {
      const dx = wxArr[i] - cx;
      const dy = wyArr[i] - cy;
      if (dx * dx + dy * dy <= r2) {
        const last = waterCount - 1;
        if (i !== last) {
          wxArr[i] = wxArr[last];
          wyArr[i] = wyArr[last];
          wvxArr[i] = wvxArr[last];
          wvyArr[i] = wvyArr[last];
          wpxArr[i] = wpxArr[last];
          wpyArr[i] = wpyArr[last];
        }
        waterCount--;
      }
    }
  }

  function spawnSteamPuff(x, y) {
    if (steamPuffs.length > 70) return;
    steamPuffs.push({
      x: x + (Math.random() - 0.5) * 4,
      y: y - 1,
      vx: (Math.random() - 0.5) * 16,
      vy: -26 - Math.random() * 24,
      life: 0.42 + Math.random() * 0.36,
      maxLife: 0.78,
      size: Math.random() < 0.55 ? 2 : 3,
    });
  }

  function coolHeatRadius(cx, cy, rad) {
    if (!heatA || !fireCanvas) return;
    const w = fireCanvas.width;
    const h = fireCanvas.height;
    const x0 = Math.max(7, Math.floor(cx - rad));
    const x1 = Math.min(w - 8, Math.ceil(cx + rad));
    const y0 = Math.max(7, Math.floor(cy - rad));
    const y1 = Math.min(h - 2, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) {
      const ro = y * w;
      for (let x = x0; x <= x1; x++) {
        heatA[ro + x] *= 0.25;
      }
    }
  }

  function updateWaterSystem(dt) {
    if (dt <= 0 || !world || !wCellHead) return;

    // 1. Pour smooth pressurized stream while holding left-click with Water tool
    if (activeTool === "water" && pointer.inside && pointer.down && pointer.button === 0) {
      waterPourAccum += dt * 78;
      let spawned = 0;
      while (waterPourAccum >= 1 && spawned < 5) {
        waterPourAccum -= 1;
        spawned++;
        const jx = (Math.random() - 0.5) * 6.5;
        const jy = (Math.random() - 0.5) * 4.5;
        const ivx = Math.max(-240, Math.min(240, pointer.vx * 0.38)) + (Math.random() - 0.5) * 26;
        const ivy = Math.max(-180, Math.min(240, pointer.vy * 0.35 + 48)) + (Math.random() - 0.5) * 18;
        spawnWaterDrop(
          Math.max(10, Math.min(world.width - 10, pointer.x + jx)),
          Math.max(10, Math.min(world.floorY - 4, pointer.y + jy)),
          ivx,
          ivy
        );
      }
    }

    // Step rising steam puffs even if all water has evaporated
    for (let i = steamPuffs.length - 1; i >= 0; i--) {
      const sp = steamPuffs[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        steamPuffs.splice(i, 1);
        continue;
      }
      sp.vx += Math.sin(auraClock * 6 + sp.y * 0.15) * 14 * dt;
      sp.vx *= 0.96;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }

    const n = waterCount;
    if (n === 0) return;

    const w = world.width;
    const fy = world.floorY;
    const leftWall = 8;
    const rightWall = w - 8;
    const topWall = 8;
    const botWall = fy - 2;
    const grav = world.gravity;
    const substeps = 2;
    const sdt = Math.min(0.014, dt / substeps);
    const invSdt = 1 / Math.max(0.001, sdt);
    const invCell = 1 / W_CELL;

    for (let step = 0; step < substeps; step++) {
      // A. Gravity + viscosity drag + predict positions + build O(N) spatial hash
      wCellHead.fill(-1);
      for (let i = 0; i < n; i++) {
        wvyArr[i] += grav * sdt;
        wvxArr[i] *= 0.996;
        wvyArr[i] *= 0.996;
        wpxArr[i] = wxArr[i];
        wpyArr[i] = wyArr[i];
        wxArr[i] += wvxArr[i] * sdt;
        wyArr[i] += wvyArr[i] * sdt;

        const cx = Math.max(0, Math.min(wGridW - 1, (wxArr[i] * invCell) | 0));
        const cy = Math.max(0, Math.min(wGridH - 1, (wyArr[i] * invCell) | 0));
        const ci = cy * wGridW + cx;
        wNext[i] = wCellHead[ci];
        wCellHead[ci] = i;
      }

      // B. Double-Density Relaxation (incompressible pooling + silky surface tension!)
      const rho0 = 2.4;
      const stiff = 26 * sdt * sdt * 60;
      const nearStiff = 82 * sdt * sdt * 60;
      const neighIdx = wNeighIdx;
      const neighQ = wNeighQ;
      const neighDx = wNeighDx;
      const neighDy = wNeighDy;

      for (let i = 0; i < n; i++) {
        const xi = wxArr[i];
        const yi = wyArr[i];
        const cx = Math.max(0, Math.min(wGridW - 1, (xi * invCell) | 0));
        const cy = Math.max(0, Math.min(wGridH - 1, (yi * invCell) | 0));

        let rho = 0;
        let rhoNear = 0;
        let nCnt = 0;

        const minY = cy > 0 ? cy - 1 : 0;
        const maxY = cy + 1 < wGridH ? cy + 1 : wGridH - 1;
        const minX = cx > 0 ? cx - 1 : 0;
        const maxX = cx + 1 < wGridW ? cx + 1 : wGridW - 1;

        for (let gy = minY; gy <= maxY; gy++) {
          const rOff = gy * wGridW;
          for (let gx = minX; gx <= maxX; gx++) {
            let j = wCellHead[rOff + gx];
            while (j !== -1) {
              if (j !== i) {
                const dx = wxArr[j] - xi;
                const dy = wyArr[j] - yi;
                const d2 = dx * dx + dy * dy;
                if (d2 < W_H2 && d2 > 1e-5) {
                  const d = Math.sqrt(d2);
                  const q = 1 - d * W_INV_H;
                  rho += q * q;
                  rhoNear += q * q * q;
                  neighIdx[nCnt] = j;
                  neighQ[nCnt] = q;
                  neighDx[nCnt] = dx / d;
                  neighDy[nCnt] = dy / d;
                  nCnt++;
                  if (nCnt >= 96) break;
                }
              }
              j = wNext[j];
            }
            if (nCnt >= 96) break;
          }
          if (nCnt >= 96) break;
        }

        const P = stiff * (rho - rho0);
        const Pnear = nearStiff * rhoNear;
        let dispX = 0;
        let dispY = 0;

        for (let k = 0; k < nCnt; k++) {
          const j = neighIdx[k];
          const q = neighQ[k];
          const nx = neighDx[k];
          const ny = neighDy[k];
          // Clamp displacement slightly for rock-solid zero-jitter stability
          let D = (P * q + Pnear * q * q);
          if (D > 2.2) D = 2.2;
          else if (D < -0.55) D = -0.55;
          const ox = nx * D * 0.5;
          const oy = ny * D * 0.5;
          wxArr[j] += ox;
          wyArr[j] += oy;
          dispX -= ox;
          dispY -= oy;

          // Gentle viscosity velocity coupling (smooth laminar flow!)
          const rvx = wvxArr[j] - wvxArr[i];
          const rvy = wvyArr[j] - wvyArr[i];
          const vImp = 0.032 * q;
          wvxArr[i] += rvx * vImp;
          wvyArr[i] += rvy * vImp;
        }
        wxArr[i] += dispX;
        wyArr[i] += dispY;
      }

      // C. Collisions with Walls, Ramps, & Dynamic Bodies (+ Buoyancy & Splashes!)
      const bodies = world.bodies;
      const bLen = bodies.length;
      for (let i = 0; i < n; i++) {
        let px = wxArr[i];
        let py = wyArr[i];

        for (let bi = 0; bi < bLen; bi++) {
          const b = bodies[bi];
          if (b.dead) continue;
          const dx = px - b.x;
          const dy = py - b.y;
          const maxB = b.shape === "circle" ? b.r + 3 : (b.w + b.h) * 0.52 + 3;
          if (dx * dx + dy * dy > maxB * maxB) continue;

          if (b.shape === "circle") {
            const d2 = dx * dx + dy * dy;
            const rr = b.r + 2.2;
            if (d2 < rr * rr) {
              const d = Math.sqrt(d2) || 0.01;
              const nx = dx / d;
              const ny = dy / d;
              const pen = rr - d;
              px += nx * pen * 0.9;
              py += ny * pen * 0.9;
              if (b.invMass > 0) {
                // Bouncy balls FLOAT cheerfully in water!
                b.vy -= 145 * sdt * b.invMass;
                b.vx += (wvxArr[i] - b.vx) * 0.012;
                b.vy += (wvyArr[i] - b.vy) * 0.012;
                wvxArr[i] += b.vx * 0.12;
                wvyArr[i] += b.vy * 0.12;
              }
            }
          } else {
            const c = Math.cos(-b.angle);
            const s = Math.sin(-b.angle);
            const lx = dx * c - dy * s;
            const ly = dx * s + dy * c;
            const hw = b.w * 0.5 + 1.8;
            const hh = b.h * 0.5 + 1.8;
            if (Math.abs(lx) < hw && Math.abs(ly) < hh) {
              const penX = hw - Math.abs(lx);
              const penY = hh - Math.abs(ly);
              let lnx = 0, lny = 0, pen = 0;
              if (penX < penY) {
                lnx = lx >= 0 ? 1 : -1;
                pen = penX;
              } else {
                lny = ly >= 0 ? 1 : -1;
                pen = penY;
              }
              const cw = Math.cos(b.angle);
              const sw = Math.sin(b.angle);
              const wnx = lnx * cw - lny * sw;
              const wny = lnx * sw + lny * cw;
              px += wnx * pen * 0.92;
              py += wny * pen * 0.92;

              if (b.invMass > 0) {
                // Realistic material buoyancy: Crates float strongly, Pots half-float, Iron sinks!
                const buoy = b.type === "crate" ? 265 : (b.type === "pot" || b.type === "firepot") ? 135 : b.type === "iron" ? 55 : 140;
                b.vy -= buoy * sdt * b.invMass;
                b.vx += (wvxArr[i] - b.vx) * (0.010 * b.invMass);
                b.vy += (wvyArr[i] - b.vy) * (0.010 * b.invMass);
                b.omega *= 0.996;
                // Moving/falling objects splash water outward!
                wvxArr[i] += b.vx * 0.16;
                wvyArr[i] += b.vy * 0.16;
              }

              // Water extinguishes burning wooden crate pixels + spawns steam!
              if (b.type === "crate" && b.burningCount > 0 && b.woodState) {
                const ux = Math.max(0, Math.min(27, Math.round(lx + 14)));
                const uy = Math.max(0, Math.min(27, Math.round(ly + 14)));
                let doused = false;
                for (let oy = -2; oy <= 2; oy++) {
                  const ty = uy + oy;
                  if (ty < 0 || ty >= 28) continue;
                  for (let ox = -2; ox <= 2; ox++) {
                    const tx = ux + ox;
                    if (tx < 0 || tx >= 28) continue;
                    const idx = ty * 28 + tx;
                    if (b.woodState[idx] === 1) {
                      b.woodState[idx] = 2;
                      b.burningCount = Math.max(0, b.burningCount - 1);
                      b.charredCount++;
                      doused = true;
                    }
                  }
                }
                if (doused) {
                  if (b.burningCount === 0) b.onFire = false;
                  spawnSteamPuff(px, py);
                  Sfx.play("fire_whoosh", 0.16, 1.75);
                }
              } else if (b.type === "firepot" && b.onFire && ly < -4) {
                // Pouring water into a Fire Pot sizzles steam & cools it out!
                if (Math.random() < 0.08) {
                  spawnSteamPuff(b.x, b.y - 10);
                  Sfx.play("fire_whoosh", 0.14, 1.80);
                }
                if (Math.random() < 0.012) {
                  b.onFire = false;
                  for (let k = 0; k < 5; k++) spawnSteamPuff(b.x, b.y - 10);
                }
              }
            }
          }
        }

        // Room boundary clamp (watertight walls & floor)
        if (px < leftWall) px = leftWall;
        else if (px > rightWall) px = rightWall;
        if (py < topWall) py = topWall;
        else if (py > botWall) py = botWall;

        wxArr[i] = px;
        wyArr[i] = py;

        // Derive smooth velocity from relaxed displacement (PBF integration)
        let nvx = (px - wpxArr[i]) * invSdt;
        let nvy = (py - wpyArr[i]) * invSdt;
        // Clamp extreme speeds to stay ultra-calm & stable
        if (nvx > 360) nvx = 360; else if (nvx < -360) nvx = -360;
        if (nvy > 380) nvy = 380; else if (nvy < -380) nvy = -380;
        wvxArr[i] = nvx;
        wvyArr[i] = nvy;
      }
    }

    // D. Water cools 2D simulated fire heat-map & emits rising pixel steam!
    if (heatA && fireCanvas && totalHeatEnergy > 15) {
      const fw = fireCanvas.width;
      const fh = fireCanvas.height;
      for (let i = 0; i < n; i += 2) {
        const ix = wxArr[i] | 0;
        const iy = wyArr[i] | 0;
        if (ix >= 7 && ix < fw - 7 && iy >= 7 && iy < fh - 2) {
          if (heatA[iy * fw + ix] > 55) {
            coolHeatRadius(ix, iy, 6);
            if (Math.random() < 0.18) {
              spawnSteamPuff(ix, iy);
              Sfx.play("fire_whoosh", 0.15, 1.75);
            }
          }
        }
      }
    }
  }

  // Smooth 5x5 quadratic kernel weights for cohesive half-res fluid scalar field
  const W_KERN = [
    12, 26, 34, 26, 12,
    26, 56, 74, 56, 26,
    34, 74, 98, 74, 34,
    26, 56, 74, 56, 26,
    12, 26, 34, 26, 12,
  ];

  function renderCohesiveWater() {
    if (!waterCanvas || !waterField) return;
    const w = waterCanvas.width;
    const h = waterCanvas.height;

    if (waterCount === 0) {
      if (waterDirty) {
        waterImgData.data.fill(0);
        waterCtx.putImageData(waterImgData, 0, 0);
        waterDirty = false;
      }
      renderSteamPuffs();
      return;
    }

    // 1. Clear only previous dirty region (ultra fast!)
    const data = waterImgData.data;
    if (waterDirty) {
      for (let y = wLastY0; y <= wLastY1; y++) {
        const rowOff = (y * w + wLastX0) << 2;
        const rowEnd = (y * w + wLastX1 + 1) << 2;
        data.fill(0, rowOff, rowEnd);
      }
    }

    let minFx = wfW - 1, maxFx = 0, minFy = wfH - 1, maxFy = 0;

    // Track dirty coarse bounds & zero only used strip
    for (let i = 0; i < waterCount; i++) {
      const fx = (wxArr[i] * 0.5) | 0;
      const fy = (wyArr[i] * 0.5) | 0;
      if (fx - 3 < minFx) minFx = fx - 3;
      if (fx + 3 > maxFx) maxFx = fx + 3;
      if (fy - 3 < minFy) minFy = fy - 3;
      if (fy + 3 > maxFy) maxFy = fy + 3;
    }
    minFx = Math.max(0, minFx);
    maxFx = Math.min(wfW - 1, maxFx);
    minFy = Math.max(0, minFy);
    maxFy = Math.min(wfH - 1, maxFy);

    for (let fy = minFy; fy <= maxFy; fy++) {
      const off = fy * wfW;
      waterField.fill(0, off + minFx, off + maxFx + 1);
      waterSmooth.fill(0, off + minFx, off + maxFx + 1);
      waterVelField.fill(0, off + minFx, off + maxFx + 1);
    }

    // 2. Splat cohesive 5x5 density kernel into half-res grid (fuses particles seamlessly!)
    for (let i = 0; i < waterCount; i++) {
      const cx = (wxArr[i] * 0.5) | 0;
      const cy = (wyArr[i] * 0.5) | 0;
      const spd = Math.abs(wvxArr[i]) + Math.abs(wvyArr[i]) * 0.5;
      let ki = 0;
      for (let oy = -2; oy <= 2; oy++) {
        const gy = cy + oy;
        if (gy < 0 || gy >= wfH) { ki += 5; continue; }
        const rowOff = gy * wfW;
        for (let ox = -2; ox <= 2; ox++) {
          const gx = cx + ox;
          const wt = W_KERN[ki++];
          if (gx < 0 || gx >= wfW) continue;
          const idx = rowOff + gx;
          const nv = waterField[idx] + wt;
          waterField[idx] = nv > 400 ? 400 : nv;
          if (oy === 0 && ox === 0 && spd > waterVelField[idx]) waterVelField[idx] = spd;
        }
      }
    }

    // 3. One ultra-fast horizontal smoothing pass -> levels out flat calm water surfaces!
    for (let fy = minFy; fy <= maxFy; fy++) {
      const rowOff = fy * wfW;
      for (let fx = minFx; fx <= maxFx; fx++) {
        const idx = rowOff + fx;
        const vL = fx > 0 ? waterField[idx - 1] : 0;
        const vC = waterField[idx];
        const vR = fx + 1 < wfW ? waterField[idx + 1] : 0;
        waterSmooth[idx] = (vL + vC * 2 + vR) >> 2;
      }
    }

    // 4. Extract cohesive liquid silhouette with 1px meniscus crest, depth shading, foam & fire reflections!
    const THRESH = 92;
    const waveTick = Math.floor(auraClock * 8);
    const maxPxY = world.floorY - 1;
    const minPxX = 6;
    const maxPxX = w - 7;

    for (let fy = minFy; fy <= maxFy; fy++) {
      const rowOff = fy * wfW;
      const py0 = fy << 1;
      const py1 = py0 + 1;
      if (py0 > maxPxY) continue;

      for (let fx = minFx; fx <= maxFx; fx++) {
        const idx = rowOff + fx;
        const v = waterSmooth[idx];
        if (v < THRESH) continue;

        const px0 = fx << 1;
        const px1 = px0 + 1;
        if (px1 < minPxX || px0 > maxPxX) continue;

        const vUp = fy > 0 ? waterSmooth[idx - wfW] : 0;
        const vDn = fy + 1 < wfH ? waterSmooth[idx + wfW] : 400;
        const vLt = fx > 0 ? waterSmooth[idx - 1] : 400;
        const vRt = fx + 1 < wfW ? waterSmooth[idx + 1] : 400;

        const isTop = vUp < THRESH;
        const isEdge = vDn < THRESH || vLt < THRESH || vRt < THRESH;
        const fastSplash = waterVelField[idx] > 78;

        // Measure depth below surface (0..3)
        let depth = 0;
        if (!isTop) {
          depth = 1;
          if (fy >= 2 && waterSmooth[idx - wfW * 2] >= THRESH) depth = 2;
          if (fy >= 4 && waterSmooth[idx - wfW * 4] >= THRESH) depth = 3;
        }

        // Sample real scene light & fire glow at this water pixel!
        const lIdx = Math.min(h - 1, py0) * w + Math.min(w - 1, px0);
        const lit = lightBuf ? lightBuf[lIdx] / 255 : 0.85;
        const warm = warmBuf ? warmBuf[lIdx] / 255 : 0;
        const shade = Math.min(1.15, 0.42 + lit * 0.72);

        let r, g, b, a;
        if (isTop) {
          // Sparkling surface meniscus + firelight glint + splash foam!
          const shimmer = ((fx * 3 + waveTick) & 7) === 0;
          if (fastSplash || (shimmer && lit > 0.35)) {
            r = 228; g = 250; b = 255; a = 228;
          } else if (warm > 0.25) {
            r = Math.min(255, Math.round(135 + warm * 120));
            g = Math.min(255, Math.round(210 + warm * 25));
            b = Math.round(235 - warm * 95);
            a = 216;
          } else {
            r = Math.round(132 * shade);
            g = Math.round(226 * shade);
            b = Math.round(252 * shade);
            a = 212;
          }
        } else if (isEdge && depth >= 1) {
          // Crisp unified outer pixel-art border (NOT around internal particles!)
          r = Math.round(20 * shade);
          g = Math.round(62 * shade);
          b = Math.round(112 * shade);
          a = 218;
        } else {
          // Translucent depth-layered interior water with subtle caustics shimmer
          const caustic = depth === 1 && (((fx + fy + waveTick) & 7) === 0);
          if (caustic) {
            r = Math.round(86 * shade);
            g = Math.round(204 * shade);
            b = Math.round(244 * shade);
            a = 194;
          } else if (depth === 1) {
            r = Math.round(54 * shade);
            g = Math.round(176 * shade);
            b = Math.round(232 * shade);
            a = 186;
          } else if (depth === 2) {
            r = Math.round(34 * shade);
            g = Math.round(132 * shade);
            b = Math.round(204 * shade);
            a = 198;
          } else {
            r = Math.round(24 * shade);
            g = Math.round(92 * shade);
            b = Math.round(162 * shade);
            a = 210;
          }
          if (warm > 0.20) {
            r = Math.min(255, r + Math.round(warm * 65));
            g = Math.min(255, g + Math.round(warm * 26));
          }
        }

        // 1px vertical meniscus interpolation on top-surface cells -> super smooth flat water lines!
        const skipTopRow = isTop && v < THRESH + 42;
        const bodyR = Math.round(54 * shade);
        const bodyG = Math.round(176 * shade);
        const bodyB = Math.round(232 * shade);

        for (let dy = 0; dy < 2; dy++) {
          const py = py0 + dy;
          if (py > maxPxY) continue;
          if (dy === 0 && skipTopRow) continue;
          const useCrest = isTop && (dy === 0 || skipTopRow);
          const pr = useCrest ? r : (isTop ? bodyR : r);
          const pg = useCrest ? g : (isTop ? bodyG : g);
          const pb = useCrest ? b : (isTop ? bodyB : b);
          const pa = useCrest ? a : (isTop ? 190 : a);
          const pRow = py * w;
          for (let dx = 0; dx < 2; dx++) {
            const px = px0 + dx;
            if (px < minPxX || px > maxPxX) continue;
            const o = (pRow + px) << 2;
            data[o] = pr;
            data[o + 1] = pg;
            data[o + 2] = pb;
            data[o + 3] = pa;
          }
        }
      }
    }

    wLastX0 = Math.max(0, minFx << 1);
    wLastY0 = Math.max(0, minFy << 1);
    wLastX1 = Math.min(w - 1, (maxFx << 1) + 1);
    wLastY1 = Math.min(h - 1, (maxFy << 1) + 1);
    waterDirty = true;

    waterCtx.putImageData(waterImgData, 0, 0, wLastX0, wLastY0, wLastX1 - wLastX0 + 1, wLastY1 - wLastY0 + 1);
    ctx.drawImage(waterCanvas, 0, 0);
    renderSteamPuffs();
  }

  function renderSteamPuffs() {
    if (steamPuffs.length === 0) return;
    ctx.save();
    for (const sp of steamPuffs) {
      const alpha = Math.min(0.65, (sp.life / sp.maxLife) * 0.72);
      ctx.fillStyle = `rgba(225, 236, 248, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.size, sp.size);
    }
    ctx.restore();
  }

  function stepFireHeatMap() {
    if (!heatA || !heatB) return;
    const w = fireCanvas.width;
    const h = fireCanvas.height;
    const maxY = Math.min(h - 2, world ? world.floorY : h - 2);
    const tickSeed = Math.floor(auraClock * 60);

    heatB.fill(0);
    let energySum = 0;

    for (let y = 7; y < maxY; y++) {
      const rowOff = y * w;
      for (let x = 7; x < w - 7; x++) {
        const idx = rowOff + x;
        const fx = flowX[idx];
        const fy = flowY[idx];

        const turb = ((x * 13 + y * 29 + tickSeed) & 3) - 1.5;
        const sx = Math.max(6, Math.min(w - 7, Math.round(x - fx + turb * 0.55)));
        const sy = Math.max(6, Math.min(maxY, Math.round(y + 1.15 - fy)));
        const sIdx = sy * w + sx;

        const hCenter = heatA[sIdx];
        const hLeft = heatA[sIdx - 1];
        const hRight = heatA[sIdx + 1];
        const hBelow = sy + 1 < h ? heatA[sIdx + w] : 0;

        const avg = (hCenter * 2.2 + hLeft + hRight + hBelow * 0.8) * 0.2;
        if (avg > 4) {
          const cool = 11 + ((x * 7 + y * 17 + (tickSeed << 1)) & 15) * 1.45;
          const nh = avg - cool;
          if (nh > 0) {
            heatB[idx] = nh;
            energySum += nh;
          }
        }

        flowX[idx] = fx * 0.84;
        flowY[idx] = fy * 0.84;
      }
    }

    const tmp = heatA;
    heatA = heatB;
    heatB = tmp;
    totalHeatEnergy = energySum;

    heatLightsCache = [];
    const tile = 24;
    for (let ty = 8; ty < maxY; ty += tile) {
      for (let tx = 8; tx < w - 8; tx += tile) {
        let sum = 0, wx = 0, wy = 0, hotCnt = 0;
        const yEnd = Math.min(maxY, ty + tile);
        const xEnd = Math.min(w - 8, tx + tile);
        for (let y = ty; y < yEnd; y += 3) {
          const ro = y * w;
          for (let x = tx; x < xEnd; x += 3) {
            const v = heatA[ro + x];
            if (v > 75) {
              sum += v;
              wx += x * v;
              wy += y * v;
              hotCnt++;
            }
          }
        }
        if (hotCnt >= 2) {
          const norm = Math.min(1.0, sum / 2600);
          heatLightsCache.push({
            kind: "fire",
            x: wx / sum,
            y: wy / sum,
            z: 36,
            radius: 42 + norm * 62,
            strength: 0.45 + norm * 0.85,
          });
        }
      }
    }
  }

  function renderSimulatedFireHeatMap() {
    if (!fireCanvas || !heatA || totalHeatEnergy < 10) return;
    const w = fireCanvas.width;
    const h = fireCanvas.height;
    const data = fireImgData.data;

    for (let i = 0; i < w * h; i++) {
      const hv = heatA[i] | 0;
      const pOff = i << 2;
      if (hv < 18) {
        data[pOff + 3] = 0;
      } else {
        const lOff = (hv > 255 ? 255 : hv) << 2;
        data[pOff] = HEAT_LUT[lOff];
        data[pOff + 1] = HEAT_LUT[lOff + 1];
        data[pOff + 2] = HEAT_LUT[lOff + 2];
        data[pOff + 3] = HEAT_LUT[lOff + 3];
      }
    }
    fireCtx.putImageData(fireImgData, 0, 0);
    ctx.drawImage(fireCanvas, 0, 0);

    for (const fb of fireBolts) {
      const ix = Math.round(fb.x);
      const iy = Math.round(fb.y);
      const ang = Math.atan2(fb.vy, fb.vx);
      const len = Math.min(7, Math.max(3, Math.round(Math.hypot(fb.vx, fb.vy) / 70)));
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(ang);
      ctx.fillStyle = "#f4661c";
      ctx.fillRect(-len, -2, len + 2, 5);
      ctx.fillStyle = "#ffc62e";
      ctx.fillRect(-len + 2, -1, len, 3);
      ctx.fillStyle = "#fff8ce";
      ctx.fillRect(-1, -1, 3, 2);
      ctx.restore();
    }
  }

  // =========================================================================
  // REAL MULTI-SOURCE LIGHTING (Overhead Lamp + All Fire Sources + Flaming Shards)
  // =========================================================================
  function getLampPos() {
    return {
      x: Math.round(world.width * 0.5),
      y: 20,
    };
  }

  function collectLightSources() {
    const lights = [];

    if (lampOn) {
      const lp = getLampPos();
      const radius = Math.max(world.width, world.height) * 0.80;
      lights.push({
        kind: "lamp",
        x: lp.x,
        y: lp.y,
        z: 95,
        radius,
        strength: 1.05,
      });
    }

    for (const b of world.bodies) {
      if (b.dead) continue;
      if (b.type === "firepot" && b.onFire) {
        const flicker = 1 + Math.sin(b.firePhase * 1.45 + b.id) * 0.08;
        lights.push({
          kind: "fire",
          x: b.x,
          y: b.y - 12,
          z: 42,
          radius: 96 * flicker,
          strength: 1.18 * flicker,
        });
      } else if (b.type === "crate" && b.burningCount > 0) {
        const scale = Math.min(1.0, Math.sqrt(b.burningCount / 42));
        const flicker = 1 + Math.sin(auraClock * 18 + b.id) * 0.09;
        lights.push({
          kind: "fire",
          x: b.burnCentroidX || b.x,
          y: b.burnCentroidY || b.y,
          z: 36,
          radius: (26 + scale * 86) * flicker,
          strength: (0.42 + scale * 0.92) * flicker,
        });
      }
    }

    // Flaming ceramic shards from shattered Fire Pots also emit warm firelight!
    for (const p of world.particles) {
      if (p.kind === "shard" && p.onFire && p.life > 0.2) {
        const fade = Math.min(1, p.life / 1.2);
        lights.push({
          kind: "fire",
          x: p.x,
          y: p.y - 2,
          z: 28,
          radius: 30 + 26 * fade,
          strength: 0.72 * fade,
        });
      }
    }

    if (activeTool === "fireball" && pointer.inside) {
      const boosted = pointer.down && pointer.button === 0;
      const flicker = 1 + Math.sin(auraClock * 17) * 0.07;
      lights.push({
        kind: "fire",
        x: pointer.x,
        y: pointer.y,
        z: 36,
        radius: (boosted ? 128 : 92) * flicker,
        strength: (boosted ? 1.50 : 1.12) * flicker,
      });
    }

    for (let i = 0; i < heatLightsCache.length; i++) {
      lights.push(heatLightsCache[i]);
    }

    return lights;
  }

  function computeLightAt(x, y, lights) {
    if (!lights || lights.length === 0) {
      return { lx: 0, ly: -0.5, lz: 0.86, intensity: 0.12 };
    }

    let sumX = 0, sumY = 0, sumZ = 0, totalW = 0;

    for (const l of lights) {
      const dx = l.x - x;
      const dy = l.y - y;
      const dz = l.z;
      const dist2D = Math.hypot(dx, dy);
      if (dist2D >= l.radius) continue;

      const atten = Math.pow(1 - dist2D / l.radius, 1.45);
      const coneBoost = l.kind === "lamp" ? (dy >= -10 ? 1.0 : 0.35) : 1.0;
      const w = l.strength * atten * coneBoost;
      const dist3D = Math.hypot(dx, dy, dz) || 1;
      sumX += (dx / dist3D) * w;
      sumY += (dy / dist3D) * w;
      sumZ += (dz / dist3D) * w;
      totalW += w;
    }

    if (totalW < 0.01) {
      return { lx: 0, ly: -0.5, lz: 0.86, intensity: 0.12 };
    }

    const len = Math.hypot(sumX, sumY, sumZ) || 1;
    return {
      lx: sumX / len,
      ly: sumY / len,
      lz: sumZ / len,
      intensity: Math.min(1.35, 0.14 + totalW * 1.15),
    };
  }

  // =========================================================================
  // PURE PIXEL-ART 4x4 BAYER-DITHERED LIGHTING & FIRE GLOW PASS
  // =========================================================================
  function renderDitheredLightingPass(lights) {
    if (!lightCanvas || !lightBuf || !warmBuf) return;
    const w = lightCanvas.width;
    const h = lightCanvas.height;

    lightBuf.fill(0);
    warmBuf.fill(0);
    lampGlowBuf.fill(0);

    for (const l of lights) {
      if (l.kind === "lamp") {
        const lx = l.x;
        const ly = l.y;
        const r = l.radius;
        const invR = 1 / r;
        const floorY = world.floorY + 14;
        const maxHalfW = Math.min(w * 0.48, (floorY - ly) * 0.88);

        for (let y = 0; y < h; y++) {
          const dy = y - (ly + 10);
          const rowOff = y * w;
          const coneHalf = y >= ly - 4
            ? 14 + (maxHalfW - 14) * Math.max(0, (y - (ly - 4)) / Math.max(1, floorY - ly))
            : 0;

          for (let x = 0; x < w; x++) {
            const dx = x - lx;
            const d = Math.hypot(dx, dy * 0.82);
            if (d >= r) continue;
            const u = 1 - d * invR;
            let lit = Math.min(255, Math.floor(u * u * 275));
            if (coneHalf > 0 && Math.abs(dx) < coneHalf) {
              const coneEdge = 1 - Math.abs(dx) / coneHalf;
              const vFall = Math.max(0, 1 - (y - ly) / (h * 1.15));
              const coneAmt = Math.floor(coneEdge * vFall * 145);
              lit = Math.min(255, lit + coneAmt);
              const gVal = Math.min(255, Math.floor(coneEdge * vFall * 185));
              if (gVal > lampGlowBuf[rowOff + x]) lampGlowBuf[rowOff + x] = gVal;
            }
            const idx = rowOff + x;
            const cur = lightBuf[idx] + lit;
            lightBuf[idx] = cur > 255 ? 255 : cur;
          }
        }
      } else {
        const cx = l.x;
        const cy = l.y;
        const r = l.radius;
        const r2 = r * r;
        const invR = 1 / r;
        const str = l.strength;
        const x0 = Math.max(0, Math.floor(cx - r));
        const x1 = Math.min(w - 1, Math.ceil(cx + r));
        const y0 = Math.max(0, Math.floor(cy - r));
        const y1 = Math.min(h - 1, Math.ceil(cy + r));

        for (let y = y0; y <= y1; y++) {
          const dy = y - cy;
          const dy2 = dy * dy;
          const rowOff = y * w;
          for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            const d2 = dx * dx + dy2;
            if (d2 >= r2) continue;
            const u = 1 - Math.sqrt(d2) * invR;
            const fall = u * u * str;
            const idx = rowOff + x;

            const litAdd = Math.floor(fall * 255);
            const nextLit = lightBuf[idx] + litAdd;
            lightBuf[idx] = nextLit > 255 ? 255 : nextLit;

            const warmAdd = Math.floor(fall * 230);
            const nextWarm = warmBuf[idx] + warmAdd;
            warmBuf[idx] = nextWarm > 255 ? 255 : nextWarm;
          }
        }
      }
    }

    const data = lightImgData.data;
    const maxDarkAlpha = lampOn ? 148 : 222;

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      const bRow = (y & 3) << 2;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        const pOff = idx << 2;
        const bayer = BAYER_4X4[bRow + (x & 3)] / 16.0;

        const lit = lightBuf[idx] / 255.0;
        const warm = warmBuf[idx] / 255.0;
        const cone = lampGlowBuf[idx] / 255.0;

        if (warm > 0.06) {
          const wScaled = warm * 3.5;
          const wStep = Math.floor(wScaled) + (wScaled - Math.floor(wScaled) > bayer ? 1 : 0);
          if (wStep >= 3) {
            data[pOff] = 255; data[pOff + 1] = 178; data[pOff + 2] = 62; data[pOff + 3] = 74;
            continue;
          } else if (wStep === 2) {
            data[pOff] = 248; data[pOff + 1] = 114; data[pOff + 2] = 32; data[pOff + 3] = 52;
            continue;
          } else if (wStep === 1) {
            data[pOff] = 212; data[pOff + 1] = 62; data[pOff + 2] = 26; data[pOff + 3] = 32;
            continue;
          }
        }

        const darkFrac = Math.max(0, 1 - lit);
        const dScaled = darkFrac * 4.0;
        const dStep = Math.floor(dScaled) + (dScaled - Math.floor(dScaled) > bayer ? 1 : 0);
        if (dStep > 0) {
          data[pOff] = 9; data[pOff + 1] = 6; data[pOff + 2] = 18;
          data[pOff + 3] = Math.round((Math.min(4, dStep) / 4.0) * maxDarkAlpha);
        } else if (cone > 0.14) {
          const cScaled = cone * 2.2;
          const cStep = Math.floor(cScaled) + (cScaled - Math.floor(cScaled) > bayer ? 1 : 0);
          if (cStep > 0) {
            data[pOff] = 255; data[pOff + 1] = 232; data[pOff + 2] = 178;
            data[pOff + 3] = cStep >= 2 ? 28 : 14;
          } else {
            data[pOff + 3] = 0;
          }
        } else {
          data[pOff + 3] = 0;
        }
      }
    }

    lightCtx.putImageData(lightImgData, 0, 0);
    ctx.drawImage(lightCanvas, 0, 0);
  }

  // =========================================================================
  // SPAWN HELPERS & PRESETS
  // =========================================================================
  function pickBallColor() {
    if (ballColor === "random") {
      return BALL_COLORS[Math.floor(Math.random() * BALL_COLORS.length)];
    }
    return ballColor;
  }

  function spawnObject(type, x, y, extra = {}) {
    if (type === "ball") {
      return world.addBody({
        type: "ball", shape: "circle", x, y, r: 11, mass: 1.15,
        restitution: 0.90, friction: 0.25, color: extra.color || pickBallColor(), ...extra,
      });
    }
    if (type === "pot") {
      return world.addBody({
        type: "pot", shape: "box", x, y, w: 25, h: 27, mass: 1.5,
        restitution: 0.10, friction: 0.72, hp: 100, ...extra,
      });
    }
    if (type === "firepot") {
      return world.addBody({
        type: "firepot", shape: "box", x, y, w: 25, h: 27, mass: 1.6,
        restitution: 0.10, friction: 0.72, hp: 100, onFire: true, ...extra,
      });
    }
    if (type === "crate") {
      return world.addBody({
        type: "crate", shape: "box", x, y, w: 28, h: 28, mass: 1.8,
        restitution: 0.12, friction: 0.75, hp: 850, flammable: true, ...extra,
      });
    }
    if (type === "iron") {
      return world.addBody({
        type: "iron", shape: "box", x, y, w: 28, h: 28, mass: 5.5,
        restitution: 0.06, friction: 0.78, ...extra,
      });
    }
    if (type === "spring") {
      return world.addBody({
        type: "spring", shape: "box", x, y, w: 32, h: 16, mass: 3.0,
        restitution: 0.35, friction: 0.88, ...extra,
      });
    }
    return null;
  }

  function spawnRamp(x1, y1, x2, y2, thickness = 10) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 16) return null;
    return world.addBody({
      type: "ramp", shape: "box",
      x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5,
      w: len, h: thickness, angle: Math.atan2(dy, dx),
      isStatic: true, restitution: 0.30, friction: 0.65,
    });
  }

  function loadPreset(name) {
    dragState = null;
    rampDraft = null;
    placePreview = null;
    fireBolts.length = 0;
    whip.armed = false;
    whip.peakSpeed = 0;
    if (heatA) heatA.fill(0);
    if (heatB) heatB.fill(0);
    if (flowX) flowX.fill(0);
    if (flowY) flowY.fill(0);
    heatLightsCache = [];
    world.bodies = [];
    world.particles = [];
    const w = world.width;
    const fy = world.floorY;

    if (name === "pyramid") {
      const baseX = Math.floor(w * 0.64);
      const potW = 27, potH = 27, rows = 4;
      for (let r = 0; r < rows; r++) {
        const count = rows - r;
        const startX = baseX - ((count - 1) * potW) / 2;
        const py = fy - potH * 0.5 - r * potH;
        for (let c = 0; c < count; c++) {
          spawnObject(r === rows - 1 ? "firepot" : "pot", startX + c * potW, py);
        }
      }
      spawnObject("ball", Math.floor(w * 0.22), fy - 42, { color: "red", vy: -60 });
      spawnObject("ball", Math.floor(w * 0.32), fy - 14, { color: "cyan" });
      spawnObject("spring", Math.floor(w * 0.12), fy - 8);
    } else if (name === "fire") {
      const cx = Math.floor(w * 0.62);
      for (let col = -1; col <= 1; col++) {
        spawnObject("crate", cx + col * 28, fy - 14);
        spawnObject("crate", cx + col * 28, fy - 42);
      }
      spawnObject("pot", cx - 14, fy - 69.5);
      spawnObject("pot", cx + 14, fy - 69.5);
      spawnObject("iron", Math.floor(w * 0.42), fy - 14);
      spawnObject("firepot", Math.floor(w * 0.28), fy - 13.5);
      spawnObject("ball", Math.floor(w * 0.16), fy - 24, { color: "lime" });
      spawnObject("ball", Math.floor(w * 0.21), fy - 48, { color: "red" });
    } else if (name === "arena") {
      spawnRamp(w * 0.12, fy - 110, w * 0.36, fy - 75, 10);
      spawnRamp(w * 0.64, fy - 75, w * 0.88, fy - 110, 10);
      spawnRamp(w * 0.38, fy - 145, w * 0.62, fy - 145, 10);
      spawnObject("pot", w * 0.45, fy - 163.5);
      spawnObject("firepot", w * 0.50, fy - 163.5);
      spawnObject("pot", w * 0.55, fy - 163.5);
      spawnObject("spring", w * 0.28, fy - 8);
      spawnObject("spring", w * 0.72, fy - 8);
      spawnObject("ball", w * 0.18, fy - 160, { color: "red", vx: 55 });
      spawnObject("ball", w * 0.82, fy - 160, { color: "purple", vx: -55 });
      spawnObject("ball", w * 0.50, fy - 40, { color: "cyan", vy: -120 });
    } else if (name === "clear") {
      spawnObject("ball", Math.floor(w * 0.5), fy - 45, { color: pickBallColor() });
    }
  }

  // =========================================================================
  // RENDERING (EVERYTHING DYNAMICALLY LIT RELATIVE TO REAL LIGHT SOURCES!)
  // =========================================================================
  function renderRamp(b, lights) {
    const light = computeLightAt(b.x, b.y, lights);
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const ly = light.lx * s + light.ly * c; // Negative if light is above ramp, positive if below!
    const topLit = ly <= 0.15;

    ctx.save();
    ctx.translate(Math.round(b.x), Math.round(b.y));
    ctx.rotate(b.angle);
    const hw = Math.round(b.w * 0.5);
    const hh = Math.round(b.h * 0.5);
    const rw = hw * 2;
    const rh = hh * 2;
    const edgeH = Math.max(1, Math.floor(rh * 0.25));

    ctx.fillStyle = "#180e14";
    ctx.fillRect(-hw, -hh, rw, rh);
    ctx.fillStyle = light.intensity > 0.45 ? "#9e623a" : "#6c4028";
    ctx.fillRect(-hw + 1, -hh + 1, rw - 2, rh - 2);
    // Top / bottom edge highlights flip dynamically depending on whether light is above or below ramp!
    ctx.fillStyle = topLit ? "#d89254" : "#5c3422";
    ctx.fillRect(-hw + 1, -hh + 1, rw - 2, edgeH);
    ctx.fillStyle = topLit ? "#5c3422" : "#d89254";
    ctx.fillRect(-hw + 1, hh - edgeH - 1, rw - 2, edgeH);
    // Steel bolts
    ctx.fillStyle = light.intensity > 0.45 ? "#c4d0e6" : "#68728c";
    ctx.fillRect(-hw + 3, -1, 2, 2);
    ctx.fillRect(hw - 5, -1, 2, 2);
    ctx.restore();
  }

  function renderOverheadLamp() {
    const lp = getLampPos();
    const spr = lampOn ? Sprites.lampOnSprite : Sprites.lampOffSprite;
    ctx.drawImage(spr, Math.round(lp.x - spr.width / 2), 4);
  }

  function renderGroundShadows(lights) {
    const fy = world.floorY;
    for (const b of world.bodies) {
      if (b.isStatic) continue;
      const halfH = b.shape === "circle" ? b.r : b.h * 0.5;
      const dist = Math.max(0, fy - (b.y + halfH));
      if (dist > 165) continue;
      const factor = 1 - dist / 165;

      const light = computeLightAt(b.x, b.y, lights);
      const shiftX = -light.lx * (4 + dist * 0.18);
      const baseRx = b.shape === "circle" ? b.r * b.squashX : b.w * 0.55;
      const rx = Math.max(3, Math.round(baseRx * (0.45 + 0.6 * factor)));
      const ry = Math.max(1, Math.round(2.4 * factor));
      const cx = Math.round(b.x + shiftX);
      const cy = fy + 1;
      const alpha = (0.48 * factor * Math.min(1, light.intensity)).toFixed(2);
      ctx.fillStyle = `rgba(10, 6, 16, ${alpha})`;
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const d2 = (dx * dx) / (rx * rx) + (dy * dy) / ((ry + 0.5) * (ry + 0.5));
          if (d2 <= 0.65 || (d2 <= 1.0 && ((cx + dx + cy + dy) & 1) === 0)) {
            ctx.fillRect(cx + dx, cy + dy, 1, 1);
          }
        }
      }
    }
  }

  function renderBody(b, lights) {
    if (b.type === "ramp") {
      renderRamp(b, lights);
      return;
    }

    const light = computeLightAt(b.x, b.y, lights);
    if (b.type === "ball") {
      Sprites.drawDitheredBall(ctx, b.x, b.y, b.r, b.squashX, b.squashY, b.squashAngle, b.color, light);
    } else if (b.type === "pot" || b.type === "firepot") {
      Sprites.drawLitPot(ctx, b.x, b.y, b.angle, b.damageStage, light, b.type === "firepot" && b.onFire, world.simTime);
    } else if (b.type === "crate") {
      Sprites.drawLitCrate(ctx, b.x, b.y, b.angle, b, light, world.simTime);
    } else if (b.type === "iron") {
      Sprites.drawLitIron(ctx, b.x, b.y, b.angle, light);
    } else if (b.type === "spring") {
      Sprites.drawLitSpring(ctx, b.x, b.y, b.angle, b.springTimer > 0, light);
    }

    if (b.pinned) {
      const px = Math.round(b.x);
      const py = Math.round(b.y);
      ctx.fillStyle = "#180e14";
      ctx.fillRect(px - 3, py - 3, 6, 6);
      ctx.fillStyle = "#ffbe2e";
      ctx.fillRect(px - 2, py - 2, 4, 4);
      ctx.fillStyle = "#fff8ce";
      ctx.fillRect(px - 2, py - 2, 2, 2);
    }
  }

  function renderParticles(emissiveOnly) {
    for (const p of world.particles) {
      const isEmissive = p.kind === "fire_spark";
      if (isEmissive !== emissiveOnly) continue;

      const fadeWindow = p.kind === "shard" ? 0.9 : 0.22;
      const alpha = Math.min(1, p.life / fadeWindow);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === "shard" && p.piece) {
        const spr = p.piece.canvas;
        ctx.translate(Math.round(p.x), Math.round(p.y));
        ctx.rotate(p.angle);
        ctx.drawImage(spr, -Math.floor(spr.width / 2), -Math.floor(spr.height / 2));
      } else if (p.kind === "fire_spark") {
        const t = 1 - p.life / p.maxLife;
        const col = t < 0.28 ? "#fff8ce" : t < 0.58 ? "#ffc62e" : t < 0.82 ? "#f4661c" : "#c42430";
        const ix = Math.round(p.x);
        const iy = Math.round(p.y);
        ctx.fillStyle = col;
        ctx.fillRect(ix, iy, p.size, p.size);
      }
      ctx.restore();
    }
  }

  function renderDragTether() {
    if (!dragState || !dragState.body || dragState.body.dead) return;
    const b = dragState.body;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const ax = b.x + (dragState.localX * c - dragState.localY * s);
    const ay = b.y + (dragState.localX * s + dragState.localY * c);

    const x0 = Math.round(ax);
    const y0 = Math.round(ay);
    const x1 = Math.round(dragState.tx);
    const y1 = Math.round(dragState.ty);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.floor(dist / 4));
    for (let i = 0; i <= steps; i++) {
      if (i % 2 === 1) continue;
      const t = i / steps;
      const px = Math.round(x0 + (x1 - x0) * t);
      const py = Math.round(y0 + (y1 - y0) * t);
      ctx.fillStyle = "#180e14";
      ctx.fillRect(px - 1, py - 1, 3, 3);
      ctx.fillStyle = "#ffe8c8";
      ctx.fillRect(px, py, 1, 1);
    }
    ctx.fillStyle = "#ffbe2e";
    ctx.fillRect(x0 - 1, y0 - 1, 3, 3);
  }

  function renderRampDraft() {
    if (!rampDraft) return;
    const dx = rampDraft.x2 - rampDraft.x1;
    const dy = rampDraft.y2 - rampDraft.y1;
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.translate(Math.round((rampDraft.x1 + rampDraft.x2) * 0.5), Math.round((rampDraft.y1 + rampDraft.y2) * 0.5));
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = "#ffe8c8";
    ctx.fillRect(-len * 0.5, -rampDraft.thickness * 0.5, len, rampDraft.thickness);
    ctx.restore();
  }

  function renderPlacePreview(lights) {
    if (!placePreview) return;
    const { tool, x, y, color } = placePreview;
    const light = computeLightAt(x, y, lights);
    const previewLight = {
      lx: light.lx,
      ly: light.ly,
      lz: light.lz,
      intensity: Math.max(0.75, light.intensity),
    };

    ctx.save();
    ctx.globalAlpha = 0.62;
    if (tool === "ball") {
      Sprites.drawDitheredBall(ctx, x, y, 11, 1, 1, 0, color || "red", previewLight);
    } else if (tool === "pot" || tool === "firepot") {
      Sprites.drawLitPot(ctx, x, y, 0, 0, previewLight, tool === "firepot", world.simTime);
    } else if (tool === "crate") {
      Sprites.drawLitCrate(ctx, x, y, 0, null, previewLight, world.simTime);
    } else if (tool === "iron") {
      Sprites.drawLitIron(ctx, x, y, 0, previewLight);
    } else if (tool === "spring") {
      Sprites.drawLitSpring(ctx, x, y, 0, false, previewLight);
    }

    // Crisp corner bracket reticle around preview bounds
    const hw = tool === "ball" ? 13 : tool === "spring" ? 18 : 16;
    const hh = tool === "ball" ? 13 : tool === "spring" ? 10 : 16;
    const ix = Math.round(x);
    const iy = Math.round(y);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#ffe8c8";
    // Top-left
    ctx.fillRect(ix - hw, iy - hh, 4, 1);
    ctx.fillRect(ix - hw, iy - hh, 1, 4);
    // Top-right
    ctx.fillRect(ix + hw - 3, iy - hh, 4, 1);
    ctx.fillRect(ix + hw, iy - hh, 1, 4);
    // Bottom-left
    ctx.fillRect(ix - hw, iy + hh, 4, 1);
    ctx.fillRect(ix - hw, iy + hh - 3, 1, 4);
    // Bottom-right
    ctx.fillRect(ix + hw - 3, iy + hh, 4, 1);
    ctx.fillRect(ix + hw, iy + hh - 3, 1, 4);
    ctx.restore();
  }

  function render() {
    if (!bgCanvas || !world) return;
    const lights = collectLightSources();
    ctx.save();

    if (world.shakeTimer > 0) {
      const mag = world.shakeIntensity * Math.min(1, world.shakeTimer / 0.18);
      ctx.translate(
        Math.round((Math.random() - 0.5) * 2 * mag),
        Math.round((Math.random() - 0.5) * 2 * mag)
      );
    }

    // 1. Base room + directional shadows + ALL dynamically lit bodies + shards
    ctx.drawImage(bgCanvas, 0, 0);
    renderGroundShadows(lights);

    for (const b of world.bodies) {
      if (b.type === "ramp") renderBody(b, lights);
    }
    for (const b of world.bodies) {
      if (b.type !== "ramp") renderBody(b, lights);
    }
    renderParticles(false);

    // 2. Pure pixel-art 4x4 Bayer-dithered darkness & fire-glow lighting pass
    renderDitheredLightingPass(lights);

    // 3. Cohesive translucent pixel-art water (lit by real lamp + firelight!) + emissive fire on top
    renderCohesiveWater();
    renderOverheadLamp();
    renderSimulatedFireHeatMap();
    renderParticles(true);
    renderDragTether();
    renderRampDraft();
    renderPlacePreview(lights);

    if (paused) {
      ctx.fillStyle = "rgba(18, 12, 24, 0.35)";
      ctx.fillRect(0, 0, world.width, world.height);
      ctx.fillStyle = "#ffe8c8";
      ctx.font = "bold 14px monospace";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED", world.width / 2, world.height / 2);
    }

    ctx.restore();
  }

  // =========================================================================
  // INPUT & INTERACTION
  // =========================================================================
  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  }

  function startGrab(b, x, y) {
    const dx = x - b.x;
    const dy = y - b.y;
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    dragState = {
      body: b,
      localX: dx * c - dy * s,
      localY: dx * s + dy * c,
      tx: x,
      ty: y,
    };
    canvas.classList.add("dragging");
  }

  function syncPotSwapButton() {
    if (!btnPotSwap) return;
    btnPotSwap.dataset.tool = potVariant;
    if (potMainIcon) potMainIcon.dataset.icon = potVariant;
    if (potCornerIcon) potCornerIcon.dataset.icon = potVariant === "pot" ? "firepot" : "pot";
    if (potSwapLabel) potSwapLabel.textContent = potVariant === "pot" ? "Pot" : "Fire Pot";
    Sprites.renderDockIcons();
  }

  function swapPotVariant() {
    potVariant = potVariant === "pot" ? "firepot" : "pot";
    syncPotSwapButton();
    setTool(potVariant);
    Sfx.play("switch", 0.40, potVariant === "firepot" ? 1.15 : 0.92);
  }

  function setTool(tool) {
    if (tool === "pot" || tool === "firepot") {
      if (potVariant !== tool) {
        potVariant = tool;
        syncPotSwapButton();
      }
    }
    activeTool = tool;
    placePreview = null;
    document.querySelectorAll(".tool-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === tool);
    });
    canvas.classList.toggle("crosshair", tool !== "grab" && tool !== "fireball");
    canvas.style.cursor = tool === "fireball" ? "none" : "";
  }

  function toggleLamp() {
    lampOn = !lampOn;
    btnLamp.textContent = lampOn ? "LAMP: ON" : "LAMP: OFF";
    btnLamp.classList.toggle("active", lampOn);
    Sfx.play("switch", 0.55, lampOn ? 1.05 : 0.92);
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerenter", (e) => {
    const { x, y } = getCanvasCoords(e);
    pointer.x = pointer.prevX = x;
    pointer.y = pointer.prevY = y;
    pointer.vx = 0;
    pointer.vy = 0;
    pointer.speed = 0;
    pointer.inside = true;
  });

  canvas.addEventListener("pointerleave", () => {
    pointer.inside = false;
  });

  canvas.addEventListener("pointerdown", (e) => {
    Sfx.unlock();
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasCoords(e);
    pointer.x = x;
    pointer.y = y;
    pointer.inside = true;
    pointer.down = true;
    pointer.button = e.button;

    if (e.button === 2 || activeTool === "erase") {
      if (placePreview && e.button === 2) {
        placePreview = null;
        return;
      }
      eraseWaterNear(x, y, 16);
      const hit = world.findBodyAt(x, y);
      if (hit) world.removeBody(hit);
      return;
    }

    if (activeTool === "grab") {
      const lp = getLampPos();
      if (Math.abs(x - lp.x) <= 20 && y <= 26) {
        toggleLamp();
        return;
      }
      const hit = world.findBodyAt(x, y);
      if (hit && !hit.isStatic) {
        startGrab(hit, x, y);
      }
      return;
    }

    if (activeTool === "fireball") {
      Sfx.play("fire_rumble", 0.35, 0.95);
      injectHeat(x, y, 9, 255, 0, -2.2);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.random() * 0.3;
        const spd = 65 + Math.random() * 75;
        world.particles.push({
          kind: "fire_spark",
          x, y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 30,
          life: 0.22 + Math.random() * 0.22,
          maxLife: 0.44,
          size: Math.random() < 0.4 ? 2 : 1,
        });
      }
      const hit = world.findBodyAt(x, y);
      if (hit && hit.type === "crate") {
        world.igniteCrateAtWorld(hit, x, y);
      }
      return;
    }

    if (activeTool === "ramp") {
      rampDraft = { x1: x, y1: y, x2: x, y2: y, thickness: rampThickness };
      return;
    }

    if (activeTool === "water") {
      for (let k = 0; k < 5; k++) {
        spawnWaterDrop(
          Math.max(10, Math.min(world.width - 10, x + (Math.random() - 0.5) * 8)),
          Math.max(10, Math.min(world.floorY - 4, y + (Math.random() - 0.5) * 6)),
          (Math.random() - 0.5) * 35,
          35 + Math.random() * 25
        );
      }
      return;
    }

    // Hold click -> show live preview; only place on release!
    if (PLACEABLE_TOOLS.has(activeTool)) {
      placePreview = {
        tool: activeTool,
        x,
        y,
        color: activeTool === "ball" ? pickBallColor() : null,
      };
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const { x, y } = getCanvasCoords(e);
    pointer.x = x;
    pointer.y = y;
    pointer.inside = true;

    if (pointer.down && (pointer.button === 2 || activeTool === "erase")) {
      eraseWaterNear(x, y, 16);
      const hit = world.findBodyAt(x, y);
      if (hit) world.removeBody(hit);
      return;
    }

    if (placePreview) {
      placePreview.x = x;
      placePreview.y = y;
    }
    if (dragState) {
      dragState.tx = x;
      dragState.ty = y;
    }
    if (rampDraft) {
      rampDraft.x2 = x;
      rampDraft.y2 = y;
    }
  });

  function endPointer() {
    pointer.down = false;
    if (placePreview) {
      const { tool, x, y, color } = placePreview;
      placePreview = null;
      spawnObject(tool, x, y, color ? { color } : {});
    }
    if (dragState) {
      dragState = null;
      canvas.classList.remove("dragging");
    }
    if (rampDraft) {
      const r = spawnRamp(rampDraft.x1, rampDraft.y1, rampDraft.x2, rampDraft.y2, rampDraft.thickness);
      if (r) Sfx.play("wood", 0.35, 0.95);
      rampDraft = null;
    }
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener("wheel", (e) => {
    if (activeTool === "ramp") {
      e.preventDefault();
      rampThickness = Math.max(6, Math.min(24, rampThickness + (e.deltaY < 0 ? 2 : -2)));
      if (rampDraft) rampDraft.thickness = rampThickness;
    }
  }, { passive: false });

  document.querySelectorAll(".tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      Sfx.unlock();
      setTool(btn.dataset.tool);
    });
  });

  if (btnPotSwap) {
    btnPotSwap.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      Sfx.unlock();
      swapPotVariant();
    });
  }

  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.addEventListener("click", () => {
      Sfx.unlock();
      ballColor = sw.dataset.color;
      document.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("active", s === sw));
      setTool("ball");
    });
  });

  // =========================================================================
  // 5-SLOT SAVE / LOAD SYSTEM (localStorage persisted!)
  // =========================================================================
  const SAVE_STORAGE_KEY = "pixel_toybox_saves_v1";
  const MAX_SAVES = 5;

  function readSaveSlots() {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const out = new Array(MAX_SAVES).fill(null);
          for (let i = 0; i < MAX_SAVES; i++) out[i] = parsed[i] || null;
          return out;
        }
      }
    } catch (_) {}
    return new Array(MAX_SAVES).fill(null);
  }

  let saveSlots = readSaveSlots();

  function persistSaveSlots() {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(saveSlots));
    } catch (_) {}
  }

  function serializeWorld() {
    const items = [];
    for (const b of world.bodies) {
      if (b.dead) continue;
      const entry = {
        type: b.type,
        rx: +(b.x / world.width).toFixed(5),
        yf: +(world.floorY - b.y).toFixed(2),
        angle: +b.angle.toFixed(4),
        pinned: !!b.pinned,
        hp: Math.round(b.hp),
        damageStage: b.damageStage || 0,
        onFire: !!b.onFire,
      };
      if (b.type === "ball") entry.color = b.color;
      if (b.type === "ramp") {
        entry.w = +b.w.toFixed(2);
        entry.h = +b.h.toFixed(2);
      }
      if (b.type === "crate" && b.woodState && (b.burningCount > 0 || b.charredCount > 0 || b.missingCount > 0)) {
        let str = "";
        for (let i = 0; i < b.woodState.length; i++) str += String(b.woodState[i]);
        entry.wood = str;
      }
      items.push(entry);
    }
    const waterList = [];
    for (let i = 0; i < waterCount; i++) {
      waterList.push([+(wxArr[i] / world.width).toFixed(4), +(world.floorY - wyArr[i]).toFixed(1)]);
    }
    return {
      v: 1,
      count: items.length + (waterList.length > 0 ? 1 : 0),
      lampOn,
      gravIdx,
      bodies: items,
      water: waterList,
    };
  }

  function clearWorldState() {
    dragState = null;
    rampDraft = null;
    placePreview = null;
    fireBolts.length = 0;
    waterCount = 0;
    steamPuffs.length = 0;
    whip.armed = false;
    whip.peakSpeed = 0;
    if (heatA) heatA.fill(0);
    if (heatB) heatB.fill(0);
    if (flowX) flowX.fill(0);
    if (flowY) flowY.fill(0);
    heatLightsCache = [];
    world.bodies = [];
    world.particles = [];
  }

  function loadSnapshot(snap) {
    if (!snap || !Array.isArray(snap.bodies)) return;
    clearWorldState();

    if (typeof snap.lampOn === "boolean" && snap.lampOn !== lampOn) {
      lampOn = snap.lampOn;
      btnLamp.textContent = lampOn ? "LAMP: ON" : "LAMP: OFF";
      btnLamp.classList.toggle("active", lampOn);
    }
    if (typeof snap.gravIdx === "number" && GRAV_MODES[snap.gravIdx]) {
      gravIdx = snap.gravIdx;
      world.gravity = GRAV_MODES[gravIdx].g;
      btnGravity.textContent = GRAV_MODES[gravIdx].label;
      btnGravity.classList.toggle("active", gravIdx !== 0);
    }

    for (const it of snap.bodies) {
      const bx = Math.max(12, Math.min(world.width - 12, it.rx * world.width));
      const by = Math.max(12, Math.min(world.floorY - 6, world.floorY - it.yf));
      let b = null;
      if (it.type === "ramp") {
        b = world.addBody({
          type: "ramp", shape: "box",
          x: bx, y: by, w: it.w || 60, h: it.h || 10, angle: it.angle || 0,
          isStatic: true, restitution: 0.30, friction: 0.65,
        });
      } else {
        b = spawnObject(it.type, bx, by, {
          angle: it.angle || 0,
          color: it.color,
          hp: it.hp,
          onFire: it.onFire,
        });
      }
      if (!b) continue;
      b.damageStage = it.damageStage || 0;
      if (it.pinned) world.setPinned(b, true);
      if (b.type === "crate" && typeof it.wood === "string" && b.woodState && it.wood.length === b.woodState.length) {
        let burn = 0, charred = 0, missing = 0;
        for (let i = 0; i < b.woodState.length; i++) {
          const st = it.wood.charCodeAt(i) - 48;
          b.woodState[i] = st;
          if (st === 1) burn++;
          else if (st === 2) charred++;
          else if (st === 3) missing++;
        }
        b.burningCount = burn;
        b.charredCount = charred;
        b.missingCount = missing;
        b.onFire = burn > 0;
      }
    }
    if (Array.isArray(snap.water)) {
      for (const wp of snap.water) {
        if (!Array.isArray(wp) || wp.length < 2) continue;
        const x = Math.max(10, Math.min(world.width - 10, wp[0] * world.width));
        const y = Math.max(10, Math.min(world.floorY - 3, world.floorY - wp[1]));
        spawnWaterDrop(x, y, 0, 0);
      }
    }
    Sfx.play("switch", 0.45, 1.08);
  }

  function renderSaveSlotsUI() {
    if (!saveSlotsEl) return;
    saveSlotsEl.innerHTML = "";
    for (let i = 0; i < MAX_SAVES; i++) {
      const snap = saveSlots[i];
      const row = document.createElement("div");
      row.className = "save-row";

      const loadBtn = document.createElement("button");
      loadBtn.className = "px-btn save-load-btn " + (snap ? "filled" : "empty");
      loadBtn.textContent = snap ? `Slot ${i + 1} (${snap.count})` : `Slot ${i + 1} · Empty`;
      loadBtn.title = snap ? `Load Save Slot ${i + 1} (${snap.count} items)` : `Empty slot — click SAVE to store current room`;
      loadBtn.addEventListener("click", () => {
        Sfx.unlock();
        if (saveSlots[i]) {
          loadSnapshot(saveSlots[i]);
        }
      });

      const saveBtn = document.createElement("button");
      saveBtn.className = "px-btn save-act-btn";
      saveBtn.textContent = "SAVE";
      saveBtn.title = `Save current room into Slot ${i + 1}`;
      saveBtn.addEventListener("click", () => {
        Sfx.unlock();
        saveSlots[i] = serializeWorld();
        persistSaveSlots();
        Sfx.play("switch", 0.42, 1.18);
        renderSaveSlotsUI();
      });

      const delBtn = document.createElement("button");
      delBtn.className = "px-btn danger save-del-btn";
      delBtn.textContent = "×";
      delBtn.title = `Delete Save Slot ${i + 1}`;
      delBtn.disabled = !snap;
      delBtn.style.opacity = snap ? "1" : "0.35";
      delBtn.addEventListener("click", () => {
        Sfx.unlock();
        if (!saveSlots[i]) return;
        saveSlots[i] = null;
        persistSaveSlots();
        Sfx.play("switch", 0.35, 0.85);
        renderSaveSlotsUI();
      });

      row.appendChild(loadBtn);
      row.appendChild(saveBtn);
      row.appendChild(delBtn);
      saveSlotsEl.appendChild(row);
    }
  }

  renderSaveSlotsUI();

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      Sfx.unlock();
      clearWorldState();
      Sfx.play("switch", 0.38, 0.88);
    });
  }

  btnLamp.addEventListener("click", () => {
    Sfx.unlock();
    toggleLamp();
  });

  btnGravity.addEventListener("click", () => {
    Sfx.unlock();
    gravIdx = (gravIdx + 1) % GRAV_MODES.length;
    world.gravity = GRAV_MODES[gravIdx].g;
    btnGravity.textContent = GRAV_MODES[gravIdx].label;
    btnGravity.classList.toggle("active", gravIdx !== 0);
  });

  btnSlowmo.addEventListener("click", () => {
    slowMo = !slowMo;
    btnSlowmo.classList.toggle("active", slowMo);
  });

  btnPause.addEventListener("click", () => {
    paused = !paused;
    btnPause.classList.toggle("active", paused);
    btnPause.textContent = paused ? "RESUME" : "PAUSE";
  });

  btnMute.addEventListener("click", () => {
    Sfx.unlock();
    const m = Sfx.toggleMute();
    btnMute.textContent = m ? "SFX: OFF" : "SFX: ON";
    btnMute.classList.toggle("active", m);
  });

  const TOOL_KEYS = {
    "1": "grab",
    "2": "ball",
    "3": "pot",
    "4": "firepot",
    "5": "fireball",
    "6": "crate",
    "7": "iron",
    "8": "spring",
    "9": "ramp",
    "0": "erase",
    "w": "water",
    "W": "water",
  };

  window.addEventListener("keydown", (e) => {
    if (TOOL_KEYS[e.key]) {
      setTool(TOOL_KEYS[e.key]);
    } else if (e.code === "Space") {
      e.preventDefault();
      btnSlowmo.click();
    } else if (e.key === "l" || e.key === "L") {
      toggleLamp();
    } else if (e.key === "m" || e.key === "M") {
      btnMute.click();
    } else if (e.key === "p" || e.key === "P") {
      btnPause.click();
    } else if (e.key === "g" || e.key === "G") {
      btnGravity.click();
    } else if (e.key === "f" || e.key === "F") {
      const target = (dragState && dragState.body) || world.findBodyAt(pointer.x, pointer.y);
      if (target && !target.isStatic) {
        world.setPinned(target, !target.pinned);
      }
    }
  });

  // =========================================================================
  // MAIN LOOP (strict delta-time)
  // =========================================================================
  let lastTime = performance.now();
  function loop(now) {
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (!paused && world && rawDt > 0) {
      const dt = slowMo ? rawDt * 0.28 : rawDt;
      updateFireSystem(dt);
      updateWaterSystem(dt);
      world.step(dt, dragState);
    }

    render();
    requestAnimationFrame(loop);
  }

  Sprites.renderDockIcons();
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(loop);
})();
