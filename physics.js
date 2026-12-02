// Custom 2D Rigid-Body Physics Engine for Pixel Toybox Sandbox
// Features:
//  - Strict delta-time (dt) framerate-independent simulation (works identically at 60Hz, 144Hz, & Slow-Mo)
//  - Box2D-style iterative sequential impulse solver with 2-point edge clipping for rock-solid balancing
//  - Slower, crisp 1-pixel spreading wood fire on crates (fewer sparks, charcoal-grey burn trail, crate-to-crate spread)
//  - Explosive Fire Pots: breaking a Fire Pot triggers a big fire explosion + shockwave + 7 FLAMING shards!
//  - Velocity-scaled, weight-tiered real CC0 Foley impact audio

window.Physics = (() => {
  let nextId = 1;

  function impactVol(speed, minSpd, maxSpd, maxVol) {
    if (speed <= minSpd) return 0;
    const t = Math.min(1, (speed - minSpd) / Math.max(1, maxSpd - minSpd));
    return maxVol * Math.pow(t, 1.85);
  }

  function initCrateWoodMap(body) {
    const s = 28;
    const state = new Uint8Array(s * s); // 0=wood, 1=burning, 2=charred grey, 3=broken/missing!
    const fuel = new Float32Array(s * s);
    // Per-pixel organic grain flammability & knots so fire spreads irregularly & randomly!
    const flamm = new Float32Array(s * s);
    const seedA = Math.random() * 100;
    const seedB = Math.random() * 100;
    const knotX = 6 + Math.random() * 16;
    const knotY = 6 + Math.random() * 16;

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = y * s + x;
        const grain = 0.5 + 0.5 * Math.sin(x * 0.45 + seedA + Math.sin(y * 0.35 + seedB) * 2.2);
        const patch = 0.5 + 0.5 * Math.cos((x - y) * 0.55 + seedB);
        const knotDist = Math.hypot(x - knotX, y - knotY);
        const knotFactor = knotDist < 5.0 ? 0.32 : 1.0;
        const rnd = 0.35 + Math.random() * 1.45;
        flamm[i] = Math.max(0.15, Math.min(2.4, (0.35 + 0.75 * grain + 0.55 * patch) * knotFactor * rnd));
        fuel[i] = (2.6 + Math.random() * 3.0) / (0.65 + 0.45 * grain);
      }
    }

    body.woodSize = s;
    body.woodState = state;
    body.woodFuel = fuel;
    body.woodFlamm = flamm;
    body.woodWet = new Float32Array(s * s);
    body.wetCount = 0;
    body.burningCount = 0;
    body.charredCount = 0;
    body.missingCount = 0;
    body.woodVersion = 1;
    body.burnCentroidX = 0;
    body.burnCentroidY = 0;
    body.woodTickAccum = 0;
    body.crumbleAccum = 0;
  }

  function createBody(opts) {
    const isStatic = !!opts.isStatic;
    const pivotOnly = !!opts.pivotOnly;
    const shape = opts.shape || "box";
    const mass = isStatic ? 0 : (opts.mass || 1);
    const invMass = (isStatic || pivotOnly) ? 0 : 1 / mass;

    let inertia = 0;
    if (!isStatic || pivotOnly) {
      const mForI = opts.mass || 2.5;
      if (shape === "circle") {
        const r = opts.r || 12;
        inertia = 0.5 * mForI * r * r;
      } else {
        const w = opts.w || 28;
        const h = opts.h || 28;
        inertia = (mForI * (w * w + h * h)) / 12;
      }
    }

    const body = {
      id: nextId++,
      type: opts.type || "box",
      shape,
      x: opts.x || 0,
      y: opts.y || 0,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      preVx: opts.vx || 0,
      preVy: opts.vy || 0,
      angle: opts.angle || 0,
      omega: opts.omega || 0,
      preOmega: opts.omega || 0,
      r: opts.r || 11,
      w: opts.w || 28,
      h: opts.h || 28,
      baseR: opts.baseR || opts.r || 11,
      baseW: opts.baseW || opts.w || 28,
      baseH: opts.baseH || opts.h || 28,
      sizeScale: opts.sizeScale || 1,
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      mass,
      invMass,
      inertia,
      invInertia: (isStatic && !pivotOnly) || opts.lockRotation ? 0 : (inertia > 0 ? 1 / inertia : 0),
      lockRotation: !!opts.lockRotation,
      isStatic,
      pivotOnly,
      pinned: false,
      sleeping: false,
      sleepTimer: 0,
      prevSleepX: opts.x || 0,
      prevSleepY: opts.y || 0,
      prevSleepA: opts.angle || 0,
      restitution: opts.restitution !== undefined ? opts.restitution : 0.25,
      friction: opts.friction !== undefined ? opts.friction : 0.65,
      color: opts.color || "red",
      squashX: 1,
      squashY: 1,
      squashAngle: 0,
      hp: opts.hp !== undefined ? opts.hp : 100,
      maxHp: opts.hp !== undefined ? opts.hp : 100,
      damageStage: 0,
      onFire: !!opts.onFire,
      flammable: !!opts.flammable,
      firePhase: Math.random() * 16,
      springTimer: 0,
      shockTimer: 0,
      shockHopTimer: 0,
      grounded: false,
      rockSeed: opts.rockSeed !== undefined ? opts.rockSeed : Math.floor(Math.random() * 3),
      pipSeed: opts.pipSeed !== undefined ? opts.pipSeed : Math.floor(Math.random() * 4),
      fuseTimer: opts.fuseTimer || 0,
      magBoostTimer: 0,
      fanTurboTimer: 0,
      turboTimer: 0,
      bumperTimer: 0,
      cannonCooldown: 0,
      cannonRecoil: 0,
      cannonIgnore: 0,
      spinDir: opts.spinDir !== undefined ? opts.spinDir : 1,
      waterStored: opts.waterStored || 0,
      frozenTimer: 0,
      portalCooldown: 0,
      portalColor: opts.portalColor || null,
      isSensor: !!opts.isSensor,
      isMini: !!opts.isMini,
      ragdollId: opts.ragdollId || 0,
      meltAccum: 0,
      gravFlip: !!opts.gravFlip,
      stasis: 0,
      hoverY: opts.hoverY !== undefined ? opts.hoverY : (opts.y || 0),
      driveDir: opts.driveDir !== undefined ? opts.driveDir : 1,
      rocketLit: !!opts.rocketLit,
      burnFuel: opts.burnFuel || 0,
      turretOn: opts.turretOn !== undefined ? opts.turretOn : true,
      aimAngle: opts.aimAngle || 0,
      faucetOn: opts.faucetOn !== undefined ? opts.faucetOn : true,
      orbRepel: !!opts.orbRepel,
      trampDip: 0,
      noteTimer: 0,
      pistonExt: 0,
      pistonPhase: opts.pistonPhase || 0,
      flameJetTimer: 0,
      ufoCrashed: false,
      stickTarget: null,
      stickOx: 0,
      stickOy: 0,
      stickAngOff: 0,
      gyroSpin: opts.gyroSpin || 0,
      dead: false,
    };

    if (body.type === "crate") {
      initCrateWoodMap(body);
    }

    return body;
  }

  function setPinned(body, pinned) {
    if (body.isStatic) return;
    body.pinned = pinned;
    if (pinned) {
      body.invMass = 0;
      body.invInertia = 0;
      body.vx = 0;
      body.vy = 0;
      body.omega = 0;
    } else {
      body.invMass = 1 / body.mass;
      body.invInertia = body.lockRotation ? 0 : 1 / body.inertia;
      body.sleeping = false;
      body.sleepTimer = 0;
    }
  }

  function getBoxVertices(b) {
    if (!b._verts) {
      b._verts = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
      b._vX = NaN; b._vY = NaN; b._vA = NaN;
      b._cosA = 1; b._sinA = 0;
    }
    if (b._vX !== b.x || b._vY !== b.y || b._vA !== b.angle) {
      const hw = b.w * 0.5;
      const hh = b.h * 0.5;
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      b._cosA = c;
      b._sinA = s;
      b._vX = b.x;
      b._vY = b.y;
      b._vA = b.angle;
      const hwc = hw * c, hws = hw * s, hhc = hh * c, hhs = hh * s;
      const v = b._verts;
      v[0].x = b.x - hwc + hhs; v[0].y = b.y - hws - hhc;
      v[1].x = b.x + hwc + hhs; v[1].y = b.y + hws - hhc;
      v[2].x = b.x + hwc - hhs; v[2].y = b.y + hws + hhc;
      v[3].x = b.x - hwc - hhs; v[3].y = b.y - hws + hhc;
    }
    return b._verts;
  }

  function pointInBody(b, px, py) {
    if (b.shape === "circle") {
      const dx = px - b.x;
      const dy = py - b.y;
      const pad = 4;
      return dx * dx + dy * dy <= (b.r + pad) * (b.r + pad);
    }
    const dx = px - b.x;
    const dy = py - b.y;
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const pad = 3;
    return Math.abs(lx) <= b.w * 0.5 + pad && Math.abs(ly) <= b.h * 0.5 + pad;
  }

  function collideCircleCircle(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distSq = dx * dx + dy * dy;
    const rSum = a.r + b.r;
    if (distSq >= rSum * rSum) return null;
    const dist = Math.sqrt(distSq);
    const nx = dist > 1e-5 ? dx / dist : 1;
    const ny = dist > 1e-5 ? dy / dist : 0;
    const penetration = rSum - dist;
    return {
      nx,
      ny,
      contacts: [{ x: a.x + nx * a.r, y: a.y + ny * a.r, pen: penetration, jN: 0, jT: 0 }],
    };
  }

  function collideCircleBox(circle, box) {
    const dx = circle.x - box.x;
    const dy = circle.y - box.y;
    const c = Math.cos(-box.angle);
    const s = Math.sin(-box.angle);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;

    const hw = box.w * 0.5;
    const hh = box.h * 0.5;
    const clampedX = Math.max(-hw, Math.min(hw, lx));
    const clampedY = Math.max(-hh, Math.min(hh, ly));

    const diffX = lx - clampedX;
    const diffY = ly - clampedY;
    const distSq = diffX * diffX + diffY * diffY;
    const r = circle.r;

    if (distSq > r * r) return null;

    let lnx, lny, penetration;
    let contactLx = clampedX;
    let contactLy = clampedY;

    if (distSq < 1e-6) {
      const penX = hw - Math.abs(lx);
      const penY = hh - Math.abs(ly);
      if (penX < penY) {
        lnx = lx >= 0 ? 1 : -1;
        lny = 0;
        penetration = penX + r;
        contactLx = lnx * hw;
      } else {
        lnx = 0;
        lny = ly >= 0 ? 1 : -1;
        penetration = penY + r;
        contactLy = lny * hh;
      }
    } else {
      const dist = Math.sqrt(distSq);
      lnx = diffX / dist;
      lny = diffY / dist;
      penetration = r - dist;
    }

    const cw = Math.cos(box.angle);
    const sw = Math.sin(box.angle);
    const nx = -(lnx * cw - lny * sw);
    const ny = -(lnx * sw + lny * cw);
    const cx = box.x + (contactLx * cw - contactLy * sw);
    const cy = box.y + (contactLx * sw + contactLy * cw);
    return { nx, ny, contacts: [{ x: cx, y: cy, pen: penetration, jN: 0, jT: 0 }] };
  }

  function clipSegmentToLine(vIn, nx, ny, offset) {
    const out = [];
    if (vIn.length < 2) return vIn;
    const d0 = nx * vIn[0].x + ny * vIn[0].y - offset;
    const d1 = nx * vIn[1].x + ny * vIn[1].y - offset;
    if (d0 <= 0) out.push(vIn[0]);
    if (d1 <= 0) out.push(vIn[1]);
    if (d0 * d1 < 0) {
      const t = d0 / (d0 - d1);
      out.push({
        x: vIn[0].x + t * (vIn[1].x - vIn[0].x),
        y: vIn[0].y + t * (vIn[1].y - vIn[0].y),
      });
    }
    return out;
  }

  function findIncidentEdge(verts, refNx, refNy) {
    let minDot = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < 4; i++) {
      const v0 = verts[i];
      const v1 = verts[(i + 1) & 3];
      const ex = v1.x - v0.x;
      const ey = v1.y - v0.y;
      const len = Math.hypot(ex, ey) || 1;
      const enx = ey / len;
      const eny = -ex / len;
      const dot = enx * refNx + eny * refNy;
      if (dot < minDot) {
        minDot = dot;
        bestIdx = i;
      }
    }
    return [verts[bestIdx], verts[(bestIdx + 1) & 3]];
  }

  function collideBoxBox(a, b) {
    const va = getBoxVertices(a);
    const vb = getBoxVertices(b);
    const ac = a._cosA, as = a._sinA;
    const bc = b._cosA, bs = b._sinA;

    const axes = [
      { x: ac, y: as, fromA: true },
      { x: -as, y: ac, fromA: true },
      { x: bc, y: bs, fromA: false },
      { x: -bs, y: bc, fromA: false },
    ];

    let minOverlap = Infinity;
    let bestAxis = null;

    for (const axis of axes) {
      let minA = Infinity, maxA = -Infinity;
      for (const v of va) {
        const p = v.x * axis.x + v.y * axis.y;
        if (p < minA) minA = p;
        if (p > maxA) maxA = p;
      }
      let minB = Infinity, maxB = -Infinity;
      for (const v of vb) {
        const p = v.x * axis.x + v.y * axis.y;
        if (p < minB) minB = p;
        if (p > maxB) maxB = p;
      }
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return null;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        bestAxis = axis;
      }
    }

    const dcx = b.x - a.x;
    const dcy = b.y - a.y;
    let nx = bestAxis.x;
    let ny = bestAxis.y;
    if (dcx * nx + dcy * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const refIsA = bestAxis.fromA;
    const refBody = refIsA ? a : b;
    const incVerts = refIsA ? vb : va;
    const refNx = refIsA ? nx : -nx;
    const refNy = refIsA ? ny : -ny;

    const sideNx = -refNy;
    const sideNy = refNx;
    const refC = Math.cos(refBody.angle);
    const refS = Math.sin(refBody.angle);
    const dotX = Math.abs(refNx * refC + refNy * refS);
    const refHalfNormal = dotX > 0.5 ? refBody.w * 0.5 : refBody.h * 0.5;
    const refHalfSide = dotX > 0.5 ? refBody.h * 0.5 : refBody.w * 0.5;

    const refFaceOffset = refBody.x * refNx + refBody.y * refNy + refHalfNormal;
    const sideCenter = refBody.x * sideNx + refBody.y * sideNy;

    let clipped = findIncidentEdge(incVerts, refNx, refNy);
    clipped = clipSegmentToLine(clipped, sideNx, sideNy, sideCenter + refHalfSide);
    clipped = clipSegmentToLine(clipped, -sideNx, -sideNy, -(sideCenter - refHalfSide));

    const contacts = [];
    for (const pt of clipped) {
      const sep = pt.x * refNx + pt.y * refNy - refFaceOffset;
      if (sep <= 0.5) {
        contacts.push({ x: pt.x, y: pt.y, pen: Math.max(0.01, -sep), jN: 0, jT: 0 });
      }
    }

    if (contacts.length === 0) {
      contacts.push({
        x: (a.x + b.x) * 0.5,
        y: (a.y + b.y) * 0.5,
        pen: minOverlap,
        jN: 0,
        jT: 0,
      });
    }

    return { nx, ny, contacts };
  }

  function createWorld(width, height, floorHeight = 20) {
    const world = {
      width,
      height,
      floorY: height - floorHeight,
      gravity: 540,
      simTime: 0,
      bodies: [],
      particles: [],
      smashedCount: 0,
      shakeTimer: 0,
      shakeIntensity: 0,
      onSmash: null,
      onHeatEmit: null,
      onFireExplosion: null, // Callback (x, y) when a Fire Pot explodes!
      onTNTExplosion: null,  // Callback (x, y) when TNT detonates!
      onIceMelt: null,       // Callback (x, y) -> drips real water into Eulerian water grid!
      onFanBlow: null,       // Callback (fan, dirX, dirY, len, turbo, dt) for water/fire/streaks!
      onPortalTeleport: null,// Callback (ex1, ey1, ex2, ey2, exitColor) for sparks & SFX!
      onCannonFire: null,    // Callback (mx, my, dirX, dirY) for cannon muzzle fire & smoke!
      onSpongeSquirt: null,  // Callback (x, y, amount) -> squirts stored water back into liquid grid!
      isWaterAt: null,       // Callback (x, y) -> boolean (water blocks fire!)
      onSteam: null,         // Callback (x, y) -> emit steam puff!
      magnetLinks: [],       // Active magnet->metal pull lines for rendering
      joints: [],            // Revolute pin joints (for Ragdoll Dummies!)
      ropes: [],             // Steel chain / rope distance constraints (Chain Tool & Pendulums!)
      megaHooks: null,       // Modular extension hooks registered by MegaPhysics
    };
    let nextRagdollId = 1;

    // Unlimited broken shards/parts (NEVER capped or deleted early!)
    function pushShardParticle(p) {
      world.particles.push(p);
    }

    function wakeBody(b) {
      if (!b || b.invMass === 0) return;
      if (b.ragdollId) {
        const rid = b.ragdollId;
        for (let i = 0; i < world.bodies.length; i++) {
          const part = world.bodies[i];
          if (part.ragdollId === rid && part.invMass > 0) {
            part.sleeping = false;
            part.sleepTimer = 0;
          }
        }
        return;
      }
      b.sleeping = false;
      b.sleepTimer = 0;
    }

    function wakeAll() {
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (b.invMass > 0) {
          b.sleeping = false;
          b.sleepTimer = 0;
        }
      }
    }

    function wakeNear(wx, wy, rad) {
      const r2 = rad * rad;
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (!b.sleeping || b.invMass === 0 || b.dead) continue;
        const dx = b.x - wx;
        const dy = b.y - wy;
        if (dx * dx + dy * dy <= r2) {
          b.sleeping = false;
          b.sleepTimer = 0;
        }
      }
    }

    // Carry the FULL rigid-body momentum (linear + rotational omega x r) of a body into its broken pieces!
    function computeBreakMomentum(b, rx, ry, hitNx = 0, hitNy = 0, isWallHit = false) {
      const preSpd2 = b.preVx * b.preVx + b.preVy * b.preVy;
      const curSpd2 = b.vx * b.vx + b.vy * b.vy;
      let baseVx = preSpd2 >= curSpd2 ? b.preVx : b.vx;
      let baseVy = preSpd2 >= curSpd2 ? b.preVy : b.vy;
      const baseOmega = Math.abs(b.preOmega) >= Math.abs(b.omega) ? b.preOmega : b.omega;

      // Exact rigid-body surface velocity at offset (rx, ry)
      let vx = baseVx - baseOmega * ry;
      let vy = baseVy + baseOmega * rx;

      if (isWallHit && (hitNx !== 0 || hitNy !== 0)) {
        // Smashing into a solid floor/wall: preserve ~92% sliding tangential velocity & bounce ~42% normal speed!
        const vn = vx * hitNx + vy * hitNy;
        if (vn < 0) {
          const tx = -hitNy, ty = hitNx;
          const vt = vx * tx + vy * ty;
          const reflVn = -vn * 0.42;
          vx = tx * (vt * 0.92) + hitNx * reflVn;
          vy = ty * (vt * 0.92) + hitNy * reflVn;
        }
      } else {
        vx *= 0.92;
        vy *= 0.92;
      }
      return { vx, vy, omega: baseOmega };
    }

    function addBody(opts) {
      const b = createBody(opts);
      world.bodies.push(b);
      wakeNear(b.x, b.y, 48);
      return b;
    }

    function removeBody(b) {
      if (b.ragdollId) {
        const rid = b.ragdollId;
        for (const p of world.bodies) {
          if (p.ragdollId === rid) p.dead = true;
        }
        world.joints = world.joints.filter((j) => j.ragdollId !== rid);
      } else {
        b.dead = true;
      }
      world.ropes = world.ropes.filter((r) => (!r.a || !r.a.dead) && (!r.b || !r.b.dead));
      wakeNear(b.x, b.y, Math.max(b.w || 28, b.h || 28, (b.r || 12) * 2) + 46);
      world.bodies = world.bodies.filter((x) => x !== b && !x.dead);
    }

    function addRope(a, b, laX, laY, lbX, lbY, len, rigid = false) {
      const rope = { a: a || null, b, laX, laY, lbX, lbY, len: Math.max(10, len), rigid: !!rigid };
      world.ropes.push(rope);
      if (a) wakeBody(a);
      if (b) wakeBody(b);
      return rope;
    }

    function resizeBody(b, mult) {
      if (!b || b.dead || b.type === "portal" || b.type === "ramp" || b.type === "conveyor") return false;
      const cur = b.sizeScale || 1;
      const next = Math.max(0.45, Math.min(2.4, cur * mult));
      if (Math.abs(next - cur) < 0.01) return false;
      const ratio = next / cur;
      b.sizeScale = next;
      if (b.shape === "circle") {
        b.r = b.baseR * next;
      } else {
        b.w = b.baseW * next;
        b.h = b.baseH * next;
        b._vX = NaN; // Invalidate cached box vertices
      }
      if (!b.isStatic && b.mass > 0) {
        b.mass *= ratio * ratio;
        b.invMass = (b.pinned || b.pivotOnly) ? 0 : 1 / b.mass;
        if (b.shape === "circle") b.inertia = 0.5 * b.mass * b.r * b.r;
        else b.inertia = (b.mass * (b.w * b.w + b.h * b.h)) / 12;
        b.invInertia = (b.pinned && !b.pivotOnly) || b.lockRotation ? 0 : (b.inertia > 0 ? 1 / b.inertia : 0);
      }
      wakeBody(b);
      return true;
    }

    function spawnRagdoll(x, y) {
      const rid = nextRagdollId++;
      const head = addBody({ type: "rag_head", shape: "circle", x, y: y - 16, r: 6.5, mass: 0.72, restitution: 0.22, friction: 0.65, ragdollId: rid });
      const torso = addBody({ type: "rag_torso", shape: "box", x, y: y - 2, w: 10, h: 15, mass: 1.85, restitution: 0.14, friction: 0.72, ragdollId: rid });
      const armL = addBody({ type: "rag_arm", shape: "box", x: x - 7.5, y: y - 3, w: 5, h: 12, mass: 0.42, restitution: 0.16, friction: 0.65, ragdollId: rid });
      const armR = addBody({ type: "rag_arm", shape: "box", x: x + 7.5, y: y - 3, w: 5, h: 12, mass: 0.42, restitution: 0.16, friction: 0.65, ragdollId: rid });
      const legL = addBody({ type: "rag_leg", shape: "box", x: x - 3.2, y: y + 11.5, w: 5, h: 13, mass: 0.55, restitution: 0.14, friction: 0.75, ragdollId: rid });
      const legR = addBody({ type: "rag_leg", shape: "box", x: x + 3.2, y: y + 11.5, w: 5, h: 13, mass: 0.55, restitution: 0.14, friction: 0.75, ragdollId: rid });

      world.joints.push(
        { a: torso, b: head, laX: 0, laY: -7.5, lbX: 0, lbY: 5.5, ragdollId: rid },
        { a: torso, b: armL, laX: -5, laY: -5.5, lbX: 0, lbY: -4.5, ragdollId: rid },
        { a: torso, b: armR, laX: 5, laY: -5.5, lbX: 0, lbY: -4.5, ragdollId: rid },
        { a: torso, b: legL, laX: -3, laY: 7.5, lbX: 0, lbY: -5.5, ragdollId: rid },
        { a: torso, b: legR, laX: 3, laY: 7.5, lbX: 0, lbY: -5.5, ragdollId: rid }
      );
      return torso;
    }

    function splitSlime(slime) {
      if (!slime || slime.dead || slime.type !== "slime" || slime.isMini) return false;
      slime.dead = true;
      world.smashedCount += 1;
      wakeNear(slime.x, slime.y, 56);
      const baseVx = slime.preVx || slime.vx || 0;
      const baseVy = slime.preVy || slime.vy || 0;
      for (const side of [-1, 1]) {
        const mini = addBody({
          type: "slime",
          shape: "box",
          x: slime.x + side * 8,
          y: slime.y - 2,
          w: 16,
          h: 16,
          mass: 0.75,
          restitution: 0.96,
          friction: 0.42,
          isMini: true,
          vx: baseVx + side * (75 + Math.random() * 45),
          vy: baseVy - 85 - Math.random() * 45,
          omega: (Math.random() - 0.5) * 8,
        });
        mini.squashX = 1.28;
        mini.squashY = 0.76;
      }
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 90;
        world.particles.push({
          kind: "rubber_pop",
          color: "lime",
          x: slime.x + Math.cos(a) * 5,
          y: slime.y + Math.sin(a) * 5,
          vx: baseVx * 0.4 + Math.cos(a) * spd,
          vy: baseVy * 0.4 + Math.sin(a) * spd - 30,
          life: 0.35 + Math.random() * 0.35,
          maxLife: 0.70,
          size: Math.random() < 0.45 ? 2 : 1,
        });
      }
      Sfx.play("bounce", 0.65, 0.74 + Math.random() * 0.14);
      if (world.onSmash) world.onSmash(world.smashedCount);
      return true;
    }

    function extinguishBody(b) {
      if (!b || b.dead) return;
      if (b.type === "crate" && b.woodState && b.burningCount > 0) {
        const st = b.woodState;
        for (let i = 0; i < st.length; i++) {
          if (st[i] === 1) st[i] = 2;
        }
        b.burningCount = 0;
        b.onFire = false;
        b.woodVersion = (b.woodVersion || 0) + 1;
        if (world.onSteam) world.onSteam(b.x, b.y - 6);
      } else if (b.type === "firepot" && b.onFire) {
        b.onFire = false;
        if (world.onSteam) world.onSteam(b.x, b.y - 8);
      } else if (b.type === "tnt" && b.fuseTimer > 0) {
        b.fuseTimer = 0;
        if (world.onSteam) world.onSteam(b.x, b.y - 12);
      } else if ((b.type === "charcoal" || b.type === "plane" || b.type === "lantern") && b.onFire) {
        b.onFire = false;
        b.burnFuel = 0;
        if (world.onSteam) world.onSteam(b.x, b.y - 8);
      } else if (b.type === "rocket" && b.rocketLit) {
        b.rocketLit = false;
        if (world.onSteam) world.onSteam(b.x, b.y - 8);
      }
    }

    function freezeBody(b, dur = 4.5) {
      if (!b || b.dead || b.type === "portal") return;
      extinguishBody(b);
      b.frozenTimer = Math.max(b.frozenTimer || 0, dur);
    }

    function squeezeSponge(sponge, frac = 0.6) {
      if (!sponge || sponge.dead || sponge.type !== "sponge") return 0;
      const stored = sponge.waterStored || 0;
      if (stored < 0.35) return 0;
      const release = stored * Math.max(0.1, Math.min(1.0, frac));
      sponge.waterStored = Math.max(0, stored - release);
      const newMass = 1.2 + sponge.waterStored * 0.09;
      sponge.mass = newMass;
      if (!sponge.pinned && !sponge.isStatic) sponge.invMass = 1 / newMass;
      if (world.onSpongeSquirt) world.onSpongeSquirt(sponge.x, sponge.y, release);
      Sfx.play("bounce", Math.min(0.42, 0.16 + release * 0.03), 0.82 + Math.random() * 0.18);
      return release;
    }

    function fireCannon(cannon, payloadBody = null) {
      if (!cannon || cannon.dead || cannon.type !== "cannon" || cannon.cannonCooldown > 0) return null;
      cannon.cannonCooldown = 0.44;
      cannon.cannonRecoil = 1.0;
      const dirX = Math.cos(cannon.angle);
      const dirY = Math.sin(cannon.angle);
      const muzzleX = Math.max(12, Math.min(world.width - 12, cannon.x + dirX * 22));
      const muzzleY = Math.max(12, Math.min(world.floorY - 8, cannon.y + dirY * 22));

      let launched = null;
      if (payloadBody && !payloadBody.dead) {
        launched = payloadBody;
        const spd = 640;
        if (payloadBody.ragdollId) {
          const rid = payloadBody.ragdollId;
          const pivX = payloadBody.x, pivY = payloadBody.y;
          for (const part of world.bodies) {
            if (part.ragdollId !== rid || part.dead) continue;
            part.x = Math.max(10, Math.min(world.width - 10, muzzleX + (part.x - pivX)));
            part.y = Math.max(10, Math.min(world.floorY - 8, muzzleY + (part.y - pivY)));
            part.vx = dirX * spd;
            part.vy = dirY * spd;
            part.preVx = part.vx;
            part.preVy = part.vy;
            part.cannonIgnore = 0.45;
            wakeBody(part);
          }
        } else {
          payloadBody.x = muzzleX;
          payloadBody.y = muzzleY;
          payloadBody.vx = dirX * spd;
          payloadBody.vy = dirY * spd;
          payloadBody.preVx = payloadBody.vx;
          payloadBody.preVy = payloadBody.vy;
          payloadBody.cannonIgnore = 0.45;
          wakeBody(payloadBody);
        }
      } else {
        launched = addBody({
          type: "cannonball",
          shape: "circle",
          x: muzzleX,
          y: muzzleY,
          r: 7.5,
          mass: 3.4,
          restitution: 0.24,
          friction: 0.55,
          vx: dirX * 680,
          vy: dirY * 680,
        });
        launched.cannonIgnore = 0.45;
      }

      // Unpinned cannons recoil dramatically backward!
      if (!cannon.pinned && cannon.invMass > 0) {
        wakeBody(cannon);
        cannon.vx -= dirX * 185;
        cannon.vy -= dirY * 185;
        cannon.omega += (Math.random() - 0.5) * 4;
      }

      world.shakeTimer = Math.max(world.shakeTimer, 0.14);
      world.shakeIntensity = Math.max(world.shakeIntensity, 3.8);
      for (let k = 0; k < 10; k++) {
        const spread = (Math.random() - 0.5) * 0.7;
        const a = cannon.angle + spread;
        const spd = 95 + Math.random() * 145;
        world.particles.push({
          kind: "fire_spark",
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 15,
          life: 0.18 + Math.random() * 0.22,
          maxLife: 0.40,
          size: Math.random() < 0.4 ? 2 : 1,
        });
      }
      if (world.onCannonFire) world.onCannonFire(muzzleX, muzzleY, dirX, dirY);
      Sfx.play("fire_rumble", 0.75, 0.72 + Math.random() * 0.10);
      Sfx.play("wood", 0.58, 0.52 + Math.random() * 0.08);
      Sfx.play("iron", 0.45, 0.65 + Math.random() * 0.10);
      return launched;
    }

    // Ignite ONE exact pixel on a wooden crate from a world coordinate (blocked by water & wet wood!)
    function igniteCrateAtWorld(crate, wx, wy) {
      if (!crate || crate.type !== "crate" || !crate.woodState || crate.dead) return false;
      if (world.isWaterAt && world.isWaterAt(wx, wy)) {
        if (world.onSteam && Math.random() < 0.22) world.onSteam(wx, wy);
        return false;
      }
      const dx = wx - crate.x;
      const dy = wy - crate.y;
      const c = Math.cos(-crate.angle);
      const s = Math.sin(-crate.angle);
      const lx = Math.round(dx * c - dy * s + crate.woodSize * 0.5);
      const ly = Math.round(dx * s + dy * c + crate.woodSize * 0.5);
      const cx = Math.max(0, Math.min(crate.woodSize - 1, lx));
      const cy = Math.max(0, Math.min(crate.woodSize - 1, ly));
      const idx = cy * crate.woodSize + cx;
      if (crate.woodWet && crate.woodWet[idx] > 0.08) {
        // Wet wood blocks fire! Heat slowly steams it dry if out of water
        crate.woodWet[idx] = Math.max(0, crate.woodWet[idx] - 0.16);
        if (world.onSteam && Math.random() < 0.22) world.onSteam(wx, wy);
        return false;
      }
      if (crate.woodState[idx] === 0) {
        const wasLit = crate.burningCount > 0;
        crate.woodState[idx] = 1;
        crate.burningCount++;
        crate.onFire = true;
        crate.woodVersion = (crate.woodVersion || 0) + 1;
        wakeBody(crate);
        if (!wasLit) {
          crate.burnCentroidX = wx;
          crate.burnCentroidY = wy;
          Sfx.play("fire_ignite", 0.30, 0.95 + Math.random() * 0.15);
        }
        return true;
      }
      return false;
    }

    // Detach a real jagged cluster of charred pixels from an exposed edge of a burning/burnt crate!
    function detachBurntChunkFromCrate(crate, seedX, seedY) {
      const s = crate.woodSize;
      const st = crate.woodState;
      const targetSize = 6 + Math.floor(Math.random() * 12); // Chunky 6..17 pixel piece!
      const visited = new Uint8Array(s * s);
      const queue = [[seedX, seedY]];
      const picked = [];
      visited[seedY * s + seedX] = 1;

      while (queue.length > 0 && picked.length < targetSize) {
        // Pick slightly randomly from frontier for jagged organic broken chunks!
        const qi = Math.floor(Math.random() * queue.length);
        const [cx, cy] = queue.splice(qi, 1)[0];
        const idx = cy * s + cx;
        const v = st[idx];
        if (v !== 2 && !(v === 1 && picked.length > 2 && Math.random() < 0.35)) continue;
        picked.push({ x: cx, y: cy, state: v });

        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + ox, ny = cy + oy;
          if (nx < 0 || nx >= s || ny < 0 || ny >= s) continue;
          const nIdx = ny * s + nx;
          if (!visited[nIdx] && (st[nIdx] === 2 || st[nIdx] === 1)) {
            visited[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }

      if (picked.length < 4) return false;

      // Carve out those exact pixels on the crate -> transparent missing chunk!
      for (const pt of picked) {
        const idx = pt.y * s + pt.x;
        if (st[idx] === 1) crate.burningCount = Math.max(0, crate.burningCount - 1);
        else if (st[idx] === 2) crate.charredCount = Math.max(0, crate.charredCount - 1);
        st[idx] = 3;
        crate.missingCount++;
      }
      crate.woodVersion = (crate.woodVersion || 0) + 1;

      const pc = Sprites.buildDetachedWoodChunk(picked);
      if (!pc) return false;

      const c = Math.cos(crate.angle);
      const sn = Math.sin(crate.angle);
      const rx = pc.ox * c - pc.oy * sn;
      const ry = pc.ox * sn + pc.oy * c;
      const mom = computeBreakMomentum(crate, rx, ry, 0, 0, false);
      const maxLife = 4.2 + Math.random() * 1.4;

      pushShardParticle({
        kind: "shard",
        isWood: true,
        piece: pc,
        onFire: pc.onFire,
        x: crate.x + rx,
        y: crate.y + ry,
        vx: mom.vx + rx * 1.4 + (Math.random() - 0.5) * 24,
        vy: mom.vy + ry * 1.1 + (Math.random() - 0.5) * 20,
        angle: crate.angle,
        omega: mom.omega + (Math.random() - 0.5) * 6,
        r: pc.r,
        life: maxLife,
        maxLife,
        bounces: 0,
        settled: false,
      });
      return true;
    }

    // Break a natural jagged wooden chunk right off the struck edge/corner of a crate!
    function detachImpactWoodChunk(crate, worldX, worldY, hitNx = 0, hitNy = 0, isWallHit = false) {
      const s = crate.woodSize;
      const st = crate.woodState;
      if (!st) return false;

      const dx = (worldX !== undefined ? worldX : crate.x) - crate.x;
      const dy = (worldY !== undefined ? worldY : crate.y) - crate.y;
      const c = Math.cos(-crate.angle);
      const sn = Math.sin(-crate.angle);
      const targetX = Math.max(0, Math.min(s - 1, Math.round(dx * c - dy * sn + 14)));
      const targetY = Math.max(0, Math.min(s - 1, Math.round(dx * sn + dy * c + 14)));

      // Find nearest intact exposed edge pixel to the strike point
      let seedX = -1, seedY = -1, bestD2 = Infinity;
      for (let y = 0; y < s; y++) {
        const ro = y * s;
        for (let x = 0; x < s; x++) {
          const idx = ro + x;
          if (st[idx] === 3) continue;
          const onEdge =
            x === 0 || y === 0 || x === s - 1 || y === s - 1 ||
            st[idx - 1] === 3 || st[idx + 1] === 3 ||
            st[idx - s] === 3 || st[idx + s] === 3;
          if (!onEdge) continue;
          const d2 = (x - targetX) * (x - targetX) + (y - targetY) * (y - targetY);
          if (d2 < bestD2) {
            bestD2 = d2;
            seedX = x;
            seedY = y;
          }
        }
      }
      if (seedX < 0) return false;

      const targetSize = 18 + Math.floor(Math.random() * 18); // Natural jagged 18..35 px wood chunk!
      const visited = new Uint8Array(s * s);
      const queue = [[seedX, seedY]];
      const picked = [];
      visited[seedY * s + seedX] = 1;

      while (queue.length > 0 && picked.length < targetSize) {
        const qi = Math.floor(Math.random() * queue.length);
        const [cx, cy] = queue.splice(qi, 1)[0];
        const idx = cy * s + cx;
        const v = st[idx];
        if (v === 3) continue;
        picked.push({ x: cx, y: cy, state: v });

        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + ox, ny = cy + oy;
          if (nx < 0 || nx >= s || ny < 0 || ny >= s) continue;
          const nIdx = ny * s + nx;
          if (!visited[nIdx] && st[nIdx] !== 3) {
            visited[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }
      if (picked.length < 6) return false;

      for (const pt of picked) {
        const idx = pt.y * s + pt.x;
        if (st[idx] === 1) crate.burningCount = Math.max(0, crate.burningCount - 1);
        else if (st[idx] === 2) crate.charredCount = Math.max(0, crate.charredCount - 1);
        st[idx] = 3;
        crate.missingCount++;
      }
      crate.woodVersion = (crate.woodVersion || 0) + 1;

      const pc = Sprites.buildDetachedWoodChunk(picked);
      if (!pc) return false;

      const rc = Math.cos(crate.angle);
      const rs = Math.sin(crate.angle);
      const rx = pc.ox * rc - pc.oy * rs;
      const ry = pc.ox * rs + pc.oy * rc;
      const dist = Math.hypot(rx, ry) || 1;
      const mom = computeBreakMomentum(crate, rx, ry, hitNx, hitNy, isWallHit);
      const burst = 26 + Math.random() * 46;
      const maxLife = 4.4 + Math.random() * 1.4;

      pushShardParticle({
        kind: "shard",
        isWood: true,
        piece: pc,
        onFire: pc.onFire,
        x: crate.x + rx,
        y: crate.y + ry,
        vx: mom.vx + (rx / dist) * burst + (Math.random() - 0.5) * 26,
        vy: mom.vy + (ry / dist) * burst - 16 - Math.random() * 20,
        angle: crate.angle,
        omega: mom.omega + (Math.random() - 0.5) * 8.5,
        r: pc.r,
        life: maxLife,
        maxLife,
        bounces: 0,
        settled: false,
      });
      return true;
    }

    // Shatter a wooden crate into its real remaining jagged Voronoi wood/charcoal chunks carrying full momentum!
    function breakBurntCrate(crate, impactSpeed = 120, hitNx = 0, hitNy = 0, isWallHit = false) {
      if (crate.dead) return;
      crate.dead = true;
      wakeNear(crate.x, crate.y, 64);

      const pieces = Sprites.splitLiveCrateIntoChunks(crate);
      const c = Math.cos(crate.angle);
      const sn = Math.sin(crate.angle);

      for (const pc of pieces) {
        const rx = pc.ox * c - pc.oy * sn;
        const ry = pc.ox * sn + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const mom = computeBreakMomentum(crate, rx, ry, hitNx, hitNy, isWallHit);
        const burst = 28 + Math.random() * 58;
        const maxLife = 4.5 + Math.random() * 1.5;

        pushShardParticle({
          kind: "shard",
          isWood: true,
          piece: pc,
          onFire: pc.onFire,
          x: crate.x + rx,
          y: crate.y + ry,
          vx: mom.vx + (rx / dist) * burst + (Math.random() - 0.5) * 28,
          vy: mom.vy + (ry / dist) * burst - 22 - Math.random() * 26,
          angle: crate.angle,
          omega: mom.omega + (Math.random() - 0.5) * 9,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
          settled: false,
        });
      }

      const vol = Math.min(0.75, 0.24 + (impactSpeed / 360) * 0.5);
      Sfx.play("wood_break", vol, 0.88 + Math.random() * 0.2);
    }

    // Damage a crate on impact:
    //  - Fresh crates stay VERY sturdy (way stronger than ceramic pots — never chip from normal drops!)
    //  - Massive slams / iron / lightning chip off jagged wood chunks piece-by-piece until breaking apart!
    //  - Burnt crates become dramatically more fragile and crumble easily!
    function damageCrate(crate, impulse, impactSpeed, hitX, hitY, hitNx = 0, hitNy = 0, isWallHit = false) {
      if (crate.dead || !crate.woodState) return;
      const totalPx = crate.woodSize * crate.woodSize;
      const burntFrac = (crate.charredCount + crate.missingCount + crate.burningCount * 0.5) / totalPx;

      if (burntFrac < 0.08) {
        // Fresh sturdy wood: WAY stronger than pots — only takes damage from massive heavy slams or lightning!
        if (impulse < 480) return;
        const dmg = (impulse - 435) * 0.38;
        crate.hp -= dmg;
        if (crate.hp <= 0 || crate.missingCount > totalPx * 0.52) {
          breakBurntCrate(crate, impactSpeed, hitNx, hitNy, isWallHit);
        } else {
          detachImpactWoodChunk(crate, hitX, hitY, hitNx, hitNy, isWallHit);
          const vol = impactVol(impactSpeed, 110, 460, 0.72);
          if (vol > 0.03) Sfx.play("wood_break", vol * 0.58, 1.04 + Math.random() * 0.16);
        }
        return;
      }

      // Burnt or heavily chipped crate: fragility scales naturally with how much burned/broke away!
      const breakThreshold = Math.max(28, 220 - burntFrac * 340);
      if (impulse >= breakThreshold && (burntFrac > 0.22 || crate.hp <= 140)) {
        breakBurntCrate(crate, impactSpeed, hitNx, hitNy, isWallHit);
      } else if (impulse >= breakThreshold * 0.55) {
        crate.hp -= (impulse - breakThreshold * 0.4) * 0.55;
        detachImpactWoodChunk(crate, hitX, hitY, hitNx, hitNy, isWallHit);
        if (crate.hp <= 0 || crate.missingCount > totalPx * 0.56) {
          breakBurntCrate(crate, impactSpeed, hitNx, hitNy, isWallHit);
        } else {
          const vol = Math.min(0.60, 0.20 + (impactSpeed / 380) * 0.36);
          Sfx.play("wood_break", vol, 1.0 + Math.random() * 0.18);
        }
      }
    }

    // Strict dt-driven organic random 1-pixel wood fire spread + piece-by-piece crumbling planks!
    function stepWoodFire(dt) {
      const bodies = world.bodies;
      const tickStep = 0.08;
      let activeCrates = null;

      for (let bi = 0; bi < bodies.length; bi++) {
        const crate = bodies[bi];
        if (crate.type !== "crate" || crate.dead || !crate.woodState) continue;
        // O(1) instant skip for clean dry unburnt crates (huge win with 300+ crates!)
        if (crate.burningCount === 0 && crate.charredCount === 0 && (crate.wetCount || 0) === 0) continue;

        const s = crate.woodSize;
        const totalPx = s * s;

        // 0. Slowly dry wet wood pixels over time when out of water
        if (crate.wetCount > 0 && crate.woodWet) {
          const wet = crate.woodWet;
          let wc = 0;
          let changed = false;
          for (let i = 0; i < totalPx; i++) {
            const wv = wet[i];
            if (wv > 0) {
              const nv = wv - dt;
              if (nv > 0) {
                wet[i] = nv;
                wc++;
                if (wv > 0.25 && nv <= 0.25) changed = true;
              } else {
                wet[i] = 0;
                changed = true;
              }
            }
          }
          crate.wetCount = wc;
          if (changed) crate.woodVersion = (crate.woodVersion || 0) + 1;
        }

        // 1. Automatic crumbling: charred edges break off organically chunk by chunk!
        if (crate.charredCount >= 10) {
          const burntFrac = (crate.charredCount + crate.missingCount) / totalPx;
          crate.crumbleAccum += dt * (0.45 + burntFrac * 2.2);
          if (crate.crumbleAccum >= 0.72) {
            crate.crumbleAccum = 0;
            const st = crate.woodState;
            const exposed = [];
            for (let y = 0; y < s; y++) {
              for (let x = 0; x < s; x++) {
                const idx = y * s + x;
                if (st[idx] !== 2) continue;
                const onEdge =
                  x === 0 || y === 0 || x === s - 1 || y === s - 1 ||
                  st[idx - 1] === 3 || st[idx + 1] === 3 ||
                  st[idx - s] === 3 || st[idx + s] === 3;
                if (onEdge) exposed.push([x, y]);
              }
            }
            if (exposed.length > 0) {
              const [sx, sy] = exposed[Math.floor(Math.random() * exposed.length)];
              detachBurntChunkFromCrate(crate, sx, sy);
            }
          }

          // Once > 68% of the crate has burned/crumbled away, the fragile hollow husk collapses!
          if ((crate.charredCount + crate.missingCount) / totalPx > 0.68 && crate.missingCount > 90) {
            breakBurntCrate(crate, 80);
            continue;
          }
        }

        if (crate.burningCount <= 0) {
          crate.onFire = false;
          continue;
        }

        if (!activeCrates) {
          activeCrates = bodies.filter((b) => b.type === "crate" && !b.dead && b.woodState);
        }

        crate.woodTickAccum += dt;
        let safety = 0;
        while (crate.woodTickAccum >= tickStep && safety < 3) {
          crate.woodTickAccum -= tickStep;
          safety++;
          crate.woodVersion = (crate.woodVersion || 0) + 1;

          const half = s * 0.5;
          const st = crate.woodState;
          const fuel = crate.woodFuel;
          const flamm = crate.woodFlamm;
          const wet = crate.woodWet;
          const cosA = Math.cos(crate.angle);
          const sinA = Math.sin(crate.angle);
          const upLx = -sinA;
          const upLy = -cosA;

          const toIgnite = [];
          let burnCnt = 0;
          let charCnt = 0;
          let missCnt = 0;
          let sumWx = 0;
          let sumWy = 0;

          for (let ly = 0; ly < s; ly++) {
            for (let lx = 0; lx < s; lx++) {
              const idx = ly * s + lx;
              const v = st[idx];
              if (v === 2) { charCnt++; continue; }
              if (v === 3) { missCnt++; continue; }
              if (v !== 1) continue;

              const dxL = lx - half + 0.5;
              const dyL = ly - half + 0.5;
              const wx = crate.x + dxL * cosA - dyL * sinA;
              const wy = crate.y + dxL * sinA + dyL * cosA;

              // Water or wetness immediately puts out burning pixel!
              if ((wet && wet[idx] > 0.05) || (world.isWaterAt && world.isWaterAt(wx, wy))) {
                st[idx] = 2;
                charCnt++;
                if (world.onSteam && Math.random() < 0.25) world.onSteam(wx, wy);
                continue;
              }

              fuel[idx] -= tickStep;
              if (fuel[idx] <= 0) {
                st[idx] = 2;
                charCnt++;
                continue;
              }

              burnCnt++;
              sumWx += wx;
              sumWy += wy;

              if (world.onHeatEmit && Math.random() < 0.09) {
                world.onHeatEmit(wx, wy - 1, 185, crate.vx * 0.2, -26 + crate.vy * 0.1);
              }

              if (Math.random() < 0.010) {
                world.particles.push({
                  kind: "fire_spark",
                  x: wx + (Math.random() - 0.5) * 1.2,
                  y: wy - 1,
                  vx: crate.vx * 0.25 + (Math.random() - 0.5) * 26,
                  vy: -36 - Math.random() * 40,
                  life: 0.22 + Math.random() * 0.22,
                  maxLife: 0.44,
                  size: Math.random() < 0.25 ? 2 : 1,
                });
              }

              // Organic random fire spread (blocked by wet wood pixels!)
              const dirs = [
                [1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
                [1, 1, 0.45], [-1, 1, 0.45], [1, -1, 0.45], [-1, -1, 0.45],
              ];
              for (const [ox, oy, diagW] of dirs) {
                const nx = lx + ox;
                const ny = ly + oy;
                if (nx < 0 || nx >= s || ny < 0 || ny >= s) continue;
                const nIdx = ny * s + nx;
                if (st[nIdx] !== 0) continue;
                if (wet && wet[nIdx] > 0.05) continue;
                const upAlign = ox * upLx + oy * upLy;
                const baseP = (0.011 + Math.max(0, upAlign) * 0.014) * diagW * flamm[nIdx];
                if (Math.random() < baseP * (0.4 + Math.random() * 1.3)) {
                  toIgnite.push(nIdx);
                }
              }

              // Rare jagged 2-pixel spark hop along dry wood cracks
              if (Math.random() < 0.004) {
                const hx = lx + (Math.floor(Math.random() * 5) - 2);
                const hy = ly + (Math.floor(Math.random() * 5) - 2);
                if (hx >= 0 && hx < s && hy >= 0 && hy < s) {
                  const hIdx = hy * s + hx;
                  if (st[hIdx] === 0 && !(wet && wet[hIdx] > 0.05)) {
                    toIgnite.push(hIdx);
                  }
                }
              }

              // Touching another wooden crate -> ignite exact touching pixel on neighbor crate!
              for (const other of activeCrates) {
                if (other === crate || other.dead) continue;
                const dcx = wx - other.x;
                const dcy = wy - other.y;
                if (dcx * dcx + dcy * dcy > 22 * 22) continue;
                const oc = Math.cos(-other.angle);
                const os = Math.sin(-other.angle);
                const olx = dcx * oc - dcy * os;
                const oly = dcx * os + dcy * oc;
                if (Math.abs(olx) <= half + 2.2 && Math.abs(oly) <= half + 2.2) {
                  if (Math.random() < 0.085) {
                    igniteCrateAtWorld(other, wx, wy);
                  }
                }
              }
            }
          }

          for (const nIdx of toIgnite) {
            if (st[nIdx] === 0) {
              st[nIdx] = 1;
              burnCnt++;
            }
          }

          crate.burningCount = burnCnt;
          crate.charredCount = charCnt;
          crate.missingCount = missCnt;
          crate.onFire = burnCnt > 0;
          if (burnCnt > 0) {
            crate.burnCentroidX = sumWx / burnCnt;
            crate.burnCentroidY = sumWy / burnCnt;
          }
        }
      }
    }

    // Radial explosion blast when a Fire Pot shatters!
    function triggerFirePotBlast(pot) {
      const blastR = 92;
      for (const b of world.bodies) {
        if (b === pot || b.dead) continue;
        const dx = b.x - pot.x;
        const dy = b.y - pot.y;
        const dist = Math.hypot(dx, dy);
        if (dist > blastR) continue;
        const falloff = 1 - dist / blastR;

        // Ignite nearby wooden crates at the facing edge!
        if (b.type === "crate") {
          const edgeX = b.x - (dx / (dist || 1)) * 12;
          const edgeY = b.y - (dy / (dist || 1)) * 12;
          igniteCrateAtWorld(b, edgeX, edgeY);
        } else if (b.type === "tnt") {
          igniteTNT(b, 0.25 + dist / 420);
        } else if (b.type === "balloon") {
          popBalloon(b);
          continue;
        } else if (b.type === "ice") {
          meltIce(b, 55 * falloff);
        }

        if (b.invMass > 0) {
          wakeBody(b);
          const nx = dist > 1 ? dx / dist : (Math.random() - 0.5);
          const ny = dist > 1 ? dy / dist : -1;
          const impulse = 230 * falloff * b.invMass;
          b.vx += nx * impulse;
          b.vy += (ny - 0.35) * impulse;
          b.omega += (Math.random() - 0.5) * 6 * falloff;
          if (b.type === "ball") triggerBallSquash(b, nx, ny, 340 * falloff);
        }
      }

      if (world.onFireExplosion) {
        world.onFireExplosion(pot.x, pot.y);
      }
    }

    // Split a ceramic pot cleanly into its REAL 7 fractured pieces carrying FULL pre-break momentum!
    function splitPotIntoShards(pot, hitNx = 0, hitNy = 0, isWallHit = false) {
      const c = Math.cos(pot.angle);
      const s = Math.sin(pot.angle);
      const pieces = Sprites.potShardPieces;
      const isFiery = pot.type === "firepot" && pot.onFire;
      wakeNear(pot.x, pot.y, 64);

      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const rx = pc.ox * c - pc.oy * s;
        const ry = pc.ox * s + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const dirX = rx / dist;
        const dirY = ry / dist;
        const mom = computeBreakMomentum(pot, rx, ry, hitNx, hitNy, isWallHit);
        // Fire pot shards fly out faster from the explosion!
        const burst = (isFiery ? 105 : 42) + Math.random() * (isFiery ? 115 : 68);
        const maxLife = (isFiery ? 4.8 : 4.2) + Math.random() * 1.4;

        pushShardParticle({
          kind: "shard",
          piece: pc,
          onFire: isFiery,
          x: pot.x + rx,
          y: pot.y + ry,
          vx: mom.vx + dirX * burst + (Math.random() - 0.5) * 34,
          vy: mom.vy + dirY * burst - (isFiery ? 70 : 28) - Math.random() * 32,
          angle: pot.angle,
          omega: mom.omega + (Math.random() - 0.5) * 11,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
          settled: false,
        });
      }

      if (isFiery) {
        triggerFirePotBlast(pot);
      }
    }

    function damagePot(pot, impulse, impactSpeed, hitNx = 0, hitNy = 0, isWallHit = false) {
      if (pot.dead) return;
      if (impulse < 130) {
        const vol = impactVol(impactSpeed, 48, 310, 0.52);
        if (vol > 0.02) Sfx.play("clink", vol, 1.32 + Math.random() * 0.22);
        return;
      }

      const dmg = (impulse - 105) * 0.68;
      pot.hp -= dmg;

      if (pot.hp <= 0) {
        pot.dead = true;
        world.smashedCount += 1;
        const isFiery = pot.type === "firepot" && pot.onFire;
        world.shakeTimer = isFiery ? 0.25 : 0.14;
        world.shakeIntensity = isFiery ? 6.5 : 3.5;
        splitPotIntoShards(pot, hitNx, hitNy, isWallHit);
        const sVol = Math.min(0.88, 0.45 + (impulse / 420) * 0.43);
        Sfx.play("shatter", sVol, 1.65 + Math.random() * 0.24);
        if (isFiery) {
          Sfx.play("fire_rumble", 0.85, 0.86);
          Sfx.play("fire_whoosh", 0.80, 0.92);
        }
        if (world.onSmash) world.onSmash(world.smashedCount);
      } else {
        const frac = pot.hp / pot.maxHp;
        const nextStage = frac < 0.45 ? 2 : 1;
        const vol = impactVol(impactSpeed, 50, 300, 0.62);
        if (nextStage > pot.damageStage) {
          pot.damageStage = nextStage;
          if (vol > 0.03) Sfx.play("clink", Math.max(0.22, vol), 1.24 + Math.random() * 0.18);
        } else if (vol > 0.02) {
          Sfx.play("clink", vol, 1.34 + Math.random() * 0.20);
        }
      }
    }

    function splitRockIntoShards(rock, hitNx = 0, hitNy = 0, isWallHit = false) {
      const c = Math.cos(rock.angle);
      const s = Math.sin(rock.angle);
      const pieces = Sprites.rockShardPieces || [];
      wakeNear(rock.x, rock.y, 72);

      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const rx = pc.ox * c - pc.oy * s;
        const ry = pc.ox * s + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const dirX = rx / dist;
        const dirY = ry / dist;
        const mom = computeBreakMomentum(rock, rx, ry, hitNx, hitNy, isWallHit);
        const burst = 55 + Math.random() * 75;
        const maxLife = 4.6 + Math.random() * 1.6;

        pushShardParticle({
          kind: "shard",
          piece: pc,
          isRock: true,
          onFire: false,
          x: rock.x + rx,
          y: rock.y + ry,
          vx: mom.vx + dirX * burst + (Math.random() - 0.5) * 32,
          vy: mom.vy + dirY * burst - 32 - Math.random() * 36,
          angle: rock.angle,
          omega: mom.omega + (Math.random() - 0.5) * 9,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
          settled: false,
        });
      }

      for (let k = 0; k < 14; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 115;
        world.particles.push({
          kind: "dust_chip",
          x: rock.x + (Math.random() - 0.5) * 14,
          y: rock.y + (Math.random() - 0.5) * 14,
          vx: (rock.preVx || 0) * 0.4 + Math.cos(a) * spd,
          vy: (rock.preVy || 0) * 0.4 + Math.sin(a) * spd - 30,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.9,
          size: Math.random() < 0.35 ? 2 : 1,
          tone: Math.floor(Math.random() * 3),
        });
      }
    }

    function damageRock(rock, impulse, impactSpeed, hitNx = 0, hitNy = 0, isWallHit = false) {
      if (rock.dead) return;
      if (impulse < 440) {
        const vol = impactVol(impactSpeed, 48, 340, 0.72);
        if (vol > 0.025) {
          Sfx.play("iron", vol * 0.55, 0.64 + Math.random() * 0.12);
          Sfx.play("wood", vol * 0.65, 0.54 + Math.random() * 0.10);
        }
        return;
      }

      const dmg = (impulse - 380) * 0.58;
      rock.hp -= dmg;

      // Kick loose rocky chips on hard slam
      for (let k = 0; k < 5; k++) {
        world.particles.push({
          kind: "dust_chip",
          x: rock.x + (Math.random() - 0.5) * 10,
          y: rock.y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 95 + hitNx * 40,
          vy: -35 - Math.random() * 65 + hitNy * 40,
          life: 0.35 + Math.random() * 0.32,
          maxLife: 0.68,
          size: Math.random() < 0.3 ? 2 : 1,
          tone: Math.floor(Math.random() * 3),
        });
      }

      if (rock.hp <= 0) {
        rock.dead = true;
        world.smashedCount += 1;
        world.shakeTimer = Math.max(world.shakeTimer, 0.19);
        world.shakeIntensity = Math.max(world.shakeIntensity, 4.8);
        splitRockIntoShards(rock, hitNx, hitNy, isWallHit);
        Sfx.play("shatter", 0.78, 0.74 + Math.random() * 0.14);
        Sfx.play("fire_rumble", 0.62, 0.78);
        if (world.onSmash) world.onSmash(world.smashedCount);
      } else {
        const frac = rock.hp / rock.maxHp;
        const nextStage = frac < 0.42 ? 2 : 1;
        if (nextStage > rock.damageStage) {
          rock.damageStage = nextStage;
          Sfx.play("shatter", 0.36, 0.88 + Math.random() * 0.12);
        }
        const vol = impactVol(impactSpeed, 48, 340, 0.82);
        if (vol > 0.025) {
          Sfx.play("iron", vol * 0.62, 0.62 + Math.random() * 0.12);
          Sfx.play("wood", vol * 0.72, 0.52 + Math.random() * 0.10);
        }
      }
    }

    function popBalloon(b) {
      if (!b || b.dead || b.type !== "balloon") return;
      b.dead = true;
      world.smashedCount += 1;
      wakeNear(b.x, b.y, 48);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 65 + Math.random() * 135;
        world.particles.push({
          kind: "rubber_pop",
          x: b.x + Math.cos(a) * 4,
          y: b.y + Math.sin(a) * 4,
          vx: (b.vx || 0) * 0.35 + Math.cos(a) * spd,
          vy: (b.vy || 0) * 0.35 + Math.sin(a) * spd - 20,
          color: b.color || "red",
          life: 0.40 + Math.random() * 0.42,
          maxLife: 0.82,
          size: Math.random() < 0.4 ? 2 : 1,
        });
      }
      // Little outward air pop puff
      for (const other of world.bodies) {
        if (other === b || other.dead || other.invMass === 0 || other.pinned) continue;
        const dx = other.x - b.x;
        const dy = other.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d > 48 || d < 0.5) continue;
        const k = (1 - d / 48) * 58 * other.invMass;
        other.vx += (dx / d) * k;
        other.vy += (dy / d) * k;
      }
      Sfx.play("bounce", 0.55, 1.92 + Math.random() * 0.22);
      Sfx.play("shard", 0.34, 1.85 + Math.random() * 0.22);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function splitGlassIntoShards(glass, hitNx = 0, hitNy = 0, isWallHit = false) {
      const c = Math.cos(glass.angle);
      const s = Math.sin(glass.angle);
      const pieces = Sprites.glassShardPieces || [];
      wakeNear(glass.x, glass.y, 64);

      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const rx = pc.ox * c - pc.oy * s;
        const ry = pc.ox * s + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const mom = computeBreakMomentum(glass, rx, ry, hitNx, hitNy, isWallHit);
        const burst = 55 + Math.random() * 95;
        const maxLife = 4.4 + Math.random() * 1.6;
        pushShardParticle({
          kind: "shard",
          piece: pc,
          isGlass: true,
          onFire: false,
          x: glass.x + rx,
          y: glass.y + ry,
          vx: mom.vx + (rx / dist) * burst + (Math.random() - 0.5) * 40,
          vy: mom.vy + (ry / dist) * burst - 26 - Math.random() * 34,
          angle: glass.angle + (Math.random() - 0.5) * 0.8,
          omega: mom.omega + (Math.random() - 0.5) * 14,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
          settled: false,
        });
      }
    }

    function damageGlass(glass, impulse, impactSpeed, hitNx = 0, hitNy = 0, isWallHit = false) {
      if (glass.dead) return;
      if (impulse < 155) {
        const vol = impactVol(impactSpeed, 42, 300, 0.44);
        if (vol > 0.02) Sfx.play("clink", vol, 1.82 + Math.random() * 0.24);
        return;
      }
      const dmg = (impulse - 125) * 0.72;
      glass.hp -= dmg;
      if (glass.hp <= 0) {
        glass.dead = true;
        world.smashedCount += 1;
        world.shakeTimer = Math.max(world.shakeTimer, 0.12);
        world.shakeIntensity = Math.max(world.shakeIntensity, 2.8);
        splitGlassIntoShards(glass, hitNx, hitNy, isWallHit);
        Sfx.play("shatter", 0.72, 2.10 + Math.random() * 0.22);
        Sfx.play("clink", 0.52, 1.95 + Math.random() * 0.20);
        if (world.onSmash) world.onSmash(world.smashedCount);
      } else {
        const frac = glass.hp / glass.maxHp;
        const nextStage = frac < 0.45 ? 2 : 1;
        if (nextStage > glass.damageStage) {
          glass.damageStage = nextStage;
          Sfx.play("clink", 0.46, 1.92 + Math.random() * 0.16);
        } else {
          const vol = impactVol(impactSpeed, 45, 290, 0.50);
          if (vol > 0.02) Sfx.play("clink", vol, 1.86 + Math.random() * 0.20);
        }
      }
    }

    function splitIceIntoShards(ice, hitNx = 0, hitNy = 0, isWallHit = false) {
      const c = Math.cos(ice.angle);
      const s = Math.sin(ice.angle);
      const pieces = Sprites.iceShardPieces || [];
      wakeNear(ice.x, ice.y, 64);
      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const rx = pc.ox * c - pc.oy * s;
        const ry = pc.ox * s + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const mom = computeBreakMomentum(ice, rx, ry, hitNx, hitNy, isWallHit);
        const burst = 48 + Math.random() * 78;
        const maxLife = 4.2 + Math.random() * 1.4;
        pushShardParticle({
          kind: "shard",
          piece: pc,
          isIce: true,
          onFire: false,
          x: ice.x + rx,
          y: ice.y + ry,
          vx: mom.vx + (rx / dist) * burst + (Math.random() - 0.5) * 32,
          vy: mom.vy + (ry / dist) * burst - 24 - Math.random() * 28,
          angle: ice.angle + (Math.random() - 0.5) * 0.6,
          omega: mom.omega + (Math.random() - 0.5) * 11,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
          settled: false,
        });
      }
    }

    function damageIce(ice, impulse, impactSpeed, hitNx = 0, hitNy = 0, isWallHit = false) {
      if (ice.dead) return;
      if (impulse < 255) {
        const vol = impactVol(impactSpeed, 50, 320, 0.45);
        if (vol > 0.02) Sfx.play("clink", vol, 1.50 + Math.random() * 0.22);
        return;
      }
      const dmg = (impulse - 210) * 0.68;
      ice.hp -= dmg;
      if (ice.hp <= 0) {
        ice.dead = true;
        world.smashedCount += 1;
        world.shakeTimer = Math.max(world.shakeTimer, 0.12);
        world.shakeIntensity = Math.max(world.shakeIntensity, 2.8);
        splitIceIntoShards(ice, hitNx, hitNy, isWallHit);
        if (world.onIceMelt) world.onIceMelt(ice.x, ice.y, 1);
        Sfx.play("shatter", 0.66, 1.82 + Math.random() * 0.20);
        if (world.onSmash) world.onSmash(world.smashedCount);
      } else {
        const frac = ice.hp / ice.maxHp;
        const nextStage = frac < 0.45 ? 2 : 1;
        if (nextStage > ice.damageStage) {
          ice.damageStage = nextStage;
          Sfx.play("clink", 0.42, 1.56 + Math.random() * 0.16);
        }
      }
    }

    function meltIce(ice, amount) {
      if (!ice || ice.dead || ice.type !== "ice" || amount <= 0) return;
      wakeBody(ice);
      ice.hp -= amount;
      ice.meltAccum = (ice.meltAccum || 0) + amount;
      while (ice.meltAccum >= 11) {
        ice.meltAccum -= 11;
        if (world.onIceMelt) world.onIceMelt(ice.x + (Math.random() - 0.5) * 14, ice.y + 6, 1);
        if (world.onSteam && Math.random() < 0.55) world.onSteam(ice.x + (Math.random() - 0.5) * 12, ice.y - 6);
      }
      const frac = ice.hp / ice.maxHp;
      if (frac < 0.45) ice.damageStage = 2;
      else if (frac < 0.78) ice.damageStage = 1;
      if (ice.hp <= 0) {
        ice.dead = true;
        if (world.onIceMelt) world.onIceMelt(ice.x, ice.y, 4);
        if (world.onSteam) {
          world.onSteam(ice.x - 4, ice.y - 4);
          world.onSteam(ice.x + 4, ice.y - 2);
        }
        Sfx.play("fire_whoosh", 0.18, 1.75);
      }
    }

    function igniteTNT(tnt, delay = 0.85) {
      if (!tnt || tnt.dead || tnt.type !== "tnt") return;
      if (world.isWaterAt && world.isWaterAt(tnt.x, tnt.y)) {
        if (world.onSteam && Math.random() < 0.35) world.onSteam(tnt.x, tnt.y - 10);
        return;
      }
      wakeBody(tnt);
      const wasLit = tnt.fuseTimer > 0;
      tnt.fuseTimer = wasLit ? Math.min(tnt.fuseTimer, delay) : delay;
      if (!wasLit) {
        Sfx.play("fire_ignite", 0.45, 1.32 + Math.random() * 0.18);
      }
    }

    function detonateTNT(tnt) {
      if (!tnt || tnt.dead) return;
      tnt.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.34);
      world.shakeIntensity = Math.max(world.shakeIntensity, 9.5);
      wakeAll();

      // Shatter TNT crate into flying red/wood debris + hot embers
      const pieces = Sprites.tntShardPieces || [];
      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const a = (i / pieces.length) * Math.PI * 2 + Math.random() * 0.5;
        const spd = 140 + Math.random() * 190;
        pushShardParticle({
          kind: "shard",
          piece: pc,
          isWood: true,
          onFire: i % 2 === 0,
          x: tnt.x + pc.ox,
          y: tnt.y + pc.oy,
          vx: (tnt.preVx || 0) * 0.4 + Math.cos(a) * spd,
          vy: (tnt.preVy || 0) * 0.4 + Math.sin(a) * spd - 95,
          angle: tnt.angle,
          omega: (Math.random() - 0.5) * 18,
          r: pc.r,
          life: 4.5 + Math.random() * 1.4,
          maxLife: 5.9,
          bounces: 0,
          settled: false,
        });
      }
      for (let k = 0; k < 24; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * 240;
        world.particles.push({
          kind: "fire_spark",
          x: tnt.x + (Math.random() - 0.5) * 12,
          y: tnt.y + (Math.random() - 0.5) * 12,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 65,
          life: 0.28 + Math.random() * 0.36,
          maxLife: 0.64,
          size: Math.random() < 0.45 ? 2 : 1,
        });
      }
      for (let k = 0; k < 14; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 165;
        world.particles.push({
          kind: "dust_chip",
          x: tnt.x + (Math.random() - 0.5) * 14,
          y: tnt.y + (Math.random() - 0.5) * 14,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 50,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.90,
          size: Math.random() < 0.45 ? 2 : 1,
          tone: Math.floor(Math.random() * 3),
        });
      }

      // Massive shockwave blast!
      const blastR = 158;
      for (const b of world.bodies) {
        if (b === tnt || b.dead) continue;
        const dx = b.x - tnt.x;
        const dy = b.y - tnt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > blastR) continue;
        const falloff = 1 - dist / blastR;
        const nx = dist > 1 ? dx / dist : (Math.random() - 0.5);
        const ny = dist > 1 ? dy / dist : -1;

        if (b.invMass > 0 && !b.pinned) {
          wakeBody(b);
          const imp = (460 * falloff + 95) * Math.min(1.5, b.invMass * 1.45);
          b.vx += nx * imp;
          b.vy += (ny - 0.42) * imp;
          b.omega += (Math.random() - 0.5) * 14 * falloff;
          b.preVx = b.vx;
          b.preVy = b.vy;
          b.preOmega = b.omega;
          if (b.type === "ball") triggerBallSquash(b, nx, ny, 480 * falloff);
        }

        if (b.type === "tnt") {
          // Staggered chain-reaction fuse for epic TNT domino blasts!
          igniteTNT(b, 0.11 + (dist / blastR) * 0.14);
        } else if (b.type === "balloon") {
          popBalloon(b);
        } else if (b.type === "slime") {
          splitSlime(b);
        } else if (b.type === "sponge") {
          squeezeSponge(b, 0.85);
        } else if (b.type === "cannon") {
          fireCannon(b, null);
        } else if (b.type === "pot" || b.type === "firepot") {
          damagePot(b, 380 * falloff + 140, 420 * falloff, nx, ny, false);
        } else if (b.type === "glass") {
          damageGlass(b, 420 * falloff + 160, 440 * falloff, nx, ny, false);
        } else if (b.type === "ice") {
          damageIce(b, 380 * falloff + 140, 400 * falloff, nx, ny, false);
        } else if (b.type === "rock") {
          damageRock(b, 560 * falloff + 200, 400 * falloff, nx, ny, false);
        } else if (b.type === "crate") {
          const edgeX = b.x - nx * 12;
          const edgeY = b.y - ny * 12;
          damageCrate(b, 580 * falloff + 240, 420 * falloff, edgeX, edgeY, nx, ny, false);
          if (!b.dead) {
            igniteCrateAtWorld(b, edgeX, edgeY);
            igniteCrateAtWorld(b, edgeX + (Math.random() - 0.5) * 8, edgeY + (Math.random() - 0.5) * 8);
          }
        }
        if (world.megaHooks && world.megaHooks.onBlast) {
          world.megaHooks.onBlast(b, dist, blastR, nx, ny, 1.0);
        }
      }

      // Blast nearby floor shards flying too!
      for (const p of world.particles) {
        if (p.kind !== "shard") continue;
        const dx = p.x - tnt.x;
        const dy = p.y - tnt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > blastR || dist < 1) continue;
        const fall = 1 - dist / blastR;
        p.settled = false;
        p.vx += (dx / dist) * 320 * fall;
        p.vy += (dy / dist - 0.5) * 320 * fall;
        p.omega += (Math.random() - 0.5) * 16 * fall;
      }

      if (world.onTNTExplosion) world.onTNTExplosion(tnt.x, tnt.y);
      else if (world.onFireExplosion) world.onFireExplosion(tnt.x, tnt.y);

      Sfx.play("fire_rumble", 0.92, 0.62 + Math.random() * 0.08);
      Sfx.play("shatter", 0.72, 0.72 + Math.random() * 0.12);
      Sfx.play("fire_whoosh", 0.85, 0.78 + Math.random() * 0.10);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function triggerBallSquash(ball, nx, ny, impactSpeed) {
      if (ball.type !== "ball" && ball.type !== "slime") return;
      const strength = Math.min(0.42, impactSpeed / (ball.type === "slime" ? 420 : 560));
      if (strength < 0.05) return;
      ball.squashAngle = Math.atan2(ny, nx);
      ball.squashX = Math.max(0.62, 1 - strength);
      ball.squashY = Math.min(1.45, 1 / ball.squashX);
    }

    function applyFireImpulse(px, py, pvx, pvy, radius, strength, dt) {
      const gustSpeed = Math.hypot(pvx, pvy);
      for (const b of world.bodies) {
        if (b.dead) continue;
        const br = b.shape === "circle" ? b.r : Math.max(b.w, b.h) * 0.56;
        const dx = b.x - px;
        const dy = b.y - py;
        const hitR = radius + br;
        const d2 = dx * dx + dy * dy;
        if (d2 > hitR * hitR) continue;

        if (b.type === "crate") {
          igniteCrateAtWorld(b, px, py);
        } else if (b.type === "tnt") {
          igniteTNT(b, 0.85);
        } else if (b.type === "balloon") {
          popBalloon(b);
          continue;
        } else if (b.type === "ice") {
          meltIce(b, 85 * dt);
        } else if (b.type === "cannon") {
          fireCannon(b, null);
        } else if (b.type === "sponge" && b.waterStored > 0) {
          b.waterStored = Math.max(0, b.waterStored - 6 * dt);
          if (world.onSteam && Math.random() < dt * 16) world.onSteam(b.x + (Math.random() - 0.5) * 12, b.y - 8);
        }
        if (world.megaHooks && world.megaHooks.onFireHit) {
          world.megaHooks.onFireHit(b, px, py, dt);
        }

        if (b.invMass > 0 && gustSpeed > 25) {
          wakeBody(b);
          const falloff = 1 - Math.sqrt(d2) / hitR;
          const k = strength * falloff * dt * b.invMass;
          b.vx += pvx * k;
          b.vy += pvy * k;
          const cross = dx * pvy - dy * pvx;
          b.omega += cross * 0.0022 * falloff * dt * b.invInertia * 32;
          if (b.type === "ball" && gustSpeed > 160) {
            triggerBallSquash(b, pvx / gustSpeed, pvy / gustSpeed, gustSpeed * 0.35);
          }
        }
      }
      if (gustSpeed > 35) {
        for (const p of world.particles) {
          if (p.kind !== "shard") continue;
          const dx = p.x - px;
          const dy = p.y - py;
          const r = radius + p.r + 6;
          if (dx * dx + dy * dy <= r * r) {
            p.settled = false;
            p.vx += pvx * 2.5 * dt;
            p.vy += pvy * 2.5 * dt;
            p.omega += (dx * pvy - dy * pvx) * 0.012 * dt;
          }
        }
      }
    }

    function applyWindForce(cx, cy, dirX, dirY, radius, strength, dt, isVortex = false) {
      const len = Math.hypot(dirX, dirY) || 1;
      const ux = dirX / len;
      const uy = dirY / len;

      for (const b of world.bodies) {
        if (b.dead || b.invMass === 0 || b.pinned) continue;
        const br = b.shape === "circle" ? b.r : Math.max(b.w, b.h) * 0.55;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const hitR = radius + br;
        const d2 = dx * dx + dy * dy;
        if (d2 > hitR * hitR) continue;

        const dist = Math.sqrt(d2);
        const falloff = Math.pow(1 - dist / hitR, 0.75);
        wakeBody(b);
        const massScale = Math.min(1.35, 0.28 + b.invMass * 1.15);

        if (isVortex) {
          // Swirl tangentially + pull smoothly toward the tornado eye with gentle upward lift!
          const invD = dist > 2 ? 1 / dist : 0;
          const rx = dx * invD;
          const ry = dy * invD;
          const tx = -ry;
          const ty = rx;
          const pull = dist > 16 ? Math.min(1.0, (dist - 14) / 38) : -0.15;
          const fx = (tx * 0.92 - rx * 0.68 * pull) * strength * falloff * massScale;
          const fy = (ty * 0.92 - ry * 0.68 * pull - 0.34) * strength * falloff * massScale;
          b.vx += fx * dt;
          b.vy += fy * dt;
          b.omega += (4.8 * falloff * massScale) * dt;
        } else {
          // Directional gust stream with slight upward turbulence & realistic spin torque!
          const fx = ux * strength * falloff * massScale;
          const fy = (uy - 0.10) * strength * falloff * massScale;
          b.vx += fx * dt;
          b.vy += fy * dt;
          const cross = dx * uy - dy * ux;
          b.omega += (cross * 0.045 + (Math.random() - 0.5) * 1.8) * falloff * massScale * dt;
          if (b.type === "ball" && strength * falloff > 450) {
            triggerBallSquash(b, ux, uy, 170 * falloff);
          }
        }

        // Clamp wind speed so bodies stay controllable and never tunnel through walls
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 780) {
          b.vx = (b.vx / spd) * 780;
          b.vy = (b.vy / spd) * 780;
        }
      }

      for (const p of world.particles) {
        if (p.kind !== "shard" && p.kind !== "dust_chip" && p.kind !== "fire_spark") continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const hitR = radius + (p.r || 3) + 12;
        const d2 = dx * dx + dy * dy;
        if (d2 > hitR * hitR) continue;
        const dist = Math.sqrt(d2);
        const falloff = 1 - dist / hitR;
        if (p.kind === "shard") p.settled = false;
        if (isVortex) {
          const invD = dist > 2 ? 1 / dist : 0;
          const rx = dx * invD;
          const ry = dy * invD;
          p.vx += (-ry * 1.15 - rx * 0.72) * strength * 0.85 * falloff * dt;
          p.vy += (rx * 1.15 - ry * 0.72 - 0.45) * strength * 0.85 * falloff * dt;
          if (p.omega !== undefined) p.omega += 12 * falloff * dt;
        } else {
          p.vx += ux * strength * 0.85 * falloff * dt;
          p.vy += (uy - 0.16) * strength * 0.85 * falloff * dt;
          if (p.omega !== undefined) p.omega += (dx * uy - dy * ux) * 0.09 * falloff * dt;
        }
      }
    }

    function triggerEarthquake(epicenterX, power = 1.0) {
      wakeAll();
      world.shakeTimer = Math.max(world.shakeTimer, 0.24);
      world.shakeIntensity = Math.max(world.shakeIntensity, 5.4 * power);
      const fy = world.floorY;

      for (const b of world.bodies) {
        if (b.dead || b.invMass === 0 || b.pinned) continue;
        const halfH = b.shape === "circle" ? b.r : b.h * 0.5;
        const alt = Math.max(0, fy - (b.y + halfH));
        // Strongest seismic kick on floor/stacks near the ground, diminishing higher in mid-air
        const groundFactor = b.grounded ? 1.0 : Math.max(0, 1 - alt / 165);
        if (groundFactor <= 0.04) continue;

        const dx = b.x - epicenterX;
        const distFactor = Math.max(0.28, 1 - Math.abs(dx) / (world.width * 0.72));
        const scale = groundFactor * distFactor * power;
        const massBoost = Math.min(1.25, 0.45 + b.invMass * 0.85);
        const dirSign = dx >= 0 ? 1 : -1;

        b.vy -= (145 + Math.random() * 135) * scale * massBoost;
        b.vx += (dirSign * (52 + Math.random() * 75) + (Math.random() - 0.5) * 90) * scale * massBoost;
        b.omega += (Math.random() - 0.5) * 7.2 * scale * massBoost;
        b.grounded = false;
        b.preVx = b.vx;
        b.preVy = b.vy;
        b.preOmega = b.omega;

        if (b.type === "ball") {
          triggerBallSquash(b, 0, -1, 240 * scale);
        } else if (b.type === "sponge") {
          squeezeSponge(b, 0.65);
        }
      }

      for (const p of world.particles) {
        if (p.kind !== "shard" && p.kind !== "dust_chip") continue;
        const alt = Math.max(0, fy - p.y);
        if (alt > 64) continue;
        const distFactor = Math.max(0.3, 1 - Math.abs(p.x - epicenterX) / (world.width * 0.7));
        if (p.kind === "shard") p.settled = false;
        p.vy -= (135 + Math.random() * 140) * distFactor * power;
        p.vx += (Math.random() - 0.5) * 145 * distFactor * power;
        if (p.omega !== undefined) p.omega += (Math.random() - 0.5) * 14 * distFactor;
      }
      if (world.megaHooks && world.megaHooks.onEarthquake) {
        world.megaHooks.onEarthquake(epicenterX, power);
      }
    }

    function applyGravityWell(cx, cy, radius, strength, dt, isRepel = false) {
      for (const b of world.bodies) {
        if (b.dead || b.invMass === 0 || b.pinned) continue;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;
        wakeBody(b);
        const invD = dist > 4 ? 1 / dist : 0;
        const rx = dx * invD;
        const ry = dy * invD;
        const falloff = Math.pow(1 - dist / radius, 0.65);
        const massBoost = Math.min(1.35, 0.48 + b.invMass * 0.85);

        if (isRepel) {
          // White Hole repulsor shockwave blasts everything radially outward!
          const push = strength * 1.45 * (0.35 + falloff * 0.95) * massBoost;
          b.vx += rx * push * dt;
          b.vy += ry * push * dt;
          b.omega += (Math.random() - 0.5) * 8 * falloff * dt;
        } else {
          // Black Hole singularity: strong inward pull + chaotic orbital swirl!
          const tx = -ry;
          const ty = rx;
          const pull = dist > 18 ? 1.0 : dist > 9 ? 0.35 : -0.2;
          const swirl = dist < 44 ? 1.15 : 0.72;
          const f = strength * (0.38 + falloff * 0.92) * massBoost;
          b.vx += (-rx * pull + tx * swirl) * f * dt;
          b.vy += (-ry * pull + ty * swirl) * f * dt;
          // Damping inside core prevents wild ejection until user releases LMB!
          if (dist < 42) {
            const coreDamp = Math.exp(-3.4 * dt);
            b.vx *= coreDamp;
            b.vy *= coreDamp;
          }
          b.omega += 7.5 * falloff * dt;
        }
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 860) {
          b.vx = (b.vx / spd) * 860;
          b.vy = (b.vy / spd) * 860;
        }
      }

      for (const p of world.particles) {
        if (p.kind !== "shard" && p.kind !== "dust_chip" && p.kind !== "rubber_pop" && p.kind !== "fire_spark") continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > radius + 16) continue;
        const invD = dist > 3 ? 1 / dist : 0;
        const rx = dx * invD;
        const ry = dy * invD;
        const fall = 1 - dist / (radius + 16);
        if (p.kind === "shard") p.settled = false;
        if (isRepel) {
          p.vx += rx * strength * 1.3 * fall * dt;
          p.vy += ry * strength * 1.3 * fall * dt;
        } else {
          p.vx += (-rx * 1.15 - ry * 0.95) * strength * 0.95 * (0.3 + fall) * dt;
          p.vy += (-ry * 1.15 + rx * 0.95) * strength * 0.95 * (0.3 + fall) * dt;
          if (dist < 26) { p.vx *= Math.exp(-4 * dt); p.vy *= Math.exp(-4 * dt); }
        }
      }
    }

    function playPairImpactAudio(a, b, impactSpeed, totalImpulse, nx, ny, contacts) {
      if (a.type === "ball" || b.type === "ball") {
        const vol = impactVol(impactSpeed, 55, 440, 0.65);
        if (vol > 0.02) Sfx.play("bounce", vol, 0.90 + Math.random() * 0.20);
      }

      const cx = contacts && contacts.length > 0 ? contacts[0].x : (a.x + b.x) * 0.5;
      const cy = contacts && contacts.length > 0 ? contacts[0].y : (a.y + b.y) * 0.5;
      const aHitsStatic = b.invMass === 0;
      const bHitsStatic = a.invMass === 0;

      const cushioned =
        a.type === "slime" || b.type === "slime" ||
        a.type === "trampoline" || b.type === "trampoline" ||
        a.type === "honey" || b.type === "honey";
      const bumperSoft = (a.type === "bumper" || b.type === "bumper") && impactSpeed < 390;
      if (cushioned) {
        const vol = impactVol(impactSpeed, 42, 380, 0.58);
        if (vol > 0.02) Sfx.play("bounce", vol, 0.68 + Math.random() * 0.16);
      }

      if (!cushioned && !bumperSoft) {
        if (a.type === "pot" || a.type === "firepot") damagePot(a, totalImpulse, impactSpeed, -nx, -ny, aHitsStatic);
        if (b.type === "pot" || b.type === "firepot") damagePot(b, totalImpulse, impactSpeed, nx, ny, bHitsStatic);
        if (a.type === "crate") damageCrate(a, totalImpulse, impactSpeed, cx, cy, -nx, -ny, aHitsStatic);
        if (b.type === "crate") damageCrate(b, totalImpulse, impactSpeed, cx, cy, nx, ny, bHitsStatic);
        if (a.type === "rock") damageRock(a, totalImpulse, impactSpeed, -nx, -ny, aHitsStatic);
        if (b.type === "rock") damageRock(b, totalImpulse, impactSpeed, nx, ny, bHitsStatic);
        if (a.type === "glass") damageGlass(a, totalImpulse, impactSpeed, -nx, -ny, aHitsStatic);
        if (b.type === "glass") damageGlass(b, totalImpulse, impactSpeed, nx, ny, bHitsStatic);
        if (a.type === "ice") damageIce(a, totalImpulse, impactSpeed, -nx, -ny, aHitsStatic);
        if (b.type === "ice") damageIce(b, totalImpulse, impactSpeed, nx, ny, bHitsStatic);
        if (a.type === "tnt" && totalImpulse >= 420) detonateTNT(a);
        if (b.type === "tnt" && totalImpulse >= 420) detonateTNT(b);
        if (a.type === "balloon" && (impactSpeed > 265 || totalImpulse > 180)) popBalloon(a);
        if (b.type === "balloon" && (impactSpeed > 265 || totalImpulse > 180)) popBalloon(b);
      }
      if (a.type === "sponge" && impactSpeed > 135) squeezeSponge(a, 0.55);
      if (b.type === "sponge" && impactSpeed > 135) squeezeSponge(b, 0.55);

      const hasIron = a.type === "iron" || b.type === "iron" || a.type === "magnet" || b.type === "magnet" || a.type === "cannonball" || b.type === "cannonball" || a.type === "spinner" || b.type === "spinner" || a.type === "spikes" || b.type === "spikes";
      const hasRock = a.type === "rock" || b.type === "rock";
      const hasDomino = a.type === "domino" || b.type === "domino";
      const hasWood = a.type === "crate" || b.type === "crate" || a.type === "ramp" || b.type === "ramp" || a.type === "tnt" || b.type === "tnt";
      const onlyBallOrPot =
        (a.type === "ball" || a.type === "pot" || a.type === "firepot" || a.type === "glass" || a.type === "ice" || a.type === "balloon") &&
        (b.type === "ball" || b.type === "pot" || b.type === "firepot" || b.type === "glass" || b.type === "ice" || b.type === "balloon");

      if (!onlyBallOrPot) {
        if (hasIron) {
          const vol = impactVol(impactSpeed, 45, 320, 0.90);
          if (vol > 0.02) Sfx.play("iron", vol, 0.85 + Math.random() * 0.14);
        } else if (hasDomino && !hasRock) {
          const vol = impactVol(impactSpeed, 38, 300, 0.56);
          if (vol > 0.02) Sfx.play("wood", vol, 1.38 + Math.random() * 0.18);
        } else if (hasWood && !hasRock && a.type !== "ball" && b.type !== "ball" && a.type !== "pot" && b.type !== "pot" && a.type !== "firepot" && b.type !== "firepot") {
          const vol = impactVol(impactSpeed, 55, 350, 0.64);
          if (vol > 0.02) Sfx.play("wood", vol, 0.92 + Math.random() * 0.16);
        }
      }
    }

    function handleContactEffects(a, b, nx, ny, impactSpeed, totalImpulse, contacts) {
      if ((a.type === "spring" && !b.isStatic && !b.pinned) || (b.type === "spring" && !a.isStatic && !a.pinned)) {
        const spring = a.type === "spring" ? a : b;
        const other = a.type === "spring" ? b : a;
        const upX = Math.sin(spring.angle);
        const upY = -Math.cos(spring.angle);
        const relX = other.x - spring.x;
        const relY = other.y - spring.y;
        if (relX * upX + relY * upY > 0 && impactSpeed > 35) {
          wakeBody(other);
          const launchSpeed = other.type === "ball" ? 450 : 340;
          other.vx += upX * launchSpeed;
          other.vy = Math.min(other.vy, 0) + upY * launchSpeed;
          spring.springTimer = 0.22;
          triggerBallSquash(other, upX, upY, 380);
          Sfx.play("spring", Math.min(0.75, 0.35 + impactSpeed / 400), 0.94 + Math.random() * 0.14);
        }
      }

      // Motorized Conveyor Belt: smoothly propels resting objects along belt direction!
      if ((a.type === "conveyor" && !b.isStatic && !b.pinned) || (b.type === "conveyor" && !a.isStatic && !a.pinned)) {
        const conv = a.type === "conveyor" ? a : b;
        const other = a.type === "conveyor" ? b : a;
        const tx = Math.cos(conv.angle);
        const ty = Math.sin(conv.angle);
        const targetSpd = conv.turboTimer > 0 ? 310 : 155;
        const curSpd = other.vx * tx + other.vy * ty;
        if (curSpd < targetSpd) {
          wakeBody(other);
          const boost = Math.min(targetSpd - curSpd, conv.turboTimer > 0 ? 78 : 42);
          other.vx += tx * boost;
          other.vy += ty * boost;
          if (other.shape === "circle") other.omega += (boost / Math.max(6, other.r)) * 0.35;
        }
      }

      // Arcade Pinball Bumper: launches touching objects radially outward with gold flash!
      if ((a.type === "bumper" && !b.isStatic && !b.pinned) || (b.type === "bumper" && !a.isStatic && !a.pinned)) {
        const bumper = a.type === "bumper" ? a : b;
        const other = a.type === "bumper" ? b : a;
        const dx = other.x - bumper.x;
        const dy = other.y - bumper.y;
        const dl = Math.hypot(dx, dy) || 1;
        const rx = dx / dl;
        const ry = dy / dl;
        const kick = (other.type === "ball" || other.type === "cannonball" || other.ragdollId) ? 495 : 410;
        wakeBody(other);
        other.vx = rx * kick;
        other.vy = ry * kick;
        other.preVx = other.vx;
        other.preVy = other.vy;
        bumper.bumperTimer = 0.22;
        triggerBallSquash(other, rx, ry, 420);
        for (let k = 0; k < 6; k++) {
          const ang = Math.atan2(ry, rx) + (Math.random() - 0.5) * 1.4;
          const spd = 75 + Math.random() * 90;
          world.particles.push({
            kind: "fire_spark",
            x: bumper.x + rx * bumper.r,
            y: bumper.y + ry * bumper.r,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.16 + Math.random() * 0.12,
            maxLife: 0.28,
            size: 1,
          });
        }
        Sfx.play("spring", 0.58, 1.38 + Math.random() * 0.14);
        Sfx.play("clink", 0.48, 1.72 + Math.random() * 0.18);
      }

      // Steel Spike Trap: pops balloons, splits slime, shatters pots/glass/ice, triggers TNT!
      if ((a.type === "spikes" && !b.isStatic) || (b.type === "spikes" && !a.isStatic)) {
        const spk = a.type === "spikes" ? a : b;
        const other = a.type === "spikes" ? b : a;
        const sNx = Math.cos(spk.angle);
        const sNy = Math.sin(spk.angle);
        const relDot = (other.x - spk.x) * sNx + (other.y - spk.y) * sNy;
        if (relDot > -2) {
          if (other.type === "balloon") {
            popBalloon(other);
          } else if (other.type === "slime") {
            if (!other.isMini) splitSlime(other);
          } else if (other.type === "pot" || other.type === "firepot") {
            if (impactSpeed > 42) damagePot(other, totalImpulse + 240, impactSpeed + 180, sNx, sNy, false);
          } else if (other.type === "glass") {
            if (impactSpeed > 42) damageGlass(other, totalImpulse + 240, impactSpeed + 180, sNx, sNy, false);
          } else if (other.type === "ice") {
            if (impactSpeed > 52) damageIce(other, totalImpulse + 240, impactSpeed + 180, sNx, sNy, false);
          } else if (other.type === "tnt" && impactSpeed > 110) {
            detonateTNT(other);
          } else if (other.type === "sponge" && impactSpeed > 45) {
            squeezeSponge(other, 0.55);
          }
        }
      }

      const aHot = (a.type === "firepot" && a.onFire) || (a.type === "crate" && a.burningCount > 0);
      const bHot = (b.type === "firepot" && b.onFire) || (b.type === "crate" && b.burningCount > 0);
      if (aHot) {
        if (b.type === "crate" && contacts.length > 0) igniteCrateAtWorld(b, contacts[0].x, contacts[0].y);
        else if (b.type === "tnt") igniteTNT(b, 0.85);
        else if (b.type === "balloon") popBalloon(b);
        else if (b.type === "ice") meltIce(b, 14);
      }
      if (bHot) {
        if (a.type === "crate" && contacts.length > 0) igniteCrateAtWorld(a, contacts[0].x, contacts[0].y);
        else if (a.type === "tnt") igniteTNT(a, 0.85);
        else if (a.type === "balloon") popBalloon(a);
        else if (a.type === "ice") meltIce(a, 14);
      }

      if (a.type === "ball" || a.type === "slime") triggerBallSquash(a, nx, ny, impactSpeed);
      if (b.type === "ball" || b.type === "slime") triggerBallSquash(b, -nx, -ny, impactSpeed);

      playPairImpactAudio(a, b, impactSpeed, totalImpulse, nx, ny, contacts);
      if (world.megaHooks && world.megaHooks.onContact) {
        world.megaHooks.onContact(a, b, nx, ny, impactSpeed, totalImpulse, contacts);
      }
    }

    function collectBoundaryManifolds(b, list) {
      if (b.invMass === 0 || b.dead) return;
      const wallPad = 6;
      const left = wallPad;
      const right = world.width - wallPad;
      const top = wallPad;
      const bottom = world.floorY;

      if (b.shape === "circle") {
        if (b.y + b.r > bottom) list.push({ b, nx: 0, ny: -1, contacts: [{ x: b.x, y: bottom, pen: b.y + b.r - bottom, jN: 0, jT: 0 }] });
        if (b.y - b.r < top) list.push({ b, nx: 0, ny: 1, contacts: [{ x: b.x, y: top, pen: top - (b.y - b.r), jN: 0, jT: 0 }] });
        if (b.x - b.r < left) list.push({ b, nx: 1, ny: 0, contacts: [{ x: left, y: b.y, pen: left - (b.x - b.r), jN: 0, jT: 0 }] });
        if (b.x + b.r > right) list.push({ b, nx: -1, ny: 0, contacts: [{ x: right, y: b.y, pen: b.x + b.r - right, jN: 0, jT: 0 }] });
        return;
      }

      const verts = getBoxVertices(b);
      const planes = [
        { nx: 0, ny: -1, pen: (v) => v.y - bottom },
        { nx: 0, ny: 1,  pen: (v) => top - v.y },
        { nx: 1, ny: 0,  pen: (v) => left - v.x },
        { nx: -1, ny: 0, pen: (v) => v.x - right },
      ];
      for (const pl of planes) {
        const contacts = [];
        for (const v of verts) {
          const p = pl.pen(v);
          if (p > 0) contacts.push({ x: v.x, y: v.y, pen: p, jN: 0, jT: 0 });
        }
        if (contacts.length > 0) list.push({ b, nx: pl.nx, ny: pl.ny, contacts });
      }
    }

    function resolveShardWorldCollision(p) {
      const wallPad = 6;
      const left = wallPad + p.r;
      const right = world.width - wallPad - p.r;
      const top = wallPad + p.r;
      const bottom = world.floorY - p.r;

      if (p.y > bottom) {
        p.y = bottom;
        if (p.vy > 0) {
          const spd = p.vy;
          p.vy = spd < 30 ? 0 : -spd * 0.34;
          p.vx *= 0.72;
          p.omega = p.omega * 0.55 + p.vx * 0.04;
          if (p.bounces < 2) {
            const vol = impactVol(spd, 75, 420, p.isWood ? 0.11 : 0.14);
            if (vol > 0.015) {
              p.bounces++;
              if (p.isRock) {
                Sfx.play("wood", vol * 0.9, 0.58 + Math.random() * 0.16);
              } else if (p.isGlass || p.isIce) {
                Sfx.play("clink", vol * 0.85, (p.isGlass ? 1.95 : 1.62) + Math.random() * 0.25);
              } else {
                Sfx.play(p.isWood ? "wood" : "shard", vol, p.isWood ? (1.2 + Math.random() * 0.25) : (1.55 + Math.random() * 0.28));
              }
            }
          }
        }
      }
      if (p.y < top) { p.y = top; if (p.vy < 0) p.vy = -p.vy * 0.35; }
      if (p.x < left) { p.x = left; if (p.vx < 0) { p.vx = -p.vx * 0.42; p.omega = -p.omega * 0.6; } }
      if (p.x > right) { p.x = right; if (p.vx > 0) { p.vx = -p.vx * 0.42; p.omega = -p.omega * 0.6; } }

      for (const b of world.bodies) {
        if (b.type !== "ramp" && b.type !== "conveyor") continue;
        const m = collideCircleBox(p, b);
        if (!m) continue;
        const pen = m.contacts[0].pen;
        p.x -= m.nx * pen;
        p.y -= m.ny * pen;
        if (b.type === "conveyor") {
          const tx = Math.cos(b.angle), ty = Math.sin(b.angle);
          p.vx += tx * (b.turboTimer > 0 ? 110 : 58) * 0.25;
          p.vy += ty * (b.turboTimer > 0 ? 110 : 58) * 0.25;
          p.settled = false;
        }
        const vn = p.vx * m.nx + p.vy * m.ny;
        if (vn > 0) {
          const e = vn < 30 ? 0 : 0.34;
          p.vx -= (1 + e) * vn * m.nx;
          p.vy -= (1 + e) * vn * m.ny;
          const tx = -m.ny, ty = m.nx;
          const vt = p.vx * tx + p.vy * ty;
          p.vx -= vt * 0.22 * tx;
          p.vy -= vt * 0.22 * ty;
          p.omega = p.omega * 0.65 + vt * 0.05;
          if (p.bounces < 2) {
            const vol = impactVol(vn, 75, 420, 0.13);
            if (vol > 0.015) {
              p.bounces++;
              Sfx.play("shard", vol, 1.55 + Math.random() * 0.28);
            }
          }
        }
      }
    }

    // Zero-allocation Spatial Hash Grid broadphase buffers (scales smoothly to 400+ objects at 60 FPS!)
    const GRID_CELL = 40;
    let gridCols = 0;
    let gridRows = 0;
    let cellHead = new Int32Array(0);
    let nodeBody = new Int32Array(2048);
    let nodeNext = new Int32Array(2048);
    let pairStamp = new Int32Array(512);
    let stampCounter = 0;
    let lastGravity = world.gravity;
    let lastAwakeCount = 0;

    function ensureSpatialGrid(nBodies) {
      const cols = Math.max(4, Math.ceil(world.width / GRID_CELL) + 2);
      const rows = Math.max(4, Math.ceil(world.height / GRID_CELL) + 2);
      const total = cols * rows;
      if (cols !== gridCols || rows !== gridRows || cellHead.length < total) {
        gridCols = cols;
        gridRows = rows;
        cellHead = new Int32Array(total);
      }
      if (pairStamp.length < nBodies + 16) {
        pairStamp = new Int32Array(Math.max(512, nBodies * 2));
        stampCounter = 0;
      }
      const needNodes = Math.max(2048, nBodies * 12);
      if (nodeBody.length < needNodes) {
        nodeBody = new Int32Array(needNodes);
        nodeNext = new Int32Array(needNodes);
      }
    }

    function updateBodyAABB(b) {
      if (b.shape === "circle") {
        const r = b.r + 1;
        b.minX = b.x - r; b.maxX = b.x + r;
        b.minY = b.y - r; b.maxY = b.y + r;
      } else {
        const c = Math.abs(Math.cos(b.angle));
        const s = Math.abs(Math.sin(b.angle));
        const hw = b.w * 0.5;
        const hh = b.h * 0.5;
        const ex = c * hw + s * hh + 1;
        const ey = s * hw + c * hh + 1;
        b.minX = b.x - ex; b.maxX = b.x + ex;
        b.minY = b.y - ey; b.maxY = b.y + ey;
      }
    }

    function step(dt, dragState) {
      if (dt <= 0) return;
      world.simTime += dt;

      if (world.gravity !== lastGravity) {
        wakeAll();
        lastGravity = world.gravity;
      }

      const bodies = world.bodies;
      const n = bodies.length;
      if (dragState && dragState.body && !dragState.body.dead) {
        wakeBody(dragState.body);
        wakeNear(dragState.body.x, dragState.body.y, 48);
      }

      let awakeCount = 0;
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        if (!b.dead && b.invMass > 0 && !b.sleeping) awakeCount++;
      }
      lastAwakeCount = awakeCount;

      // Adaptive substeps & iterations: keeps 350+ simultaneous tumbling crates silky 60 FPS!
      const substeps = awakeCount > 150 ? 2 : awakeCount > 85 ? 3 : 4;
      const solverIters = awakeCount > 150 ? 4 : awakeCount > 90 ? 5 : 6;
      const sdt = dt / substeps;
      const linDrag = Math.pow(0.996, sdt * 60);
      const angDrag = Math.pow(0.972, sdt * 60);
      const restLinDamp = Math.pow(0.82, sdt * 240);
      const restAngDamp = Math.pow(0.75, sdt * 240);

      if (world.shakeTimer > 0) {
        world.shakeTimer = Math.max(0, world.shakeTimer - dt);
      }

      ensureSpatialGrid(n);
      const invCell = 1 / GRID_CELL;

      for (let s = 0; s < substeps; s++) {
        if (dragState && dragState.body && !dragState.body.dead && !dragState.body.isStatic) {
          const b = dragState.body;
          wakeBody(b);
          if (b.pinned) {
            b.x = dragState.tx - dragState.localX;
            b.y = dragState.ty - dragState.localY;
          } else {
            const c = Math.cos(b.angle);
            const sn = Math.sin(b.angle);
            const wx = b.x + (dragState.localX * c - dragState.localY * sn);
            const wy = b.y + (dragState.localX * sn + dragState.localY * c);
            const dx = dragState.tx - wx;
            const dy = dragState.ty - wy;

            const k = 115 * b.mass;
            const damp = 14.5 * b.mass;
            const pvx = b.vx - b.omega * (wy - b.y);
            const pvy = b.vy + b.omega * (wx - b.x);
            const fx = dx * k - pvx * damp;
            const fy = dy * k - pvy * damp;

            b.vx += fx * b.invMass * sdt;
            b.vy += fy * b.invMass * sdt;
            const torque = (wx - b.x) * fy - (wy - b.y) * fx;
            b.omega += torque * b.invInertia * sdt * 0.55;
            const spd = Math.hypot(b.vx, b.vy);
            if (spd > 920) {
              b.vx = (b.vx / spd) * 920;
              b.vy = (b.vy / spd) * 920;
            }
          }
        }

        // Integrate forces, snapshot pre-collision momentum, and insert all live bodies into spatial grid!
        cellHead.fill(-1);
        let nodeCount = 0;
        const maxNodes = nodeBody.length;
        const colsM1 = gridCols - 1;
        const rowsM1 = gridRows - 1;

        for (let i = 0; i < n; i++) {
          const b = bodies[i];
          if (b.dead) continue;
          if (b.type === "spinner") {
            // Motorized kinematic spinning rotor: real angular velocity bats & wakes nearby objects!
            b.omega = (b.spinDir || 1) * (b.turboTimer > 0 ? 5.2 : 2.6);
            b.angle += b.omega * sdt;
            wakeNear(b.x, b.y, 44);
          } else if (b.stasis > 0) {
            // Time-Freeze Stasis Bubble: body suspended cleanly in mid-air!
            b.preVx = 0; b.preVy = 0; b.preOmega = 0;
          } else if (b.pivotOnly) {
            b.omega *= angDrag;
            b.preVx = 0; b.preVy = 0; b.preOmega = b.omega;
          } else if (b.invMass > 0 && !b.sleeping) {
            b.grounded = false;
            if (b.type === "balloon" || b.gravFlip) {
              // Helium balloon or Anti-Grav brushed object floats smoothly upward!
              b.vy -= world.gravity * (b.type === "balloon" ? 0.54 : 0.48) * sdt;
              const bDrag = Math.pow(0.991, sdt * 60);
              b.vx *= bDrag;
              b.vy *= bDrag;
              b.omega *= angDrag;
              if (b.type === "balloon") b.omega -= b.angle * 3.8 * sdt;
            } else {
              b.vy += world.gravity * sdt;
              b.vx *= linDrag;
              b.vy *= linDrag;
              b.omega *= angDrag;
            }
            b.preVx = b.vx;
            b.preVy = b.vy;
            b.preOmega = b.omega;
          } else if (b.invMass > 0) {
            b.preVx = 0;
            b.preVy = 0;
            b.preOmega = 0;
          }
          updateBodyAABB(b);

          const cx0 = Math.max(0, Math.min(colsM1, Math.floor(b.minX * invCell)));
          const cx1 = Math.max(0, Math.min(colsM1, Math.floor(b.maxX * invCell)));
          const cy0 = Math.max(0, Math.min(rowsM1, Math.floor(b.minY * invCell)));
          const cy1 = Math.max(0, Math.min(rowsM1, Math.floor(b.maxY * invCell)));
          for (let cy = cy0; cy <= cy1; cy++) {
            const ro = cy * gridCols;
            for (let cx = cx0; cx <= cx1; cx++) {
              if (nodeCount >= maxNodes) break;
              const cell = ro + cx;
              nodeBody[nodeCount] = i;
              nodeNext[nodeCount] = cellHead[cell];
              cellHead[cell] = nodeCount++;
            }
          }
        }

        const pairManifolds = [];
        for (let i = 0; i < n; i++) {
          const a = bodies[i];
          if (a.dead || a.isSensor) continue;
          const aInactive = (a.invMass === 0 && a.type !== "spinner" && !a.pivotOnly) || a.sleeping;

          stampCounter++;
          if (stampCounter >= 1000000000) {
            pairStamp.fill(0);
            stampCounter = 1;
          }
          const curStamp = stampCounter;

          const cx0 = Math.max(0, Math.min(colsM1, Math.floor(a.minX * invCell)));
          const cx1 = Math.max(0, Math.min(colsM1, Math.floor(a.maxX * invCell)));
          const cy0 = Math.max(0, Math.min(rowsM1, Math.floor(a.minY * invCell)));
          const cy1 = Math.max(0, Math.min(rowsM1, Math.floor(a.maxY * invCell)));

          for (let cy = cy0; cy <= cy1; cy++) {
            const ro = cy * gridCols;
            for (let cx = cx0; cx <= cx1; cx++) {
              let node = cellHead[ro + cx];
              while (node !== -1) {
                const j = nodeBody[node];
                node = nodeNext[node];
                if (j <= i) continue;
                if (pairStamp[j] === curStamp) continue;
                pairStamp[j] = curStamp;

                const b = bodies[j];
                if (b.dead || b.isSensor) continue;
                if (a.ragdollId && a.ragdollId === b.ragdollId) continue;
                const bInactive = (b.invMass === 0 && b.type !== "spinner" && !b.pivotOnly) || b.sleeping;
                if (aInactive && bInactive) continue;

                // Fast AABB rejection before SAT narrowphase
                if (a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY) continue;

                let m = null;
                let bodyA = a, bodyB = b;
                if (a.shape === "circle" && b.shape === "circle") m = collideCircleCircle(a, b);
                else if (a.shape === "circle" && b.shape === "box") m = collideCircleBox(a, b);
                else if (a.shape === "box" && b.shape === "circle") { m = collideCircleBox(b, a); bodyA = b; bodyB = a; }
                else m = collideBoxBox(a, b);

                if (m) {
                  let maxImpact = 0;
                  for (const cp of m.contacts) {
                    const rAx = cp.x - bodyA.x, rAy = cp.y - bodyA.y;
                    const rBx = cp.x - bodyB.x, rBy = cp.y - bodyB.y;
                    const rvx = (bodyB.vx - bodyB.omega * rBy) - (bodyA.vx - bodyA.omega * rAy);
                    const rvy = (bodyB.vy + bodyB.omega * rBx) - (bodyA.vy + bodyA.omega * rAx);
                    const vn = -(rvx * m.nx + rvy * m.ny);
                    if (vn > maxImpact) maxImpact = vn;
                  }
                  // Wake sleeping partner immediately if hit with noticeable velocity or dragged!
                  if (bodyA.sleeping && (maxImpact > 18 || (dragState && dragState.body === bodyB) || (bodyB.vx * bodyB.vx + bodyB.vy * bodyB.vy) > 680)) {
                    wakeBody(bodyA);
                  }
                  if (bodyB.sleeping && (maxImpact > 18 || (dragState && dragState.body === bodyA) || (bodyA.vx * bodyA.vx + bodyA.vy * bodyA.vy) > 680)) {
                    wakeBody(bodyB);
                  }
                  if (m.ny < -0.45) bodyB.grounded = true;
                  else if (m.ny > 0.45) bodyA.grounded = true;
                  const fricA = bodyA.frozenTimer > 0 ? 0.03 : bodyA.friction;
                  const fricB = bodyB.frozenTimer > 0 ? 0.03 : bodyB.friction;
                  pairManifolds.push({
                    a: bodyA, b: bodyB, nx: m.nx, ny: m.ny, contacts: m.contacts,
                    e: maxImpact < 46 ? 0 : Math.max(bodyA.restitution, bodyB.restitution),
                    mu: Math.sqrt(fricA * fricB),
                    preImpact: maxImpact,
                  });
                }
              }
            }
          }
        }

        const wallManifolds = [];
        for (let i = 0; i < n; i++) {
          const b = bodies[i];
          if (!b.sleeping && b.stasis <= 0) collectBoundaryManifolds(b, wallManifolds);
        }
        for (const wm of wallManifolds) {
          if (wm.ny < -0.5) wm.b.grounded = true;
          let maxImpact = 0;
          for (const cp of wm.contacts) {
            const rx = cp.x - wm.b.x, ry = cp.y - wm.b.y;
            const vn = -((wm.b.vx - wm.b.omega * ry) * wm.nx + (wm.b.vy + wm.b.omega * rx) * wm.ny);
            if (vn > maxImpact) maxImpact = vn;
          }
          wm.e = maxImpact < 46 ? 0 : wm.b.restitution;
          wm.preImpact = maxImpact;
        }

        const baumgarte = 0.22;
        const slop = 0.35;

        for (let iter = 0; iter < solverIters; iter++) {
          for (const pm of pairManifolds) {
            const { a, b, nx, ny, contacts, e, mu } = pm;
            const aInvM = (a.sleeping || a.stasis > 0) ? 0 : a.invMass;
            const bInvM = (b.sleeping || b.stasis > 0) ? 0 : b.invMass;
            const aInvI = (a.sleeping || a.stasis > 0) ? 0 : a.invInertia;
            const bInvI = (b.sleeping || b.stasis > 0) ? 0 : b.invInertia;
            const invMassSum = aInvM + bInvM;
            if (invMassSum === 0 && aInvI + bInvI === 0) continue;

            for (const cp of contacts) {
              const rAx = cp.x - a.x, rAy = cp.y - a.y;
              const rBx = cp.x - b.x, rBy = cp.y - b.y;
              const rvx = (b.vx - b.omega * rBy) - (a.vx - a.omega * rAy);
              const rvy = (b.vy + b.omega * rBx) - (a.vy + a.omega * rAx);
              const vn = rvx * nx + rvy * ny;

              const rACrossN = rAx * ny - rAy * nx;
              const rBCrossN = rBx * ny - rBy * nx;
              const kN = invMassSum + rACrossN * rACrossN * aInvI + rBCrossN * rBCrossN * bInvI;
              const bias = (baumgarte / sdt) * Math.max(0, cp.pen - slop);

              let dJ = (-(1 + e) * vn + bias) / kN;
              const oldJ = cp.jN;
              cp.jN = Math.max(0, oldJ + dJ);
              dJ = cp.jN - oldJ;

              const px = dJ * nx, py = dJ * ny;
              a.vx -= px * aInvM; a.vy -= py * aInvM;
              a.omega -= (rAx * py - rAy * px) * aInvI;
              b.vx += px * bInvM; b.vy += py * bInvM;
              b.omega += (rBx * py - rBy * px) * bInvI;

              const tx = -ny, ty = nx;
              const rvx2 = (b.vx - b.omega * rBy) - (a.vx - a.omega * rAy);
              const rvy2 = (b.vy + b.omega * rBx) - (a.vy + a.omega * rAx);
              const vt = rvx2 * tx + rvy2 * ty;
              const rACrossT = rAx * ty - rAy * tx;
              const rBCrossT = rBx * ty - rBy * tx;
              const kT = invMassSum + rACrossT * rACrossT * aInvI + rBCrossT * rBCrossT * bInvI;

              let dJt = -vt / kT;
              const maxT = mu * cp.jN;
              const oldJt = cp.jT;
              cp.jT = Math.max(-maxT, Math.min(maxT, oldJt + dJt));
              dJt = cp.jT - oldJt;

              const fx = dJt * tx, fy = dJt * ty;
              a.vx -= fx * aInvM; a.vy -= fy * aInvM;
              a.omega -= (rAx * fy - rAy * fx) * aInvI;
              b.vx += fx * bInvM; b.vy += fy * bInvM;
              b.omega += (rBx * fy - rBy * fx) * bInvI;
            }
          }

          for (const wm of wallManifolds) {
            const { b, nx, ny, contacts, e } = wm;
            for (const cp of contacts) {
              const rx = cp.x - b.x, ry = cp.y - b.y;
              const vn = (b.vx - b.omega * ry) * nx + (b.vy + b.omega * rx) * ny;
              const rCrossN = rx * ny - ry * nx;
              const kN = b.invMass + rCrossN * rCrossN * b.invInertia;
              const bias = (baumgarte / sdt) * Math.max(0, cp.pen - slop);

              let dJ = (-(1 + e) * vn + bias) / kN;
              const oldJ = cp.jN;
              cp.jN = Math.max(0, oldJ + dJ);
              dJ = cp.jN - oldJ;

              b.vx += dJ * nx * b.invMass;
              b.vy += dJ * ny * b.invMass;
              b.omega += (rx * (dJ * ny) - ry * (dJ * nx)) * b.invInertia;

              const tx = -ny, ty = nx;
              const vt = (b.vx - b.omega * ry) * tx + (b.vy + b.omega * rx) * ty;
              const rCrossT = rx * ty - ry * tx;
              const kT = b.invMass + rCrossT * rCrossT * b.invInertia;

              let dJt = -vt / kT;
              const maxT = (b.frozenTimer > 0 ? 0.03 : b.friction) * cp.jN;
              const oldJt = cp.jT;
              cp.jT = Math.max(-maxT, Math.min(maxT, oldJt + dJt));
              dJt = cp.jT - oldJt;

              b.vx += dJt * tx * b.invMass;
              b.vy += dJt * ty * b.invMass;
              b.omega += (rx * (dJt * ty) - ry * (dJt * tx)) * b.invInertia;
            }
          }

          // Revolute pin-joint solver (keeps Ragdoll limbs smoothly articulated!)
          for (let ji = 0; ji < world.joints.length; ji++) {
            const jt = world.joints[ji];
            const a = jt.a;
            const b = jt.b;
            if (a.dead || b.dead) continue;
            const aInvM = a.sleeping ? 0 : a.invMass;
            const bInvM = b.sleeping ? 0 : b.invMass;
            const aInvI = a.sleeping ? 0 : a.invInertia;
            const bInvI = b.sleeping ? 0 : b.invInertia;
            if (aInvM + bInvM === 0) continue;

            const ca = Math.cos(a.angle), sa = Math.sin(a.angle);
            const cb = Math.cos(b.angle), sb = Math.sin(b.angle);
            const rAx = jt.laX * ca - jt.laY * sa;
            const rAy = jt.laX * sa + jt.laY * ca;
            const rBx = jt.lbX * cb - jt.lbY * sb;
            const rBy = jt.lbX * sb + jt.lbY * cb;

            const errX = (b.x + rBx) - (a.x + rAx);
            const errY = (b.y + rBy) - (a.y + rAy);
            const biasX = (0.28 / sdt) * errX;
            const biasY = (0.28 / sdt) * errY;

            // Solve X axis pin impulse
            const rvx = (b.vx - b.omega * rBy) - (a.vx - a.omega * rAy);
            const kX = aInvM + bInvM + rAy * rAy * aInvI + rBy * rBy * bInvI;
            const jx = kX > 0 ? -(rvx + biasX) / kX : 0;
            a.vx -= jx * aInvM; a.omega += rAy * jx * aInvI;
            b.vx += jx * bInvM; b.omega -= rBy * jx * bInvI;

            // Solve Y axis pin impulse
            const rvy = (b.vy + b.omega * rBx) - (a.vy + a.omega * rAx);
            const kY = aInvM + bInvM + rAx * rAx * aInvI + rBx * rBx * bInvI;
            const jy = kY > 0 ? -(rvy + biasY) / kY : 0;
            a.vy -= jy * aInvM; a.omega -= rAx * jy * aInvI;
            b.vy += jy * bInvM; b.omega += rBx * jy * bInvI;

            // Gentle angular joint damping so limbs swing naturally like a wooden toy figure
            const relW = b.omega - a.omega;
            const jw = relW * 0.06;
            a.omega += jw * (aInvI / Math.max(1e-6, aInvI + bInvI));
            b.omega -= jw * (bInvI / Math.max(1e-6, aInvI + bInvI));
          }

          // Steel Chain / Rope / Pendulum distance constraints!
          for (let ri = 0; ri < world.ropes.length; ri++) {
            const rp = world.ropes[ri];
            const a = rp.a;
            const b = rp.b;
            if ((a && a.dead) || !b || b.dead) continue;
            const aInvM = (!a || a.sleeping || a.stasis > 0) ? 0 : a.invMass;
            const bInvM = (b.sleeping || b.stasis > 0) ? 0 : b.invMass;
            const aInvI = (!a || a.sleeping || a.stasis > 0) ? 0 : a.invInertia;
            const bInvI = (b.sleeping || b.stasis > 0) ? 0 : b.invInertia;
            if (aInvM + bInvM === 0) continue;

            let pAx = rp.laX, pAy = rp.laY, rAx = 0, rAy = 0, aVx = 0, aVy = 0;
            if (a) {
              const ca = Math.cos(a.angle), sa = Math.sin(a.angle);
              rAx = rp.laX * ca - rp.laY * sa;
              rAy = rp.laX * sa + rp.laY * ca;
              pAx = a.x + rAx; pAy = a.y + rAy;
              aVx = a.vx - a.omega * rAy;
              aVy = a.vy + a.omega * rAx;
            }
            const cb = Math.cos(b.angle), sb = Math.sin(b.angle);
            const rBx = rp.lbX * cb - rp.lbY * sb;
            const rBy = rp.lbX * sb + rp.lbY * cb;
            const pBx = b.x + rBx, pBy = b.y + rBy;
            const dx = pBx - pAx, dy = pBy - pAy;
            const dist = Math.hypot(dx, dy);
            if (dist < 0.001) continue;
            if (!rp.rigid && dist <= rp.len) continue; // Slack chain!
            const nx = dx / dist, ny = dy / dist;
            const bVx = b.vx - b.omega * rBy;
            const bVy = b.vy + b.omega * rBx;
            const vn = (bVx - aVx) * nx + (bVy - aVy) * ny;
            const err = dist - rp.len;
            const bias = (0.30 / sdt) * err;
            const rAC = rAx * ny - rAy * nx;
            const rBC = rBx * ny - rBy * nx;
            const k = aInvM + bInvM + rAC * rAC * aInvI + rBC * rBC * bInvI;
            let j = k > 0 ? -(vn + bias) / k : 0;
            if (!rp.rigid && j > 0) j = 0; // Rope only pulls inward, never pushes!
            const px = j * nx, py = j * ny;
            if (a && aInvM > 0) {
              a.vx -= px * aInvM; a.vy -= py * aInvM;
              a.omega -= (rAx * py - rAy * px) * aInvI;
            }
            if (bInvM > 0) {
              b.vx += px * bInvM; b.vy += py * bInvM;
              b.omega += (rBx * py - rBy * px) * bInvI;
            }
          }
        }

        for (let i = 0; i < n; i++) {
          const b = bodies[i];
          if (b.dead || b.sleeping || b.stasis > 0) continue;
          if (b.pivotOnly) {
            b.angle += b.omega * sdt;
            continue;
          }
          if (b.invMass === 0) continue;
          if (b.shape === "box" && Math.hypot(b.vx, b.vy) < 4.5 && Math.abs(b.omega) < 0.08) {
            b.vx *= restLinDamp;
            b.vy *= restLinDamp;
            b.omega *= restAngDamp;
          }
          b.x += b.vx * sdt;
          b.y += b.vy * sdt;
          b.angle += b.omega * sdt;
        }

        for (const wm of wallManifolds) {
          const b = wm.b;
          if (b.dead) continue;
          let maxPen = 0;
          for (const cp of wm.contacts) if (cp.pen > maxPen) maxPen = cp.pen;
          if (maxPen > 0.4) {
            b.x += wm.nx * (maxPen - 0.3) * 0.45;
            b.y += wm.ny * (maxPen - 0.3) * 0.45;
          }
        }

        for (const pm of pairManifolds) {
          let totalJ = 0;
          for (const cp of pm.contacts) totalJ += cp.jN;
          if (totalJ > 0) handleContactEffects(pm.a, pm.b, pm.nx, pm.ny, pm.preImpact, totalJ, pm.contacts);
        }

        for (const wm of wallManifolds) {
          const b = wm.b;
          if (b.dead) continue;
          let totalJ = 0;
          for (const cp of wm.contacts) totalJ += cp.jN;
          if (totalJ <= 0) continue;

          const cx = wm.contacts.length > 0 ? wm.contacts[0].x : b.x;
          const cy = wm.contacts.length > 0 ? wm.contacts[0].y : b.y;

          if (b.type === "ball" || b.type === "slime") {
            triggerBallSquash(b, -wm.nx, -wm.ny, wm.preImpact);
            const vol = impactVol(wm.preImpact, 52, 420, b.type === "slime" ? 0.56 : 0.65);
            if (vol > 0.02) Sfx.play("bounce", vol, (b.type === "slime" ? 0.68 : 0.90) + Math.random() * 0.18);
          } else if (b.type === "rag_head" || b.type === "rag_torso" || b.type === "rag_arm" || b.type === "rag_leg") {
            const vol = impactVol(wm.preImpact, 65, 380, 0.36);
            if (vol > 0.02) Sfx.play("wood", vol, 1.15 + Math.random() * 0.22);
          } else if (b.type === "pot" || b.type === "firepot") {
            damagePot(b, totalJ, wm.preImpact, wm.nx, wm.ny, true);
          } else if (b.type === "rock") {
            damageRock(b, totalJ, wm.preImpact, wm.nx, wm.ny, true);
          } else if (b.type === "glass") {
            damageGlass(b, totalJ, wm.preImpact, wm.nx, wm.ny, true);
          } else if (b.type === "ice") {
            damageIce(b, totalJ, wm.preImpact, wm.nx, wm.ny, true);
          } else if (b.type === "tnt") {
            if (totalJ >= 420) detonateTNT(b);
            else {
              const vol = impactVol(wm.preImpact, 55, 350, 0.62);
              if (vol > 0.02) Sfx.play("wood", vol, 0.90 + Math.random() * 0.16);
            }
          } else if (b.type === "balloon") {
            if (wm.preImpact > 280) popBalloon(b);
            else {
              const vol = impactVol(wm.preImpact, 65, 360, 0.22);
              if (vol > 0.02) Sfx.play("bounce", vol, 1.38 + Math.random() * 0.22);
            }
          } else if (b.type === "domino") {
            const vol = impactVol(wm.preImpact, 40, 310, 0.52);
            if (vol > 0.02) Sfx.play("wood", vol, 1.40 + Math.random() * 0.18);
          } else if (b.type === "iron" || b.type === "magnet" || b.type === "cannonball" || b.type === "spikes" || b.type === "cannon") {
            const vol = impactVol(wm.preImpact, 45, 320, 0.90);
            if (vol > 0.02) Sfx.play("iron", vol, 0.86 + Math.random() * 0.14);
          } else if (b.type === "sponge") {
            if (wm.preImpact > 135) squeezeSponge(b, 0.62);
            const vol = impactVol(wm.preImpact, 65, 360, 0.24);
            if (vol > 0.02) Sfx.play("bounce", vol, 0.78 + Math.random() * 0.16);
          } else if (b.type === "crate" || b.type === "spring") {
            if (b.type === "crate") damageCrate(b, totalJ, wm.preImpact, cx, cy, wm.nx, wm.ny, true);
            if (!b.dead) {
              const vol = impactVol(wm.preImpact, 55, 350, 0.62);
              if (vol > 0.02) Sfx.play("wood", vol, 0.92 + Math.random() * 0.16);
            }
          }
          if (!b.dead && world.megaHooks && world.megaHooks.onWallHit) {
            world.megaHooks.onWallHit(b, wm, totalJ, cx, cy);
          }
        }
      }

      // Per-frame dt updates (squash relax, electric hops, smart sleeping, fire pot flames, wood fire)
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (b.dead) continue;

        if (b.type === "ball" || b.type === "slime") {
          const spd = Math.hypot(b.vx, b.vy);
          const airStretch = Math.min(0.18, Math.max(0, (spd - 140) / 1400));
          const targetSX = 1 + airStretch;
          const targetSY = 1 / targetSX;
          const relax = 1 - Math.exp(-(b.type === "slime" ? 11 : 16) * dt);
          b.squashX += (targetSX - b.squashX) * relax;
          b.squashY += (targetSY - b.squashY) * relax;
          if (airStretch > 0.04 && Math.abs(b.squashX - 1) < 0.22) {
            b.squashAngle = Math.atan2(b.vy, b.vx);
          }
        }

        if (b.springTimer > 0) {
          b.springTimer = Math.max(0, b.springTimer - dt);
        }
        if (b.magBoostTimer > 0) {
          b.magBoostTimer = Math.max(0, b.magBoostTimer - dt);
        }
        if (b.fanTurboTimer > 0) {
          b.fanTurboTimer = Math.max(0, b.fanTurboTimer - dt);
        }
        if (b.turboTimer > 0) {
          b.turboTimer = Math.max(0, b.turboTimer - dt);
        }
        if (b.bumperTimer > 0) {
          b.bumperTimer = Math.max(0, b.bumperTimer - dt);
        }
        if (b.cannonCooldown > 0) {
          b.cannonCooldown = Math.max(0, b.cannonCooldown - dt);
        }
        if (b.cannonRecoil > 0) {
          b.cannonRecoil = Math.max(0, b.cannonRecoil - dt * 4.5);
        }
        if (b.cannonIgnore > 0) {
          b.cannonIgnore = Math.max(0, b.cannonIgnore - dt);
        }
        if (b.frozenTimer > 0) {
          b.frozenTimer = Math.max(0, b.frozenTimer - dt);
        }
        if (b.portalCooldown > 0) {
          b.portalCooldown = Math.max(0, b.portalCooldown - dt);
        }
        if (b.stasis > 0) {
          b.stasis = Math.max(0, b.stasis - dt);
        }

        // Lit TNT fuse countdown (water extinguishes the fuse with steam!)
        if (b.type === "tnt" && b.fuseTimer > 0) {
          if (world.isWaterAt && world.isWaterAt(b.x, b.y)) {
            b.fuseTimer = 0;
            if (world.onSteam) {
              world.onSteam(b.x, b.y - 12);
              world.onSteam(b.x + 3, b.y - 10);
            }
            Sfx.play("fire_whoosh", 0.22, 1.80);
          } else {
            wakeBody(b);
            b.fuseTimer -= dt;
            const upX = Math.sin(b.angle);
            const upY = -Math.cos(b.angle);
            const fx = b.x + upX * 17;
            const fy = b.y + upY * 17;
            if (Math.random() < dt * 28) {
              world.particles.push({
                kind: "fire_spark",
                x: fx + (Math.random() - 0.5) * 3,
                y: fy + (Math.random() - 0.5) * 3,
                vx: b.vx * 0.3 + upX * 35 + (Math.random() - 0.5) * 45,
                vy: b.vy * 0.3 + upY * 35 - 25 - Math.random() * 35,
                life: 0.14 + Math.random() * 0.18,
                maxLife: 0.32,
                size: 1,
              });
            }
            if (b.fuseTimer <= 0) {
              detonateTNT(b);
              continue;
            }
          }
        }

        // Electrified objects do little grounded hops ONLY when touching the floor or another body (NEVER float mid-air!)
        if (b.shockTimer > 0) {
          b.shockTimer = Math.max(0, b.shockTimer - dt);
          if (b.invMass > 0 && !b.pinned) {
            wakeBody(b);
            b.shockHopTimer = (b.shockHopTimer || 0) - dt;
            if (b.shockHopTimer <= 0 && b.grounded && b.vy > -28) {
              b.shockHopTimer = 0.14 + Math.random() * 0.12;
              const hopScale = Math.min(1.0, 0.45 + b.shockTimer * 0.62) * Math.min(1.1, 0.55 + b.invMass * 0.78);
              b.vy = -(50 + Math.random() * 52) * hopScale;
              b.vx += (Math.random() - 0.5) * 64 * hopScale;
              b.omega += (Math.random() - 0.5) * 4.8 * hopScale;
              b.grounded = false;
              b.preVx = b.vx;
              b.preVy = b.vy;
              b.preOmega = b.omega;
              if (b.type === "ball") {
                b.squashX = 0.88;
                b.squashY = 1.14;
                b.squashAngle = Math.PI * 0.5;
              }
            }
          }
        }

        // Put calm settled bodies to sleep using true per-frame displacement (rock-solid even in 12-high stacks!)
        if (b.invMass > 0 && !b.sleeping) {
          const dispX = Math.abs(b.x - b.prevSleepX);
          const dispY = Math.abs(b.y - b.prevSleepY);
          const dispA = Math.abs(b.angle - b.prevSleepA);
          b.prevSleepX = b.x;
          b.prevSleepY = b.y;
          b.prevSleepA = b.angle;
          const canSleep =
            !(dragState && dragState.body === b) &&
            b.shockTimer <= 0 &&
            b.springTimer <= 0 &&
            b.stasis <= 0 &&
            !b.pivotOnly &&
            !b.gravFlip &&
            !b.rocketLit &&
            !b.stickTarget &&
            (b.fuseTimer || 0) <= 0 &&
            (b.magBoostTimer || 0) <= 0 &&
            b.type !== "fan" &&
            b.type !== "wheel" &&
            b.type !== "ufo" &&
            b.type !== "gyro" &&
            b.type !== "plane" &&
            b.type !== "magma" &&
            b.type !== "dryice" &&
            !(b.type === "charcoal" && b.onFire) &&
            (b.burningCount || 0) === 0 &&
            dispX < 0.22 &&
            dispY < 0.22 &&
            dispA < 0.012 &&
            Math.abs(b.vx) < 16 &&
            Math.abs(b.vy) < 16 &&
            Math.abs(b.omega) < 0.22;
          if (canSleep) {
            b.sleepTimer += dt;
            if (b.sleepTimer >= 0.36) {
              b.sleeping = true;
              b.vx = 0;
              b.vy = 0;
              b.omega = 0;
            }
          } else {
            b.sleepTimer = 0;
          }
        }

        if (b.type === "firepot" && b.onFire) {
          b.firePhase = (b.firePhase + dt * 14) % 16;
          // Emit heat right INSIDE the pot mouth so flames visibly rise out of the glowing opening!
          const upX = Math.sin(b.angle);
          const upY = -Math.cos(b.angle);
          const mx = b.x + upX * 8;
          const my = b.y + upY * 8;
          if (world.onHeatEmit) {
            world.onHeatEmit(mx, my, 240, b.vx * 0.22 + upX * 14, -34 + b.vy * 0.12);
          }
          // Modest occasional sparks rising from fire pot
          if (Math.random() < dt * 5.5) {
            world.particles.push({
              kind: "fire_spark",
              x: mx + (Math.random() - 0.5) * 7,
              y: my + (Math.random() - 0.5) * 3,
              vx: b.vx * 0.2 + (Math.random() - 0.5) * 22,
              vy: -38 - Math.random() * 40,
              life: 0.24 + Math.random() * 0.26,
              maxLife: 0.50,
              size: 1,
            });
          }
        }
      }

      stepWoodFire(dt);

      // Magnetic field attraction: Magnets pull Iron, Springs, and other Magnets!
      world.magnetLinks.length = 0;
      const magnets = [];
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (!b.dead && b.type === "magnet") magnets.push(b);
      }
      if (magnets.length > 0) {
        for (let m = 0; m < magnets.length; m++) {
          const mag = magnets[m];
          const boosted = mag.magBoostTimer > 0;
          const magR = boosted ? 205 : 138;
          const magR2 = magR * magR;
          const baseForce = boosted ? 1150 : 620;
          let drawn = 0;

          for (let j = 0; j < world.bodies.length; j++) {
            const other = world.bodies[j];
            if (other === mag || other.dead) continue;
            if (
              other.type !== "iron" && other.type !== "spring" && other.type !== "magnet" &&
              other.type !== "anvil" && other.type !== "wreck_ball" && other.type !== "oilbarrel" &&
              other.type !== "battery" && other.type !== "nuke" && other.type !== "cluster" &&
              other.type !== "gyro" && other.type !== "lantern" && other.type !== "ufo"
            ) continue;
            // Avoid double-applying magnet<->magnet pairs
            if (other.type === "magnet" && other.id < mag.id) continue;

            const dx = mag.x - other.x;
            const dy = mag.y - other.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > magR2 || d2 < 24) continue;
            const dist = Math.sqrt(d2);
            const nx = dx / dist;
            const ny = dy / dist;
            const falloff = Math.pow(1 - dist / magR, 0.72);
            const force = baseForce * (0.35 + falloff * 1.15);

            if (other.invMass > 0 && !other.pinned) {
              wakeBody(other);
              const dv = force * Math.min(0.65, other.invMass * 2.2) * dt;
              other.vx += nx * dv;
              other.vy += ny * dv;
              if (dist < 42) {
                const damp = Math.exp(-3.2 * dt);
                other.vx *= damp;
                other.vy *= damp;
              }
            }
            if (mag.invMass > 0 && !mag.pinned) {
              wakeBody(mag);
              const dv = force * Math.min(0.65, mag.invMass * 2.2) * dt;
              mag.vx -= nx * dv;
              mag.vy -= ny * dv;
            }
            if (drawn < 3 && dist > 26) {
              world.magnetLinks.push({ x1: mag.x, y1: mag.y, x2: other.x, y2: other.y, boosted });
              drawn++;
            }
          }
        }
      }

      // Placeable Mechanical Fans: continuous directional wind tunnel + Turbo Overdrive!
      for (let i = 0; i < world.bodies.length; i++) {
        const fan = world.bodies[i];
        if (fan.dead || fan.type !== "fan") continue;
        const turbo = fan.fanTurboTimer > 0;
        const dirX = Math.cos(fan.angle);
        const dirY = Math.sin(fan.angle);
        const perpX = -dirY;
        const perpY = dirX;
        const len = turbo ? 215 : 158;
        const halfW = turbo ? 30 : 24;
        const power = turbo ? 1320 : 760;

        // If unpinned, Fan gets lively rocket recoil thrust!
        if (!fan.pinned && fan.invMass > 0) {
          wakeBody(fan);
          fan.vx -= dirX * (turbo ? 240 : 120) * dt;
          fan.vy -= dirY * (turbo ? 240 : 120) * dt;
        }

        for (let j = 0; j < world.bodies.length; j++) {
          const other = world.bodies[j];
          if (other === fan || other.dead || other.invMass === 0 || other.pinned || other.isSensor) continue;
          const dx = other.x - fan.x;
          const dy = other.y - fan.y;
          const along = dx * dirX + dy * dirY;
          if (along < 8 || along > len) continue;
          const across = Math.abs(dx * perpX + dy * perpY);
          const br = other.shape === "circle" ? other.r : Math.max(other.w, other.h) * 0.45;
          if (across > halfW + br) continue;
          const fall = (1 - along / len) * (1 - Math.max(0, across - halfW * 0.4) / (halfW + br));
          if (fall <= 0) continue;
          wakeBody(other);
          const mScale = Math.min(1.4, 0.35 + other.invMass * 1.1);
          other.vx += dirX * power * fall * mScale * dt;
          other.vy += dirY * power * fall * mScale * dt;
          other.omega += ((dx * dirY - dy * dirX) * 0.03) * fall * dt;
        }

        for (const p of world.particles) {
          if (p.kind !== "shard" && p.kind !== "dust_chip" && p.kind !== "rubber_pop" && p.kind !== "fire_spark") continue;
          const dx = p.x - fan.x;
          const dy = p.y - fan.y;
          const along = dx * dirX + dy * dirY;
          if (along < 6 || along > len) continue;
          const across = Math.abs(dx * perpX + dy * perpY);
          if (across > halfW + 8) continue;
          const fall = 1 - along / len;
          if (p.kind === "shard") p.settled = false;
          p.vx += dirX * power * 0.85 * fall * dt;
          p.vy += dirY * power * 0.85 * fall * dt;
        }

        if (world.onFanBlow) world.onFanBlow(fan, dirX, dirY, len, turbo, dt);
      }

      // Paired Orange <-> Cyan Portals: true momentum-preserving teleportation!
      let orangePortal = null;
      let cyanPortal = null;
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (b.dead || b.type !== "portal") continue;
        if (b.portalColor === "orange") orangePortal = b;
        else if (b.portalColor === "cyan") cyanPortal = b;
      }
      if (orangePortal && cyanPortal) {
        const pairs = [[orangePortal, cyanPortal], [cyanPortal, orangePortal]];
        const teleportedRagdolls = new Set();

        for (let i = 0; i < world.bodies.length; i++) {
          const b = world.bodies[i];
          if (b.dead || b.invMass === 0 || b.pinned || b.isSensor || b.portalCooldown > 0) continue;
          if (b.ragdollId && teleportedRagdolls.has(b.ragdollId)) continue;

          for (let pIdx = 0; pIdx < 2; pIdx++) {
            const entry = pairs[pIdx][0];
            const exit = pairs[pIdx][1];
            const dx = b.x - entry.x;
            const dy = b.y - entry.y;
            const ec = Math.cos(-entry.angle);
            const es = Math.sin(-entry.angle);
            const lx = dx * ec - dy * es;
            const ly = dx * es + dy * ec;
            if (Math.abs(lx) > 12 || Math.abs(ly) > 20) continue;

            const inNx = Math.cos(entry.angle);
            const inNy = Math.sin(entry.angle);
            const outNx = Math.cos(exit.angle);
            const outNy = Math.sin(exit.angle);
            const outTx = -outNy;
            const outTy = outNx;
            const inTx = -inNy;
            const inTy = inNx;

            const speed = Math.hypot(b.vx, b.vy);
            const inVn = -(b.vx * inNx + b.vy * inNy);
            const inVt = b.vx * inTx + b.vy * inTy;
            const outVn = Math.max(145, Math.min(820, Math.max(Math.abs(inVn), speed * 0.88)));
            const outVt = Math.max(-360, Math.min(360, -inVt * 0.75));
            const newVx = outNx * outVn + outTx * outVt;
            const newVy = outNy * outVn + outTy * outVt;
            const dAng = exit.angle - (entry.angle + Math.PI);
            const dc = Math.cos(dAng);
            const ds = Math.sin(dAng);
            const exitOff = (b.shape === "circle" ? b.r : Math.max(b.w, b.h) * 0.5) + 12;

            if (b.ragdollId) {
              const rid = b.ragdollId;
              teleportedRagdolls.add(rid);
              const pivotX = b.x;
              const pivotY = b.y;
              const baseNewX = exit.x + outNx * (exitOff + 6);
              const baseNewY = exit.y + outNy * (exitOff + 6);
              for (const part of world.bodies) {
                if (part.ragdollId !== rid || part.dead) continue;
                const rx = part.x - pivotX;
                const ry = part.y - pivotY;
                part.x = Math.max(12, Math.min(world.width - 12, baseNewX + (rx * dc - ry * ds)));
                part.y = Math.max(12, Math.min(world.floorY - 8, baseNewY + (rx * ds + ry * dc)));
                part.angle += dAng;
                part.vx = newVx;
                part.vy = newVy;
                part.preVx = newVx;
                part.preVy = newVy;
                part.portalCooldown = 0.28;
                wakeBody(part);
              }
            } else {
              b.x = Math.max(12, Math.min(world.width - 12, exit.x + outNx * exitOff + outTx * Math.max(-10, Math.min(10, -ly * 0.5))));
              b.y = Math.max(12, Math.min(world.floorY - 8, exit.y + outNy * exitOff + outTy * Math.max(-10, Math.min(10, -ly * 0.5))));
              b.angle += dAng;
              b.vx = newVx;
              b.vy = newVy;
              b.preVx = newVx;
              b.preVy = newVy;
              b.portalCooldown = 0.24;
              wakeBody(b);
            }
            if (world.onPortalTeleport) world.onPortalTeleport(entry.x, entry.y, exit.x, exit.y, exit.portalColor);
            break;
          }
        }

        // Shards can fly through Portals too!
        for (const p of world.particles) {
          if (p.kind !== "shard" || (p.portalCd || 0) > 0) {
            if (p.portalCd > 0) p.portalCd -= dt;
            continue;
          }
          for (let pIdx = 0; pIdx < 2; pIdx++) {
            const entry = pairs[pIdx][0];
            const exit = pairs[pIdx][1];
            const dx = p.x - entry.x;
            const dy = p.y - entry.y;
            const ec = Math.cos(-entry.angle), es = Math.sin(-entry.angle);
            if (Math.abs(dx * ec - dy * es) > 10 || Math.abs(dx * es + dy * ec) > 18) continue;
            const outNx = Math.cos(exit.angle), outNy = Math.sin(exit.angle);
            const spd = Math.max(130, Math.hypot(p.vx, p.vy));
            p.x = exit.x + outNx * 14;
            p.y = exit.y + outNy * 14;
            p.vx = outNx * spd;
            p.vy = outNy * spd;
            p.settled = false;
            p.portalCd = 0.25;
            break;
          }
        }
      }

      // Launch Cannons: automatically launch ANY object that rolls/drops into the barrel!
      for (let i = 0; i < world.bodies.length; i++) {
        const cannon = world.bodies[i];
        if (cannon.dead || cannon.type !== "cannon" || cannon.cannonCooldown > 0) continue;
        for (let j = 0; j < world.bodies.length; j++) {
          const other = world.bodies[j];
          if (other === cannon || other.dead || other.invMass === 0 || other.pinned || other.isSensor) continue;
          if (other.type === "cannonball" || (other.cannonIgnore || 0) > 0) continue;
          if (dragState && dragState.body === other) continue;
          const dx = other.x - cannon.x;
          const dy = other.y - cannon.y;
          const otherR = other.shape === "circle" ? other.r : Math.max(other.w, other.h) * 0.48;
          const triggerR = otherR + 17;
          if (dx * dx + dy * dy <= triggerR * triggerR) {
            fireCannon(cannon, other);
            break;
          }
        }
      }

      if (world.megaHooks && world.megaHooks.onStep) {
        world.megaHooks.onStep(dt, dragState);
      }

      if (world.bodies.some((b) => b.dead)) {
        world.bodies = world.bodies.filter((b) => !b.dead);
        world.joints = world.joints.filter((j) => !j.a.dead && !j.b.dead);
        world.ropes = world.ropes.filter((r) => (!r.a || !r.a.dead) && r.b && !r.b.dead);
      }

      // Step split pot shards (including FLAMING shards from broken Fire Pots!) & fire sparks
      const sparkDrag = Math.pow(0.95, dt * 60);
      for (const p of world.particles) {
        p.life -= dt;
        if (p.kind === "shard") {
          // Fast-path resting floor shards so UNLIMITED shards cost nearly zero CPU!
          if (!p.settled || world.gravity <= 0) {
            const halfDt = dt * 0.5;
            const sLin = Math.pow(0.995, halfDt * 60);
            const sAng = Math.pow(0.985, halfDt * 60);
            for (let k = 0; k < 2; k++) {
              p.vy += world.gravity * halfDt;
              p.vx *= sLin;
              p.omega *= sAng;
              p.x += p.vx * halfDt;
              p.y += p.vy * halfDt;
              p.angle += p.omega * halfDt;
              resolveShardWorldCollision(p);
            }
            if (
              world.gravity > 0 &&
              p.y >= world.floorY - p.r - 0.6 &&
              Math.abs(p.vx) < 2.5 &&
              Math.abs(p.vy) < 2.5 &&
              Math.abs(p.omega) < 0.08
            ) {
              p.vx = 0; p.vy = 0; p.omega = 0;
              p.settled = true;
            }
          }

          // Broken Fire Pot pieces are ON FIRE! Water immediately extinguishes them!
          if (p.onFire && p.life > 0.35) {
            if (world.isWaterAt && world.isWaterAt(p.x, p.y)) {
              p.onFire = false;
              if (world.onSteam) world.onSteam(p.x, p.y);
            } else {
              const fade = Math.min(1, p.life / 1.4);
              if (world.onHeatEmit && Math.random() < dt * 28) {
                world.onHeatEmit(p.x, p.y - 1, 210 * fade + 40, p.vx * 0.25, -24 + p.vy * 0.15);
              }
              if (Math.random() < dt * 4.5 * fade) {
                world.particles.push({
                  kind: "fire_spark",
                  x: p.x + (Math.random() - 0.5) * 3,
                  y: p.y - 1,
                  vx: p.vx * 0.3 + (Math.random() - 0.5) * 20,
                  vy: -30 - Math.random() * 35,
                  life: 0.18 + Math.random() * 0.2,
                  maxLife: 0.38,
                  size: 1,
                });
              }
              // Flaming shard landing on crates/TNT/balloons/ice!
              for (const b of world.bodies) {
                if (b.dead) continue;
                const dx = p.x - b.x;
                const dy = p.y - b.y;
                if (dx * dx + dy * dy >= 17 * 17) continue;
                if (b.type === "crate") igniteCrateAtWorld(b, p.x, p.y);
                else if (b.type === "tnt") igniteTNT(b, 0.85);
                else if (b.type === "balloon") popBalloon(b);
                else if (b.type === "ice") meltIce(b, 18 * dt);
              }
            }
          }
        } else if (p.kind === "fire_spark") {
          p.vy -= 44 * dt;
          p.vx *= sparkDrag;
          p.vx += Math.sin(p.life * 22 + p.x) * 18 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (world.isWaterAt && world.isWaterAt(p.x, p.y)) {
            p.life = 0;
            if (world.onSteam && Math.random() < 0.35) world.onSteam(p.x, p.y);
            continue;
          }
          for (const b of world.bodies) {
            if (b.dead) continue;
            const dx = p.x - b.x;
            const dy = p.y - b.y;
            if (dx * dx + dy * dy >= 15 * 15) continue;
            if (b.type === "crate") igniteCrateAtWorld(b, p.x, p.y);
            else if (b.type === "tnt") igniteTNT(b, 0.85);
            else if (b.type === "balloon") popBalloon(b);
            else if (b.type === "ice") meltIce(b, 6);
          }
        } else if (p.kind === "electric_spark") {
          const eDrag = Math.pow(0.86, dt * 60);
          p.vx = p.vx * eDrag + (Math.random() - 0.5) * 260 * dt;
          p.vy = p.vy * eDrag + (Math.random() - 0.5) * 260 * dt + world.gravity * 0.14 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > world.floorY - 1) { p.y = world.floorY - 1; p.vy = -Math.abs(p.vy) * 0.55; }
          if (p.x < 7) { p.x = 7; p.vx = Math.abs(p.vx) * 0.55; }
          if (p.x > world.width - 7) { p.x = world.width - 7; p.vx = -Math.abs(p.vx) * 0.55; }
        } else if (p.kind === "frost_flake") {
          const fDrag = Math.pow(0.92, dt * 60);
          p.vx = p.vx * fDrag + Math.sin(p.life * 16 + p.y) * 14 * dt;
          p.vy = p.vy * fDrag + 22 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        } else if (p.kind === "dust_chip" || p.kind === "rubber_pop") {
          const dDrag = Math.pow(p.kind === "rubber_pop" ? 0.93 : 0.96, dt * 60);
          p.vy += world.gravity * (p.kind === "rubber_pop" ? 0.42 : 0.78) * dt;
          p.vx *= dDrag;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > world.floorY - 1) { p.y = world.floorY - 1; p.vy = -Math.abs(p.vy) * 0.25; p.vx *= 0.65; }
          if (p.x < 7) { p.x = 7; p.vx = Math.abs(p.vx) * 0.4; }
          if (p.x > world.width - 7) { p.x = world.width - 7; p.vx = -Math.abs(p.vx) * 0.4; }
        }
      }
      const aliveParticles = [];
      for (let i = 0; i < world.particles.length; i++) {
        const p = world.particles[i];
        if (p.life > 0) aliveParticles.push(p);
      }
      world.particles = aliveParticles;
    }

    function zapBody(b, hitX, hitY, dirX, dirY, power = 1.0) {
      if (!b || b.dead) return;
      wakeBody(b);
      wakeNear(b.x, b.y, 54);
      b.shockTimer = Math.max(b.shockTimer || 0, 0.72 + 0.36 * power);
      b.shockHopTimer = 0.08 + Math.random() * 0.08;

      if (b.invMass > 0 && !b.pinned) {
        const kick = (165 + 95 * power) * Math.min(1.2, b.invMass * 1.35);
        b.vx += dirX * kick;
        // Modest vertical kick without floating mid-air bodies up into space!
        const lift = b.grounded ? (22 + 12 * power) * Math.min(1.1, b.invMass * 1.3) : 0;
        b.vy += dirY * kick * 0.55 - lift;
        b.omega += ((hitX - b.x) * dirY - (hitY - b.y) * dirX) * 0.08 * power + (Math.random() - 0.5) * 4.2;
        b.preVx = b.vx;
        b.preVy = b.vy;
        b.preOmega = b.omega;
        if (b.type === "ball") {
          b.squashX = 1.28;
          b.squashY = 0.76;
          b.squashAngle = Math.atan2(dirY, dirX);
        }
      }

      if (b.type === "pot" || b.type === "firepot") {
        damagePot(b, 225 + 135 * power, 280 + 110 * power, dirX, dirY, false);
      } else if (b.type === "crate") {
        // Chip a jagged wood chunk right at the lightning strike point + ignite dry wood!
        damageCrate(b, 495 + 185 * power, 280 + 95 * power, hitX, hitY, dirX, dirY, false);
        if (!b.dead) {
          igniteCrateAtWorld(b, hitX, hitY);
          igniteCrateAtWorld(b, hitX + (Math.random() - 0.5) * 6, hitY + (Math.random() - 0.5) * 6);
        }
      } else if (b.type === "rock") {
        damageRock(b, 460 + 185 * power, 280 + 95 * power, dirX, dirY, false);
      } else if (b.type === "tnt") {
        detonateTNT(b);
      } else if (b.type === "balloon") {
        popBalloon(b);
      } else if (b.type === "slime") {
        splitSlime(b);
      } else if (b.type === "fan") {
        b.fanTurboTimer = Math.max(b.fanTurboTimer || 0, 4.0);
        Sfx.play("iron", 0.50, 1.72 + Math.random() * 0.2);
      } else if (b.type === "conveyor" || b.type === "spinner") {
        b.turboTimer = Math.max(b.turboTimer || 0, 4.0);
        Sfx.play("iron", 0.50, 1.65 + Math.random() * 0.2);
      } else if (b.type === "cannon") {
        fireCannon(b, null);
      } else if (b.type === "bumper") {
        b.bumperTimer = 0.28;
        Sfx.play("spring", 0.55, 1.45);
      } else if (b.type === "sponge") {
        squeezeSponge(b, 0.72);
      } else if (b.type === "glass") {
        damageGlass(b, 320 + 140 * power, 320, dirX, dirY, false);
      } else if (b.type === "ice") {
        damageIce(b, 360 + 150 * power, 320, dirX, dirY, false);
      } else if (b.type === "magnet") {
        b.magBoostTimer = Math.max(b.magBoostTimer || 0, 3.2);
        Sfx.play("iron", 0.52, 1.68 + Math.random() * 0.20);
      } else if (b.type === "spring") {
        b.springTimer = 0.24;
        Sfx.play("spring", 0.55, 1.25);
      } else if (b.type === "iron") {
        Sfx.play("iron", 0.45, 1.55 + Math.random() * 0.25);
      }
      if (!b.dead && world.megaHooks && world.megaHooks.onZap) {
        world.megaHooks.onZap(b, hitX, hitY, dirX, dirY, power);
      }
    }

    function findBodyAt(x, y) {
      for (let i = world.bodies.length - 1; i >= 0; i--) {
        if (pointInBody(world.bodies[i], x, y)) return world.bodies[i];
      }
      return null;
    }

    world.addBody = addBody;
    world.removeBody = removeBody;
    world.addRope = addRope;
    world.resizeBody = resizeBody;
    world.step = step;
    world.findBodyAt = findBodyAt;
    world.setPinned = setPinned;
    world.applyFireImpulse = applyFireImpulse;
    world.applyWindForce = applyWindForce;
    world.triggerEarthquake = triggerEarthquake;
    world.applyGravityWell = applyGravityWell;
    world.meltIce = meltIce;
    world.igniteTNT = igniteTNT;
    world.detonateTNT = detonateTNT;
    world.popBalloon = popBalloon;
    world.spawnRagdoll = spawnRagdoll;
    world.splitSlime = splitSlime;
    world.extinguishBody = extinguishBody;
    world.freezeBody = freezeBody;
    world.fireCannon = fireCannon;
    world.squeezeSponge = squeezeSponge;
    world.igniteCrateAtWorld = igniteCrateAtWorld;
    world.zapBody = zapBody;
    world.wakeBody = wakeBody;
    world.wakeAll = wakeAll;
    world.wakeNear = wakeNear;
    world.getAwakeCount = () => lastAwakeCount;
    world._internal = {
      damagePot,
      damageCrate,
      damageGlass,
      damageIce,
      damageRock,
      computeBreakMomentum,
      pushShardParticle,
      impactVol,
      detonateTNT,
      igniteTNT,
      popBalloon,
      splitSlime,
      meltIce,
      freezeBody,
      squeezeSponge,
      fireCannon,
      wakeBody,
      wakeAll,
      wakeNear,
      addBody,
      removeBody,
      setPinned,
      igniteCrateAtWorld,
      triggerBallSquash,
      extinguishBody,
    };
    return world;
  }

  return {
    createWorld,
    setPinned,
    getBoxVertices,
  };
})();
