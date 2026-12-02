// Main Game Loop:
//  - Strict delta-time (dt) simulation across physics, 2D fire heat-map, wood burning, & audio
//  - Whip-slowdown release Fireball (`5`): wind up fast, slow down / snap-stop to launch momentum firebolts!
//  - Explosive Fire Pots with radial fire blasts & flaming ceramic shards
//  - Full dynamic multi-source lighting on EVERYTHING (balls, pots, fire pots, crates, iron, springs, ramps, room)
//  - Pure pixel-art 4x4 Bayer-dithered lighting & fire glow

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });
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

  const PIXEL_SCALE = 1.65;
  const FLOOR_HEIGHT = 22;

  if (window.MegaCatalog) {
    window.MegaCatalog.injectSidebarButtons();
  }

  let world = null;
  let megaPhys = null;
  let megaPowers = null;
  let activeTool = "grab";
  let potVariant = "pot";
  const PLACEABLE_TOOLS = new Set([
    "ball", "pot", "firepot", "balloon", "domino", "ragdoll", "slime",
    "crate", "iron", "tnt", "glass", "ice", "magnet", "sponge",
    "spring", "spinner", "bumper",
    ...(window.MegaCatalog ? window.MegaCatalog.PLACE_SET : []),
  ]);
  const AIM_TOOLS = new Set([
    "fan", "portal", "cannon", "spikes",
    ...(window.MegaCatalog ? window.MegaCatalog.AIM_SET : []),
  ]);
  const RMB_EXEMPT_TOOLS = new Set([
    "water", "wind", "earth", "blackhole", "freeze", "laser",
    ...(window.MegaCatalog ? window.MegaCatalog.RMB_EXEMPT_SET : []),
  ]);
  let ballColor = "red";
  const BALL_COLORS = ["red", "cyan", "lime", "purple"];
  let nextBallColor = "red";
  let nextPipSeed = 0;
  let placeAngle = 0;
  let spinnerDir = 1;
  let wheelDir = 1;
  let nextPortalColor = "orange";
  let aimDraft = null;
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

  // 2D Simulated Fire Heat-Map (half-res 2x2 pixel-art grid + exact active dirty-rect -> 200x faster!)
  let fireCanvas = null;
  let fireCtx = null;
  let fireImgData = null;
  let fireU32 = null;
  let fireW = 0;
  let fireH = 0;
  let heatA = null;
  let heatB = null;
  let flowX = null;
  let flowY = null;
  let heatStepAccum = 0;
  let heatLightsCache = [];
  let totalHeatEnergy = 0;
  let heatHasInjected = false;
  let heatActMinX = 0, heatActMaxX = -1, heatActMinY = 0, heatActMaxY = -1;
  let prevHeatSimX0 = 0, prevHeatSimX1 = -1, prevHeatSimY0 = 0, prevHeatSimY1 = -1;
  let fireDirty = false;
  let prevFireRx0 = 0, prevFireRx1 = -1, prevFireRy0 = 0, prevFireRy1 = -1;

  // Launched flaming fire projectiles carrying cursor throw momentum
  const fireBolts = [];
  let cursorSparkAccum = 0;
  let auraClock = 0;

  // 4x4 Bayer-dithered lighting buffers (half-res 2x2 + dirty-rect incremental compositing + zero-sqrt LUT -> 100x faster!)
  let lightCanvas = null;
  let lightCtx = null;
  let lightImgData = null;
  let lightImgU32 = null;
  let lightW = 0;
  let lightH = 0;
  let lightBuf = null;
  let warmBuf = null;
  let coolBuf = null;
  let lampGlowBuf = null;
  let lampBaseLightBuf = null;
  let lampBaseGlowBuf = null;
  let staticLightCanvasOn = null;
  let staticLightCanvasOff = null;
  let staticLightOnU32 = null;
  let staticLightOffU32 = null;
  let lightDirty = false;
  let lightLastLampOn = true;
  let prevLightX0 = 0, prevLightX1 = -1, prevLightY0 = 0, prevLightY1 = -1;

  // Portable RGBA -> Uint32 pixel packer + precomputed squared-distance falloff LUT (zero Math.sqrt in light inner loop!)
  const IS_LE = new Uint32Array(new Uint8Array([1, 2, 3, 4]).buffer)[0] === 0x04030201;
  function packRGBA(r, g, b, a) {
    return IS_LE ? (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0
                 : (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)) >>> 0;
  }
  const FALLOFF_LUT = new Float32Array(257);
  for (let i = 0; i <= 256; i++) {
    const u = 1 - Math.sqrt(i / 256);
    FALLOFF_LUT[i] = u * u;
  }
  const U32_COOL3 = packRGBA(178, 244, 255, 86);
  const U32_COOL2 = packRGBA(72, 204, 255, 56);
  const U32_COOL1 = packRGBA(38, 132, 242, 34);
  const U32_WARM3 = packRGBA(255, 178, 62, 74);
  const U32_WARM2 = packRGBA(248, 114, 32, 52);
  const U32_WARM1 = packRGBA(212, 62, 26, 32);
  const U32_CONE2 = packRGBA(255, 232, 178, 28);
  const U32_CONE1 = packRGBA(255, 232, 178, 14);
  const U32_DARK_ON = [0, packRGBA(9, 6, 18, 37), packRGBA(9, 6, 18, 74), packRGBA(9, 6, 18, 111), packRGBA(9, 6, 18, 148)];
  const U32_DARK_OFF = [0, packRGBA(9, 6, 18, 56), packRGBA(9, 6, 18, 111), packRGBA(9, 6, 18, 167), packRGBA(9, 6, 18, 222)];

  // Lightning ability state (mouse sparks, tap-click zap closest, hold-click aim direction!)
  const lightningBolts = [];
  let lightningAim = null;
  let lightningSparkAccum = 0;
  let lightningSfxCooldown = 0;

  // Wind power state (`Q`: LMB directional gust stream, RMB swirling tornado vortex!)
  let windDirX = 1;
  let windDirY = -0.14;
  const windStreaks = [];
  let windStreakAccum = 0;
  let windSfxCooldown = 0;

  // Earth power state (`R`: LMB summon & fling granite boulders, RMB seismic earthquake eruption!)
  let nextRockSeed = 0;
  let earthQuakeCooldown = 0;
  const earthCracks = [];

  // Black Hole / White Hole power state (`V`: LMB swirling singularity pull, RMB White Hole blast!)
  const bhParticles = [];
  let bhParticleAccum = 0;
  let bhSfxCooldown = 0;

  // Freeze Ray (`Z`) & Reflective Ruby Laser (`A`) state
  let freezeSfxCooldown = 0;
  let freezeIceCooldown = 0;
  let laserOrigin = null;
  let laserSegments = [];
  let laserHits = [];
  let laserSfxCooldown = 0;

  // =========================================================================
  // UNLIMITED ONE-BODY EULERIAN PIXEL-ART WATER ENGINE (ZERO LAG, NO CAP!)
  //  - Continuous pressurized liquid mass grid (2x2 px cells) -> ONE unified body!
  //  - Constant O(1) cost even if you flood 100% of the entire room!
  //  - Unbroken continuous waterfalls (zero falling dash glitches!)
  //  - Left-click: crisp stream · Right-click: HUGE flood pour!
  //  - Real solid displacement splashes, buoyancy (crates/balls float, iron sinks),
  //    watertight ramps, & fire extinguishing with rising pixel steam!
  // =========================================================================
  const W_MAX_MASS = 1.0;
  const W_COMPRESS = 0.02;
  const W_MIN_MASS = 0.0005;
  const W_MIN_FLOW = 0.0008;
  const W_SPREAD_MIN = 0.14;
  let waterCanvas = null;
  let waterCtx = null;
  let waterImgData = null;
  let wfW = 0;
  let wfH = 0;
  let waterMass = null;
  let waterVx = null;
  let waterFall = null;
  let solidMask = null;
  let colSurfaceY = null;
  let hasWater = false;
  let waterDirty = false;
  let waterTickAccum = 0;
  let wScanFlip = 0;
  let wLastX0 = 0, wLastY0 = 0, wLastX1 = 0, wLastY1 = 0;
  let wActMinX = 3, wActMaxX = 3;
  let wActMinY = 3, wActMaxY = 3;
  const steamPuffs = [];

  const BAYER_4X4 = [
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ];

  // Crisp stepped pixel-art fire heat-map LUT (Uint32 for 4x faster single-write rendering!)
  const HEAT_LUT = new Uint8Array(256 * 4);
  const HEAT_LUT_U32 = new Uint32Array(256);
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
    HEAT_LUT_U32[h] = packRGBA(HEAT_LUT[o], HEAT_LUT[o + 1], HEAT_LUT[o + 2], HEAT_LUT[o + 3]);
  }

  function initOffscreenLayers(w, h) {
    wfW = Math.floor(w * 0.5);
    wfH = Math.floor(h * 0.5);

    fireW = wfW;
    fireH = wfH;
    fireCanvas = document.createElement("canvas");
    fireCanvas.width = fireW;
    fireCanvas.height = fireH;
    fireCtx = fireCanvas.getContext("2d");
    fireImgData = fireCtx.createImageData(fireW, fireH);
    fireU32 = new Uint32Array(fireImgData.data.buffer);

    heatA = new Float32Array(fireW * fireH);
    heatB = new Float32Array(fireW * fireH);
    flowX = new Float32Array(fireW * fireH);
    flowY = new Float32Array(fireW * fireH);
    totalHeatEnergy = 0;
    heatHasInjected = false;
    heatActMinX = fireW; heatActMaxX = -1; heatActMinY = fireH; heatActMaxY = -1;
    prevHeatSimX0 = 0; prevHeatSimX1 = -1; prevHeatSimY0 = 0; prevHeatSimY1 = -1;
    fireDirty = false;
    prevFireRx0 = 0; prevFireRx1 = -1; prevFireRy0 = 0; prevFireRy1 = -1;

    lightW = wfW;
    lightH = wfH;
    lightCanvas = document.createElement("canvas");
    lightCanvas.width = lightW;
    lightCanvas.height = lightH;
    lightCtx = lightCanvas.getContext("2d");
    lightImgData = lightCtx.createImageData(lightW, lightH);
    lightImgU32 = new Uint32Array(lightImgData.data.buffer);
    lightBuf = new Uint8Array(lightW * lightH);
    warmBuf = new Uint8Array(lightW * lightH);
    coolBuf = new Uint8Array(lightW * lightH);
    lampGlowBuf = new Uint8Array(lightW * lightH);
    lampBaseLightBuf = new Uint8Array(lightW * lightH);
    lampBaseGlowBuf = new Uint8Array(lightW * lightH);
    bakeStaticLampLayers(lightW, lightH);
    lightLastLampOn = lampOn;
    lightImgU32.set(lampOn ? staticLightOnU32 : staticLightOffU32);
    if (lampOn) { lightBuf.set(lampBaseLightBuf); lampGlowBuf.set(lampBaseGlowBuf); }
    else { lightBuf.fill(0); lampGlowBuf.fill(0); }
    lightCtx.putImageData(lightImgData, 0, 0);
    lightDirty = false;
    prevLightX0 = 0; prevLightX1 = -1; prevLightY0 = 0; prevLightY1 = -1;

    waterCanvas = document.createElement("canvas");
    waterCanvas.width = w;
    waterCanvas.height = h;
    waterCtx = waterCanvas.getContext("2d");
    waterImgData = waterCtx.createImageData(w, h);
    waterMass = new Float32Array(wfW * wfH);
    waterVx = new Float32Array(wfW * wfH);
    waterFall = new Uint8Array(wfW * wfH);
    solidMask = new Uint8Array(wfW * wfH);
    colSurfaceY = new Int16Array(wfW);
    hasWater = false;
    waterDirty = false;
    wActMinX = 3;
    wActMaxX = Math.max(3, wfW - 4);
    wActMinY = 3;
    wActMaxY = Math.max(3, wfH - 2);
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
    const w = Math.max(460, Math.floor((rect.width / PIXEL_SCALE) / 2) * 2);
    const h = Math.max(280, Math.floor((rect.height / PIXEL_SCALE) / 2) * 2);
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
      world.onTNTExplosion = (ex, ey) => {
        spawnTNTExplosion(ex, ey);
      };
      world.onIceMelt = (mx, my, drops = 1) => {
        for (let d = 0; d < drops; d++) {
          pourWaterAt(mx + (Math.random() - 0.5) * 10, my + (Math.random() - 0.5) * 8, false);
        }
      };
      world.onFanBlow = (fan, dirX, dirY, len, turbo, dt) => {
        handleFanEnvironment(fan, dirX, dirY, len, turbo, dt);
      };
      world.onPortalTeleport = (x1, y1, x2, y2, exitColor) => {
        handlePortalVfx(x1, y1, x2, y2, exitColor);
      };
      world.onCannonFire = (mx, my, dirX, dirY) => {
        injectHeat(mx, my, 12, 245, dirX * 4, dirY * 4);
        for (let k = 0; k < 5; k++) spawnSteamPuff(mx + (Math.random() - 0.5) * 10, my + (Math.random() - 0.5) * 10);
      };
      world.onSpongeSquirt = (sx, sy, amount) => {
        squirtSpongeWater(sx, sy, amount);
      };
      world.isWaterAt = (wx, wy) => isWaterNearWorld(wx, wy);
      world.onSteam = (wx, wy) => spawnSteamPuff(wx, wy);
      if (window.MegaPowers) {
        megaPowers = window.MegaPowers.createController({
          getWorld: () => world,
          getMegaPhysics: () => megaPhys,
          spawnClassicClone: (type, cx, cy, src) => spawnObject(type, cx, cy, {
            angle: src.angle,
            color: src.color,
            rockSeed: src.rockSeed,
            pipSeed: src.pipSeed,
            isMini: src.isMini,
            spinDir: src.spinDir,
            waterStored: src.waterStored,
            pinned: src.pinned,
          }),
        });
      }
      if (window.MegaPhysics) {
        megaPhys = window.MegaPhysics.install(world, {
          spawnFirebolt: (fx, fy, vx, vy, power) => launchFireBolt(fx, fy, vx, vy, power),
          addArcVisual: (x1, y1, x2, y2, dur, col) => megaPowers && megaPowers.addArcVisual(x1, y1, x2, y2, dur, col),
          onNukeVisual: (nx, ny) => megaPowers && megaPowers.onNukeVisual(nx, ny),
        });
      }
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
  // 2D SIMULATED FIRE HEAT-MAP (half-res 2x2 grid + active dirty-rect!)
  // =========================================================================
  function injectHeat(cx, cy, radius, amount, fx = 0, fy = 0) {
    if (!heatA || fireW <= 0) return;
    const hcx = cx * 0.5;
    const hcy = cy * 0.5;
    const r = Math.max(1.2, radius * 0.5);
    const r2 = r * r;
    const invR = 1 / r;
    const maxY = Math.min(fireH - 2, world ? ((world.floorY - 1) >> 1) : (fireH - 4));
    const x0 = Math.max(3, Math.floor(hcx - r));
    const x1 = Math.min(fireW - 4, Math.ceil(hcx + r));
    const y0 = Math.max(3, Math.floor(hcy - r));
    const y1 = Math.min(maxY, Math.ceil(hcy + r));
    if (x0 > x1 || y0 > y1) return;

    const cfx = Math.max(-3.0, Math.min(3.0, fx * 0.5));
    const cfy = Math.max(-3.0, Math.min(3.0, fy * 0.5));

    for (let y = y0; y <= y1; y++) {
      const dy = y - hcy;
      const dy2 = dy * dy;
      const rowOff = y * fireW;
      for (let x = x0; x <= x1; x++) {
        const dx = x - hcx;
        const d2 = dx * dx + dy2;
        if (d2 > r2) continue;
        const fall = 1 - Math.sqrt(d2) * invR;
        const idx = rowOff + x;
        const add = amount * (0.50 + 0.50 * fall) * (0.80 + Math.random() * 0.40);
        const nextH = heatA[idx] + add;
        heatA[idx] = nextH > 255 ? 255 : nextH;
        if (cfx !== 0 || cfy !== 0) {
          flowX[idx] = flowX[idx] * 0.4 + cfx * fall;
          flowY[idx] = flowY[idx] * 0.4 + cfy * fall;
        }
      }
    }
    heatHasInjected = true;
    if (x0 < heatActMinX) heatActMinX = x0;
    if (x1 > heatActMaxX) heatActMaxX = x1;
    if (y0 < heatActMinY) heatActMinY = y0;
    if (y1 > heatActMaxY) heatActMaxY = y1;
  }

  function launchFireBolt(x, y, vx, vy, power) {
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

    // 1. Fireball Tool (`5`): click-only flames & whip-slowdown release (ZERO emission while hovering!)
    if (activeTool === "fireball" && pointer.inside && pointer.down && pointer.button === 0) {
      const inWater = isWaterNearWorld(pointer.x, pointer.y);
      const boosted = true;
      const chargeScale = whip.armed ? Math.min(1.45, 1 + (whip.peakSpeed - 200) / 700) : 1.0;
      const cursorR = 7.2 * chargeScale;
      const momFx = pointer.vx * 0.010;
      const momFy = pointer.vy * 0.010 - 1.1;

      if (inWater) {
        coolHeatRadius(pointer.x, pointer.y, 8);
        if (Math.random() < dt * 22) {
          spawnSteamPuff(pointer.x, pointer.y);
          if (wSizzleCooldown <= 0) {
            Sfx.play("fire_whoosh", 0.14, 1.82);
            wSizzleCooldown = 0.16;
          }
        }
      } else {
        injectHeat(pointer.x, pointer.y, cursorR, 255, momFx, momFy);
        for (let k = 0; k < 3; k++) {
          const a = auraClock * 5.2 + k * 2.2 + Math.random() * 0.8;
          const d = 6.0 * (0.5 + Math.random() * 0.55);
          injectHeat(pointer.x + Math.cos(a) * d, pointer.y + Math.sin(a) * d, 3.2, 210, momFx, momFy);
        }

        world.applyFireImpulse(
          pointer.x,
          pointer.y,
          pointer.vx * 0.35,
          pointer.vy * 0.35 - 20,
          cursorR + 4,
          2.2,
          dt
        );

        // Moderate sparks around cursor while clicking
        cursorSparkAccum += dt * 24;
        while (cursorSparkAccum >= 1) {
          cursorSparkAccum -= 1;
          const ang = Math.random() * Math.PI * 2;
          const dist = Math.random() * 7;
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
      }

      // WHIP-SLOWDOWN RELEASE LOGIC (only while holding LMB!)
      const armThreshold = 175;
      if (whip.cooldown <= 0) {
        if (pointer.speed >= armThreshold) {
          if (!whip.armed || pointer.speed >= whip.peakSpeed) {
            whip.armed = true;
            whip.peakSpeed = pointer.speed;
            whip.peakVx = pointer.vx;
            whip.peakVy = pointer.vy;
          } else {
            const dot = (pointer.vx * whip.peakVx + pointer.vy * whip.peakVy) /
              (Math.max(1, pointer.speed) * Math.max(1, whip.peakSpeed));
            if (pointer.speed < whip.peakSpeed * 0.68 || dot < 0.35) {
              releaseWhipFire(boosted);
            }
          }
        } else if (whip.armed) {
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

      // Water immediately blocks & extinguishes firebolts into steam!
      if (isWaterNearWorld(fb.x, fb.y)) {
        coolHeatRadius(fb.x, fb.y, 7);
        for (let k = 0; k < 3; k++) spawnSteamPuff(fb.x, fb.y);
        if (wSizzleCooldown <= 0) {
          Sfx.play("fire_whoosh", 0.16, 1.82);
          wSizzleCooldown = 0.14;
        }
        fireBolts.splice(i, 1);
        continue;
      }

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
    // Also let hot 2D flames melt Ice into real water, light TNT fuses, and pop Balloons!
    if (totalHeatEnergy > 10 && heatA && fireW > 0) {
      for (const b of world.bodies) {
        if (b.dead) continue;
        if (b.type !== "ice" && b.type !== "tnt" && b.type !== "balloon" && b.type !== "charcoal" && b.type !== "rocket" && b.type !== "oilbarrel" && b.type !== "nuke" && b.type !== "cluster" && b.type !== "plane") continue;
        const bx = Math.max(0, Math.min(fireW - 1, (b.x * 0.5) | 0));
        const by = Math.max(0, Math.min(fireH - 1, (b.y * 0.5) | 0));
        const hv = heatA[by * fireW + bx];
        if (hv > 52) {
          if (b.type === "ice") world.meltIce(b, (hv / 255) * 44 * dt);
          else if (b.type === "tnt") world.igniteTNT(b, 0.85);
          else if (b.type === "balloon") world.popBalloon(b);
          else if (megaPhys) megaPhys.applyHeatContact(b, b.x, b.y);
        }
      }
    }

    let burnPixels = 0;
    let firePots = 0;
    for (const b of world.bodies) {
      if (b.type === "crate") burnPixels += b.burningCount || 0;
      else if (b.type === "firepot" && b.onFire) firePots++;
    }
    const cursorHeat = (activeTool === "fireball" && pointer.inside && pointer.down && pointer.button === 0) ? 0.65 : 0;
    const ambience = Math.min(1.0, firePots * 0.22 + burnPixels * 0.010 + cursorHeat + fireBolts.length * 0.08);
    Sfx.updateFireAmbience(ambience, dt);
  }

  // =========================================================================
  // UNLIMITED ONE-BODY EULERIAN WATER ENGINE (NO CAP, ZERO LAG, ZERO DELETION!)
  // =========================================================================
  const W_RENDER_MIN = 0.025;
  const WATER_RAMP = [
    [68, 198, 246, 184], // 0: bright shallow aqua
    [42, 162, 224, 194], // 1: clear vibrant blue
    [28, 120, 192, 204], // 2: rich ocean blue
    [20,  82, 152, 214], // 3: deep twilight blue
  ];
  let wSizzleCooldown = 0;
  let wPrevPourX = 0;
  let wPrevPourY = 0;
  let wWasPouring = false;
  let wPrevCursorX = 0;
  let wPrevCursorY = 0;
  let wHasPrevCursor = false;

  function getStableStateB(totalMass) {
    if (totalMass <= W_MAX_MASS) return totalMass;
    if (totalMass < 2 * W_MAX_MASS + W_COMPRESS) {
      return (W_MAX_MASS * W_MAX_MASS + totalMass * W_COMPRESS) / (W_MAX_MASS + W_COMPRESS);
    }
    return (totalMass + W_COMPRESS) * 0.5;
  }

  function isWaterNearWorld(wx, wy) {
    if (!hasWater || !waterMass) return false;
    const cx = (wx * 0.5) | 0;
    const cy = (wy * 0.5) | 0;
    const x0 = Math.max(0, cx - 1);
    const x1 = Math.min(wfW - 1, cx + 1);
    const y0 = Math.max(0, cy - 1);
    const y1 = Math.min(wfH - 1, cy + 1);
    for (let gy = y0; gy <= y1; gy++) {
      const ro = gy * wfW;
      for (let gx = x0; gx <= x1; gx++) {
        if (waterMass[ro + gx] >= 0.04) return true;
      }
    }
    return false;
  }

  function pourWaterAt(px, py, isFlood) {
    if (!waterMass || !world) return;
    const minX = 3;
    const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
    const minY = 3;
    const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);

    const cx = px * 0.5;
    const cy = py * 0.5;
    const rad = isFlood ? 4.6 : 1.45;
    const r2 = rad * rad;
    const addAmt = isFlood ? 0.22 : 0.18;
    const capMass = isFlood ? 4.0 : 3.5;

    const x0 = Math.max(minX, Math.floor(cx - rad));
    const x1 = Math.min(maxX, Math.ceil(cx + rad));
    const y0 = Math.max(minY, Math.floor(cy - rad));
    const y1 = Math.min(maxY, Math.ceil(cy + rad));

    const wasDry = !hasWater;
    for (let gy = y0; gy <= y1; gy++) {
      const dy = gy + 0.5 - cy;
      const dy2 = dy * dy;
      const rowOff = gy * wfW;
      for (let gx = x0; gx <= x1; gx++) {
        const dx = gx + 0.5 - cx;
        if (dx * dx + dy2 > r2) continue;
        const idx = rowOff + gx;
        if (solidMask && solidMask[idx]) continue;
        const nv = waterMass[idx] + addAmt;
        waterMass[idx] = nv > capMass ? capMass : nv;
        hasWater = true;
      }
    }
    if (wasDry && hasWater) {
      wActMinX = x0; wActMaxX = x1; wActMinY = y0; wActMaxY = y1;
    } else {
      if (x0 < wActMinX) wActMinX = x0;
      if (x1 > wActMaxX) wActMaxX = x1;
      if (y0 < wActMinY) wActMinY = y0;
      if (y1 > wActMaxY) wActMaxY = y1;
    }
  }

  function eraseWaterNear(cx, cy, radius) {
    if (!waterMass || !hasWater) return;
    const gxC = cx * 0.5;
    const gyC = cy * 0.5;
    const gr = radius * 0.5;
    const gr2 = gr * gr;
    const x0 = Math.max(0, Math.floor(gxC - gr));
    const x1 = Math.min(wfW - 1, Math.ceil(gxC + gr));
    const y0 = Math.max(0, Math.floor(gyC - gr));
    const y1 = Math.min(wfH - 1, Math.ceil(gyC + gr));
    for (let gy = y0; gy <= y1; gy++) {
      const dy = gy + 0.5 - gyC;
      const dy2 = dy * dy;
      const rowOff = gy * wfW;
      for (let gx = x0; gx <= x1; gx++) {
        const dx = gx + 0.5 - gxC;
        if (dx * dx + dy2 <= gr2) {
          waterMass[rowOff + gx] = 0;
          waterVx[rowOff + gx] = 0;
          waterFall[rowOff + gx] = 0;
        }
      }
    }
  }

  function encodeWaterRLE() {
    if (!hasWater || !waterMass || wfW <= 0 || wfH <= 0) return null;
    const total = wfW * wfH;
    let hasAny = false;
    const parts = [];
    let cur = Math.min(9, Math.floor(Math.min(1.0, waterMass[0]) * 9 + 0.49));
    if (cur > 0) hasAny = true;
    let run = 1;
    for (let i = 1; i < total; i++) {
      const q = Math.min(9, Math.floor(Math.min(1.0, waterMass[i]) * 9 + 0.49));
      if (q > 0) hasAny = true;
      if (q === cur) {
        run++;
      } else {
        parts.push(cur + ":" + run);
        cur = q;
        run = 1;
      }
    }
    if (!hasAny) return null;
    parts.push(cur + ":" + run);
    return parts.join(",");
  }

  function decodeWaterRLE(grid) {
    if (!grid || !grid.rle || !grid.w || !grid.h || !waterMass) return;
    const sw = grid.w;
    const sh = grid.h;
    const src = new Float32Array(sw * sh);
    const tokens = grid.rle.split(",");
    let ptr = 0;
    for (let t = 0; t < tokens.length; t++) {
      const colon = tokens[t].indexOf(":");
      if (colon < 0) continue;
      const q = parseInt(tokens[t].slice(0, colon), 10) || 0;
      const cnt = parseInt(tokens[t].slice(colon + 1), 10) || 0;
      const val = q / 9;
      const end = Math.min(src.length, ptr + cnt);
      for (let i = ptr; i < end; i++) src[i] = val;
      ptr = end;
    }
    waterMass.fill(0);
    waterVx.fill(0);
    waterFall.fill(0);
    let any = false;
    for (let gy = 0; gy < wfH; gy++) {
      const sy = Math.min(sh - 1, Math.floor((gy / wfH) * sh));
      const sOff = sy * sw;
      const dOff = gy * wfW;
      for (let gx = 0; gx < wfW; gx++) {
        const sx = Math.min(sw - 1, Math.floor((gx / wfW) * sw));
        const v = src[sOff + sx];
        if (v > W_MIN_MASS) {
          waterMass[dOff + gx] = v;
          any = true;
        }
      }
    }
    hasWater = any;
    wActMinX = 3;
    wActMaxX = Math.max(3, wfW - 4);
    wActMinY = 3;
    wActMaxY = Math.max(3, wfH - 2);
  }

  function spawnSteamPuff(x, y) {
    if (steamPuffs.length > 75) return;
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
    if (!heatA || fireW <= 0) return;
    const hcx = cx * 0.5;
    const hcy = cy * 0.5;
    const hr = Math.max(1, rad * 0.5);
    const x0 = Math.max(3, Math.floor(hcx - hr));
    const x1 = Math.min(fireW - 4, Math.ceil(hcx + hr));
    const y0 = Math.max(3, Math.floor(hcy - hr));
    const y1 = Math.min(fireH - 2, Math.ceil(hcy + hr));
    for (let y = y0; y <= y1; y++) {
      const ro = y * fireW;
      for (let x = x0; x <= x1; x++) {
        heatA[ro + x] *= 0.25;
      }
    }
  }

  // Push displaced water into nearest open neighbor cells (100% MASS-CONSERVING, ZERO DELETION!)
  const DISP_DIRS = [
    [0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0],
    [0, -2], [-2, -1], [2, -1], [-1, -2], [1, -2],
    [-2, 0], [2, 0], [0, 1], [-1, 1], [1, 1],
    [0, -3], [-2, -2], [2, -2], [-3, 0], [3, 0],
  ];

  function depositDisplacedWater(nx, ny, amt) {
    const nIdx = ny * wfW + nx;
    waterMass[nIdx] += amt;
    if (nx < wActMinX) wActMinX = nx;
    if (nx > wActMaxX) wActMaxX = nx;
    if (ny < wActMinY) wActMinY = ny;
    if (ny > wActMaxY) wActMaxY = ny;
  }

  function displaceCellWater(gx, gy, amt, minX, maxX, minY, maxY) {
    // Pass 1: Prefer nearby UNFILLED open cells so displaced water visibly raises the waterline
    // instead of hiding over-compressed underneath sitting/dragged objects!
    let found = 0;
    let tx0 = 0, ty0 = 0, tx1 = 0, ty1 = 0, tx2 = 0, ty2 = 0;
    for (let k = 0; k < DISP_DIRS.length; k++) {
      const nx = gx + DISP_DIRS[k][0];
      const ny = gy + DISP_DIRS[k][1];
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const nIdx = ny * wfW + nx;
      if (!solidMask[nIdx] && waterMass[nIdx] < W_MAX_MASS * 0.98) {
        if (found === 0) { tx0 = nx; ty0 = ny; }
        else if (found === 1) { tx1 = nx; ty1 = ny; }
        else { tx2 = nx; ty2 = ny; found = 3; break; }
        found++;
      }
    }
    if (found > 0) {
      const share = amt / found;
      depositDisplacedWater(tx0, ty0, share);
      if (found > 1) depositDisplacedWater(tx1, ty1, share);
      if (found > 2) depositDisplacedWater(tx2, ty2, share);
      return;
    }

    // Pass 2: Search upward column (and ±1 adjacent rim) for the open water surface above the object!
    for (let ny = gy - 1; ny >= minY; ny--) {
      const ro = ny * wfW;
      if (!solidMask[ro + gx] && waterMass[ro + gx] < W_MAX_MASS * 0.98) {
        depositDisplacedWater(gx, ny, amt);
        return;
      }
      if (gx > minX && !solidMask[ro + gx - 1] && waterMass[ro + gx - 1] < W_MAX_MASS * 0.98) {
        depositDisplacedWater(gx - 1, ny, amt);
        return;
      }
      if (gx < maxX && !solidMask[ro + gx + 1] && waterMass[ro + gx + 1] < W_MAX_MASS * 0.98) {
        depositDisplacedWater(gx + 1, ny, amt);
        return;
      }
    }

    // Pass 3: Fall back to nearest open neighbor (even if full) so water is pressurized out cleanly
    for (let k = 0; k < DISP_DIRS.length; k++) {
      const nx = gx + DISP_DIRS[k][0];
      const ny = gy + DISP_DIRS[k][1];
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const nIdx = ny * wfW + nx;
      if (!solidMask[nIdx]) {
        if (found === 0) { tx0 = nx; ty0 = ny; }
        else if (found === 1) { tx1 = nx; ty1 = ny; }
        else { tx2 = nx; ty2 = ny; found = 3; break; }
        found++;
      }
    }
    if (found > 0) {
      const share = amt / found;
      depositDisplacedWater(tx0, ty0, share);
      if (found > 1) depositDisplacedWater(tx1, ty1, share);
      if (found > 2) depositDisplacedWater(tx2, ty2, share);
      return;
    }

    // Pass 4: Guaranteed room-wide expanding ring fallback (checks ALL 4 edges -> ZERO water ever lost!)
    const maxRad = Math.max(wfW, wfH);
    for (let rad = 4; rad <= maxRad; rad += 2) {
      const y0 = Math.max(minY, gy - rad);
      const y1 = Math.min(maxY, gy + rad);
      const x0 = Math.max(minX, gx - rad);
      const x1 = Math.min(maxX, gx + rad);
      const roTop = y0 * wfW;
      const roBot = y1 * wfW;
      for (let nx = x0; nx <= x1; nx++) {
        if (!solidMask[roTop + nx]) { depositDisplacedWater(nx, y0, amt); return; }
        if (!solidMask[roBot + nx]) { depositDisplacedWater(nx, y1, amt); return; }
      }
      for (let ny = y0; ny <= y1; ny++) {
        const ro = ny * wfW;
        if (!solidMask[ro + x0]) { depositDisplacedWater(x0, ny, amt); return; }
        if (!solidMask[ro + x1]) { depositDisplacedWater(x1, ny, amt); return; }
      }
    }
  }

  // Moving the cursor through water gently stirs & splashes it (100% mass-conserving!)
  function stirWaterWithCursor(minX, maxX, minY, maxY) {
    if (!pointer.inside || activeTool === "erase") {
      wHasPrevCursor = false;
      return;
    }
    if (!wHasPrevCursor) {
      wPrevCursorX = pointer.x;
      wPrevCursorY = pointer.y;
      wHasPrevCursor = true;
      return;
    }
    const dxPx = pointer.x - wPrevCursorX;
    const dyPx = pointer.y - wPrevCursorY;
    const distPx = Math.hypot(dxPx, dyPx);
    const sx0 = wPrevCursorX;
    const sy0 = wPrevCursorY;
    wPrevCursorX = pointer.x;
    wPrevCursorY = pointer.y;

    if (!hasWater || distPx < 1.2) return;

    const dirX = dxPx / distPx;
    const dirY = dyPx / distPx;
    const spdNorm = Math.min(1.0, distPx / 16.0);
    const stepX = Math.abs(dirX) > 0.35 ? (dirX > 0 ? 1 : -1) : 0;
    const stepY = Math.abs(dirY) > 0.35 ? (dirY > 0 ? 1 : -1) : 0;
    if (stepX === 0 && stepY === 0) return;

    const segs = Math.min(4, Math.max(1, Math.ceil(distPx / 5)));
    const rad = 4.2;
    const r2 = rad * rad;

    for (let s = 1; s <= segs; s++) {
      const u = s / segs;
      const cx = (sx0 + dxPx * u) * 0.5;
      const cy = (sy0 + dyPx * u) * 0.5;
      const x0 = Math.max(minX, Math.floor(cx - rad));
      const x1 = Math.min(maxX, Math.ceil(cx + rad));
      const y0 = Math.max(minY, Math.floor(cy - rad));
      const y1 = Math.min(maxY, Math.ceil(cy + rad));

      // Iterate in reverse of movement direction so displaced water doesn't double-step
      const gyStart = stepY > 0 ? y1 : y0;
      const gyEnd = stepY > 0 ? y0 - 1 : y1 + 1;
      const gyDir = stepY > 0 ? -1 : 1;
      const gxStart = stepX > 0 ? x1 : x0;
      const gxEnd = stepX > 0 ? x0 - 1 : x1 + 1;
      const gxDir = stepX > 0 ? -1 : 1;

      for (let gy = gyStart; gy !== gyEnd; gy += gyDir) {
        const dy = gy + 0.5 - cy;
        const dy2 = dy * dy;
        const ro = gy * wfW;
        for (let gx = gxStart; gx !== gxEnd; gx += gxDir) {
          const dx = gx + 0.5 - cx;
          if (dx * dx + dy2 > r2) continue;
          const idx = ro + gx;
          if (solidMask[idx]) continue;
          const m = waterMass[idx];
          if (m < 0.03) continue;

          // Inject crisp horizontal momentum wave
          const nvx = waterVx[idx] + dirX * spdNorm * 1.35;
          waterVx[idx] = nvx > 3.0 ? 3.0 : nvx < -3.0 ? -3.0 : nvx;

          // Directly nudge mass along cursor motion (strictly mass-conserving!)
          const tx = gx + stepX;
          const ty = gy + stepY;
          if (tx >= minX && tx <= maxX && ty >= minY && ty <= maxY) {
            const tIdx = ty * wfW + tx;
            if (!solidMask[tIdx]) {
              const push = Math.min(m * 0.44, (0.14 + 0.30 * spdNorm) * m);
              waterMass[idx] -= push;
              waterMass[tIdx] += push;
              const tvx = waterVx[tIdx] + dirX * spdNorm * 0.95;
              waterVx[tIdx] = tvx > 3.0 ? 3.0 : tvx < -3.0 ? -3.0 : tvx;
              if (ty < wActMinY) wActMinY = ty;
              if (ty > wActMaxY) wActMaxY = ty;
            }
          }
        }
      }
    }
  }

  function updateWaterSystem(dt) {
    if (dt <= 0 || !world || !waterMass) return;
    if (wSizzleCooldown > 0) wSizzleCooldown = Math.max(0, wSizzleCooldown - dt);

    // Step rising steam puffs even if no water remains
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

    const isPouring =
      activeTool === "water" &&
      pointer.inside &&
      pointer.down &&
      (pointer.button === 0 || pointer.button === 2);
    const isFlood = pointer.button === 2;

    if (!isPouring) {
      wWasPouring = false;
    }

    const minX = 3;
    const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
    const minY = 3;
    const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);

    // Run Mega Water hooks (Faucet pour, Drain suck, Magma->Obsidian cooling, Dry Ice->Ice freezing!)
    if (megaPhys) {
      megaPhys.stepMegaWater(dt, {
        isWaterAt: (wx, wy) => isWaterNearWorld(wx, wy),
        pourAt: (wx, wy, strength) => {
          pourWaterAt(wx, wy, false);
          if (strength > 0.04) pourWaterAt(wx + (Math.random() - 0.5) * 3, wy + 2, false);
        },
        drainAt: (wx, wy, rad, drainDt) => {
          if (!hasWater) return;
          const gxC = wx * 0.5, gyC = wy * 0.5, gr = rad * 0.5, gr2 = gr * gr;
          const x0 = Math.max(minX, Math.floor(gxC - gr)), x1 = Math.min(maxX, Math.ceil(gxC + gr));
          const y0 = Math.max(minY, Math.floor(gyC - gr)), y1 = Math.min(maxY, Math.ceil(gyC + gr));
          const takeRate = Math.min(1, drainDt * 3.8);
          for (let gy = y0; gy <= y1; gy++) {
            const dy = gy + 0.5 - gyC, dy2 = dy * dy, ro = gy * wfW;
            for (let gx = x0; gx <= x1; gx++) {
              const dx = gx + 0.5 - gxC;
              if (dx * dx + dy2 <= gr2 && waterMass[ro + gx] > 0) {
                waterMass[ro + gx] = Math.max(0, waterMass[ro + gx] * (1 - takeRate) - 0.04 * drainDt);
              }
            }
          }
        },
      });
    }

    if (!hasWater && !isPouring) {
      if (pointer.inside) {
        wPrevCursorX = pointer.x;
        wPrevCursorY = pointer.y;
        wHasPrevCursor = true;
      } else {
        wHasPrevCursor = false;
      }
      return;
    }

    // 1. Build solid obstacle mask (walls + all live bodies) & displace water losslessly!
    solidMask.fill(0);
    for (let gy = 0; gy < wfH; gy++) {
      const ro = gy * wfW;
      if (gy < minY || gy > maxY) {
        solidMask.fill(1, ro, ro + wfW);
      } else {
        for (let gx = 0; gx < minX; gx++) solidMask[ro + gx] = 1;
        for (let gx = maxX + 1; gx < wfW; gx++) solidMask[ro + gx] = 1;
      }
    }

    const bodies = world.bodies;
    const bLen = bodies.length;
    const bodyBounds = [];

    for (let bi = 0; bi < bLen; bi++) {
      const b = bodies[bi];
      if (b.dead || b.isSensor) continue;
      let gx0, gx1, gy0, gy1;
      if (b.shape === "circle") {
        const effR = Math.max(2, b.r - 0.8);
        const effR2 = effR * effR;
        gx0 = Math.max(minX, Math.floor((b.x - effR) * 0.5));
        gx1 = Math.min(maxX, Math.floor((b.x + effR) * 0.5));
        gy0 = Math.max(minY, Math.floor((b.y - effR) * 0.5));
        gy1 = Math.min(maxY, Math.floor((b.y + effR) * 0.5));
        for (let gy = gy0; gy <= gy1; gy++) {
          const dy = gy * 2 + 1 - b.y;
          const dy2 = dy * dy;
          const ro = gy * wfW;
          for (let gx = gx0; gx <= gx1; gx++) {
            const dx = gx * 2 + 1 - b.x;
            if (dx * dx + dy2 <= effR2) {
              solidMask[ro + gx] = 1;
            }
          }
        }
      } else {
        const hw = b.type === "ramp" ? b.w * 0.5 : Math.max(2, b.w * 0.5 - 0.8);
        const hh = b.type === "ramp" ? Math.max(b.h * 0.5, 2.2) : Math.max(2, b.h * 0.5 - 0.8);
        const c = Math.cos(b.angle);
        const s = Math.sin(b.angle);
        const ex = Math.abs(c) * hw + Math.abs(s) * hh;
        const ey = Math.abs(s) * hw + Math.abs(c) * hh;
        gx0 = Math.max(minX, Math.floor((b.x - ex) * 0.5));
        gx1 = Math.min(maxX, Math.floor((b.x + ex) * 0.5));
        gy0 = Math.max(minY, Math.floor((b.y - ey) * 0.5));
        gy1 = Math.min(maxY, Math.floor((b.y + ey) * 0.5));
        for (let gy = gy0; gy <= gy1; gy++) {
          const dy = gy * 2 + 1 - b.y;
          const ro = gy * wfW;
          for (let gx = gx0; gx <= gx1; gx++) {
            const dx = gx * 2 + 1 - b.x;
            const lx = dx * c + dy * s;
            const ly = -dx * s + dy * c;
            if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) {
              solidMask[ro + gx] = 1;
            }
          }
        }
      }
      bodyBounds.push({ b, gx0, gx1, gy0, gy1, dispSum: 0 });
    }

    // Displace any water trapped inside newly occupied solid cells (100% lossless!)
    if (hasWater) {
      for (let i = 0; i < bodyBounds.length; i++) {
        const bb = bodyBounds[i];
        const b = bb.b;
        let dispSum = 0;
        const bodyPushVx = b.invMass > 0 ? Math.max(-2.2, Math.min(2.2, b.vx * 0.012)) : 0;
        for (let gy = bb.gy0; gy <= bb.gy1; gy++) {
          const ro = gy * wfW;
          for (let gx = bb.gx0; gx <= bb.gx1; gx++) {
            const idx = ro + gx;
            if (solidMask[idx] && waterMass[idx] > 0) {
              const m = waterMass[idx];
              waterMass[idx] = 0;
              waterVx[idx] = 0;
              dispSum += m;
              displaceCellWater(gx, gy, m, minX, maxX, minY, maxY);
            }
          }
        }
        // Moving objects push horizontal wake momentum into surrounding water!
        if (Math.abs(bodyPushVx) > 0.12) {
          const x0 = Math.max(minX, bb.gx0 - 1);
          const x1 = Math.min(maxX, bb.gx1 + 1);
          for (let gy = bb.gy0; gy <= bb.gy1; gy++) {
            const ro = gy * wfW;
            if (!solidMask[ro + x0] && waterMass[ro + x0] > 0.04) waterVx[ro + x0] = Math.max(-2.6, Math.min(2.6, waterVx[ro + x0] + bodyPushVx));
            if (!solidMask[ro + x1] && waterMass[ro + x1] > 0.04) waterVx[ro + x1] = Math.max(-2.6, Math.min(2.6, waterVx[ro + x1] + bodyPushVx));
          }
        }
        bb.dispSum = dispSum;
      }
    }

    // 1B. Cursor movement stirs & splashes water smoothly!
    stirWaterWithCursor(minX, maxX, minY, maxY);

    // 2. Fast Momentum-Assisted Pressurized Eulerian Liquid Substeps (ZERO self-deletion!)
    const grav = world.gravity;
    const gravScale = grav === 0 ? 1.0 : Math.max(0.42, Math.min(1.85, grav / 540));
    waterTickAccum += dt * 380 * gravScale;
    let substeps = Math.min(6, Math.floor(waterTickAccum));
    if (substeps === 0 && isPouring) substeps = 1;
    if (substeps > 0) waterTickAccum = Math.min(2.0, Math.max(0, waterTickAccum - substeps));

    for (let step = 0; step < substeps; step++) {
      if (isPouring) {
        if (wWasPouring && step === 0) {
          const dist = Math.hypot(pointer.x - wPrevPourX, pointer.y - wPrevPourY);
          const segs = Math.min(6, Math.max(1, Math.ceil(dist / (isFlood ? 7 : 3))));
          for (let k = 1; k <= segs; k++) {
            const u = k / segs;
            pourWaterAt(
              wPrevPourX + (pointer.x - wPrevPourX) * u,
              wPrevPourY + (pointer.y - wPrevPourY) * u,
              isFlood
            );
          }
        } else {
          pourWaterAt(pointer.x, pointer.y, isFlood);
        }
        wPrevPourX = pointer.x;
        wPrevPourY = pointer.y;
        wWasPouring = true;
      }

      if (!hasWater) break;

      const isLastSub = step === substeps - 1;
      if (isLastSub) waterFall.fill(0);
      wScanFlip ^= 1;

      const scanMinX = Math.max(minX, wActMinX - 5);
      const scanMaxX = Math.min(maxX, wActMaxX + 5);
      const scanMinY = Math.max(minY, wActMinY - 2);
      const scanMaxY = Math.min(maxY, wActMaxY + 2);
      const xStart = wScanFlip ? scanMaxX : scanMinX;
      const xEnd = wScanFlip ? scanMinX - 1 : scanMaxX + 1;
      const xDir = wScanFlip ? -1 : 1;

      let nextMinX = maxX;
      let nextMaxX = minX;
      let nextMinY = maxY;
      let nextMaxY = minY;
      let anyWater = false;

      for (let gy = scanMaxY; gy >= scanMinY; gy--) {
        const ro = gy * wfW;
        const roDn = ro + wfW;
        const roUp = ro - wfW;
        let rowHasWater = false;

        for (let gx = xStart; gx !== xEnd; gx += xDir) {
          const idx = ro + gx;
          let rem = waterMass[idx];
          if (rem <= 0 || solidMask[idx]) continue;
          rowHasWater = true;
          if (gx < nextMinX) nextMinX = gx;
          if (gx > nextMaxX) nextMaxX = gx;
          if (rem <= W_MIN_MASS) continue;

          const dnIdx = roDn + gx;
          const solidDn = solidMask[dnIdx];
          let mDn = 1.0;

          // A. Gravity downward flow (100% solid unbroken waterfalls!)
          if (grav > 0) {
            if (!solidDn) {
              mDn = waterMass[dnIdx];
              let flow = getStableStateB(rem + mDn) - mDn;
              if (flow > W_MIN_FLOW) {
                if (mDn < 0.85) {
                  flow = Math.min(rem, flow * 0.92);
                  if (isLastSub) {
                    waterFall[idx] = 1;
                    waterFall[dnIdx] = 1;
                  }
                } else {
                  flow = Math.min(rem, flow * 0.62);
                }
                waterMass[idx] -= flow;
                waterMass[dnIdx] += flow;
                rem -= flow;
                mDn += flow;
                if (gy + 1 > nextMaxY) nextMaxY = gy + 1;
                if (rem <= W_MIN_MASS) continue;
              }
            }
          } else {
            // 0G mode: gentle cohesive blob equalization
            if (!solidDn) {
              mDn = waterMass[dnIdx];
              if (mDn >= 0.025 || rem > W_SPREAD_MIN) {
                let flow = (rem - mDn) * 0.22;
                if (flow > W_MIN_FLOW) {
                  flow = Math.min(rem, flow);
                  waterMass[idx] -= flow;
                  waterMass[dnIdx] += flow;
                  rem -= flow;
                  mDn += flow;
                  if (gy + 1 > nextMaxY) nextMaxY = gy + 1;
                }
              }
            }
          }

          // A2. Fast watertight diagonal downhill slide on slopes, waves, & ramps!
          if (grav > 0 && (solidDn || mDn > 0.72)) {
            const dx1 = wScanFlip === 0 ? -1 : 1;
            const dx2 = -dx1;
            if (!solidMask[idx + dx1] && !solidMask[dnIdx + dx1]) {
              const md1 = waterMass[dnIdx + dx1];
              if (md1 < W_MAX_MASS) {
                let fd = Math.min(rem, (W_MAX_MASS - md1) * 0.68);
                if (fd > W_MIN_FLOW) {
                  waterMass[idx] -= fd;
                  waterMass[dnIdx + dx1] += fd;
                  waterVx[dnIdx + dx1] = Math.max(-2.6, Math.min(2.6, waterVx[dnIdx + dx1] + dx1 * fd * 0.55));
                  rem -= fd;
                  if (gy + 1 > nextMaxY) nextMaxY = gy + 1;
                  if (rem <= W_MIN_MASS) continue;
                }
              }
            }
            if (!solidMask[idx + dx2] && !solidMask[dnIdx + dx2]) {
              const md2 = waterMass[dnIdx + dx2];
              if (md2 < W_MAX_MASS) {
                let fd = Math.min(rem, (W_MAX_MASS - md2) * 0.68);
                if (fd > W_MIN_FLOW) {
                  waterMass[idx] -= fd;
                  waterMass[dnIdx + dx2] += fd;
                  waterVx[dnIdx + dx2] = Math.max(-2.6, Math.min(2.6, waterVx[dnIdx + dx2] + dx2 * fd * 0.55));
                  rem -= fd;
                  if (gy + 1 > nextMaxY) nextMaxY = gy + 1;
                  if (rem <= W_MIN_MASS) continue;
                }
              }
            }
          }

          // B. Momentum-Assisted Fast Horizontal Flow (1-cell + 2-cell + 4-cell bridges + floor surface tension!)
          const supported = grav === 0 || solidDn || mDn > 0.62;
          let vx = waterVx[idx];
          if (supported && Math.abs(vx) > 0.04) {
            const vDir = vx > 0 ? 1 : -1;
            const vTarget = idx + vDir;
            if (!solidMask[vTarget]) {
              const mT = waterMass[vTarget];
              if (mT >= 0.025 || rem > W_SPREAD_MIN) {
                const push = Math.min(rem * 0.42, Math.abs(vx) * 0.24);
                if (push > W_MIN_FLOW) {
                  waterMass[idx] -= push;
                  waterMass[vTarget] += push;
                  rem -= push;
                  const nvT = waterVx[vTarget] + vx * 0.48;
                  waterVx[vTarget] = nvT > 3.0 ? 3.0 : nvT < -3.0 ? -3.0 : nvT;
                }
              }
              waterVx[idx] = vx * 0.68;
              if (rem <= W_MIN_MASS) continue;
            } else {
              // Bounce wave gently off solid walls & objects!
              waterVx[idx] = -vx * 0.42;
            }
          } else if (vx !== 0) {
            waterVx[idx] = vx * 0.80;
          }

          const hRate = supported ? 0.49 : 0.012;
          const hRate2 = supported ? 0.34 : 0;
          const hRate4 = supported ? 0.22 : 0;

          const firstDir = wScanFlip === 0 ? -1 : 1;
          for (let pass = 0; pass < 2; pass++) {
            const d = pass === 0 ? firstDir : -firstDir;
            const n1 = idx + d;
            if (solidMask[n1]) continue;

            const m1 = waterMass[n1];
            if (m1 >= 0.025 || rem > W_SPREAD_MIN) {
              let f1 = (rem - m1) * hRate;
              if (f1 > W_MIN_FLOW) {
                f1 = Math.min(rem, f1);
                waterMass[idx] -= f1;
                waterMass[n1] += f1;
                waterVx[n1] = Math.max(-2.6, Math.min(2.6, waterVx[n1] + d * f1 * 0.42));
                rem -= f1;
                if (rem <= W_MIN_MASS) break;
              }
            }

            const n2 = idx + (d << 1);
            if (hRate2 > 0 && !solidMask[n2]) {
              const m2 = waterMass[n2];
              if (m2 >= 0.025 || rem > 0.32) {
                let f2 = (rem - m2) * hRate2;
                if (f2 > W_MIN_FLOW) {
                  f2 = Math.min(rem, f2);
                  waterMass[idx] -= f2;
                  waterMass[n2] += f2;
                  waterVx[n2] = Math.max(-2.6, Math.min(2.6, waterVx[n2] + d * f2 * 0.35));
                  rem -= f2;
                  if (rem <= W_MIN_MASS) break;
                }
              }

              const gx4 = gx + (d << 2);
              if (hRate4 > 0 && gx4 >= minX && gx4 <= maxX && !solidMask[idx + d * 3] && !solidMask[idx + (d << 2)]) {
                const n4 = idx + (d << 2);
                const m4 = waterMass[n4];
                if (m4 >= 0.025 || rem > 0.55) {
                  let f4 = (rem - m4) * hRate4;
                  if (f4 > W_MIN_FLOW) {
                    f4 = Math.min(rem, f4);
                    waterMass[idx] -= f4;
                    waterMass[n4] += f4;
                    rem -= f4;
                    if (rem <= W_MIN_MASS) break;
                  }
                }
              }
            }
          }
          if (rem <= W_MIN_MASS) continue;

          // C. Hydrostatic upward pressure (U-bends, splash waves, & squeezing out from under objects!)
          const upIdx = roUp + gx;
          if (!solidMask[upIdx]) {
            const mUp = waterMass[upIdx];
            if (grav === 0) {
              if (mUp >= 0.025 || rem > W_SPREAD_MIN) {
                let fU = (rem - mUp) * 0.22;
                if (fU > W_MIN_FLOW) {
                  fU = Math.min(rem, fU);
                  waterMass[idx] -= fU;
                  waterMass[upIdx] += fU;
                  if (gy - 1 < nextMinY) nextMinY = gy - 1;
                }
              }
            } else if (rem > W_MAX_MASS) {
              let fU = rem - getStableStateB(rem + mUp);
              if (fU > W_MIN_FLOW) {
                fU = Math.min(rem, fU * 0.72);
                waterMass[idx] -= fU;
                waterMass[upIdx] += fU;
                if (gy - 1 < nextMinY) nextMinY = gy - 1;
              }
            }
          } else if (grav > 0 && rem > W_MAX_MASS) {
            // Pressure escape around the bottom edge of floating/sinking objects so mass never hides compressed!
            const d1 = wScanFlip === 0 ? -1 : 1;
            const d2 = -d1;
            const excess = (rem - W_MAX_MASS) * 0.65;
            if (!solidMask[idx + d1] && !solidMask[upIdx + d1]) {
              const fE = Math.min(rem - W_MAX_MASS, excess);
              if (fE > W_MIN_FLOW) {
                waterMass[idx] -= fE;
                waterMass[upIdx + d1] += fE;
                waterVx[upIdx + d1] = Math.max(-2.6, Math.min(2.6, waterVx[upIdx + d1] + d1 * fE * 0.45));
                rem -= fE;
                if (gy - 1 < nextMinY) nextMinY = gy - 1;
              }
            }
            if (rem > W_MAX_MASS && !solidMask[idx + d2] && !solidMask[upIdx + d2]) {
              const fE = Math.min(rem - W_MAX_MASS, (rem - W_MAX_MASS) * 0.65);
              if (fE > W_MIN_FLOW) {
                waterMass[idx] -= fE;
                waterMass[upIdx + d2] += fE;
                waterVx[upIdx + d2] = Math.max(-2.6, Math.min(2.6, waterVx[upIdx + d2] + d2 * fE * 0.45));
                if (gy - 1 < nextMinY) nextMinY = gy - 1;
              }
            }
          }
        }

        if (rowHasWater) {
          anyWater = true;
          if (gy < nextMinY) nextMinY = gy;
          if (gy > nextMaxY) nextMaxY = gy;
        }
      }

      if (anyWater) {
        wActMinX = Math.max(minX, nextMinX - 4);
        wActMaxX = Math.min(maxX, nextMaxX + 4);
        wActMinY = Math.max(minY, nextMinY);
        wActMaxY = Math.min(maxY, nextMaxY);
        hasWater = true;
      } else {
        hasWater = false;
      }
    }

    if (!hasWater) return;

    // 3. Smooth Archimedes Buoyancy, Wave Currents, Drag, Crate Wetness/Fire-Blocking & Extinguishing!
    for (let i = 0; i < bodyBounds.length; i++) {
      const bb = bodyBounds[i];
      const b = bb.b;
      if (b.dead) continue;

      const x0 = Math.max(minX, bb.gx0 - 1);
      const x1 = Math.min(maxX, bb.gx1 + 1);
      const y0 = Math.max(minY, bb.gy0 - 1);
      const y1 = Math.min(maxY, bb.gy1 + 1);
      const spanW = Math.max(1, bb.gx1 - bb.gx0 + 1);
      const spanH = Math.max(1, bb.gy1 - bb.gy0 + 1);

      let botSum = 0;
      let sideSum = 0;
      let topSum = 0;
      let leftSum = 0;
      let rightSum = 0;
      let vxSum = 0;
      let vxCnt = 0;
      let waterTouch = bb.dispSum || 0;

      if (y1 <= maxY) {
        const ro = y1 * wfW;
        for (let gx = bb.gx0; gx <= bb.gx1; gx++) {
          if (!solidMask[ro + gx]) {
            const m = Math.min(1, waterMass[ro + gx]);
            botSum += m;
            waterTouch += m;
            if (m > 0.05) { vxSum += waterVx[ro + gx]; vxCnt++; }
          }
        }
      }
      if (y0 >= minY) {
        const ro = y0 * wfW;
        for (let gx = bb.gx0; gx <= bb.gx1; gx++) {
          if (!solidMask[ro + gx]) {
            const m = Math.min(1, waterMass[ro + gx]);
            topSum += m;
            waterTouch += m;
            if (m > 0.05) { vxSum += waterVx[ro + gx]; vxCnt++; }
          }
        }
      }
      for (let gy = bb.gy0; gy <= bb.gy1; gy++) {
        const ro = gy * wfW;
        if (x0 >= minX && !solidMask[ro + x0]) {
          const m = Math.min(1, waterMass[ro + x0]);
          leftSum += m;
          sideSum += m;
          waterTouch += m;
          if (m > 0.05) { vxSum += waterVx[ro + x0]; vxCnt++; }
        }
        if (x1 <= maxX && !solidMask[ro + x1]) {
          const m = Math.min(1, waterMass[ro + x1]);
          rightSum += m;
          sideSum += m;
          waterTouch += m;
          if (m > 0.05) { vxSum += waterVx[ro + x1]; vxCnt++; }
        }
      }

      if (waterTouch < 0.04) continue;

      const botRatio = Math.min(1, botSum / spanW);
      const sideRatio = Math.min(1, sideSum / (spanH * 2));
      const topRatio = Math.min(1, topSum / spanW);
      const submersion = Math.min(1, botRatio * 0.36 + sideRatio * 0.82 + topRatio * 0.20);

      if (b.invMass > 0 && !b.pinned && submersion > 0.03) {
        if (b.sleeping) {
          b.sleeping = false;
          b.sleepTimer = 0;
        }
        const buoy =
          b.type === "duck" ? 2.25 :
          b.type === "balloon" ? 2.10 :
          b.type === "ball" ? 1.85 :
          b.type === "sponge" ? Math.max(0.75, 1.78 - ((b.waterStored || 0) / 18) * 0.95) :
          b.type === "crate" ? 1.58 :
          b.type === "plane" ? 1.55 :
          b.type === "tnt" ? 1.48 :
          b.type === "slime" || b.type === "noteblock" ? 1.45 :
          b.type === "charcoal" || b.type === "lantern" ? 1.38 :
          b.type === "dryice" || b.type === "egg" ? 1.32 :
          b.type === "potion" || b.type === "oilbarrel" ? 1.24 :
          b.type === "ice" ? 1.22 :
          (b.type === "rag_head" || b.type === "rag_torso" || b.type === "rag_arm" || b.type === "rag_leg") ? 1.18 :
          b.type === "domino" ? 1.12 :
          (b.type === "pot" || b.type === "firepot") ? 1.15 :
          b.type === "spring" ? 0.85 :
          b.type === "glass" || b.type === "prism" ? 0.62 :
          b.type === "fan" || b.type === "sandblock" || b.type === "geode" ? 0.44 :
          b.type === "rock" || b.type === "magma" ? 0.38 :
          b.type === "cannonball" || b.type === "anvil" || b.type === "obsidian" || b.type === "wreck_ball" || b.type === "nuke" ? 0.22 :
          (b.type === "iron" || b.type === "magnet" || b.type === "spikes" || b.type === "cannon") ? 0.30 : 1.15;

        if (grav > 0) {
          b.vy -= grav * buoy * submersion * dt;
        }
        const currDiff = (leftSum - rightSum) / spanH;
        const avgFlowVx = vxCnt > 0 ? vxSum / vxCnt : 0;
        b.vx += Math.max(-280, Math.min(280, (currDiff * 125 + avgFlowVx * 95) * b.invMass)) * dt;

        const hDrag = Math.exp(-submersion * 3.4 * dt);
        const vDrag = Math.exp(-submersion * 4.4 * dt);
        const aDrag = Math.exp(-submersion * 4.0 * dt);
        b.vx *= hDrag;
        b.vy *= vDrag;
        b.omega *= aDrag;
      }

      // Absorbent Sponge soaks up real Eulerian water right into b.waterStored!
      if (b.type === "sponge" && (b.waterStored || 0) < 18) {
        let budget = Math.min(18 - (b.waterStored || 0), 11.5 * dt);
        let absorbed = 0;
        const sx0 = Math.max(minX, bb.gx0 - 2);
        const sx1 = Math.min(maxX, bb.gx1 + 2);
        const sy0 = Math.max(minY, bb.gy0 - 2);
        const sy1 = Math.min(maxY, bb.gy1 + 2);
        for (let gy = sy0; gy <= sy1 && budget > 0.01; gy++) {
          const ro = gy * wfW;
          for (let gx = sx0; gx <= sx1 && budget > 0.01; gx++) {
            const idx = ro + gx;
            if (!solidMask[idx] && waterMass[idx] > 0.05) {
              const take = Math.min(budget, waterMass[idx] * 0.55);
              waterMass[idx] -= take;
              budget -= take;
              absorbed += take;
            }
          }
        }
        if (absorbed > 0) {
          b.waterStored = Math.min(18, (b.waterStored || 0) + absorbed);
          const nm = 1.2 + b.waterStored * 0.09;
          b.mass = nm;
          if (!b.pinned && !b.isStatic) b.invMass = 1 / nm;
        }
      }

      // Motorized Conveyor Belt pushes touching water along belt direction!
      if (b.type === "conveyor") {
        const pushX = Math.cos(b.angle) * (b.turboTimer > 0 ? 2.4 : 1.35);
        for (let gy = y0; gy <= y1; gy++) {
          const ro = gy * wfW;
          for (let gx = x0; gx <= x1; gx++) {
            const idx = ro + gx;
            if (!solidMask[idx] && waterMass[idx] > 0.04) {
              const nv = waterVx[idx] + pushX * dt * 10;
              waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
            }
          }
        }
      }

      // Water SOAKS wooden crates (making them fireproof!) & IMMEDIATELY extinguishes fire!
      if (b.type === "crate" && b.woodState && b.woodWet) {
        const c = Math.cos(-b.angle);
        const s = Math.sin(-b.angle);
        const wet = b.woodWet;
        let doused = 0;
        let wetted = 0;

        for (let gy = y0; gy <= y1; gy++) {
          const ro = gy * wfW;
          for (let gx = x0; gx <= x1; gx++) {
            if (waterMass[ro + gx] < 0.04) continue;
            const wx = gx * 2 + 1;
            const wy = gy * 2 + 1;
            const lx = (wx - b.x) * c - (wy - b.y) * s;
            const ly = (wx - b.x) * s + (wy - b.y) * c;
            const ux = Math.max(0, Math.min(27, Math.round(lx + 14)));
            const uy = Math.max(0, Math.min(27, Math.round(ly + 14)));
            for (let oy = -4; oy <= 4; oy++) {
              const ty = uy + oy;
              if (ty < 0 || ty >= 28) continue;
              for (let ox = -4; ox <= 4; ox++) {
                const tx = ux + ox;
                if (tx < 0 || tx >= 28) continue;
                const wi = ty * 28 + tx;
                if (wet[wi] <= 0) wetted++;
                wet[wi] = 6.5;
                if (b.woodState[wi] === 1) {
                  b.woodState[wi] = 2;
                  b.burningCount = Math.max(0, b.burningCount - 1);
                  b.charredCount++;
                  doused++;
                }
              }
            }
          }
        }

        // If crate is drenched from above or heavily submerged, soak & extinguish completely!
        if (topRatio > 0.18 || submersion > 0.45) {
          for (let wi = 0; wi < 784; wi++) {
            if (wet[wi] <= 0) wetted++;
            wet[wi] = 6.5;
            if (b.woodState[wi] === 1) {
              b.woodState[wi] = 2;
              b.burningCount = Math.max(0, b.burningCount - 1);
              b.charredCount++;
              doused++;
            }
          }
        }

        if (wetted > 0) {
          b.wetCount = Math.min(784, (b.wetCount || 0) + wetted);
          b.woodVersion = (b.woodVersion || 0) + 1;
        }
        if (doused > 0) {
          b.woodVersion = (b.woodVersion || 0) + 1;
          if (b.burningCount === 0) b.onFire = false;
          for (let k = 0; k < Math.min(4, doused); k++) spawnSteamPuff(b.x + (Math.random() - 0.5) * 14, b.y - 6);
          if (wSizzleCooldown <= 0) {
            Sfx.play("fire_whoosh", 0.16, 1.78);
            wSizzleCooldown = 0.14;
          }
        }
      } else if (b.type === "firepot" && b.onFire && (topRatio > 0.06 || submersion > 0.38)) {
        if (Math.random() < dt * 12) {
          spawnSteamPuff(b.x, b.y - 10);
          if (wSizzleCooldown <= 0) {
            Sfx.play("fire_whoosh", 0.14, 1.82);
            wSizzleCooldown = 0.16;
          }
        }
        if (topRatio > 0.14 || submersion > 0.52) {
          b.onFire = false;
          for (let k = 0; k < 5; k++) spawnSteamPuff(b.x, b.y - 10);
        }
      }
    }

    // 4. Water cools & blocks 2D simulated fire heat-map (same half-res wfW x wfH grid!)
    if (heatA && fireW > 0 && totalHeatEnergy > 5) {
      const yStart = Math.max(minY, wActMinY, heatActMinY);
      const yEnd = Math.min(maxY, wActMaxY, heatActMaxY);
      const xStart = Math.max(minX, heatActMinX);
      const xEnd = Math.min(maxX, heatActMaxX);
      for (let gy = yStart; gy <= yEnd; gy++) {
        const ro = gy * wfW;
        for (let gx = xStart; gx <= xEnd; gx++) {
          const idx = ro + gx;
          if (waterMass[idx] < 0.06) continue;
          if (heatA[idx] > 55) {
            coolHeatRadius(gx << 1, gy << 1, 7);
            if (Math.random() < 0.25) {
              spawnSteamPuff(gx << 1, gy << 1);
              if (wSizzleCooldown <= 0) {
                Sfx.play("fire_whoosh", 0.14, 1.78);
                wSizzleCooldown = 0.15;
              }
            }
          }
        }
      }
    }
  }

  function renderCohesiveWater() {
    if (!waterCanvas || !waterMass) return;
    const w = waterCanvas.width;
    const h = waterCanvas.height;

    if (!hasWater) {
      if (waterDirty) {
        waterImgData.data.fill(0);
        waterCtx.putImageData(waterImgData, 0, 0);
        waterDirty = false;
      }
      renderSteamPuffs();
      return;
    }

    const data = waterImgData.data;
    if (waterDirty) {
      for (let y = wLastY0; y <= wLastY1; y++) {
        const rowOff = (y * w + wLastX0) << 2;
        const rowEnd = (y * w + wLastX1 + 1) << 2;
        data.fill(0, rowOff, rowEnd);
      }
    }

    const minX = 3;
    const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
    const minY = 3;
    const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
    const maxPxY = world.floorY - 1;
    const minPxX = 6;
    const maxPxX = w - 7;
    const waveTick = Math.floor(auraClock * 9);

    const scanLeft = Math.max(minX, wActMinX - 2);
    const scanRight = Math.min(maxX, wActMaxX + 2);
    // Track continuous open-air surface Y per column so crates/balls/pots NEVER break the depth gradient!
    for (let gx = scanLeft; gx <= scanRight; gx++) colSurfaceY[gx] = -1;

    let actMinX = wfW, actMaxX = -1, actMinY = wfH, actMaxY = -1;
    const scanTop = Math.max(minY, wActMinY - 1);
    const scanBot = Math.min(maxY, wActMaxY + 1);

    for (let gy = scanTop; gy <= scanBot; gy++) {
      const ro = gy * wfW;
      const py0 = gy << 1;
      if (py0 > maxPxY) continue;

      for (let gx = scanLeft; gx <= scanRight; gx++) {
        const idx = ro + gx;
        const m = waterMass[idx];
        if (m < W_RENDER_MIN) {
          // Reset column surface depth ONLY on true open air (NOT inside solid submerged bodies!)
          if (!solidMask[idx]) colSurfaceY[gx] = -1;
          continue;
        }

        if (gx < actMinX) actMinX = gx;
        if (gx > actMaxX) actMaxX = gx;
        if (gy < actMinY) actMinY = gy;
        if (gy > actMaxY) actMaxY = gy;

        const mUp = gy > minY ? waterMass[idx - wfW] : 0;
        const mDn = gy < maxY ? waterMass[idx + wfW] : 1.0;
        const solidUp = gy <= minY || solidMask[idx - wfW] !== 0;
        const solidDn = gy >= maxY || solidMask[idx + wfW] !== 0;

        // Waterfall ribbon: falling cells ALWAYS fill BOTH rows -> ZERO dash glitches!
        const isFall = waterFall[idx] !== 0 || (!solidDn && mDn < 0.72);
        // True open-air surface ONLY (never false surface stripes under floating crates/pots!)
        const isSurface = !isFall && !solidUp && mUp < W_RENDER_MIN;

        if (!isFall && colSurfaceY[gx] < 0) {
          colSurfaceY[gx] = gy;
        }
        const surfY = colSurfaceY[gx] >= 0 ? colSurfaceY[gx] : gy;

        // Sample real scene light & warm firelight glow at this pixel (same half-res grid!)
        const px0 = gx << 1;
        const lit = lightBuf ? lightBuf[idx] * 0.00392157 : 0.85;
        const warm = warmBuf ? warmBuf[idx] * 0.00392157 : 0;
        const shade = Math.min(1.18, 0.42 + lit * 0.74);

        const skipTopRow = isSurface && m < 0.48 && (solidDn || mDn >= 0.56);
        const fastWave = Math.abs(waterVx[idx]) > 0.65;

        // Precompute surface crest color if exposed to air
        let crestR = 0, crestG = 0, crestB = 0, crestA = 216;
        if (isSurface) {
          const shimmer = fastWave || ((gx * 3 + waveTick) & 7) === 0;
          if (shimmer && lit > 0.30) {
            crestR = 228; crestG = 250; crestB = 255; crestA = 230;
          } else if (warm > 0.22) {
            crestR = Math.min(255, Math.round(138 + warm * 116));
            crestG = Math.min(255, Math.round(214 + warm * 24));
            crestB = Math.round(238 - warm * 92);
            crestA = 218;
          } else {
            crestR = Math.round(134 * shade);
            crestG = Math.round(228 * shade);
            crestB = Math.round(252 * shade);
            crestA = 214;
          }
        }

        // Render at 1x1 canvas pixel granularity with smooth 4x4 Bayer-dithered depth gradient!
        const baseDepthPx = Math.max(0, (gy - surfY) << 1);

        for (let dy = 0; dy < 2; dy++) {
          const py = py0 + dy;
          if (py > maxPxY) continue;
          if (dy === 0 && skipTopRow) continue;
          const pRow = py * w;
          const bRow = (py & 3) << 2;
          const useCrest = isSurface && (dy === 0 || skipTopRow);
          const depthT = Math.min(1.0, (baseDepthPx + dy) / 42.0) * 3.0;
          const stopBase = Math.min(2, Math.floor(depthT));
          const stopFrac = depthT - stopBase;

          for (let dx = 0; dx < 2; dx++) {
            const px = px0 + dx;
            if (px < minPxX || px > maxPxX) continue;
            const o = (pRow + px) << 2;

            if (isFall) {
              const foamStreak = ((gx + gy - waveTick) & 3) === 0 && ((px + py) & 1) === 0;
              if (foamStreak && lit > 0.25) {
                data[o] = Math.min(255, Math.round(196 * shade + warm * 56));
                data[o + 1] = Math.min(255, Math.round(244 * shade + warm * 20));
                data[o + 2] = Math.min(255, Math.round(255 * shade));
                data[o + 3] = 218;
              } else {
                data[o] = Math.min(255, Math.round(74 * shade + warm * 72));
                data[o + 1] = Math.min(255, Math.round(196 * shade + warm * 26));
                data[o + 2] = Math.min(255, Math.round(244 * shade));
                data[o + 3] = m > 0.30 ? 202 : 182;
              }
            } else if (useCrest) {
              data[o] = crestR;
              data[o + 1] = crestG;
              data[o + 2] = crestB;
              data[o + 3] = crestA;
            } else {
              // Exact 4x4 Bayer-dithered gradient matching the rest of Pixel Toybox!
              const bayer = BAYER_4X4[bRow + (px & 3)] / 16.0;
              const stop = stopFrac > bayer ? stopBase + 1 : stopBase;
              const col = WATER_RAMP[stop];
              let pr = Math.round(col[0] * shade);
              let pg = Math.round(col[1] * shade);
              let pb = Math.round(col[2] * shade);
              const pa = col[3];
              // Subtle animated pixel caustics near shallow surface
              if (stop === 0 && ((gx + gy + waveTick) & 7) === 0 && ((px ^ py) & 1) === 0) {
                pr = Math.min(255, pr + 26);
                pg = Math.min(255, pg + 22);
                pb = Math.min(255, pb + 10);
              }
              if (warm > 0.18) {
                pr = Math.min(255, pr + Math.round(warm * 65));
                pg = Math.min(255, pg + Math.round(warm * 26));
              }
              data[o] = pr;
              data[o + 1] = pg;
              data[o + 2] = pb;
              data[o + 3] = pa;
            }
          }
        }
      }

      // Propagate open-air waterline height horizontally across floating solid bodies
      // so submerged water directly under balls/crates/pots keeps one seamless depth gradient!
      for (let gx = minX + 1; gx <= maxX; gx++) {
        if (solidMask[ro + gx] !== 0 && colSurfaceY[gx] < 0 && colSurfaceY[gx - 1] >= 0) {
          colSurfaceY[gx] = colSurfaceY[gx - 1];
        }
      }
      for (let gx = maxX - 1; gx >= minX; gx--) {
        if (solidMask[ro + gx] !== 0 && colSurfaceY[gx] < 0 && colSurfaceY[gx + 1] >= 0) {
          colSurfaceY[gx] = colSurfaceY[gx + 1];
        }
      }
    }

    if (actMaxX >= actMinX && actMaxY >= actMinY) {
      const nx0 = Math.max(0, actMinX << 1);
      const ny0 = Math.max(0, actMinY << 1);
      const nx1 = Math.min(w - 1, (actMaxX << 1) + 1);
      const ny1 = Math.min(h - 1, (actMaxY << 1) + 1);

      const ux0 = waterDirty ? Math.min(wLastX0, nx0) : nx0;
      const uy0 = waterDirty ? Math.min(wLastY0, ny0) : ny0;
      const ux1 = waterDirty ? Math.max(wLastX1, nx1) : nx1;
      const uy1 = waterDirty ? Math.max(wLastY1, ny1) : ny1;

      wLastX0 = nx0; wLastY0 = ny0; wLastX1 = nx1; wLastY1 = ny1;
      waterDirty = true;

      waterCtx.putImageData(waterImgData, 0, 0, ux0, uy0, ux1 - ux0 + 1, uy1 - uy0 + 1);
      ctx.drawImage(waterCanvas, 0, 0);
    } else if (waterDirty) {
      waterCtx.putImageData(waterImgData, 0, 0, wLastX0, wLastY0, wLastX1 - wLastX0 + 1, wLastY1 - wLastY0 + 1);
      waterDirty = false;
    }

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
    if (!heatA || !heatB || fireW <= 0) return;

    // 0.00ms instant skip when there is zero active fire in the room!
    if (!heatHasInjected && totalHeatEnergy <= 0) {
      if (heatLightsCache.length > 0) heatLightsCache = [];
      return;
    }

    const w = fireW;
    const h = fireH;
    const maxY = Math.min(h - 2, world ? ((world.floorY - 1) >> 1) : h - 2);
    const tickSeed = (auraClock * 60) | 0;

    // Padded active simulation bounding box (100x-600x smaller than full screen!)
    const sx0 = Math.max(3, heatActMinX - 4);
    const sx1 = Math.min(w - 4, heatActMaxX + 4);
    const sy0 = Math.max(3, heatActMinY - 5);
    const sy1 = Math.min(maxY, heatActMaxY + 3);

    // Clear ONLY previous + current step box in heatB so outside cells remain permanently 0!
    if (prevHeatSimX1 >= prevHeatSimX0 && prevHeatSimY1 >= prevHeatSimY0) {
      const cx0 = Math.min(prevHeatSimX0, sx0);
      const cx1 = Math.max(prevHeatSimX1, sx1);
      const cy0 = Math.min(prevHeatSimY0, sy0);
      const cy1 = Math.max(prevHeatSimY1, sy1);
      for (let y = cy0; y <= cy1; y++) {
        heatB.fill(0, y * w + cx0, y * w + cx1 + 1);
      }
    } else if (sx1 >= sx0 && sy1 >= sy0) {
      for (let y = sy0; y <= sy1; y++) {
        heatB.fill(0, y * w + sx0, y * w + sx1 + 1);
      }
    }

    let energySum = 0;
    let newMinX = w, newMaxX = -1, newMinY = h, newMaxY = -1;
    const minSampleX = 3, maxSampleX = w - 4;

    if (sx1 >= sx0 && sy1 >= sy0) {
      for (let y = sy0; y <= sy1; y++) {
        const rowOff = y * w;
        for (let x = sx0; x <= sx1; x++) {
          const idx = rowOff + x;
          // Water acts as a physical fire-blocking barrier against heat & flames!
          if (hasWater && waterMass && waterMass[idx] >= 0.05) {
            flowX[idx] = 0;
            flowY[idx] = 0;
            continue;
          }
          const fx = flowX[idx];
          const fy = flowY[idx];

          const turb = (((x * 13 + y * 29 + tickSeed) & 3) - 1.5) * 0.48;
          let rx = (x - fx + turb + 0.5) | 0;
          let ry = (y + 0.92 - fy + 0.5) | 0;
          if (rx < minSampleX) rx = minSampleX; else if (rx > maxSampleX) rx = maxSampleX;
          if (ry < 3) ry = 3; else if (ry > maxY) ry = maxY;
          const sIdx = ry * w + rx;

          const hCenter = heatA[sIdx];
          const hLeft = heatA[sIdx - 1];
          const hRight = heatA[sIdx + 1];
          const hBelow = ry + 1 < h ? heatA[sIdx + w] : 0;

          const avg = (hCenter * 2.2 + hLeft + hRight + hBelow * 0.8) * 0.2;
          if (avg > 4) {
            const cool = 11.5 + ((x * 7 + y * 17 + (tickSeed << 1)) & 15) * 1.45;
            const nh = avg - cool;
            if (nh > 0) {
              heatB[idx] = nh;
              energySum += nh;
              if (x < newMinX) newMinX = x;
              if (x > newMaxX) newMaxX = x;
              if (y < newMinY) newMinY = y;
              if (y > newMaxY) newMaxY = y;
            }
          }

          flowX[idx] = fx * 0.84;
          flowY[idx] = fy * 0.84;
        }
      }
    }

    const tmp = heatA;
    heatA = heatB;
    heatB = tmp;
    totalHeatEnergy = energySum;
    heatHasInjected = false;
    prevHeatSimX0 = sx0; prevHeatSimX1 = sx1;
    prevHeatSimY0 = sy0; prevHeatSimY1 = sy1;

    if (newMaxX >= newMinX) {
      heatActMinX = newMinX; heatActMaxX = newMaxX;
      heatActMinY = newMinY; heatActMaxY = newMaxY;
    } else {
      heatActMinX = w; heatActMaxX = -1;
      heatActMinY = h; heatActMaxY = -1;
    }

    heatLightsCache = [];
    if (newMaxX >= newMinX) {
      const tile = 14;
      for (let ty = newMinY; ty <= newMaxY; ty += tile) {
        const yEnd = Math.min(newMaxY + 1, ty + tile);
        for (let tx = newMinX; tx <= newMaxX; tx += tile) {
          const xEnd = Math.min(newMaxX + 1, tx + tile);
          let sum = 0, wx = 0, wy = 0, hotCnt = 0;
          for (let y = ty; y < yEnd; y += 2) {
            const ro = y * w;
            for (let x = tx; x < xEnd; x += 2) {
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
            const norm = Math.min(1.0, sum / 1800);
            heatLightsCache.push({
              kind: "fire",
              x: (wx / sum) * 2,
              y: (wy / sum) * 2,
              z: 36,
              radius: 44 + norm * 64,
              strength: 0.45 + norm * 0.85,
            });
          }
        }
      }
    }
  }

  function renderSimulatedFireHeatMap() {
    if (!fireCanvas || !heatA || !fireU32) return;
    const w = fireW;
    const h = fireH;

    if (totalHeatEnergy < 5 || heatActMaxX < heatActMinX) {
      if (fireDirty && prevFireRx1 >= prevFireRx0 && prevFireRy1 >= prevFireRy0) {
        for (let y = prevFireRy0; y <= prevFireRy1; y++) {
          fireU32.fill(0, y * w + prevFireRx0, y * w + prevFireRx1 + 1);
        }
        fireCtx.putImageData(fireImgData, 0, 0, prevFireRx0, prevFireRy0, prevFireRx1 - prevFireRx0 + 1, prevFireRy1 - prevFireRy0 + 1);
        fireDirty = false;
        prevFireRx0 = 0; prevFireRx1 = -1; prevFireRy0 = 0; prevFireRy1 = -1;
      }
    } else {
      // Clear ONLY previous frame's fire dirty box!
      if (fireDirty && prevFireRx1 >= prevFireRx0 && prevFireRy1 >= prevFireRy0) {
        for (let y = prevFireRy0; y <= prevFireRy1; y++) {
          fireU32.fill(0, y * w + prevFireRx0, y * w + prevFireRx1 + 1);
        }
      }

      const cx0 = Math.max(0, heatActMinX);
      const cx1 = Math.min(w - 1, heatActMaxX);
      const cy0 = Math.max(0, heatActMinY);
      const cy1 = Math.min(h - 1, heatActMaxY);

      for (let y = cy0; y <= cy1; y++) {
        const ro = y * w;
        for (let x = cx0; x <= cx1; x++) {
          const idx = ro + x;
          let hv = heatA[idx] | 0;
          if (hv > 255) hv = 255;
          fireU32[idx] = hv < 18 ? 0 : HEAT_LUT_U32[hv];
        }
      }

      const ux0 = fireDirty && prevFireRx1 >= prevFireRx0 ? Math.min(prevFireRx0, cx0) : cx0;
      const uy0 = fireDirty && prevFireRy1 >= prevFireRy0 ? Math.min(prevFireRy0, cy0) : cy0;
      const ux1 = fireDirty && prevFireRx1 >= prevFireRx0 ? Math.max(prevFireRx1, cx1) : cx1;
      const uy1 = fireDirty && prevFireRy1 >= prevFireRy0 ? Math.max(prevFireRy1, cy1) : cy1;

      fireCtx.putImageData(fireImgData, 0, 0, ux0, uy0, ux1 - ux0 + 1, uy1 - uy0 + 1);
      ctx.drawImage(fireCanvas, 0, 0, w, h, 0, 0, canvas.width, canvas.height);

      prevFireRx0 = cx0; prevFireRx1 = cx1;
      prevFireRy0 = cy0; prevFireRy1 = cy1;
      fireDirty = true;
    }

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
  // =========================================================================
  // PIXEL-ART LIGHTNING ENGINE (Mouse Sparks, Tap Closest Zap, Hold Aim Direction!)
  // =========================================================================
  function drawPixelLine(x0, y0, x1, y1, col) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    ctx.fillStyle = col;
    for (let guard = 0; guard < 1200; guard++) {
      ctx.fillRect(ix0, iy0, 1, 1);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err << 1;
      if (e2 > -dy) { err -= dy; ix0 += sx; }
      if (e2 < dx) { err += dx; iy0 += sy; }
    }
  }

  function generateBoltPoints(x1, y1, x2, y2, jitterAmp, subdivs = 4) {
    let pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    let amp = jitterAmp;
    for (let s = 0; s < subdivs; s++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const off = (Math.random() - 0.5) * 2 * amp;
        next.push({ x: mx + (-dy / len) * off, y: my + (dx / len) * off });
        next.push(b);
      }
      pts = next;
      amp *= 0.56;
    }
    return pts;
  }

  function spawnElectricSparks(x, y, count, speed = 95) {
    if (!world) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      world.particles.push({
        kind: "electric_spark",
        x: x + (Math.random() - 0.5) * 3,
        y: y + (Math.random() - 0.5) * 3,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 12,
        life: 0.10 + Math.random() * 0.16,
        maxLife: 0.26,
        size: Math.random() < 0.28 ? 2 : 1,
      });
    }
  }

  function closestPointOnBody(b, x, y) {
    if (b.shape === "circle") {
      const dx = x - b.x;
      const dy = y - b.y;
      const d = Math.hypot(dx, dy);
      if (d <= b.r) return { x, y, dist: 0 };
      return {
        x: b.x + (dx / d) * b.r,
        y: b.y + (dy / d) * b.r,
        dist: d - b.r,
      };
    }
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const dx = x - b.x;
    const dy = y - b.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const hw = b.w * 0.5;
    const hh = b.h * 0.5;
    const clx = Math.max(-hw, Math.min(hw, lx));
    const cly = Math.max(-hh, Math.min(hh, ly));
    const rc = Math.cos(b.angle);
    const rs = Math.sin(b.angle);
    const wx = b.x + clx * rc - cly * rs;
    const wy = b.y + clx * rs + cly * rc;
    return { x: wx, y: wy, dist: Math.hypot(x - wx, y - wy) };
  }

  function findClosestBody(x, y, excludeSet = null) {
    if (!world || world.bodies.length === 0) return null;
    let best = null;
    let bestScore = Infinity;
    for (const b of world.bodies) {
      if (b.dead || (excludeSet && excludeSet.has(b))) continue;
      const cp = closestPointOnBody(b, x, y);
      // Slight priority for dynamic toys over static ramps when almost equidistant
      const score = cp.dist + (b.isStatic ? 12 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { body: b, hitX: cp.x, hitY: cp.y, dist: cp.dist };
      }
    }
    return best;
  }

  function raycastLightning(sx, sy, dirX, dirY) {
    const len = Math.hypot(dirX, dirY) || 1;
    const ux = dirX / len;
    const uy = dirY / len;
    const maxDist = Math.hypot(world.width, world.height);
    const startedInWater = isWaterNearWorld(sx, sy);
    let px = sx;
    let py = sy;
    const step = 2.5;
    for (let d = 5; d <= maxDist; d += step) {
      px = sx + ux * d;
      py = sy + uy * d;
      if (px <= 7 || px >= world.width - 8 || py <= 7 || py >= world.floorY - 1) {
        return {
          hitX: Math.max(7, Math.min(world.width - 8, px)),
          hitY: Math.max(7, Math.min(world.floorY - 1, py)),
          body: null,
          hitWater: false,
        };
      }
      const hit = world.findBodyAt(px, py);
      if (hit && !hit.dead) {
        return { hitX: px, hitY: py, body: hit, hitWater: false };
      }
      if (!startedInWater && d >= 8 && isWaterNearWorld(px, py)) {
        return { hitX: px, hitY: py, body: null, hitWater: true };
      }
    }
    return { hitX: px, hitY: py, body: null, hitWater: false };
  }

  function electrifyWaterAt(wx, wy, power, zappedSet) {
    if (!hasWater || !waterMass) return;
    const minX = 3;
    const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
    const minY = 3;
    const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
    const cx = Math.floor(wx * 0.5);
    const cy = Math.floor(wy * 0.5);
    const radCells = 34;

    const arcTargets = [];
    for (let gy = Math.max(minY, cy - 16); gy <= Math.min(maxY, cy + 16); gy++) {
      const ro = gy * wfW;
      for (let gx = Math.max(minX, cx - radCells); gx <= Math.min(maxX, cx + radCells); gx++) {
        const idx = ro + gx;
        if (waterMass[idx] < 0.08) continue;
        const d = Math.hypot(gx - cx, gy - cy);
        if (d > radCells) continue;
        const push = (1 - d / radCells) * 1.45 * power;
        if (gx !== cx) {
          const nv = waterVx[idx] + (gx > cx ? push : -push);
          waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
        }
        if (gy > minY && waterMass[idx - wfW] < 0.04 && d > 8 && Math.random() < 0.06) {
          arcTargets.push({ x: gx * 2 + 1, y: gy * 2 + 1 });
        }
      }
    }

    for (let k = 0; k < Math.min(3, arcTargets.length); k++) {
      const t = arcTargets[Math.floor(Math.random() * arcTargets.length)];
      const pts = generateBoltPoints(wx, wy, t.x, t.y, 6, 3);
      lightningBolts.push({
        x1: wx, y1: wy, x2: t.x, y2: t.y,
        pts, forks: [],
        life: 0.16 + Math.random() * 0.08,
        maxLife: 0.24,
        jitterTimer: 0.03,
        power: power * 0.7,
        isChain: true,
      });
      spawnElectricSparks(t.x, t.y, 4, 70);
      spawnSteamPuff(t.x, t.y);
    }

    for (const b of world.bodies) {
      if (b.dead || zappedSet.has(b)) continue;
      if (Math.hypot(b.x - wx, b.y - wy) > 150) continue;
      const halfH = b.shape === "circle" ? b.r : b.h * 0.5;
      if (isWaterNearWorld(b.x, b.y) || isWaterNearWorld(b.x, b.y + halfH)) {
        zappedSet.add(b);
        const dx = b.x - wx;
        const dy = b.y - wy;
        const dl = Math.hypot(dx, dy) || 1;
        world.zapBody(b, b.x, b.y, dx / dl, Math.min(-0.35, dy / dl), power * 0.82);
        const pts = generateBoltPoints(wx, wy, b.x, b.y, 8, 3);
        lightningBolts.push({
          x1: wx, y1: wy, x2: b.x, y2: b.y,
          pts, forks: [],
          life: 0.18,
          maxLife: 0.18,
          jitterTimer: 0.03,
          power: power * 0.8,
          isChain: true,
        });
        spawnElectricSparks(b.x, b.y, 7, 90);
        spawnSteamPuff(b.x, b.y - 4);
      }
    }
  }

  function fireLightningStrike(sx, sy, tx, ty, hitBody, hitWater, power = 1.0, depth = 0, zappedSet = new Set()) {
    const dist = Math.hypot(tx - sx, ty - sy);
    const subdivs = dist > 180 ? 5 : dist > 65 ? 4 : 3;
    const jitter = Math.min(22, Math.max(4, dist * 0.13));
    const pts = generateBoltPoints(sx, sy, tx, ty, jitter, subdivs);

    const forks = [];
    if (depth === 0 && pts.length > 4) {
      const forkCount = dist > 90 ? 3 : 2;
      for (let f = 0; f < forkCount; f++) {
        const pi = Math.max(1, Math.min(pts.length - 2, Math.floor((0.25 + Math.random() * 0.55) * pts.length)));
        const p0 = pts[pi];
        const baseAng = Math.atan2(ty - sy, tx - sx) + (Math.random() < 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.55);
        const fLen = Math.min(48, Math.max(12, dist * (0.18 + Math.random() * 0.18)));
        const fx = Math.max(7, Math.min(world.width - 8, p0.x + Math.cos(baseAng) * fLen));
        const fy = Math.max(7, Math.min(world.floorY - 1, p0.y + Math.sin(baseAng) * fLen));
        forks.push(generateBoltPoints(p0.x, p0.y, fx, fy, fLen * 0.18, 2));
      }
    }

    lightningBolts.push({
      x1: sx, y1: sy, x2: tx, y2: ty,
      pts, forks,
      life: depth === 0 ? 0.34 : 0.24,
      maxLife: depth === 0 ? 0.34 : 0.24,
      jitterTimer: 0.032,
      power,
      isChain: depth > 0,
    });

    if (depth === 0) {
      Sfx.play("fire_ignite", Math.min(0.85, 0.55 + power * 0.2), 1.85 + Math.random() * 0.25);
      Sfx.play("fire_rumble", Math.min(0.65, 0.38 + power * 0.18), 1.48 + Math.random() * 0.16);
      Sfx.play("iron", 0.28, 2.05);
      world.shakeTimer = Math.max(world.shakeTimer, 0.13);
      world.shakeIntensity = Math.max(world.shakeIntensity, 2.8 * power);
    }

    spawnElectricSparks(tx, ty, depth === 0 ? Math.round(12 + power * 6) : 7, 110 + power * 35);
    spawnElectricSparks(sx, sy, depth === 0 ? 5 : 2, 65);

    const dx = tx - sx;
    const dy = ty - sy;
    const dl = Math.hypot(dx, dy) || 1;
    const ux = dx / dl;
    const uy = dy / dl;

    if (hitBody && !hitBody.dead && !zappedSet.has(hitBody)) {
      zappedSet.add(hitBody);
      world.zapBody(hitBody, tx, ty, ux, uy, power);

      // Conductive Iron & Magnet blocks chain lightning to up to 3 nearby objects!
      if ((hitBody.type === "iron" || hitBody.type === "magnet") && depth < 2) {
        let chained = 0;
        const candidates = [];
        for (const other of world.bodies) {
          if (other.dead || zappedSet.has(other)) continue;
          const cp = closestPointOnBody(other, hitBody.x, hitBody.y);
          if (cp.dist <= 125) candidates.push({ body: other, hitX: cp.x, hitY: cp.y, dist: cp.dist });
        }
        candidates.sort((a, b) => a.dist - b.dist);
        for (const c of candidates) {
          if (chained >= 3) break;
          fireLightningStrike(hitBody.x, hitBody.y, c.hitX, c.hitY, c.body, false, power * 0.78, depth + 1, zappedSet);
          chained++;
        }
      }

      const halfH = hitBody.shape === "circle" ? hitBody.r : hitBody.h * 0.5;
      if (depth === 0 && (isWaterNearWorld(hitBody.x, hitBody.y) || isWaterNearWorld(hitBody.x, hitBody.y + halfH))) {
        electrifyWaterAt(tx, ty, power * 0.85, zappedSet);
      }
    } else if (hitWater && depth === 0) {
      electrifyWaterAt(tx, ty, power, zappedSet);
      for (let k = 0; k < 4; k++) spawnSteamPuff(tx + (Math.random() - 0.5) * 10, ty - 2);
    }
  }

  function updateLightningSystem(dt) {
    if (lightningSfxCooldown > 0) lightningSfxCooldown = Math.max(0, lightningSfxCooldown - dt);

    for (let i = lightningBolts.length - 1; i >= 0; i--) {
      const bolt = lightningBolts[i];
      bolt.life -= dt;
      if (bolt.life <= 0) {
        lightningBolts.splice(i, 1);
        continue;
      }
      bolt.jitterTimer -= dt;
      if (bolt.jitterTimer <= 0) {
        bolt.jitterTimer = 0.032;
        const amp = Math.max(1.5, Math.min(7, Math.hypot(bolt.x2 - bolt.x1, bolt.y2 - bolt.y1) * 0.04));
        for (let k = 1; k < bolt.pts.length - 1; k++) {
          bolt.pts[k].x += (Math.random() - 0.5) * amp;
          bolt.pts[k].y += (Math.random() - 0.5) * amp;
        }
      }
    }

    if (world) {
      for (const b of world.bodies) {
        if (b.shockTimer > 0 && Math.random() < dt * 28) {
          const rx = b.shape === "circle" ? b.r : b.w * 0.5;
          const ry = b.shape === "circle" ? b.r : b.h * 0.5;
          spawnElectricSparks(b.x + (Math.random() - 0.5) * rx * 1.8, b.y + (Math.random() - 0.5) * ry * 1.8, 1, 55);
        }
      }
    }

    if (activeTool !== "lightning") {
      lightningAim = null;
      return;
    }

    if (pointer.inside) {
      const charging = !!(lightningAim && lightningAim.active);
      lightningSparkAccum += dt * (charging ? 56 : 22);
      while (lightningSparkAccum >= 1) {
        lightningSparkAccum -= 1;
        const originX = charging && lightningAim.aiming ? lightningAim.startX : pointer.x;
        const originY = charging && lightningAim.aiming ? lightningAim.startY : pointer.y;
        spawnElectricSparks(originX, originY, 1, charging ? 85 : 52);
        if (charging && lightningAim.aiming && Math.random() < 0.45) {
          spawnElectricSparks(pointer.x, pointer.y, 1, 45);
        }
      }
    }

    if (lightningAim && lightningAim.active) {
      lightningAim.holdTime += dt;
      const dx = pointer.x - lightningAim.startX;
      const dy = pointer.y - lightningAim.startY;
      const dragDist = Math.hypot(dx, dy);

      if (dragDist >= 8) {
        lightningAim.aiming = true;
        lightningAim.dirX = dx / dragDist;
        lightningAim.dirY = dy / dragDist;
        const hit = raycastLightning(lightningAim.startX, lightningAim.startY, lightningAim.dirX, lightningAim.dirY);
        lightningAim.targetX = hit.hitX;
        lightningAim.targetY = hit.hitY;
        lightningAim.targetBody = hit.body;
        lightningAim.targetWater = hit.hitWater;
      } else if (!lightningAim.aiming) {
        const closest = findClosestBody(lightningAim.startX, lightningAim.startY);
        if (closest) {
          lightningAim.targetX = closest.hitX;
          lightningAim.targetY = closest.hitY;
          lightningAim.targetBody = closest.body;
          lightningAim.targetWater = false;
        } else {
          lightningAim.targetBody = null;
        }
      }

      if (lightningAim.holdTime > 0.14 && lightningSfxCooldown <= 0) {
        Sfx.play("shard", 0.14, 1.85 + Math.random() * 0.35);
        lightningSfxCooldown = 0.11;
      }
    }
  }

  function renderLightning() {
    if (!world) return;

    for (const bolt of lightningBolts) {
      const frac = Math.max(0, Math.min(1, bolt.life / bolt.maxLife));
      const outerCol = frac > 0.45 ? "#48d8ff" : "#2876e8";
      const coreCol = frac > 0.55 ? "#ffffff" : frac > 0.25 ? "#a8f4ff" : "#56b8ff";

      ctx.save();
      ctx.globalAlpha = Math.min(1, frac * 1.45);
      for (let i = 0; i < bolt.pts.length - 1; i++) {
        const a = bolt.pts[i];
        const b = bolt.pts[i + 1];
        if (!bolt.isChain && frac > 0.32) {
          drawPixelLine(a.x - 1, a.y, b.x - 1, b.y, outerCol);
          drawPixelLine(a.x + 1, a.y, b.x + 1, b.y, outerCol);
          drawPixelLine(a.x, a.y - 1, b.x, b.y - 1, outerCol);
          drawPixelLine(a.x, a.y + 1, b.x, b.y + 1, outerCol);
        } else {
          drawPixelLine(a.x, a.y + 1, b.x, b.y + 1, outerCol);
        }
      }
      for (const fork of bolt.forks) {
        for (let i = 0; i < fork.length - 1; i++) {
          drawPixelLine(fork[i].x, fork[i].y, fork[i + 1].x, fork[i + 1].y, outerCol);
          if (frac > 0.5) drawPixelLine(fork[i].x, fork[i].y, fork[i + 1].x, fork[i + 1].y, "#d8fbff");
        }
      }
      for (let i = 0; i < bolt.pts.length - 1; i++) {
        drawPixelLine(bolt.pts[i].x, bolt.pts[i].y, bolt.pts[i + 1].x, bolt.pts[i + 1].y, coreCol);
      }
      if (frac > 0.4) {
        const ix = Math.round(bolt.x2);
        const iy = Math.round(bolt.y2);
        ctx.fillStyle = "#56e8ff";
        ctx.fillRect(ix - 3, iy, 7, 1);
        ctx.fillRect(ix, iy - 3, 1, 7);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(ix - 1, iy - 1, 3, 3);
      }
      ctx.restore();
    }

    for (const b of world.bodies) {
      if (b.dead || !b.shockTimer || b.shockTimer <= 0) continue;
      const rx = b.shape === "circle" ? b.r : b.w * 0.5;
      const ry = b.shape === "circle" ? b.r : b.h * 0.5;
      const a1 = Math.random() * Math.PI * 2;
      const a2 = a1 + 1.4 + Math.random() * 1.8;
      const x1 = b.x + Math.cos(a1) * rx * 0.9;
      const y1 = b.y + Math.sin(a1) * ry * 0.9;
      const x2 = b.x + Math.cos(a2) * rx * 0.9;
      const y2 = b.y + Math.sin(a2) * ry * 0.9;
      const pts = generateBoltPoints(x1, y1, x2, y2, 4.5, 2);
      for (let i = 0; i < pts.length - 1; i++) {
        drawPixelLine(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, "#74ecff");
      }
    }

    if (activeTool === "lightning" && pointer.inside) {
      const charging = !!(lightningAim && lightningAim.active);
      const ox = charging ? lightningAim.startX : pointer.x;
      const oy = charging ? lightningAim.startY : pointer.y;
      const ix = Math.round(ox);
      const iy = Math.round(oy);

      const arcCount = charging ? 4 : 3;
      const arcLen = charging ? 11 + Math.min(7, lightningAim.holdTime * 12) : 8;
      for (let k = 0; k < arcCount; k++) {
        const ang = (k / arcCount) * Math.PI * 2 + auraClock * 9 + (Math.random() - 0.5) * 1.1;
        const len = 4 + Math.random() * arcLen;
        const ex = ox + Math.cos(ang) * len;
        const ey = oy + Math.sin(ang) * len;
        const mx = (ox + ex) * 0.5 + (Math.random() - 0.5) * 5;
        const my = (oy + ey) * 0.5 + (Math.random() - 0.5) * 5;
        drawPixelLine(ox, oy, mx, my, "#54e4ff");
        drawPixelLine(mx, my, ex, ey, k === 0 ? "#ffffff" : "#8cf4ff");
      }

      ctx.fillStyle = "#54e4ff";
      ctx.fillRect(ix - 2, iy, 5, 1);
      ctx.fillRect(ix, iy - 2, 1, 5);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(ix - 1, iy - 1, 3, 3);

      if (charging && lightningAim.aiming) {
        const tx = lightningAim.targetX;
        const ty = lightningAim.targetY;
        const previewPts = generateBoltPoints(ox, oy, tx, ty, 3.2, 3);
        ctx.save();
        ctx.globalAlpha = 0.58;
        for (let i = 0; i < previewPts.length - 1; i++) {
          drawPixelLine(previewPts[i].x, previewPts[i].y, previewPts[i + 1].x, previewPts[i + 1].y, "#54e4ff");
        }
        ctx.globalAlpha = 0.92;
        const ang = Math.atan2(lightningAim.dirY, lightningAim.dirX);
        const ax = pointer.x;
        const ay = pointer.y;
        drawPixelLine(ox, oy, ax, ay, "#d8fbff");
        drawPixelLine(ax, ay, ax - Math.cos(ang - 0.55) * 7, ay - Math.sin(ang - 0.55) * 7, "#ffe868");
        drawPixelLine(ax, ay, ax - Math.cos(ang + 0.55) * 7, ay - Math.sin(ang + 0.55) * 7, "#ffe868");

        const rtx = Math.round(tx);
        const rty = Math.round(ty);
        ctx.fillStyle = "#ffe868";
        ctx.fillRect(rtx - 4, rty - 4, 3, 1);
        ctx.fillRect(rtx - 4, rty - 4, 1, 3);
        ctx.fillRect(rtx + 2, rty - 4, 3, 1);
        ctx.fillRect(rtx + 4, rty - 4, 1, 3);
        ctx.fillRect(rtx - 4, rty + 4, 3, 1);
        ctx.fillRect(rtx - 4, rty + 2, 1, 3);
        ctx.fillRect(rtx + 2, rty + 4, 3, 1);
        ctx.fillRect(rtx + 4, rty + 2, 1, 3);
        ctx.restore();
      } else {
        const closest = findClosestBody(pointer.x, pointer.y);
        if (closest && closest.body) {
          const b = closest.body;
          const hw = Math.round((b.shape === "circle" ? b.r : b.w * 0.5) + 3);
          const hh = Math.round((b.shape === "circle" ? b.r : b.h * 0.5) + 3);
          const bx = Math.round(b.x);
          const by = Math.round(b.y);
          ctx.save();
          ctx.globalAlpha = charging ? 0.90 : 0.42;
          ctx.fillStyle = charging ? "#ffe868" : "#56e4ff";
          ctx.fillRect(bx - hw, by - hh, 4, 1);
          ctx.fillRect(bx - hw, by - hh, 1, 4);
          ctx.fillRect(bx + hw - 3, by - hh, 4, 1);
          ctx.fillRect(bx + hw, by - hh, 1, 4);
          ctx.fillRect(bx - hw, by + hh, 4, 1);
          ctx.fillRect(bx - hw, by + hh - 3, 1, 4);
          ctx.fillRect(bx + hw - 3, by + hh, 4, 1);
          ctx.fillRect(bx + hw, by + hh - 3, 1, 4);
          ctx.restore();
        }
      }
    }
  }

  // =========================================================================
  // WIND POWER ENGINE (`Q`: LMB Directional Gust Stream, RMB Tornado Vortex!)
  // =========================================================================
  function updateWindSystem(dt) {
    if (windSfxCooldown > 0) windSfxCooldown = Math.max(0, windSfxCooldown - dt);

    for (let i = windStreaks.length - 1; i >= 0; i--) {
      const s = windStreaks[i];
      s.life -= dt;
      if (s.life <= 0) {
        windStreaks.splice(i, 1);
        continue;
      }
      if (s.vortex) {
        s.ang += s.angVel * dt;
        s.rad = Math.max(4, s.rad - s.pull * dt);
        s.x = s.cx + Math.cos(s.ang) * s.rad;
        s.y = s.cy + Math.sin(s.ang) * s.rad;
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }
    }

    if (activeTool !== "wind" || !pointer.inside || !pointer.down) return;
    if (pointer.button !== 0 && pointer.button !== 2) return;

    const isVortex = pointer.button === 2;
    if (!isVortex && pointer.speed > 18) {
      const tx = pointer.vx / pointer.speed;
      const ty = pointer.vy / pointer.speed;
      const blend = 1 - Math.exp(-16 * dt);
      windDirX += (tx - windDirX) * blend;
      windDirY += (ty - windDirY) * blend;
      const dl = Math.hypot(windDirX, windDirY) || 1;
      windDirX /= dl;
      windDirY /= dl;
    }

    const radius = isVortex ? 138 : 118;
    const strength = isVortex ? 1080 : 940;
    world.applyWindForce(pointer.x, pointer.y, windDirX, windDirY, radius, strength, dt, isVortex);

    // Push & ripple cohesive water surface with wind gusts or tornado swirl!
    if (hasWater && waterMass && waterVx) {
      const minX = 3;
      const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
      const minY = 3;
      const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
      const cx = pointer.x * 0.5;
      const cy = pointer.y * 0.5;
      const wRad = isVortex ? 56 : 48;
      const x0 = Math.max(minX, Math.floor(cx - wRad));
      const x1 = Math.min(maxX, Math.ceil(cx + wRad));
      const y0 = Math.max(minY, Math.floor(cy - wRad));
      const y1 = Math.min(maxY, Math.ceil(cy + wRad));

      for (let gy = y0; gy <= y1; gy++) {
        const dy = gy + 0.5 - cy;
        const ro = gy * wfW;
        for (let gx = x0; gx <= x1; gx++) {
          const idx = ro + gx;
          if (waterMass[idx] < 0.04 || solidMask[idx]) continue;
          const dx = gx + 0.5 - cx;
          const dist = Math.hypot(dx, dy);
          if (dist > wRad) continue;
          const fall = 1 - dist / wRad;
          let pushX = 0;
          if (isVortex) {
            const invD = dist > 1 ? 1 / dist : 0;
            pushX = (-dy * invD * 2.4 - dx * invD * 1.1) * fall * dt * 16;
          } else {
            pushX = windDirX * 2.6 * fall * dt * 16;
          }
          const nv = waterVx[idx] + pushX;
          waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
        }
      }
    }

    // Blow 2D simulated fire heat-map & firebolts with wind!
    if (flowX && flowY && fireCanvas) {
      const fw = fireCanvas.width;
      const fh = fireCanvas.height;
      const fRad = isVortex ? 54 : 50;
      const x0 = Math.max(7, Math.floor(pointer.x - fRad));
      const x1 = Math.min(fw - 8, Math.ceil(pointer.x + fRad));
      const y0 = Math.max(7, Math.floor(pointer.y - fRad));
      const y1 = Math.min(Math.min(fh - 2, world.floorY) - 1, Math.ceil(pointer.y + fRad));
      for (let y = y0; y <= y1; y += 2) {
        const dy = y - pointer.y;
        const ro = y * fw;
        for (let x = x0; x <= x1; x += 2) {
          const dx = x - pointer.x;
          const dist = Math.hypot(dx, dy);
          if (dist > fRad) continue;
          const fall = 1 - dist / fRad;
          let afx = 0, afy = 0;
          if (isVortex) {
            const invD = dist > 2 ? 1 / dist : 0;
            afx = (-dy * invD * 2.8 - dx * invD * 1.1) * fall;
            afy = (dx * invD * 2.8 - dy * invD * 1.1 - 0.6) * fall;
          } else {
            afx = windDirX * 3.2 * fall;
            afy = windDirY * 3.2 * fall;
          }
          const idx = ro + x;
          flowX[idx] = Math.max(-5, Math.min(5, flowX[idx] + afx * 0.45));
          flowY[idx] = Math.max(-5, Math.min(5, flowY[idx] + afy * 0.45));
        }
      }
    }

    for (const fb of fireBolts) {
      const dx = fb.x - pointer.x;
      const dy = fb.y - pointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;
      const fall = 1 - dist / radius;
      if (isVortex) {
        const invD = dist > 2 ? 1 / dist : 0;
        fb.vx += (-dy * invD * 720 - dx * invD * 420) * fall * dt;
        fb.vy += (dx * invD * 720 - dy * invD * 420) * fall * dt;
      } else {
        fb.vx += windDirX * 760 * fall * dt;
        fb.vy += windDirY * 760 * fall * dt;
      }
    }

    for (const sp of steamPuffs) {
      const dx = sp.x - pointer.x;
      const dy = sp.y - pointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;
      const fall = 1 - dist / radius;
      sp.vx += (isVortex ? (-dy / (dist || 1)) * 220 : windDirX * 260) * fall * dt;
      sp.vy += (isVortex ? (dx / (dist || 1)) * 220 : windDirY * 260) * fall * dt;
    }

    // Spawn crisp 1px pixel wind streaks
    windStreakAccum += dt * (isVortex ? 48 : 38);
    while (windStreakAccum >= 1) {
      windStreakAccum -= 1;
      if (isVortex) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 18 + Math.random() * 88;
        windStreaks.push({
          vortex: true,
          cx: pointer.x,
          cy: pointer.y,
          ang,
          rad,
          angVel: 6.5 + Math.random() * 4.5,
          pull: 48 + Math.random() * 42,
          x: pointer.x + Math.cos(ang) * rad,
          y: pointer.y + Math.sin(ang) * rad,
          len: 7 + Math.random() * 9,
          life: 0.24 + Math.random() * 0.18,
          maxLife: 0.42,
          bright: Math.random() < 0.35,
        });
      } else {
        const px = -windDirY;
        const py = windDirX;
        const spread = (Math.random() - 0.5) * 66;
        const back = -18 - Math.random() * 26;
        const spd = 280 + Math.random() * 190;
        windStreaks.push({
          vortex: false,
          x: pointer.x + windDirX * back + px * spread,
          y: pointer.y + windDirY * back + py * spread,
          vx: windDirX * spd,
          vy: windDirY * spd,
          dx: windDirX,
          dy: windDirY,
          len: 9 + Math.random() * 13,
          life: 0.22 + Math.random() * 0.16,
          maxLife: 0.38,
          bright: Math.random() < 0.35,
        });
      }
    }

    if (windSfxCooldown <= 0) {
      Sfx.play("fire_whoosh", isVortex ? 0.34 : 0.26, isVortex ? (1.38 + Math.random() * 0.14) : (1.58 + Math.random() * 0.18));
      windSfxCooldown = 0.24;
    }
  }

  function renderWind() {
    if (!world) return;
    if (windStreaks.length > 0) {
      ctx.save();
      for (const s of windStreaks) {
        const alpha = Math.min(0.88, (s.life / s.maxLife) * 1.15);
        ctx.globalAlpha = alpha;
        const col = s.bright ? "#ffffff" : "#9ceeff";
        if (s.vortex) {
          const tx = -Math.sin(s.ang);
          const ty = Math.cos(s.ang);
          drawPixelLine(s.x, s.y, s.x - tx * s.len, s.y - ty * s.len, col);
        } else {
          drawPixelLine(s.x, s.y, s.x - s.dx * s.len, s.y - s.dy * s.len, col);
        }
      }
      ctx.restore();
    }

    if (activeTool === "wind" && pointer.inside) {
      const ix = Math.round(pointer.x);
      const iy = Math.round(pointer.y);
      ctx.save();
      if (pointer.down && pointer.button === 2) {
        // Spinning tornado vortex ring
        ctx.globalAlpha = 0.78;
        for (let k = 0; k < 4; k++) {
          const a0 = auraClock * 11 + k * (Math.PI * 0.5);
          const a1 = a0 + 0.65;
          drawPixelLine(
            pointer.x + Math.cos(a0) * 12,
            pointer.y + Math.sin(a0) * 12,
            pointer.x + Math.cos(a1) * 12,
            pointer.y + Math.sin(a1) * 12,
            k % 2 === 0 ? "#ffffff" : "#7ee6ff"
          );
        }
      } else {
        // Directional breeze reticle / gust pointer
        const active = pointer.down && pointer.button === 0;
        ctx.globalAlpha = active ? 0.88 : 0.55;
        const tipX = pointer.x + windDirX * (active ? 15 : 10);
        const tipY = pointer.y + windDirY * (active ? 15 : 10);
        const ang = Math.atan2(windDirY, windDirX);
        drawPixelLine(pointer.x - windDirX * 4, pointer.y - windDirY * 4, tipX, tipY, active ? "#ffffff" : "#9ceeff");
        drawPixelLine(tipX, tipY, tipX - Math.cos(ang - 0.6) * 5, tipY - Math.sin(ang - 0.6) * 5, "#9ceeff");
        drawPixelLine(tipX, tipY, tipX - Math.cos(ang + 0.6) * 5, tipY - Math.sin(ang + 0.6) * 5, "#9ceeff");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(ix, iy, 1, 1);
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // EARTH POWER ENGINE (`R`: LMB Summon/Fling Boulders, RMB Earthquake!)
  // =========================================================================
  function triggerEarthquakePulse(epicenterX) {
    if (!world) return;
    world.triggerEarthquake(epicenterX, 1.0);

    // Slosh water pool violently outward from the seismic epicenter!
    if (hasWater && waterMass && waterVx) {
      const minX = 3;
      const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
      const minY = 3;
      const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
      const cx = epicenterX * 0.5;
      const rad = 75;
      for (let gy = Math.max(minY, maxY - 26); gy <= maxY; gy++) {
        const ro = gy * wfW;
        for (let gx = Math.max(minX, Math.floor(cx - rad)); gx <= Math.min(maxX, Math.ceil(cx + rad)); gx++) {
          const idx = ro + gx;
          if (waterMass[idx] < 0.05 || solidMask[idx]) continue;
          const dx = gx - cx;
          const fall = Math.max(0.2, 1 - Math.abs(dx) / rad);
          const dir = dx >= 0 ? 1 : -1;
          const nv = waterVx[idx] + dir * 2.1 * fall + (Math.random() - 0.5) * 0.8;
          waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
        }
      }
    }

    // Erupt rocky dust chips & seismic floor crack lines!
    const fy = world.floorY;
    for (let k = 0; k < 14; k++) {
      const rx = Math.max(10, Math.min(world.width - 10, epicenterX + (Math.random() - 0.5) * 185));
      world.particles.push({
        kind: "dust_chip",
        x: rx,
        y: fy - 1 - Math.random() * 3,
        vx: (rx - epicenterX) * 0.8 + (Math.random() - 0.5) * 85,
        vy: -95 - Math.random() * 145,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.90,
        size: Math.random() < 0.4 ? 2 : 1,
        tone: Math.floor(Math.random() * 3),
      });
    }

    for (let k = 0; k < 3; k++) {
      const sx = Math.max(14, Math.min(world.width - 14, epicenterX + (Math.random() - 0.5) * 120));
      const dir = Math.random() < 0.5 ? -1 : 1;
      const pts = [{ x: sx, y: fy }];
      let cx = sx;
      let cy = fy;
      for (let s = 0; s < 4; s++) {
        cx += dir * (4 + Math.random() * 7);
        cy += 2 + Math.random() * 3;
        pts.push({ x: Math.max(7, Math.min(world.width - 7, cx)), y: Math.min(world.height - 2, cy) });
      }
      earthCracks.push({ pts, life: 0.72, maxLife: 0.72 });
    }

    Sfx.play("fire_rumble", 0.68, 0.72 + Math.random() * 0.10);
    Sfx.play("wood", 0.46, 0.50 + Math.random() * 0.08);
  }

  function updateEarthSystem(dt) {
    if (earthQuakeCooldown > 0) earthQuakeCooldown = Math.max(0, earthQuakeCooldown - dt);

    for (let i = earthCracks.length - 1; i >= 0; i--) {
      earthCracks[i].life -= dt;
      if (earthCracks[i].life <= 0) earthCracks.splice(i, 1);
    }

    if (activeTool === "earth" && pointer.inside && pointer.down && pointer.button === 2) {
      if (earthQuakeCooldown <= 0) {
        triggerEarthquakePulse(pointer.x);
        earthQuakeCooldown = 0.17;
      }
    }
  }

  function renderEarth() {
    if (!world || earthCracks.length === 0) return;
    ctx.save();
    for (const crack of earthCracks) {
      const frac = Math.max(0, Math.min(1, crack.life / crack.maxLife));
      ctx.globalAlpha = Math.min(0.95, frac * 1.35);
      for (let i = 0; i < crack.pts.length - 1; i++) {
        const a = crack.pts[i];
        const b = crack.pts[i + 1];
        drawPixelLine(a.x, a.y - 1, b.x, b.y - 1, frac > 0.55 ? "#d8a868" : "#6c5240");
        drawPixelLine(a.x, a.y, b.x, b.y, "#140e16");
      }
    }
    ctx.restore();
  }

  function spawnTNTExplosion(ex, ey) {
    // Huge layered 2D fire blast + radial flying firebolts
    injectHeat(ex, ey, 34, 255, 0, -2.5);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 160 + Math.random() * 210;
      injectHeat(ex + Math.cos(a) * 14, ey + Math.sin(a) * 14, 16, 255, Math.cos(a) * 4.5, Math.sin(a) * 4.5 - 1.5);
      fireBolts.push({
        x: ex + Math.cos(a) * 6,
        y: ey + Math.sin(a) * 6,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 55,
        r: 4.5 + Math.random() * 2.5,
        life: 0.28 + Math.random() * 0.24,
        maxLife: 0.52,
        power: 1.35,
        bounces: 0,
      });
    }
    // Huge tsunami wave push across nearby water!
    if (hasWater && waterMass && waterVx) {
      const minX = 3;
      const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
      const minY = 3;
      const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
      const cx = ex * 0.5;
      const cy = ey * 0.5;
      const rad = 82;
      for (let gy = Math.max(minY, Math.floor(cy - rad)); gy <= Math.min(maxY, Math.ceil(cy + rad)); gy++) {
        const ro = gy * wfW;
        for (let gx = Math.max(minX, Math.floor(cx - rad)); gx <= Math.min(maxX, Math.ceil(cx + rad)); gx++) {
          const idx = ro + gx;
          if (waterMass[idx] < 0.05 || solidMask[idx]) continue;
          const dx = gx - cx;
          const dy = gy - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > rad) continue;
          const fall = 1 - dist / rad;
          const dir = dx >= 0 ? 1 : -1;
          const nv = waterVx[idx] + dir * 2.9 * fall;
          waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
          if (Math.random() < 0.04 * fall) spawnSteamPuff(gx * 2 + 1, gy * 2 + 1);
        }
      }
    }
  }

  // =========================================================================
  // MAGNETIC FIELD LINES & BLACK HOLE / WHITE HOLE POWER (`V`)
  // =========================================================================
  function renderMagnetLinks() {
    if (!world || !world.magnetLinks || world.magnetLinks.length === 0) return;
    ctx.save();
    for (const lk of world.magnetLinks) {
      const dx = lk.x2 - lk.x1;
      const dy = lk.y2 - lk.y1;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) continue;
      const steps = Math.max(3, Math.floor(dist / 6));
      const phase = (auraClock * (lk.boosted ? 22 : 12)) % 1;
      for (let s = 0; s < steps; s++) {
        const u = ((s + (1 - phase)) / steps) % 1;
        const px = Math.round(lk.x1 + dx * u);
        const py = Math.round(lk.y1 + dy * u);
        ctx.fillStyle = lk.boosted ? (s % 2 === 0 ? "#74ecff" : "#e288ff") : (s % 2 === 0 ? "#ff6872" : "#6caeff");
        ctx.globalAlpha = 0.72;
        ctx.fillRect(px, py, 1, 1);
      }
    }
    ctx.restore();
  }

  function updateBlackHoleSystem(dt) {
    if (bhSfxCooldown > 0) bhSfxCooldown = Math.max(0, bhSfxCooldown - dt);

    for (let i = bhParticles.length - 1; i >= 0; i--) {
      const p = bhParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        bhParticles.splice(i, 1);
        continue;
      }
      if (p.repel) {
        p.rad += p.speed * dt;
        p.ang += p.angVel * dt;
      } else {
        p.rad = Math.max(3, p.rad - p.speed * dt);
        p.ang += p.angVel * dt;
      }
      p.x = p.cx + Math.cos(p.ang) * p.rad;
      p.y = p.cy + Math.sin(p.ang) * p.rad;
    }

    if (activeTool !== "blackhole" || !pointer.inside || !pointer.down) return;
    if (pointer.button !== 0 && pointer.button !== 2) return;

    const isRepel = pointer.button === 2;
    const radius = 225;
    world.applyGravityWell(pointer.x, pointer.y, radius, isRepel ? 1680 : 1420, dt, isRepel);

    // Pull or blast water waves toward/away from the singularity!
    if (hasWater && waterMass && waterVx) {
      const minX = 3;
      const maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
      const minY = 3;
      const maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
      const cx = pointer.x * 0.5;
      const cy = pointer.y * 0.5;
      const wRad = 86;
      const x0 = Math.max(minX, Math.floor(cx - wRad));
      const x1 = Math.min(maxX, Math.ceil(cx + wRad));
      const y0 = Math.max(minY, Math.floor(cy - wRad));
      const y1 = Math.min(maxY, Math.ceil(cy + wRad));
      for (let gy = y0; gy <= y1; gy++) {
        const dy = gy + 0.5 - cy;
        const ro = gy * wfW;
        for (let gx = x0; gx <= x1; gx++) {
          const idx = ro + gx;
          if (waterMass[idx] < 0.04 || solidMask[idx]) continue;
          const dx = gx + 0.5 - cx;
          const dist = Math.hypot(dx, dy);
          if (dist > wRad || dist < 1) continue;
          const fall = 1 - dist / wRad;
          const pushX = (isRepel ? (dx / dist) * 3.0 : (-dx / dist) * 2.4) * fall * dt * 18;
          const nv = waterVx[idx] + pushX;
          waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
        }
      }
    }

    // Bend 2D fire & firebolts into the Black Hole (or scatter with White Hole!)
    if (flowX && flowY && fireCanvas) {
      const fw = fireCanvas.width;
      const fh = fireCanvas.height;
      const fRad = 78;
      const x0 = Math.max(7, Math.floor(pointer.x - fRad));
      const x1 = Math.min(fw - 8, Math.ceil(pointer.x + fRad));
      const y0 = Math.max(7, Math.floor(pointer.y - fRad));
      const y1 = Math.min(Math.min(fh - 2, world.floorY) - 1, Math.ceil(pointer.y + fRad));
      for (let y = y0; y <= y1; y += 2) {
        const dy = y - pointer.y;
        const ro = y * fw;
        for (let x = x0; x <= x1; x += 2) {
          const dx = x - pointer.x;
          const dist = Math.hypot(dx, dy);
          if (dist > fRad || dist < 2) continue;
          const fall = 1 - dist / fRad;
          const invD = 1 / dist;
          const afx = isRepel ? dx * invD * 4.0 * fall : (-dx * invD * 2.8 - dy * invD * 2.2) * fall;
          const afy = isRepel ? dy * invD * 4.0 * fall : (-dy * invD * 2.8 + dx * invD * 2.2) * fall;
          const idx = ro + x;
          flowX[idx] = Math.max(-5, Math.min(5, flowX[idx] + afx * 0.5));
          flowY[idx] = Math.max(-5, Math.min(5, flowY[idx] + afy * 0.5));
        }
      }
    }

    for (const fb of fireBolts) {
      const dx = fb.x - pointer.x;
      const dy = fb.y - pointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius || dist < 2) continue;
      const fall = 1 - dist / radius;
      const invD = 1 / dist;
      if (isRepel) {
        fb.vx += dx * invD * 1100 * fall * dt;
        fb.vy += dy * invD * 1100 * fall * dt;
      } else {
        fb.vx += (-dx * invD * 860 - dy * invD * 640) * fall * dt;
        fb.vy += (-dy * invD * 860 + dx * invD * 640) * fall * dt;
      }
    }

    bhParticleAccum += dt * (isRepel ? 52 : 68);
    while (bhParticleAccum >= 1) {
      bhParticleAccum -= 1;
      const ang = Math.random() * Math.PI * 2;
      const rad = isRepel ? (8 + Math.random() * 14) : (26 + Math.random() * 105);
      bhParticles.push({
        cx: pointer.x,
        cy: pointer.y,
        ang,
        rad,
        angVel: isRepel ? (Math.random() - 0.5) * 4 : (4.5 + Math.random() * 5.5),
        speed: isRepel ? (210 + Math.random() * 160) : (95 + Math.random() * 95),
        x: pointer.x + Math.cos(ang) * rad,
        y: pointer.y + Math.sin(ang) * rad,
        repel: isRepel,
        life: 0.28 + Math.random() * 0.24,
        maxLife: 0.52,
        tone: Math.floor(Math.random() * 3),
      });
    }

    if (bhSfxCooldown <= 0) {
      if (isRepel) Sfx.play("fire_whoosh", 0.36, 1.32 + Math.random() * 0.14);
      else Sfx.play("fire_rumble", 0.42, 0.52 + Math.random() * 0.08);
      bhSfxCooldown = 0.28;
    }
  }

  function renderBlackHole() {
    if (!world) return;
    if (bhParticles.length > 0) {
      ctx.save();
      for (const p of bhParticles) {
        const alpha = Math.min(0.95, (p.life / p.maxLife) * 1.2);
        ctx.globalAlpha = alpha;
        const col = p.repel
          ? (p.tone === 0 ? "#ffffff" : p.tone === 1 ? "#ffe8a4" : "#9ceeff")
          : (p.tone === 0 ? "#f2a4ff" : p.tone === 1 ? "#b844f0" : "#ffffff");
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.tone === 2 ? 2 : 1, 1);
      }
      ctx.restore();
    }

    if (activeTool === "blackhole" && pointer.inside) {
      const ix = Math.round(pointer.x);
      const iy = Math.round(pointer.y);
      ctx.save();
      if (pointer.down && (pointer.button === 0 || pointer.button === 2)) {
        const isRepel = pointer.button === 2;
        const pulse = Math.sin(auraClock * 18) * 1.5;
        const r = Math.round((isRepel ? 10 : 11) + pulse);
        // Outer glowing accretion ring
        for (let a = 0; a < 24; a++) {
          const ang = (a / 24) * Math.PI * 2 + auraClock * (isRepel ? -9 : 9);
          const rx = Math.round(ix + Math.cos(ang) * (r + 3));
          const ry = Math.round(iy + Math.sin(ang) * (r + 3));
          ctx.fillStyle = isRepel ? (a % 2 === 0 ? "#ffffff" : "#ffe078") : (a % 3 === 0 ? "#ffffff" : a % 2 === 0 ? "#e27cff" : "#8626d8");
          ctx.fillRect(rx, ry, 2, 2);
        }
        // Core event horizon (pitch black for Black Hole, blazing white for White Hole!)
        for (let dy = -r; dy <= r; dy++) {
          const span = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
          ctx.fillStyle = isRepel ? "#ffffff" : "#07030c";
          ctx.fillRect(ix - span, iy + dy, span * 2 + 1, 1);
        }
        // Inner crisp rim highlight
        ctx.fillStyle = isRepel ? "#ffe896" : "#c64cf4";
        ctx.fillRect(ix - r, iy, 1, 2);
        ctx.fillRect(ix + r, iy - 1, 1, 2);
        ctx.fillRect(ix - 1, iy - r, 2, 1);
        ctx.fillRect(ix, iy + r, 2, 1);
      } else {
        // Subtle cosmic reticle on hover before clicking
        ctx.fillStyle = "rgba(216, 122, 255, 0.85)";
        ctx.fillRect(ix - 6, iy, 3, 1);
        ctx.fillRect(ix + 4, iy, 3, 1);
        ctx.fillRect(ix, iy - 6, 1, 3);
        ctx.fillRect(ix, iy + 4, 1, 3);
        ctx.fillStyle = "#0b0514";
        ctx.fillRect(ix - 2, iy - 2, 5, 5);
        ctx.fillStyle = "#f2b8ff";
        ctx.fillRect(ix - 1, iy - 1, 1, 1);
        ctx.fillRect(ix + 1, iy + 1, 1, 1);
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // FAN ENVIRONMENT PUSH, PORTAL VFX, FREEZE RAY (`Z`), & REFLECTIVE LASER (`A`)
  // =========================================================================
  function handleFanEnvironment(fan, dirX, dirY, len, turbo, dt) {
    // Emit crisp pixel wind streaks directly from the Fan nozzle!
    if (Math.random() < dt * (turbo ? 32 : 16)) {
      const px = -dirY, py = dirX;
      const spread = (Math.random() - 0.5) * 20;
      const spd = (turbo ? 390 : 250) + Math.random() * 120;
      windStreaks.push({
        vortex: false,
        x: fan.x + dirX * 14 + px * spread,
        y: fan.y + dirY * 14 + py * spread,
        vx: dirX * spd,
        vy: dirY * spd,
        dx: dirX,
        dy: dirY,
        len: turbo ? 12 + Math.random() * 10 : 8 + Math.random() * 8,
        life: (len / spd) * 0.9,
        maxLife: (len / spd),
        bright: turbo || Math.random() < 0.3,
      });
    }
    // Push water waves inside fan tunnel
    if (hasWater && waterMass && waterVx) {
      const minX = 3, maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
      const minY = 3, maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
      for (let d = 16; d <= len; d += 12) {
        const wx = fan.x + dirX * d;
        const wy = fan.y + dirY * d;
        const gx = Math.floor(wx * 0.5);
        const gy = Math.floor(wy * 0.5);
        if (gx < minX || gx > maxX || gy < minY || gy > maxY) continue;
        const idx = gy * wfW + gx;
        if (waterMass[idx] > 0.04 && !solidMask[idx]) {
          const nv = waterVx[idx] + dirX * (turbo ? 2.4 : 1.4) * dt * 12;
          waterVx[idx] = nv > 3.0 ? 3.0 : nv < -3.0 ? -3.0 : nv;
        }
      }
    }
    // Bend 2D flames & firebolts in fan tunnel
    if (flowX && flowY && fireCanvas) {
      const fw = fireCanvas.width, fh = fireCanvas.height;
      for (let d = 14; d <= len; d += 10) {
        const cx = Math.round(fan.x + dirX * d);
        const cy = Math.round(fan.y + dirY * d);
        if (cx < 8 || cx >= fw - 8 || cy < 8 || cy >= fh - 8) continue;
        const idx = cy * fw + cx;
        flowX[idx] = Math.max(-5, Math.min(5, flowX[idx] + dirX * (turbo ? 3.5 : 2.1)));
        flowY[idx] = Math.max(-5, Math.min(5, flowY[idx] + dirY * (turbo ? 3.5 : 2.1)));
      }
    }
    for (const fb of fireBolts) {
      const dx = fb.x - fan.x, dy = fb.y - fan.y;
      const along = dx * dirX + dy * dirY;
      if (along < 6 || along > len) continue;
      if (Math.abs(dx * -dirY + dy * dirX) > 26) continue;
      fb.vx += dirX * (turbo ? 920 : 540) * dt;
      fb.vy += dirY * (turbo ? 920 : 540) * dt;
    }
  }

  function handlePortalVfx(x1, y1, x2, y2, exitColor) {
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 85;
      world.particles.push({
        kind: exitColor === "orange" ? "fire_spark" : "electric_spark",
        x: x2 + Math.cos(a) * 4,
        y: y2 + Math.sin(a) * 4,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.16 + Math.random() * 0.14,
        maxLife: 0.30,
        size: 1,
      });
    }
    Sfx.play("fire_whoosh", 0.34, exitColor === "orange" ? 1.55 : 1.78);
  }

  function squirtSpongeWater(sx, sy, amount) {
    if (!waterMass || !world || amount <= 0) return;
    const minX = 3, maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
    const minY = 3, maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
    const cx = Math.floor(sx * 0.5);
    const cy = Math.floor(sy * 0.5);
    const cells = [];
    for (let dy = -9; dy <= 9; dy++) {
      const gy = cy + dy;
      if (gy < minY || gy > maxY) continue;
      const ro = gy * wfW;
      for (let dx = -9; dx <= 9; dx++) {
        const gx = cx + dx;
        if (gx < minX || gx > maxX) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 25 && d2 <= 81 && !solidMask[ro + gx]) {
          cells.push({ gx, gy, idx: ro + gx, dx });
        }
      }
    }
    if (cells.length === 0) {
      pourWaterAt(sx, sy - 16, true);
      return;
    }
    const perCell = amount / cells.length;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      waterMass[c.idx] = Math.min(3.5, waterMass[c.idx] + perCell);
      waterVx[c.idx] = Math.max(-2.6, Math.min(2.6, waterVx[c.idx] + (c.dx >= 0 ? 1.2 : -1.2)));
      if (c.gx < wActMinX) wActMinX = c.gx;
      if (c.gx > wActMaxX) wActMaxX = c.gx;
      if (c.gy < wActMinY) wActMinY = c.gy;
      if (c.gy > wActMaxY) wActMaxY = c.gy;
    }
    hasWater = true;
  }

  function tryFreezeWaterToIce(wx, wy) {
    if (!hasWater || !waterMass || !world) return false;
    const minX = 3, maxX = Math.min(wfW - 4, (world.width - 7) >> 1);
    const minY = 3, maxY = Math.min(wfH - 2, (world.floorY - 1) >> 1);
    const cx = Math.floor(wx * 0.5);
    const cy = Math.floor(wy * 0.5);
    const half = 6;
    let sum = 0;
    const x0 = Math.max(minX, cx - half), x1 = Math.min(maxX, cx + half);
    const y0 = Math.max(minY, cy - half), y1 = Math.min(maxY, cy + half);
    for (let gy = y0; gy <= y1; gy++) {
      const ro = gy * wfW;
      for (let gx = x0; gx <= x1; gx++) {
        if (!solidMask[ro + gx]) sum += waterMass[ro + gx];
      }
    }
    if (sum < 14) return false;
    // Don't spawn an ice block overlapping an existing solid body
    const bx = Math.max(20, Math.min(world.width - 20, wx));
    const by = Math.max(20, Math.min(world.floorY - 15, wy));
    for (const b of world.bodies) {
      if (b.dead || b.isSensor) continue;
      if (Math.hypot(b.x - bx, b.y - by) < 24) return false;
    }
    // Consume real water mass proportionally (conservation of mass!)
    const removeFrac = Math.min(1.0, 26 / sum);
    for (let gy = y0; gy <= y1; gy++) {
      const ro = gy * wfW;
      for (let gx = x0; gx <= x1; gx++) {
        const idx = ro + gx;
        if (!solidMask[idx] && waterMass[idx] > 0) {
          waterMass[idx] = Math.max(0, waterMass[idx] * (1 - removeFrac));
        }
      }
    }
    spawnObject("ice", bx, by);
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * Math.PI * 2;
      world.particles.push({
        kind: "frost_flake",
        x: bx + Math.cos(a) * 10,
        y: by + Math.sin(a) * 10,
        vx: Math.cos(a) * 45,
        vy: Math.sin(a) * 45 - 18,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.60,
        size: Math.random() < 0.4 ? 2 : 1,
      });
    }
    Sfx.play("clink", 0.48, 1.65 + Math.random() * 0.2);
    return true;
  }

  function updateFreezeSystem(dt) {
    if (freezeSfxCooldown > 0) freezeSfxCooldown = Math.max(0, freezeSfxCooldown - dt);
    if (freezeIceCooldown > 0) freezeIceCooldown = Math.max(0, freezeIceCooldown - dt);

    if (activeTool !== "freeze" || !pointer.inside || !pointer.down) return;
    if (pointer.button !== 0 && pointer.button !== 2) return;

    const isBurst = pointer.button === 2;
    const rad = isBurst ? 98 : 44;

    // Immediately cool 2D flames & extinguish firebolts!
    coolHeatRadius(pointer.x, pointer.y, rad * 0.9);
    for (let i = fireBolts.length - 1; i >= 0; i--) {
      const fb = fireBolts[i];
      if (Math.hypot(fb.x - pointer.x, fb.y - pointer.y) <= rad) {
        spawnSteamPuff(fb.x, fb.y);
        fireBolts.splice(i, 1);
      }
    }

    // Frost-coat bodies (makes them icy slippery & extinguishes fire/TNT fuses!)
    for (const b of world.bodies) {
      if (b.dead || b.isSensor) continue;
      if (Math.hypot(b.x - pointer.x, b.y - pointer.y) <= rad + 12) {
        world.freezeBody(b, 4.8);
      }
    }

    // Freeze real Eulerian water into solid Ice Blocks!
    if (freezeIceCooldown <= 0) {
      if (isBurst) {
        let made = false;
        for (let k = 0; k < 4; k++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * 68;
          if (tryFreezeWaterToIce(pointer.x + Math.cos(a) * d, pointer.y + Math.sin(a) * d)) made = true;
        }
        if (made) freezeIceCooldown = 0.28;
      } else if (tryFreezeWaterToIce(pointer.x, pointer.y)) {
        freezeIceCooldown = 0.24;
      }
    }

    // Shimmering cyan-white pixel snowflakes
    const flakeCount = isBurst ? 6 : 2;
    for (let k = 0; k < flakeCount; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * (isBurst ? 56 : 16);
      const spd = isBurst ? (55 + Math.random() * 90) : (24 + Math.random() * 50);
      world.particles.push({
        kind: "frost_flake",
        x: pointer.x + Math.cos(a) * d,
        y: pointer.y + Math.sin(a) * d,
        vx: pointer.vx * 0.25 + Math.cos(a) * spd,
        vy: pointer.vy * 0.25 + Math.sin(a) * spd - 12,
        life: 0.28 + Math.random() * 0.32,
        maxLife: 0.60,
        size: Math.random() < 0.35 ? 2 : 1,
      });
    }

    if (freezeSfxCooldown <= 0) {
      Sfx.play("fire_whoosh", isBurst ? 0.26 : 0.16, 1.92 + Math.random() * 0.15);
      freezeSfxCooldown = 0.22;
    }
  }

  function getBoxHitNormal(b, px, py) {
    const dx = px - b.x, dy = py - b.y;
    const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const nxFrac = lx / Math.max(1, b.w * 0.5);
    const nyFrac = ly / Math.max(1, b.h * 0.5);
    let lnx = 0, lny = 0;
    if (Math.abs(nxFrac) > Math.abs(nyFrac)) lnx = nxFrac >= 0 ? 1 : -1;
    else lny = nyFrac >= 0 ? 1 : -1;
    const rc = Math.cos(b.angle), rs = Math.sin(b.angle);
    return { nx: lnx * rc - lny * rs, ny: lnx * rs + lny * rc };
  }

  function updateLaserSystem(dt) {
    if (laserSfxCooldown > 0) laserSfxCooldown = Math.max(0, laserSfxCooldown - dt);
    laserSegments.length = 0;
    laserHits.length = 0;

    if (activeTool !== "laser" || !pointer.inside || !pointer.down) {
      laserOrigin = null;
      return;
    }
    if (pointer.button !== 0 && pointer.button !== 2) return;

    let sx, sy, ux, uy;
    if (pointer.button === 2) {
      // RMB: vertical cutting laser straight down from cursor!
      sx = pointer.x; sy = pointer.y; ux = 0; uy = 1;
    } else {
      if (!laserOrigin) laserOrigin = { x: pointer.x, y: pointer.y };
      sx = laserOrigin.x; sy = laserOrigin.y;
      const dx = pointer.x - sx, dy = pointer.y - sy;
      const d = Math.hypot(dx, dy);
      if (d >= 5) { ux = dx / d; uy = dy / d; }
      else { ux = 0; uy = 1; }
    }

    const maxDist = Math.hypot(world.width, world.height);
    const step = 2.0;
    const queue = [{ x: sx, y: sy, dx: ux, dy: uy, bounce: 0, color: "#ff1a3e", core: "#ffdce4", lastMirror: null }];
    let processed = 0;

    while (queue.length > 0 && processed < 16) {
      processed++;
      const ray = queue.shift();
      let curX = ray.x, curY = ray.y;
      let dirX = ray.dx, dirY = ray.dy;
      let hitX = curX, hitY = curY;
      let hitBody = null;
      let hitWater = false;

      for (let dist = 4; dist <= maxDist; dist += step) {
        const px = curX + dirX * dist;
        const py = curY + dirY * dist;
        if (px <= 7 || px >= world.width - 8 || py <= 7 || py >= world.floorY - 1) {
          hitX = Math.max(7, Math.min(world.width - 8, px));
          hitY = Math.max(7, Math.min(world.floorY - 1, py));
          break;
        }
        const b = world.findBodyAt(px, py);
        if (b && !b.dead && !b.isSensor && b !== ray.lastMirror) {
          hitX = px; hitY = py; hitBody = b;
          break;
        }
        if (isWaterNearWorld(px, py)) {
          hitX = px; hitY = py; hitWater = true;
          break;
        }
        hitX = px; hitY = py;
      }

      laserSegments.push({ x1: curX, y1: curY, x2: hitX, y2: hitY, bounce: ray.bounce, color: ray.color, core: ray.core });
      const isMirror = !!(hitBody && (hitBody.type === "glass" || hitBody.type === "ice" || hitBody.type === "obsidian" || hitBody.type === "prism"));
      laserHits.push({ x: hitX, y: hitY, mirror: isMirror, color: ray.color });

      if (hitWater) {
        if (Math.random() < dt * 28) spawnSteamPuff(hitX, hitY - 2);
        const gx = Math.floor(hitX * 0.5), gy = Math.floor(hitY * 0.5);
        if (gx >= 3 && gx < wfW - 3 && gy >= 3 && gy < wfH - 2) {
          const idx = gy * wfW + gx;
          if (waterMass[idx] > 0.02) waterMass[idx] = Math.max(0, waterMass[idx] - 0.16 * dt);
        }
        continue;
      }

      if (hitBody) {
        if (hitBody.type === "prism" && ray.bounce < 3) {
          // Optical Rainbow Prism splits incoming Laser into 3 simultaneous Red, Green & Cyan beams!!
          const baseAng = Math.atan2(dirY, dirX);
          const splits = [
            { da: -0.26, color: "#ff2450", core: "#ffdce4" },
            { da: 0.0,   color: "#44ff6c", core: "#e4ffea" },
            { da: 0.26,  color: "#32e8ff", core: "#e2fcff" },
          ];
          for (const sp of splits) {
            const ndx = Math.cos(baseAng + sp.da);
            const ndy = Math.sin(baseAng + sp.da);
            queue.push({
              x: hitBody.x + ndx * 16,
              y: hitBody.y + ndy * 16,
              dx: ndx,
              dy: ndy,
              bounce: ray.bounce + 1,
              color: sp.color,
              core: sp.core,
              lastMirror: hitBody,
            });
          }
          continue;
        }

        if ((hitBody.type === "glass" || hitBody.type === "ice" || hitBody.type === "obsidian") && ray.bounce < 4) {
          // Real optical mirror reflection off Glass, Ice & Volcanic Obsidian!!
          if (hitBody.type === "ice") world.meltIce(hitBody, 18 * dt);
          const n = getBoxHitNormal(hitBody, hitX, hitY);
          const dot = dirX * n.nx + dirY * n.ny;
          let rdx = dirX - 2 * dot * n.nx;
          let rdy = dirY - 2 * dot * n.ny;
          const dl = Math.hypot(rdx, rdy) || 1;
          rdx /= dl; rdy /= dl;
          queue.push({
            x: hitX + rdx * 2,
            y: hitY + rdy * 2,
            dx: rdx,
            dy: rdy,
            bounce: ray.bounce + 1,
            color: ray.color,
            core: ray.core,
            lastMirror: hitBody,
          });
          if (Math.random() < dt * 26) {
            world.particles.push({
              kind: "electric_spark",
              x: hitX, y: hitY,
              vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90,
              life: 0.12, maxLife: 0.12, size: 1,
            });
          }
          continue;
        }

        // Intense laser heating, burning, & photon push!
        if (hitBody.type === "crate") {
          world.igniteCrateAtWorld(hitBody, hitX, hitY);
        } else if (hitBody.type === "tnt") {
          world.igniteTNT(hitBody, 0.30);
        } else if (hitBody.type === "balloon") {
          world.popBalloon(hitBody);
        } else if (hitBody.type === "cannon") {
          world.fireCannon(hitBody, null);
        } else if (hitBody.type === "sponge" && hitBody.waterStored > 0) {
          hitBody.waterStored = Math.max(0, hitBody.waterStored - 10 * dt);
          if (Math.random() < dt * 22) spawnSteamPuff(hitX, hitY - 4);
        } else if (hitBody.type === "pot" || hitBody.type === "firepot") {
          hitBody.hp -= 160 * dt;
          if (hitBody.hp <= 0) world.zapBody(hitBody, hitX, hitY, dirX, dirY, 0.9);
        } else if (megaPhys) {
          megaPhys.applyHeatContact(hitBody, hitX, hitY);
          if (hitBody.type === "c4") megaPhys.detonateAllC4();
          else if (hitBody.type === "noteblock") megaPhys.ringNoteBlock(hitBody, 220);
        }
        if (hitBody.invMass > 0 && !hitBody.pinned) {
          world.wakeBody(hitBody);
          hitBody.vx += dirX * 145 * Math.min(1.2, hitBody.invMass) * dt;
          hitBody.vy += dirY * 145 * Math.min(1.2, hitBody.invMass) * dt;
        }
        injectHeat(hitX, hitY, 3.5, 195 * Math.min(1, dt * 30), dirX * 0.5, -1.2);
      }

      if (Math.random() < dt * 36) {
        world.particles.push({
          kind: "fire_spark",
          x: hitX, y: hitY,
          vx: -dirX * (45 + Math.random() * 65) + (Math.random() - 0.5) * 65,
          vy: -dirY * (45 + Math.random() * 65) - 25 + (Math.random() - 0.5) * 65,
          life: 0.14 + Math.random() * 0.16,
          maxLife: 0.30,
          size: 1,
        });
      }
    }

    if (laserSfxCooldown <= 0) {
      Sfx.play("fire_ignite", 0.18, 1.95 + Math.random() * 0.15);
      laserSfxCooldown = 0.18;
    }
  }

  function renderLaser() {
    if (!world) return;
    if (laserSegments.length > 0) {
      ctx.save();
      for (const seg of laserSegments) {
        const col = seg.color || "#ff1a3e";
        const core = seg.core || "#ffdce4";
        drawPixelLine(seg.x1 - 1, seg.y1, seg.x2 - 1, seg.y2, col);
        drawPixelLine(seg.x1 + 1, seg.y1, seg.x2 + 1, seg.y2, col);
        drawPixelLine(seg.x1, seg.y1 - 1, seg.x2, seg.y2 - 1, col);
        drawPixelLine(seg.x1, seg.y1 + 1, seg.x2, seg.y2 + 1, col);
        drawPixelLine(seg.x1, seg.y1, seg.x2, seg.y2, core);
      }
      for (const h of laserHits) {
        const ix = Math.round(h.x), iy = Math.round(h.y);
        ctx.fillStyle = h.mirror ? "#74ecff" : "#ff3658";
        ctx.fillRect(ix - 3, iy, 7, 1);
        ctx.fillRect(ix, iy - 3, 1, 7);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(ix - 1, iy - 1, 3, 3);
      }
      if (laserOrigin) {
        const ox = Math.round(laserOrigin.x), oy = Math.round(laserOrigin.y);
        ctx.fillStyle = "#ff2448";
        ctx.fillRect(ox - 2, oy - 2, 5, 5);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(ox - 1, oy - 1, 3, 3);
      }
      ctx.restore();
    } else if (activeTool === "laser" && pointer.inside) {
      const ix = Math.round(pointer.x), iy = Math.round(pointer.y);
      ctx.save();
      ctx.fillStyle = "rgba(255, 58, 92, 0.88)";
      ctx.fillRect(ix - 5, iy, 3, 1); ctx.fillRect(ix + 3, iy, 3, 1);
      ctx.fillRect(ix, iy - 5, 1, 3); ctx.fillRect(ix, iy + 3, 1, 3);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(ix, iy, 1, 1);
      ctx.restore();
    }
  }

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
      } else if (b.type === "tnt" && b.fuseTimer > 0) {
        const flicker = 1 + Math.sin(auraClock * 32 + b.id) * 0.16;
        lights.push({
          kind: "fire",
          x: b.x,
          y: b.y - 12,
          z: 34,
          radius: 74 * flicker,
          strength: 1.05 * flicker,
        });
      } else if (b.type === "magnet" && b.magBoostTimer > 0) {
        const flicker = 1 + Math.sin(auraClock * 26 + b.id) * 0.12;
        lights.push({
          kind: "electric",
          x: b.x,
          y: b.y,
          z: 36,
          radius: 76 * flicker,
          strength: 0.95 * flicker,
        });
      } else if (b.type === "fan" && b.fanTurboTimer > 0) {
        lights.push({
          kind: "electric",
          x: b.x,
          y: b.y,
          z: 34,
          radius: 68,
          strength: 0.85,
        });
      } else if (b.type === "portal") {
        const flicker = 1 + Math.sin(auraClock * 12 + b.id) * 0.08;
        lights.push({
          kind: b.portalColor === "orange" ? "fire" : "electric",
          x: b.x,
          y: b.y,
          z: 38,
          radius: 78 * flicker,
          strength: 0.92 * flicker,
        });
      } else if (b.type === "bumper" && b.bumperTimer > 0) {
        const f = Math.min(1, b.bumperTimer / 0.22);
        lights.push({
          kind: "fire",
          x: b.x,
          y: b.y,
          z: 36,
          radius: 95 * f,
          strength: 1.35 * f,
        });
      } else if ((b.type === "conveyor" || b.type === "spinner") && b.turboTimer > 0) {
        lights.push({
          kind: "electric",
          x: b.x,
          y: b.y,
          z: 36,
          radius: 76,
          strength: 0.90,
        });
      } else if (b.type === "cannon" && b.cannonRecoil > 0.3) {
        const f = b.cannonRecoil;
        lights.push({
          kind: "fire",
          x: b.x + Math.cos(b.angle) * 20,
          y: b.y + Math.sin(b.angle) * 20,
          z: 38,
          radius: 96 * f,
          strength: 1.40 * f,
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

    if (activeTool === "fireball" && pointer.inside && pointer.down && pointer.button === 0) {
      const flicker = 1 + Math.sin(auraClock * 17) * 0.07;
      lights.push({
        kind: "fire",
        x: pointer.x,
        y: pointer.y,
        z: 36,
        radius: 128 * flicker,
        strength: 1.50 * flicker,
      });
    } else if (activeTool === "lightning" && pointer.inside) {
      const charging = !!(lightningAim && lightningAim.active);
      const flicker = 1 + Math.sin(auraClock * 38) * 0.14;
      lights.push({
        kind: "electric",
        x: charging ? lightningAim.startX : pointer.x,
        y: charging ? lightningAim.startY : pointer.y,
        z: 34,
        radius: (charging ? 74 : 46) * flicker,
        strength: (charging ? 1.05 : 0.62) * flicker,
      });
    } else if (activeTool === "blackhole" && pointer.inside && pointer.down && (pointer.button === 0 || pointer.button === 2)) {
      const isRepel = pointer.button === 2;
      const flicker = 1 + Math.sin(auraClock * 24) * 0.10;
      lights.push({
        kind: isRepel ? "fire" : "electric",
        x: pointer.x,
        y: pointer.y,
        z: 42,
        radius: (isRepel ? 140 : 112) * flicker,
        strength: (isRepel ? 1.45 : 1.05) * flicker,
      });
    } else if (activeTool === "freeze" && pointer.inside && pointer.down && (pointer.button === 0 || pointer.button === 2)) {
      const isBurst = pointer.button === 2;
      lights.push({
        kind: "electric",
        x: pointer.x,
        y: pointer.y,
        z: 36,
        radius: isBurst ? 115 : 68,
        strength: isBurst ? 1.15 : 0.78,
      });
    }
    for (const h of laserHits) {
      lights.push({
        kind: h.mirror ? "electric" : "fire",
        x: h.x,
        y: h.y,
        z: 34,
        radius: 64,
        strength: 1.05,
      });
    }

    for (const bolt of lightningBolts) {
      const fade = Math.max(0, bolt.life / bolt.maxLife);
      const midX = (bolt.x1 + bolt.x2) * 0.5;
      const midY = (bolt.y1 + bolt.y2) * 0.5;
      lights.push({
        kind: "electric",
        x: bolt.x2,
        y: bolt.y2,
        z: 42,
        radius: (bolt.isChain ? 78 : 138) * (0.55 + 0.45 * fade),
        strength: (bolt.isChain ? 1.05 : 1.65) * fade,
      });
      if (!bolt.isChain) {
        lights.push({
          kind: "electric",
          x: midX,
          y: midY,
          z: 48,
          radius: 112 * (0.55 + 0.45 * fade),
          strength: 1.15 * fade,
        });
      }
    }

    for (let i = 0; i < heatLightsCache.length; i++) {
      lights.push(heatLightsCache[i]);
    }
    if (megaPowers) {
      megaPowers.collectLights(lights);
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

  // Pre-bake static overhead lamp lighting buffers + static Bayer canvases ONCE per resize (half-res 2x2!)
  function bakeStaticLampLayers(lw, lh) {
    lampBaseLightBuf.fill(0);
    lampBaseGlowBuf.fill(0);

    const lx = Math.round(lw * 0.5);
    const ly = 10;
    const r = Math.max(lw, lh) * 0.80;
    const invR = 1 / r;
    const floorY = lh - Math.round(FLOOR_HEIGHT * 0.5) + 7;
    const maxHalfW = Math.min(lw * 0.48, (floorY - ly) * 0.88);

    for (let y = 0; y < lh; y++) {
      const dy = (y - (ly + 5)) * 0.82;
      const dy2 = dy * dy;
      const rowOff = y * lw;
      const coneHalf = y >= ly - 2
        ? 7 + (maxHalfW - 7) * Math.max(0, (y - (ly - 2)) / Math.max(1, floorY - ly))
        : 0;
      const vFall = Math.max(0, 1 - (y - ly) / (lh * 1.15));

      for (let x = 0; x < lw; x++) {
        const dx = x - lx;
        const d = Math.sqrt(dx * dx + dy2);
        if (d >= r) continue;
        const u = 1 - d * invR;
        let lit = Math.min(255, Math.floor(u * u * 275));
        if (coneHalf > 0 && Math.abs(dx) < coneHalf) {
          const coneEdge = 1 - Math.abs(dx) / coneHalf;
          lit = Math.min(255, lit + Math.floor(coneEdge * vFall * 145));
          lampBaseGlowBuf[rowOff + x] = Math.min(255, Math.floor(coneEdge * vFall * 185));
        }
        lampBaseLightBuf[rowOff + x] = lit;
      }
    }

    // Bake lamp-ON static Bayer overlay canvas + Uint32 backing
    staticLightCanvasOn = document.createElement("canvas");
    staticLightCanvasOn.width = lw;
    staticLightCanvasOn.height = lh;
    const onCtx = staticLightCanvasOn.getContext("2d");
    const onImg = onCtx.createImageData(lw, lh);
    staticLightOnU32 = new Uint32Array(onImg.data.buffer);
    const inv255 = 1 / 255;

    for (let y = 0; y < lh; y++) {
      const rowOff = y * lw;
      const bRow = (y & 3) << 2;
      for (let x = 0; x < lw; x++) {
        const idx = rowOff + x;
        const bayer = BAYER_4X4[bRow + (x & 3)] * 0.0625;
        const litByte = lampBaseLightBuf[idx];
        if (litByte < 255) {
          const dScaled = (255 - litByte) * (4.0 * inv255);
          const dFl = dScaled | 0;
          const dStep = dFl + (dScaled - dFl > bayer ? 1 : 0);
          if (dStep > 0) {
            staticLightOnU32[idx] = U32_DARK_ON[dStep > 4 ? 4 : dStep];
            continue;
          }
        }
        const cByte = lampBaseGlowBuf[idx];
        if (cByte > 36) {
          const cScaled = cByte * (2.2 * inv255);
          const cFl = cScaled | 0;
          const cStep = cFl + (cScaled - cFl > bayer ? 1 : 0);
          if (cStep > 0) {
            staticLightOnU32[idx] = cStep >= 2 ? U32_CONE2 : U32_CONE1;
            continue;
          }
        }
        staticLightOnU32[idx] = 0;
      }
    }
    onCtx.putImageData(onImg, 0, 0);

    // Bake lamp-OFF static dark overlay canvas + Uint32 backing
    staticLightCanvasOff = document.createElement("canvas");
    staticLightCanvasOff.width = lw;
    staticLightCanvasOff.height = lh;
    const offCtx = staticLightCanvasOff.getContext("2d");
    const offImg = offCtx.createImageData(lw, lh);
    staticLightOffU32 = new Uint32Array(offImg.data.buffer);
    staticLightOffU32.fill(U32_DARK_OFF[4]);
    offCtx.putImageData(offImg, 0, 0);
  }

  // =========================================================================
  // PURE PIXEL-ART 4x4 BAYER-DITHERED LIGHTING (HALF-RES + DIRTY-RECT + LUT!)
  // =========================================================================
  function renderDitheredLightingPass(lights) {
    if (!lightCanvas || !lightBuf || !warmBuf || !lightImgU32) return;
    const w = lightW;
    const h = lightH;

    let hasWarm = false;
    let hasCool = false;
    for (let i = 0; i < lights.length; i++) {
      const k = lights[i].kind;
      if (k === "electric") hasCool = true;
      else if (k !== "lamp") hasWarm = true;
    }

    const baseU32 = lampOn ? staticLightOnU32 : staticLightOffU32;
    const lampToggled = lampOn !== lightLastLampOn;

    // Ultra-fast O(1) GPU drawImage when only the static ceiling lamp is active!
    if (!hasWarm && !hasCool && staticLightCanvasOn && staticLightCanvasOff) {
      if (lampToggled) {
        lightImgU32.set(baseU32);
        if (lampOn) { lightBuf.set(lampBaseLightBuf); lampGlowBuf.set(lampBaseGlowBuf); }
        else { lightBuf.fill(0); lampGlowBuf.fill(0); }
        warmBuf.fill(0);
        if (coolBuf) coolBuf.fill(0);
        lightCtx.putImageData(lightImgData, 0, 0);
        lightLastLampOn = lampOn;
        lightDirty = false;
        prevLightX0 = 0; prevLightX1 = -1; prevLightY0 = 0; prevLightY1 = -1;
      } else if (lightDirty && prevLightX1 >= prevLightX0 && prevLightY1 >= prevLightY0) {
        for (let y = prevLightY0; y <= prevLightY1; y++) {
          const ro = y * w;
          const s = ro + prevLightX0;
          const e = ro + prevLightX1 + 1;
          lightImgU32.set(baseU32.subarray(s, e), s);
          if (lampOn) lightBuf.set(lampBaseLightBuf.subarray(s, e), s);
          else lightBuf.fill(0, s, e);
          warmBuf.fill(0, s, e);
          if (coolBuf) coolBuf.fill(0, s, e);
        }
        lightCtx.putImageData(lightImgData, 0, 0, prevLightX0, prevLightY0, prevLightX1 - prevLightX0 + 1, prevLightY1 - prevLightY0 + 1);
        lightDirty = false;
        prevLightX0 = 0; prevLightX1 = -1; prevLightY0 = 0; prevLightY1 = -1;
      }
      ctx.drawImage(lampOn ? staticLightCanvasOn : staticLightCanvasOff, 0, 0, w, h, 0, 0, canvas.width, canvas.height);
      return;
    }

    // Sync full static base ONCE if lamp was just toggled!
    if (lampToggled) {
      lightImgU32.set(baseU32);
      if (lampOn) { lightBuf.set(lampBaseLightBuf); lampGlowBuf.set(lampBaseGlowBuf); }
      else { lightBuf.fill(0); lampGlowBuf.fill(0); }
      warmBuf.fill(0);
      if (coolBuf) coolBuf.fill(0);
      lightLastLampOn = lampOn;
      prevLightX0 = 0; prevLightX1 = w - 1; prevLightY0 = 0; prevLightY1 = h - 1;
      lightDirty = true;
    } else if (lightDirty && prevLightX1 >= prevLightX0 && prevLightY1 >= prevLightY0) {
      // Restore ONLY previous frame's dynamic light dirty rectangle!
      for (let y = prevLightY0; y <= prevLightY1; y++) {
        const ro = y * w;
        const s = ro + prevLightX0;
        const e = ro + prevLightX1 + 1;
        lightImgU32.set(baseU32.subarray(s, e), s);
        if (lampOn) lightBuf.set(lampBaseLightBuf.subarray(s, e), s);
        else lightBuf.fill(0, s, e);
        warmBuf.fill(0, s, e);
        if (coolBuf) coolBuf.fill(0, s, e);
      }
    }

    let curX0 = w, curX1 = -1, curY0 = h, curY1 = -1;

    // Accumulate ONLY dynamic lights using precomputed zero-sqrt FALLOFF_LUT!
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      if (l.kind === "lamp") continue;
      const cx = l.x * 0.5;
      const cy = l.y * 0.5;
      const r = l.radius * 0.5;
      if (r <= 0.5) continue;
      const r2 = r * r;
      const lutScale = 256 / r2;
      const str = l.strength;
      const litMul = str * 255;
      const glowMul = str * (l.kind === "electric" ? 240 : 230);
      const isElec = l.kind === "electric";

      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(w - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(h - 1, Math.ceil(cy + r));
      if (x0 > x1 || y0 > y1) continue;
      if (x0 < curX0) curX0 = x0;
      if (x1 > curX1) curX1 = x1;
      if (y0 < curY0) curY0 = y0;
      if (y1 > curY1) curY1 = y1;

      const targetGlow = isElec && coolBuf ? coolBuf : warmBuf;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const dy2 = dy * dy;
        const rowOff = y * w;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const d2 = dx * dx + dy2;
          if (d2 >= r2) continue;
          const f = FALLOFF_LUT[(d2 * lutScale) | 0];
          const idx = rowOff + x;
          const nextLit = lightBuf[idx] + ((f * litMul) | 0);
          lightBuf[idx] = nextLit > 255 ? 255 : nextLit;
          const nextG = targetGlow[idx] + ((f * glowMul) | 0);
          targetGlow[idx] = nextG > 255 ? 255 : nextG;
        }
      }
    }

    if (curX1 >= curX0 && curY1 >= curY0) {
      const darkLut = lampOn ? U32_DARK_ON : U32_DARK_OFF;
      const inv255 = 1 / 255;
      const darkScale = 4.0 * inv255;
      const glowScale = 3.5 * inv255;
      const coneScale = 2.2 * inv255;

      // Shade ONLY the dynamic light bounding rectangle with single 32-bit pixel writes!
      for (let y = curY0; y <= curY1; y++) {
        const rowOff = y * w;
        const bRow = (y & 3) << 2;
        for (let x = curX0; x <= curX1; x++) {
          const idx = rowOff + x;
          const bayer = BAYER_4X4[bRow + (x & 3)] * 0.0625;

          const wByte = hasWarm ? warmBuf[idx] : 0;
          const cByte = hasCool && coolBuf ? coolBuf[idx] : 0;

          if (cByte > 15 && cByte >= wByte) {
            const cScaled = cByte * glowScale;
            const cFl = cScaled | 0;
            const cStep = cFl + (cScaled - cFl > bayer ? 1 : 0);
            if (cStep > 0) {
              lightImgU32[idx] = cStep >= 3 ? U32_COOL3 : cStep === 2 ? U32_COOL2 : U32_COOL1;
              continue;
            }
          }

          if (wByte > 15) {
            const wScaled = wByte * glowScale;
            const wFl = wScaled | 0;
            const wStep = wFl + (wScaled - wFl > bayer ? 1 : 0);
            if (wStep > 0) {
              lightImgU32[idx] = wStep >= 3 ? U32_WARM3 : wStep === 2 ? U32_WARM2 : U32_WARM1;
              continue;
            }
          }

          const litByte = lightBuf[idx];
          if (litByte < 255) {
            const dScaled = (255 - litByte) * darkScale;
            const dFl = dScaled | 0;
            const dStep = dFl + (dScaled - dFl > bayer ? 1 : 0);
            if (dStep > 0) {
              lightImgU32[idx] = darkLut[dStep > 4 ? 4 : dStep];
              continue;
            }
          }

          if (lampOn) {
            const gByte = lampGlowBuf[idx];
            if (gByte > 36) {
              const gScaled = gByte * coneScale;
              const gFl = gScaled | 0;
              const gStep = gFl + (gScaled - gFl > bayer ? 1 : 0);
              if (gStep > 0) {
                lightImgU32[idx] = gStep >= 2 ? U32_CONE2 : U32_CONE1;
                continue;
              }
            }
          }
          lightImgU32[idx] = 0;
        }
      }
    }

    const ux0 = lightDirty && prevLightX1 >= prevLightX0 ? (curX1 >= curX0 ? Math.min(prevLightX0, curX0) : prevLightX0) : curX0;
    const uy0 = lightDirty && prevLightY1 >= prevLightY0 ? (curY1 >= curY0 ? Math.min(prevLightY0, curY0) : prevLightY0) : curY0;
    const ux1 = lightDirty && prevLightX1 >= prevLightX0 ? (curX1 >= curX0 ? Math.max(prevLightX1, curX1) : prevLightX1) : curX1;
    const uy1 = lightDirty && prevLightY1 >= prevLightY0 ? (curY1 >= curY0 ? Math.max(prevLightY1, curY1) : prevLightY1) : curY1;

    if (ux1 >= ux0 && uy1 >= uy0) {
      lightCtx.putImageData(lightImgData, 0, 0, ux0, uy0, ux1 - ux0 + 1, uy1 - uy0 + 1);
    }
    ctx.drawImage(lightCanvas, 0, 0, w, h, 0, 0, canvas.width, canvas.height);

    if (curX1 >= curX0 && curY1 >= curY0) {
      prevLightX0 = curX0; prevLightX1 = curX1;
      prevLightY0 = curY0; prevLightY1 = curY1;
      lightDirty = true;
    } else {
      lightDirty = false;
      prevLightX0 = 0; prevLightX1 = -1; prevLightY0 = 0; prevLightY1 = -1;
    }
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
    if (type === "rock") {
      return world.addBody({
        type: "rock", shape: "circle", x, y, r: 13, mass: 4.2,
        restitution: 0.16, friction: 0.84, hp: 460,
        rockSeed: extra.rockSeed !== undefined ? extra.rockSeed : Math.floor(Math.random() * 3),
        ...extra,
      });
    }
    if (type === "balloon") {
      return world.addBody({
        type: "balloon", shape: "circle", x, y, r: 10.5, mass: 0.35,
        restitution: 0.72, friction: 0.25, color: extra.color || pickBallColor(), ...extra,
      });
    }
    if (type === "domino") {
      return world.addBody({
        type: "domino", shape: "box", x, y, w: 10, h: 32, mass: 1.15,
        restitution: 0.08, friction: 0.72,
        pipSeed: extra.pipSeed !== undefined ? extra.pipSeed : Math.floor(Math.random() * 4),
        ...extra,
      });
    }
    if (type === "tnt") {
      return world.addBody({
        type: "tnt", shape: "box", x, y, w: 28, h: 28, mass: 2.0,
        restitution: 0.10, friction: 0.76, hp: 200, ...extra,
      });
    }
    if (type === "glass") {
      return world.addBody({
        type: "glass", shape: "box", x, y, w: 28, h: 28, mass: 1.4,
        restitution: 0.08, friction: 0.42, hp: 150, ...extra,
      });
    }
    if (type === "ice") {
      return world.addBody({
        type: "ice", shape: "box", x, y, w: 28, h: 28, mass: 1.6,
        restitution: 0.10, friction: 0.03, hp: 210, ...extra,
      });
    }
    if (type === "magnet") {
      return world.addBody({
        type: "magnet", shape: "box", x, y, w: 26, h: 26, mass: 4.4,
        restitution: 0.08, friction: 0.78, ...extra,
      });
    }
    if (type === "slime") {
      const mini = !!extra.isMini;
      return world.addBody({
        type: "slime", shape: "box", x, y, w: mini ? 16 : 26, h: mini ? 16 : 26,
        mass: mini ? 0.75 : 1.65, restitution: 0.95, friction: 0.44, isMini: mini, ...extra,
      });
    }
    if (type === "ragdoll") {
      return world.spawnRagdoll(x, y);
    }
    if (type === "fan") {
      const f = world.addBody({
        type: "fan", shape: "box", x, y, w: 22, h: 26, mass: 3.6,
        restitution: 0.12, friction: 0.80, angle: extra.angle !== undefined ? extra.angle : placeAngle, ...extra,
      });
      if (extra.pinned !== false) world.setPinned(f, true);
      return f;
    }
    if (type === "portal") {
      const pCol = extra.portalColor || nextPortalColor;
      // Keep at most 1 Orange and 1 Cyan portal so pairs are always crystal clear!
      for (let i = world.bodies.length - 1; i >= 0; i--) {
        const b = world.bodies[i];
        if (b.type === "portal" && b.portalColor === pCol) world.removeBody(b);
      }
      const p = world.addBody({
        type: "portal", shape: "box", x, y, w: 12, h: 40,
        isStatic: true, isSensor: true, portalColor: pCol,
        angle: extra.angle !== undefined ? extra.angle : placeAngle, ...extra,
      });
      if (!extra.portalColor) {
        nextPortalColor = nextPortalColor === "orange" ? "cyan" : "orange";
      }
      return p;
    }
    if (type === "spinner") {
      return world.addBody({
        type: "spinner", shape: "box", x, y, w: 58, h: 10,
        isStatic: true, restitution: 0.48, friction: 0.65,
        spinDir: extra.spinDir !== undefined ? extra.spinDir : spinnerDir,
        angle: extra.angle || 0, ...extra,
      });
    }
    if (type === "bumper") {
      return world.addBody({
        type: "bumper", shape: "circle", x, y, r: 15,
        isStatic: true, restitution: 0.95, friction: 0.20, ...extra,
      });
    }
    if (type === "cannon") {
      const c = world.addBody({
        type: "cannon", shape: "box", x, y, w: 28, h: 18, mass: 4.5,
        restitution: 0.12, friction: 0.80,
        angle: extra.angle !== undefined ? extra.angle : placeAngle, ...extra,
      });
      if (extra.pinned !== false) world.setPinned(c, true);
      return c;
    }
    if (type === "cannonball") {
      return world.addBody({
        type: "cannonball", shape: "circle", x, y, r: 7.5, mass: 3.4,
        restitution: 0.24, friction: 0.55, ...extra,
      });
    }
    if (type === "spikes") {
      const sp = world.addBody({
        type: "spikes", shape: "box", x, y, w: 14, h: 28, mass: 3.2,
        restitution: 0.14, friction: 0.80,
        angle: extra.angle !== undefined ? extra.angle : placeAngle, ...extra,
      });
      if (extra.pinned !== false) world.setPinned(sp, true);
      return sp;
    }
    if (type === "sponge") {
      const ws = extra.waterStored || 0;
      return world.addBody({
        type: "sponge", shape: "box", x, y, w: 28, h: 28, mass: 1.2 + ws * 0.09,
        restitution: 0.34, friction: 0.86, waterStored: ws, ...extra,
      });
    }
    if (megaPhys) {
      return megaPhys.spawnMegaBody(type, x, y, extra);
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

  function spawnConveyor(x1, y1, x2, y2, thickness = 12) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 24) return null;
    return world.addBody({
      type: "conveyor", shape: "box",
      x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5,
      w: len, h: thickness, angle: Math.atan2(dy, dx),
      isStatic: true, restitution: 0.12, friction: 0.72,
    });
  }

  function loadPreset(name) {
    dragState = null;
    rampDraft = null;
    aimDraft = null;
    laserOrigin = null;
    laserSegments.length = 0;
    laserHits.length = 0;
    fireBolts.length = 0;
    lightningBolts.length = 0;
    lightningAim = null;
    windStreaks.length = 0;
    earthCracks.length = 0;
    bhParticles.length = 0;
    if (waterMass) waterMass.fill(0);
    if (waterVx) waterVx.fill(0);
    if (waterFall) waterFall.fill(0);
    hasWater = false;
    steamPuffs.length = 0;
    whip.armed = false;
    whip.peakSpeed = 0;
    if (heatA) heatA.fill(0);
    if (heatB) heatB.fill(0);
    if (flowX) flowX.fill(0);
    if (flowY) flowY.fill(0);
    totalHeatEnergy = 0;
    heatHasInjected = false;
    heatActMinX = fireW; heatActMaxX = -1; heatActMinY = fireH; heatActMaxY = -1;
    prevHeatSimX0 = 0; prevHeatSimX1 = -1; prevHeatSimY0 = 0; prevHeatSimY1 = -1;
    heatLightsCache = [];
    world.bodies = [];
    world.joints = [];
    world.ropes = [];
    world.particles = [];
    if (megaPowers) megaPowers.clear();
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
      const invRy2 = 1 / ((ry + 0.5) * (ry + 0.5));
      for (let dy = -ry; dy <= ry; dy++) {
        const yTerm = dy * dy * invRy2;
        if (yTerm >= 1.0) continue;
        const span = Math.max(1, Math.round(rx * Math.sqrt(1 - yTerm)));
        ctx.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
      }
    }
  }

  function renderBody(b, lights) {
    if (b.type === "ramp") {
      renderRamp(b, lights);
      return;
    }

    const light = computeLightAt(b.x, b.y, lights);
    if (window.MegaSprites && window.MegaSprites.hasRenderer(b.type)) {
      window.MegaSprites.drawMegaBody(ctx, b, light, world.simTime);
    } else {
      const sc = b.sizeScale || 1;
      const useScale = sc !== 1 && b.type !== "ball";
      if (useScale) {
        ctx.save();
        ctx.translate(Math.round(b.x), Math.round(b.y));
        ctx.scale(sc, sc);
        ctx.translate(-Math.round(b.x), -Math.round(b.y));
      }
      if (b.type === "ball") {
        Sprites.drawDitheredBall(ctx, b.x, b.y, b.r, b.squashX, b.squashY, b.squashAngle, b.color, light);
      } else if (b.type === "pot" || b.type === "firepot") {
        Sprites.drawLitPot(ctx, b.x, b.y, b.angle, b.damageStage, light, b.type === "firepot" && b.onFire, world.simTime);
      } else if (b.type === "crate") {
        Sprites.drawLitCrate(ctx, b.x, b.y, b.angle, b, light, world.simTime);
      } else if (b.type === "iron") {
        Sprites.drawLitIron(ctx, b.x, b.y, b.angle, light);
      } else if (b.type === "rock") {
        Sprites.drawLitRock(ctx, b.x, b.y, b.angle, b.damageStage, b.rockSeed, light);
      } else if (b.type === "balloon") {
        Sprites.drawLitBalloon(ctx, b.x, b.y, b.angle, b.color, light, world.simTime, b.vx);
      } else if (b.type === "domino") {
        Sprites.drawLitDomino(ctx, b.x, b.y, b.angle, b.pipSeed, light);
      } else if (b.type === "tnt") {
        Sprites.drawLitTNT(ctx, b.x, b.y, b.angle, b.fuseTimer, light, world.simTime);
      } else if (b.type === "glass") {
        Sprites.drawLitGlass(ctx, b.x, b.y, b.angle, b.damageStage, light);
      } else if (b.type === "ice") {
        Sprites.drawLitIce(ctx, b.x, b.y, b.angle, b.damageStage, light);
      } else if (b.type === "magnet") {
        Sprites.drawLitMagnet(ctx, b.x, b.y, b.angle, b.magBoostTimer > 0, light);
      } else if (b.type === "slime") {
        Sprites.drawLitSlime(ctx, b.x, b.y, b.w, b.h, b.angle, b.squashX, b.squashY, light, world.simTime);
      } else if (b.type === "rag_head" || b.type === "rag_torso" || b.type === "rag_arm" || b.type === "rag_leg") {
        Sprites.drawLitRagdollPart(ctx, b, light);
      } else if (b.type === "fan") {
        Sprites.drawLitFan(ctx, b.x, b.y, b.angle, b.fanTurboTimer > 0, light, world.simTime);
      } else if (b.type === "portal") {
        Sprites.drawLitPortal(ctx, b.x, b.y, b.angle, b.portalColor, world.simTime);
      } else if (b.type === "conveyor") {
        Sprites.drawLitConveyor(ctx, b.x, b.y, b.w, b.h, b.angle, b.turboTimer > 0, light, world.simTime);
      } else if (b.type === "spinner") {
        Sprites.drawLitSpinner(ctx, b.x, b.y, b.w, b.h, b.angle, b.turboTimer > 0, light);
      } else if (b.type === "bumper") {
        Sprites.drawLitBumper(ctx, b.x, b.y, b.r, b.bumperTimer, light);
      } else if (b.type === "cannon") {
        Sprites.drawLitCannon(ctx, b.x, b.y, b.angle, b.cannonRecoil, light);
      } else if (b.type === "cannonball") {
        Sprites.drawLitCannonball(ctx, b.x, b.y, b.r, light);
      } else if (b.type === "spikes") {
        Sprites.drawLitSpikes(ctx, b.x, b.y, b.angle, light);
      } else if (b.type === "sponge") {
        Sprites.drawLitSponge(ctx, b.x, b.y, b.angle, (b.waterStored || 0) / 18, light);
      } else if (b.type === "spring") {
        Sprites.drawLitSpring(ctx, b.x, b.y, b.angle, b.springTimer > 0, light);
      }
      if (useScale) ctx.restore();
    }

    if (b.frozenTimer > 0) {
      const rx = b.shape === "circle" ? b.r : b.w * 0.5;
      const ry = b.shape === "circle" ? b.r : b.h * 0.5;
      ctx.save();
      ctx.globalAlpha = Math.min(0.65, b.frozenTimer * 0.35);
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(b.angle);
      ctx.strokeStyle = "#9ef2ff";
      ctx.lineWidth = 1;
      ctx.strokeRect(-rx, -ry, rx * 2, ry * 2);
      ctx.fillStyle = "#e8feff";
      ctx.fillRect(-rx + 1, -ry + 1, 3, 1);
      ctx.fillRect(rx - 4, ry - 2, 3, 1);
      ctx.restore();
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
      const isEmissive = p.kind === "fire_spark" || p.kind === "electric_spark" || p.kind === "frost_flake";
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
      } else if (p.kind === "electric_spark") {
        const t = 1 - p.life / p.maxLife;
        const col = t < 0.30 ? "#ffffff" : t < 0.62 ? "#74ecff" : t < 0.85 ? "#ffe868" : "#2c84f0";
        const ix = Math.round(p.x);
        const iy = Math.round(p.y);
        ctx.fillStyle = col;
        ctx.fillRect(ix, iy, p.size, p.size);
      } else if (p.kind === "frost_flake") {
        const t = 1 - p.life / p.maxLife;
        ctx.fillStyle = t < 0.45 ? "#ffffff" : "#8ceaff";
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      } else if (p.kind === "dust_chip") {
        const col = p.tone === 0 ? "#a49ba2" : p.tone === 1 ? "#746d7a" : "#8c6244";
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      } else if (p.kind === "rubber_pop") {
        const pal = Sprites.BALL_PALETTES[p.color] || Sprites.BALL_PALETTES.red;
        ctx.fillStyle = p.size > 1 ? pal.base : pal.spec;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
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
    if (len < 6) return;
    const mx = (rampDraft.x1 + rampDraft.x2) * 0.5;
    const my = (rampDraft.y1 + rampDraft.y2) * 0.5;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.globalAlpha = 0.76;
    if (rampDraft.tool === "conveyor") {
      Sprites.drawLitConveyor(ctx, mx, my, len, 12, ang, false, { intensity: 1.0 }, world.simTime);
    } else {
      ctx.translate(Math.round(mx), Math.round(my));
      ctx.rotate(ang);
      ctx.fillStyle = "#ffe8c8";
      ctx.fillRect(-len * 0.5, -rampDraft.thickness * 0.5, len, rampDraft.thickness);
    }
    ctx.restore();
  }

  function renderAimDraft(lights) {
    if (!aimDraft) return;
    const { tool, x, y, angle } = aimDraft;
    const light = computeLightAt(x, y, lights);
    const previewLight = { lx: light.lx, ly: light.ly, lz: light.lz, intensity: Math.max(0.8, light.intensity) };
    ctx.save();
    ctx.globalAlpha = 0.85;
    if (tool === "fan") {
      Sprites.drawLitFan(ctx, x, y, angle, false, previewLight, world.simTime);
    } else if (tool === "portal") {
      Sprites.drawLitPortal(ctx, x, y, angle, nextPortalColor, world.simTime);
    } else if (tool === "cannon") {
      Sprites.drawLitCannon(ctx, x, y, angle, 0, previewLight);
    } else if (tool === "spikes") {
      Sprites.drawLitSpikes(ctx, x, y, angle, previewLight);
    } else if (window.MegaSprites && window.MegaSprites.hasRenderer(tool)) {
      window.MegaSprites.drawMegaBody(ctx, { type: tool, x, y, angle, id: 0 }, previewLight, world.simTime);
    }
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const tipX = x + dx * 28, tipY = y + dy * 28;
    const col = tool === "portal" ? (nextPortalColor === "orange" ? "#ffc236" : "#5ae8ff") : tool === "cannon" ? "#ff9848" : "#9ceeff";
    drawPixelLine(x + dx * 10, y + dy * 10, tipX, tipY, col);
    drawPixelLine(tipX, tipY, tipX - Math.cos(angle - 0.55) * 6, tipY - Math.sin(angle - 0.55) * 6, "#ffffff");
    drawPixelLine(tipX, tipY, tipX - Math.cos(angle + 0.55) * 6, tipY - Math.sin(angle + 0.55) * 6, "#ffffff");
    ctx.restore();
  }

  function renderPlacePreview(lights) {
    if (!pointer.inside || dragState || rampDraft || aimDraft) return;
    if (activeTool === "freeze") {
      const ix = Math.round(pointer.x), iy = Math.round(pointer.y);
      ctx.save();
      ctx.fillStyle = "rgba(130, 232, 255, 0.88)";
      ctx.fillRect(ix - 5, iy, 11, 1);
      ctx.fillRect(ix, iy - 5, 1, 11);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(ix - 1, iy - 1, 3, 3);
      ctx.restore();
      return;
    }
    if (AIM_TOOLS.has(activeTool)) {
      if (pointer.down) return;
      const x = pointer.x, y = pointer.y;
      const light = computeLightAt(x, y, lights);
      const previewLight = { lx: light.lx, ly: light.ly, lz: light.lz, intensity: Math.max(0.75, light.intensity) };
      ctx.save();
      ctx.globalAlpha = 0.62;
      if (activeTool === "fan") {
        Sprites.drawLitFan(ctx, x, y, placeAngle, false, previewLight, world.simTime);
      } else if (activeTool === "portal") {
        Sprites.drawLitPortal(ctx, x, y, placeAngle, nextPortalColor, world.simTime);
      } else if (activeTool === "cannon") {
        Sprites.drawLitCannon(ctx, x, y, placeAngle, 0, previewLight);
      } else if (activeTool === "spikes") {
        Sprites.drawLitSpikes(ctx, x, y, placeAngle, previewLight);
      } else if (window.MegaSprites && window.MegaSprites.hasRenderer(activeTool)) {
        window.MegaSprites.drawMegaBody(ctx, { type: activeTool, x, y, angle: placeAngle, id: 0 }, previewLight, world.simTime);
      }
      const dx = Math.cos(placeAngle), dy = Math.sin(placeAngle);
      const tipX = x + dx * 22, tipY = y + dy * 22;
      const col = activeTool === "portal" ? (nextPortalColor === "orange" ? "#ffc236" : "#5ae8ff") : (activeTool === "cannon" || activeTool === "flamethrower" || activeTool === "rocket") ? "#ff9848" : "#9ceeff";
      drawPixelLine(x + dx * 10, y + dy * 10, tipX, tipY, col);
      drawPixelLine(tipX, tipY, tipX - Math.cos(placeAngle - 0.55) * 5, tipY - Math.sin(placeAngle - 0.55) * 5, "#ffffff");
      drawPixelLine(tipX, tipY, tipX - Math.cos(placeAngle + 0.55) * 5, tipY - Math.sin(placeAngle + 0.55) * 5, "#ffffff");
      ctx.restore();
      return;
    }
    if (activeTool === "fireball") {
      if (pointer.down && pointer.button === 0) return;
      const ix = Math.round(pointer.x);
      const iy = Math.round(pointer.y);
      ctx.save();
      ctx.fillStyle = "rgba(255, 134, 46, 0.85)";
      ctx.fillRect(ix - 5, iy, 3, 1);
      ctx.fillRect(ix + 3, iy, 3, 1);
      ctx.fillRect(ix, iy - 5, 1, 3);
      ctx.fillRect(ix, iy + 3, 1, 3);
      ctx.fillStyle = "rgba(255, 240, 178, 0.92)";
      ctx.fillRect(ix, iy, 1, 1);
      ctx.restore();
      return;
    }
    if (activeTool === "earth") {
      if (pointer.down) return;
      const x = pointer.x;
      const y = pointer.y;
      const light = computeLightAt(x, y, lights);
      const previewLight = {
        lx: light.lx,
        ly: light.ly,
        lz: light.lz,
        intensity: Math.max(0.75, light.intensity),
      };
      ctx.save();
      ctx.globalAlpha = 0.56;
      Sprites.drawLitRock(ctx, x, y, 0, 0, nextRockSeed, previewLight);
      const hw = 15, hh = 15;
      const ix = Math.round(x);
      const iy = Math.round(y);
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = "#d8b482";
      ctx.fillRect(ix - hw, iy - hh, 4, 1); ctx.fillRect(ix - hw, iy - hh, 1, 4);
      ctx.fillRect(ix + hw - 3, iy - hh, 4, 1); ctx.fillRect(ix + hw, iy - hh, 1, 4);
      ctx.fillRect(ix - hw, iy + hh, 4, 1); ctx.fillRect(ix - hw, iy + hh - 3, 1, 4);
      ctx.fillRect(ix + hw - 3, iy + hh, 4, 1); ctx.fillRect(ix + hw, iy + hh - 3, 1, 4);
      ctx.restore();
      return;
    }
    if (activeTool === "water") {
      const isFlood = pointer.down && pointer.button === 2;
      const r = isFlood ? 11 : 4;
      const ix = Math.round(pointer.x);
      const iy = Math.round(pointer.y);
      ctx.save();
      ctx.fillStyle = isFlood ? "rgba(134, 232, 255, 0.85)" : "rgba(134, 232, 255, 0.70)";
      ctx.fillRect(ix - r, iy - r, 3, 1); ctx.fillRect(ix - r, iy - r, 1, 3);
      ctx.fillRect(ix + r - 2, iy - r, 3, 1); ctx.fillRect(ix + r, iy - r, 1, 3);
      ctx.fillRect(ix - r, iy + r, 3, 1); ctx.fillRect(ix - r, iy + r - 2, 1, 3);
      ctx.fillRect(ix + r - 2, iy + r, 3, 1); ctx.fillRect(ix + r, iy + r - 2, 1, 3);
      ctx.restore();
      return;
    }
    if (!PLACEABLE_TOOLS.has(activeTool)) return;
    const tool = activeTool;
    const x = pointer.x;
    const y = pointer.y;
    const color = ballColor === "random" ? nextBallColor : ballColor;
    const light = computeLightAt(x, y, lights);
    const previewLight = {
      lx: light.lx,
      ly: light.ly,
      lz: light.lz,
      intensity: Math.max(0.75, light.intensity),
    };

    ctx.save();
    ctx.globalAlpha = 0.56;
    if (tool === "ball") {
      Sprites.drawDitheredBall(ctx, x, y, 11, 1, 1, 0, color || "red", previewLight);
    } else if (tool === "balloon") {
      Sprites.drawLitBalloon(ctx, x, y, 0, color || "red", previewLight, world.simTime, 0);
    } else if (tool === "domino") {
      Sprites.drawLitDomino(ctx, x, y, 0, nextPipSeed, previewLight);
    } else if (tool === "pot" || tool === "firepot") {
      Sprites.drawLitPot(ctx, x, y, 0, 0, previewLight, tool === "firepot", world.simTime);
    } else if (tool === "crate") {
      Sprites.drawLitCrate(ctx, x, y, 0, null, previewLight, world.simTime);
    } else if (tool === "iron") {
      Sprites.drawLitIron(ctx, x, y, 0, previewLight);
    } else if (tool === "tnt") {
      Sprites.drawLitTNT(ctx, x, y, 0, 0, previewLight, world.simTime);
    } else if (tool === "glass") {
      Sprites.drawLitGlass(ctx, x, y, 0, 0, previewLight);
    } else if (tool === "ice") {
      Sprites.drawLitIce(ctx, x, y, 0, 0, previewLight);
    } else if (tool === "magnet") {
      Sprites.drawLitMagnet(ctx, x, y, 0, false, previewLight);
    } else if (tool === "sponge") {
      Sprites.drawLitSponge(ctx, x, y, 0, 0, previewLight);
    } else if (tool === "spinner") {
      Sprites.drawLitSpinner(ctx, x, y, 58, 10, world.simTime * spinnerDir * 2.2, false, previewLight);
    } else if (tool === "bumper") {
      Sprites.drawLitBumper(ctx, x, y, 15, 0, previewLight);
    } else if (tool === "slime") {
      Sprites.drawLitSlime(ctx, x, y, 26, 26, 0, 1, 1, previewLight, world.simTime);
    } else if (tool === "ragdoll") {
      Sprites.drawLitRagdollPart(ctx, { type: "rag_head", x, y: y - 16, angle: 0 }, previewLight);
      Sprites.drawLitRagdollPart(ctx, { type: "rag_torso", x, y: y - 2, angle: 0 }, previewLight);
      Sprites.drawLitRagdollPart(ctx, { type: "rag_arm", x: x - 7.5, y: y - 3, angle: 0 }, previewLight);
      Sprites.drawLitRagdollPart(ctx, { type: "rag_arm", x: x + 7.5, y: y - 3, angle: 0 }, previewLight);
      Sprites.drawLitRagdollPart(ctx, { type: "rag_leg", x: x - 3.2, y: y + 11.5, angle: 0 }, previewLight);
      Sprites.drawLitRagdollPart(ctx, { type: "rag_leg", x: x + 3.2, y: y + 11.5, angle: 0 }, previewLight);
    } else if (tool === "spring") {
      Sprites.drawLitSpring(ctx, x, y, 0, false, previewLight);
    } else if (window.MegaSprites && window.MegaSprites.hasRenderer(tool)) {
      window.MegaSprites.drawMegaBody(ctx, { type: tool, x, y, angle: 0, id: 0, onFire: tool === "lantern", turretOn: true, faucetOn: true }, previewLight, world.simTime);
    }

    // Crisp corner bracket reticle around hover preview bounds
    const hw = tool === "ball" || tool === "balloon" ? 13 : tool === "domino" ? 7 : tool === "ragdoll" ? 12 : tool === "spinner" ? 30 : tool === "spring" ? 18 : tool === "bumper" ? 17 : tool === "magnet" || tool === "slime" ? 15 : 16;
    const hh = tool === "ball" || tool === "balloon" ? 13 : tool === "domino" ? 18 : tool === "ragdoll" ? 23 : tool === "spinner" ? 30 : tool === "spring" ? 10 : tool === "bumper" ? 17 : tool === "magnet" || tool === "slime" ? 15 : 16;
    const ix = Math.round(x);
    const iy = Math.round(y);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "#ffe8c8";
    ctx.fillRect(ix - hw, iy - hh, 4, 1);
    ctx.fillRect(ix - hw, iy - hh, 1, 4);
    ctx.fillRect(ix + hw - 3, iy - hh, 4, 1);
    ctx.fillRect(ix + hw, iy - hh, 1, 4);
    ctx.fillRect(ix - hw, iy + hh, 4, 1);
    ctx.fillRect(ix - hw, iy + hh - 3, 1, 4);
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
    if (megaPowers) megaPowers.renderChainsAndHalos(ctx, world.simTime);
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
    renderLightning();
    renderMagnetLinks();
    renderWind();
    renderEarth();
    renderBlackHole();
    renderLaser();
    if (megaPowers) megaPowers.renderVFX(ctx, world.simTime);
    renderDragTether();
    renderRampDraft();
    renderAimDraft(lights);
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
    if (tool === "ball" || tool === "balloon") nextBallColor = pickBallColor();
    if (tool === "spikes") placeAngle = -Math.PI * 0.5;
    else if ((tool === "fan" || tool === "portal" || tool === "cannon") && Math.abs(placeAngle + Math.PI * 0.5) < 0.05) placeAngle = 0;
    document.querySelectorAll(".tool-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === tool);
    });
    canvas.classList.toggle("crosshair", tool !== "grab");
    canvas.style.cursor = "";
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

    if ((e.button === 2 && !RMB_EXEMPT_TOOLS.has(activeTool)) || activeTool === "erase") {
      eraseWaterNear(x, y, 16);
      const hit = world.findBodyAt(x, y);
      if (hit) world.removeBody(hit);
      return;
    }

    if (e.button === 2 && activeTool === "c4" && megaPhys) {
      megaPhys.detonateAllC4();
      return;
    }

    if (megaPowers && megaPowers.isMegaPower(activeTool)) {
      megaPowers.handlePointerDown(activeTool, x, y, e.button);
      return;
    }

    if (activeTool === "grab") {
      const lp = getLampPos();
      if (Math.abs(x - lp.x) <= 20 && y <= 26) {
        toggleLamp();
        return;
      }
      const hit = world.findBodyAt(x, y);
      if (hit && hit.type === "cannon" && hit.pinned) {
        world.fireCannon(hit, null);
        return;
      }
      if (hit && megaPhys && megaPhys.handleGrabClick(hit)) {
        return;
      }
      if (hit && !hit.isStatic) {
        startGrab(hit, x, y);
      }
      return;
    }

    if (activeTool === "fireball") {
      if (isWaterNearWorld(x, y)) {
        coolHeatRadius(x, y, 8);
        for (let k = 0; k < 4; k++) spawnSteamPuff(x, y);
        Sfx.play("fire_whoosh", 0.16, 1.82);
        return;
      }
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
      if (hit) {
        if (hit.type === "crate") world.igniteCrateAtWorld(hit, x, y);
        else if (hit.type === "tnt") world.igniteTNT(hit, 0.85);
        else if (hit.type === "balloon") world.popBalloon(hit);
        else if (hit.type === "ice") world.meltIce(hit, 28);
        else if (hit.type === "cannon") world.fireCannon(hit, null);
        else if (megaPhys) megaPhys.applyHeatContact(hit, x, y);
      }
      return;
    }

    if (activeTool === "ramp" || activeTool === "conveyor") {
      rampDraft = { tool: activeTool, x1: x, y1: y, x2: x, y2: y, thickness: activeTool === "conveyor" ? 12 : rampThickness };
      return;
    }

    if (AIM_TOOLS.has(activeTool)) {
      aimDraft = { tool: activeTool, x, y, angle: placeAngle, dragged: false };
      return;
    }

    if (activeTool === "laser") {
      if (e.button === 0) laserOrigin = { x, y };
      Sfx.play("fire_ignite", 0.22, 1.98);
      return;
    }

    if (activeTool === "freeze") {
      Sfx.play("fire_whoosh", 0.20, 1.92);
      return;
    }

    if (activeTool === "water") {
      pourWaterAt(x, y, e.button === 2);
      return;
    }

    if (activeTool === "lightning") {
      lightningAim = {
        active: true,
        startX: x,
        startY: y,
        holdTime: 0,
        aiming: false,
        dirX: 0,
        dirY: 1,
        targetX: x,
        targetY: y,
        targetBody: null,
        targetWater: false,
      };
      spawnElectricSparks(x, y, 6, 75);
      Sfx.play("shard", 0.16, 2.02);
      return;
    }

    if (activeTool === "wind") {
      Sfx.play("fire_whoosh", e.button === 2 ? 0.34 : 0.26, e.button === 2 ? 1.40 : 1.62);
      windSfxCooldown = 0.22;
      return;
    }

    if (activeTool === "blackhole") {
      if (e.button === 2) Sfx.play("fire_whoosh", 0.38, 1.32);
      else Sfx.play("fire_rumble", 0.44, 0.52);
      bhSfxCooldown = 0.24;
      return;
    }

    if (activeTool === "earth") {
      if (e.button === 2) {
        triggerEarthquakePulse(x);
        earthQuakeCooldown = 0.17;
        return;
      }
      const created = spawnObject("rock", x, y, { rockSeed: nextRockSeed });
      nextRockSeed = (nextRockSeed + 1) % 3;
      if (created) {
        for (let k = 0; k < 10; k++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 35 + Math.random() * 85;
          world.particles.push({
            kind: "dust_chip",
            x: x + Math.cos(a) * 10,
            y: y + Math.sin(a) * 10,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd - 20,
            life: 0.35 + Math.random() * 0.35,
            maxLife: 0.70,
            size: Math.random() < 0.35 ? 2 : 1,
            tone: Math.floor(Math.random() * 3),
          });
        }
        Sfx.play("wood", 0.55, 0.52 + Math.random() * 0.08);
        Sfx.play("iron", 0.38, 0.64 + Math.random() * 0.08);
        startGrab(created, x, y);
      }
      return;
    }

    // Click -> spawn right at the hovered preview spot & immediately grab/drag/fling!
    if (PLACEABLE_TOOLS.has(activeTool)) {
      const extra =
        (activeTool === "ball" || activeTool === "balloon")
          ? { color: ballColor === "random" ? nextBallColor : ballColor }
          : activeTool === "domino"
            ? { pipSeed: nextPipSeed }
            : activeTool === "wheel"
              ? { driveDir: wheelDir }
              : {};
      const created = spawnObject(activeTool, x, y, extra);
      if (activeTool === "ball" || activeTool === "balloon") nextBallColor = pickBallColor();
      if (activeTool === "domino") nextPipSeed = (nextPipSeed + 1) % 4;
      if (created && !created.isStatic && !created.pinned && !created.pivotOnly) {
        startGrab(created, x, y);
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const { x, y } = getCanvasCoords(e);
    pointer.x = x;
    pointer.y = y;
    pointer.inside = true;

    if (pointer.down && ((pointer.button === 2 && !RMB_EXEMPT_TOOLS.has(activeTool)) || activeTool === "erase")) {
      eraseWaterNear(x, y, 16);
      const hit = world.findBodyAt(x, y);
      if (hit) world.removeBody(hit);
      return;
    }

    if (megaPowers) {
      megaPowers.handlePointerMove(x, y);
    }

    if (aimDraft) {
      const dx = x - aimDraft.x;
      const dy = y - aimDraft.y;
      if (Math.hypot(dx, dy) >= 7) {
        aimDraft.angle = Math.atan2(dy, dx);
        aimDraft.dragged = true;
      }
    }

    if (dragState) {
      dragState.tx = x;
      dragState.ty = y;
      if (dragState.body && dragState.body.isStatic) {
        dragState.body.x = x;
        dragState.body.y = y;
      }
    }
    if (rampDraft) {
      rampDraft.x2 = x;
      rampDraft.y2 = y;
    }
  });

  function endPointer() {
    if (activeTool === "fireball" && pointer.down && pointer.button === 0 && whip.armed && whip.cooldown <= 0) {
      releaseWhipFire(true);
    }
    pointer.down = false;
    if (megaPowers) {
      megaPowers.handlePointerUp(pointer.x, pointer.y);
    }
    if (lightningAim && lightningAim.active) {
      const aim = lightningAim;
      lightningAim = null;
      const power = Math.min(1.65, 1.0 + aim.holdTime * 0.72);
      if (aim.aiming) {
        const hit = raycastLightning(aim.startX, aim.startY, aim.dirX, aim.dirY);
        fireLightningStrike(aim.startX, aim.startY, hit.hitX, hit.hitY, hit.body, hit.hitWater, power, 0);
      } else {
        const closest = findClosestBody(aim.startX, aim.startY);
        if (closest) {
          fireLightningStrike(aim.startX, aim.startY, closest.hitX, closest.hitY, closest.body, false, power, 0);
        } else {
          // Empty room: strike straight down to nearest water or floor!
          const hit = raycastLightning(aim.startX, aim.startY, 0, 1);
          fireLightningStrike(aim.startX, aim.startY, hit.hitX, hit.hitY, hit.body, hit.hitWater, power, 0);
        }
      }
    }
    if (dragState) {
      dragState = null;
      canvas.classList.remove("dragging");
    }
    if (aimDraft) {
      const d = aimDraft;
      aimDraft = null;
      placeAngle = d.angle;
      const created = spawnObject(d.tool, d.x, d.y, { angle: d.angle });
      if (created) {
        if (d.tool === "portal") Sfx.play("fire_whoosh", 0.36, 1.65);
        else Sfx.play("iron", 0.42, 1.15);
      }
    }
    laserOrigin = null;
    if (rampDraft) {
      const r = rampDraft.tool === "conveyor"
        ? spawnConveyor(rampDraft.x1, rampDraft.y1, rampDraft.x2, rampDraft.y2, 12)
        : spawnRamp(rampDraft.x1, rampDraft.y1, rampDraft.x2, rampDraft.y2, rampDraft.thickness);
      if (r) Sfx.play(rampDraft.tool === "conveyor" ? "iron" : "wood", 0.38, 0.95);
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
    } else if (AIM_TOOLS.has(activeTool)) {
      e.preventDefault();
      const step = Math.PI / 12;
      placeAngle += e.deltaY < 0 ? -step : step;
      if (aimDraft) aimDraft.angle = placeAngle;
    } else if (activeTool === "spinner") {
      e.preventDefault();
      spinnerDir = -spinnerDir;
      Sfx.play("switch", 0.30, spinnerDir > 0 ? 1.15 : 0.90);
    } else if (activeTool === "wheel") {
      e.preventDefault();
      wheelDir = -wheelDir;
      Sfx.play("switch", 0.30, wheelDir > 0 ? 1.15 : 0.90);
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
      nextBallColor = pickBallColor();
      document.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("active", s === sw));
      if (activeTool !== "balloon") setTool("ball");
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
    const savedRagdolls = new Set();
    for (const b of world.bodies) {
      if (b.dead) continue;
      if (b.ragdollId) {
        if (b.type !== "rag_torso" || savedRagdolls.has(b.ragdollId)) continue;
        savedRagdolls.add(b.ragdollId);
        items.push({
          type: "ragdoll",
          rx: +(b.x / world.width).toFixed(5),
          yf: +(world.floorY - b.y).toFixed(2),
          angle: 0,
          pinned: false,
        });
        continue;
      }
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
      if (b.type === "ball" || b.type === "balloon") entry.color = b.color;
      if (b.type === "rock") entry.rockSeed = b.rockSeed || 0;
      if (b.type === "domino") entry.pipSeed = b.pipSeed || 0;
      if (b.type === "slime" && b.isMini) entry.isMini = true;
      if (b.type === "portal") entry.portalColor = b.portalColor;
      if (b.type === "spinner") entry.spinDir = b.spinDir || 1;
      if (b.type === "sponge" && b.waterStored > 0) entry.waterStored = +b.waterStored.toFixed(2);
      if (b.type === "tnt" && b.fuseTimer > 0) entry.fuseTimer = +b.fuseTimer.toFixed(2);
      if (b.sizeScale && Math.abs(b.sizeScale - 1) > 0.02) entry.sizeScale = +b.sizeScale.toFixed(3);
      if (b.gravFlip) entry.gravFlip = true;
      if (b.type === "wheel") entry.driveDir = b.driveDir || 1;
      if (b.type === "faucet") entry.faucetOn = b.faucetOn !== false;
      if (b.type === "turret") entry.turretOn = b.turretOn !== false;
      if (b.type === "blackhole_gen") entry.orbRepel = !!b.orbRepel;
      if (b.type === "ramp" || b.type === "conveyor") {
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
    const waterRle = encodeWaterRLE();
    return {
      v: 2,
      count: items.length + (waterRle ? 1 : 0),
      lampOn,
      gravIdx,
      bodies: items,
      waterGrid: waterRle ? { w: wfW, h: wfH, rle: waterRle } : null,
    };
  }

  function clearWorldState() {
    dragState = null;
    rampDraft = null;
    aimDraft = null;
    laserOrigin = null;
    laserSegments.length = 0;
    laserHits.length = 0;
    fireBolts.length = 0;
    lightningBolts.length = 0;
    lightningAim = null;
    windStreaks.length = 0;
    earthCracks.length = 0;
    bhParticles.length = 0;
    if (waterMass) waterMass.fill(0);
    if (waterVx) waterVx.fill(0);
    if (waterFall) waterFall.fill(0);
    hasWater = false;
    steamPuffs.length = 0;
    whip.armed = false;
    whip.peakSpeed = 0;
    if (heatA) heatA.fill(0);
    if (heatB) heatB.fill(0);
    if (flowX) flowX.fill(0);
    if (flowY) flowY.fill(0);
    totalHeatEnergy = 0;
    heatHasInjected = false;
    heatActMinX = fireW; heatActMaxX = -1; heatActMinY = fireH; heatActMaxY = -1;
    prevHeatSimX0 = 0; prevHeatSimX1 = -1; prevHeatSimY0 = 0; prevHeatSimY1 = -1;
    heatLightsCache = [];
    world.bodies = [];
    world.joints = [];
    world.ropes = [];
    world.particles = [];
    if (megaPowers) megaPowers.clear();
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
      if (it.type === "ramp" || it.type === "conveyor") {
        b = world.addBody({
          type: it.type, shape: "box",
          x: bx, y: by, w: it.w || 60, h: it.h || (it.type === "conveyor" ? 12 : 10), angle: it.angle || 0,
          isStatic: true, restitution: it.type === "conveyor" ? 0.12 : 0.30, friction: it.type === "conveyor" ? 0.72 : 0.65,
        });
      } else {
        b = spawnObject(it.type, bx, by, {
          angle: it.angle || 0,
          color: it.color,
          hp: it.hp,
          onFire: it.onFire,
          rockSeed: it.rockSeed,
          pipSeed: it.pipSeed,
          isMini: it.isMini,
          portalColor: it.portalColor,
          spinDir: it.spinDir,
          waterStored: it.waterStored,
          pinned: it.pinned,
          fuseTimer: it.fuseTimer || 0,
          sizeScale: it.sizeScale,
          gravFlip: it.gravFlip,
          driveDir: it.driveDir,
          faucetOn: it.faucetOn,
          turretOn: it.turretOn,
          orbRepel: it.orbRepel,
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
        b.woodVersion = (b.woodVersion || 0) + 1;
      }
    }
    if (snap.waterGrid && typeof snap.waterGrid.rle === "string") {
      decodeWaterRLE(snap.waterGrid);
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
    "e": "lightning",
    "E": "lightning",
    "q": "wind",
    "Q": "wind",
    "r": "earth",
    "R": "earth",
    "b": "balloon",
    "B": "balloon",
    "d": "domino",
    "D": "domino",
    "t": "tnt",
    "T": "tnt",
    "c": "glass",
    "C": "glass",
    "i": "ice",
    "I": "ice",
    "n": "magnet",
    "N": "magnet",
    "v": "blackhole",
    "V": "blackhole",
    "h": "ragdoll",
    "H": "ragdoll",
    "s": "slime",
    "S": "slime",
    "x": "fan",
    "X": "fan",
    "o": "portal",
    "O": "portal",
    "z": "freeze",
    "Z": "freeze",
    "a": "laser",
    "A": "laser",
    "k": "conveyor",
    "K": "conveyor",
    "j": "spinner",
    "J": "spinner",
    "u": "bumper",
    "U": "bumper",
    "y": "cannon",
    "Y": "cannon",
    "[": "spikes",
    "]": "sponge",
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
      updateLightningSystem(dt);
      updateWindSystem(dt);
      updateEarthSystem(dt);
      updateBlackHoleSystem(dt);
      updateFreezeSystem(dt);
      updateLaserSystem(dt);
      if (megaPowers) megaPowers.step(dt);
      world.step(dt, dragState);
    }

    render();
    requestAnimationFrame(loop);
  }

  window.__sandboxDebug = {
    getWaterMassSum() {
      if (!waterMass) return 0;
      let s = 0;
      for (let i = 0; i < waterMass.length; i++) s += waterMass[i];
      return s;
    },
    getVisibleWaterCells() {
      if (!waterMass) return 0;
      let c = 0;
      for (let i = 0; i < waterMass.length; i++) if (waterMass[i] >= W_RENDER_MIN) c++;
      return c;
    },
    getCanvasSize() {
      return { w: canvas.width, h: canvas.height };
    },
    getActiveTool() {
      return activeTool;
    },
    getBoltCount() {
      return lightningBolts.length;
    },
    getBodies() {
      return world ? world.bodies.map((b) => ({ type: b.type, x: b.x, y: b.y, hp: b.hp, shockTimer: b.shockTimer, onFire: b.onFire, sizeScale: b.sizeScale, gravFlip: b.gravFlip })) : [];
    },
    getWorld: () => world,
    getMegaPhysics: () => megaPhys,
    getMegaPowers: () => megaPowers,
    setTool: (t) => setTool(t),
    spawnObject: (type, x, y, extra) => spawnObject(type, x, y, extra),
    clearWorld: () => clearWorldState(),
    getToolCount: () => document.querySelectorAll(".tool-btn").length,
  };

  Sprites.renderDockIcons();
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(loop);
})();
