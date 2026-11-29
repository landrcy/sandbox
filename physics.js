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
    const state = new Uint8Array(s * s); // 0=wood, 1=burning, 2=charred grey, 3=crumbled away!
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
        // Organic streaky wood grain + random pockets + tough knot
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
    body.burnCentroidX = 0;
    body.burnCentroidY = 0;
    body.woodTickAccum = 0;
    body.crumbleAccum = 0;
  }

  function createBody(opts) {
    const isStatic = !!opts.isStatic;
    const shape = opts.shape || "box";
    const mass = isStatic ? 0 : (opts.mass || 1);
    const invMass = isStatic ? 0 : 1 / mass;

    let inertia = 0;
    if (!isStatic) {
      if (shape === "circle") {
        const r = opts.r || 12;
        inertia = 0.5 * mass * r * r;
      } else {
        const w = opts.w || 28;
        const h = opts.h || 28;
        inertia = (mass * (w * w + h * h)) / 12;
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
      angle: opts.angle || 0,
      omega: opts.omega || 0,
      r: opts.r || 11,
      w: opts.w || 28,
      h: opts.h || 28,
      mass,
      invMass,
      inertia,
      invInertia: isStatic || opts.lockRotation ? 0 : (inertia > 0 ? 1 / inertia : 0),
      lockRotation: !!opts.lockRotation,
      isStatic,
      pinned: false,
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
    }
  }

  function getBoxVertices(b) {
    const hw = b.w * 0.5;
    const hh = b.h * 0.5;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return [
      { x: b.x + (-hw * c - -hh * s), y: b.y + (-hw * s + -hh * c) },
      { x: b.x + (hw * c - -hh * s),  y: b.y + (hw * s + -hh * c) },
      { x: b.x + (hw * c - hh * s),   y: b.y + (hw * s + hh * c) },
      { x: b.x + (-hw * c - hh * s),  y: b.y + (-hw * s + hh * c) },
    ];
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

    const axes = [
      { x: Math.cos(a.angle), y: Math.sin(a.angle), fromA: true },
      { x: -Math.sin(a.angle), y: Math.cos(a.angle), fromA: true },
      { x: Math.cos(b.angle), y: Math.sin(b.angle), fromA: false },
      { x: -Math.sin(b.angle), y: Math.cos(b.angle), fromA: false },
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
      isWaterAt: null,       // Callback (x, y) -> boolean (water blocks fire!)
      onSteam: null,         // Callback (x, y) -> emit steam puff!
    };

    function addBody(opts) {
      const b = createBody(opts);
      world.bodies.push(b);
      return b;
    }

    function removeBody(b) {
      b.dead = true;
      world.bodies = world.bodies.filter((x) => x !== b && !x.dead);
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

      const pc = Sprites.buildDetachedWoodChunk(picked);
      if (!pc) return false;

      const c = Math.cos(crate.angle);
      const sn = Math.sin(crate.angle);
      const rx = pc.ox * c - pc.oy * sn;
      const ry = pc.ox * sn + pc.oy * c;
      const maxLife = 2.4 + Math.random() * 0.9;

      world.particles.push({
        kind: "shard",
        isWood: true,
        piece: pc,
        onFire: pc.onFire,
        x: crate.x + rx,
        y: crate.y + ry,
        vx: crate.vx * 0.7 + (rx * 1.4) + (Math.random() - 0.5) * 26,
        vy: crate.vy * 0.7 + 12 + (Math.random() - 0.5) * 20,
        angle: crate.angle,
        omega: crate.omega + (Math.random() - 0.5) * 6,
        r: pc.r,
        life: maxLife,
        maxLife,
        bounces: 0,
      });
      return true;
    }

    // Shatter a weakened/burnt wooden crate completely into its real remaining half-burnt chunks!
    function breakBurntCrate(crate, impactSpeed = 120) {
      if (crate.dead) return;
      crate.dead = true;
      const pieces = Sprites.splitLiveCrateIntoChunks(crate);
      const c = Math.cos(crate.angle);
      const sn = Math.sin(crate.angle);

      for (const pc of pieces) {
        const rx = pc.ox * c - pc.oy * sn;
        const ry = pc.ox * sn + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const burst = 35 + Math.random() * 75;
        const maxLife = 2.6 + Math.random() * 1.0;

        world.particles.push({
          kind: "shard",
          isWood: true,
          piece: pc,
          onFire: pc.onFire,
          x: crate.x + rx,
          y: crate.y + ry,
          vx: crate.vx * 0.6 + (rx / dist) * burst + (Math.random() - 0.5) * 30,
          vy: crate.vy * 0.6 + (ry / dist) * burst - 35 - Math.random() * 30,
          angle: crate.angle,
          omega: crate.omega + (Math.random() - 0.5) * 9,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
        });
      }

      const vol = Math.min(0.75, 0.24 + (impactSpeed / 360) * 0.5);
      Sfx.play("wood_break", vol, 0.88 + Math.random() * 0.2);
    }

    // Damage a crate on impact:
    //  - Fresh unburned crates ARE breakable, but WAY stronger than ceramic pots (need heavy slams like iron!)
    //  - Burnt crates become dramatically more fragile and shatter on light taps!
    function damageCrate(crate, impulse, impactSpeed) {
      if (crate.dead || !crate.woodState) return;
      const totalPx = crate.woodSize * crate.woodSize;
      const burntFrac = (crate.charredCount + crate.missingCount + crate.burningCount * 0.5) / totalPx;

      if (burntFrac < 0.08) {
        // Fresh sturdy wood: WAY stronger than pots — only takes damage from massive heavy slams!
        if (impulse < 460) return;
        const dmg = (impulse - 420) * 0.35;
        crate.hp -= dmg;
        if (crate.hp <= 0) {
          breakBurntCrate(crate, impactSpeed);
        } else {
          const vol = impactVol(impactSpeed, 110, 460, 0.72);
          if (vol > 0.03) Sfx.play("wood_break", vol * 0.55, 1.05 + Math.random() * 0.15);
        }
        return;
      }

      // Burnt crate: fragility drops sharply as more of the crate burns!
      const breakThreshold = Math.max(24, 215 - burntFrac * 360);
      if (impulse >= breakThreshold) {
        breakBurntCrate(crate, impactSpeed);
      } else if (impulse >= breakThreshold * 0.45 && crate.charredCount >= 8) {
        const s = crate.woodSize;
        const st = crate.woodState;
        for (let tries = 0; tries < 24; tries++) {
          const rx = Math.floor(Math.random() * s);
          const ry = Math.floor(Math.random() * s);
          if (st[ry * s + rx] === 2) {
            if (detachBurntChunkFromCrate(crate, rx, ry)) break;
          }
        }
      }
    }

    // Strict dt-driven organic random 1-pixel wood fire spread + automatic crumbling burnt chunks!
    function stepWoodFire(dt) {
      const crates = world.bodies.filter((b) => b.type === "crate" && !b.dead && b.woodState);
      const tickStep = 0.08;

      for (const crate of crates) {
        const s = crate.woodSize;
        const totalPx = s * s;

        // 0. Slowly dry wet wood pixels over time when out of water
        if (crate.wetCount > 0 && crate.woodWet) {
          const wet = crate.woodWet;
          let wc = 0;
          for (let i = 0; i < totalPx; i++) {
            if (wet[i] > 0) {
              const nv = wet[i] - dt;
              if (nv > 0) { wet[i] = nv; wc++; }
              else wet[i] = 0;
            }
          }
          crate.wetCount = wc;
        }

        // 1. Automatic crumbling: charred edges break off and fall away on their own!
        if (crate.charredCount >= 10) {
          const burntFrac = (crate.charredCount + crate.missingCount) / totalPx;
          crate.crumbleAccum += dt * (0.45 + burntFrac * 2.2);
          if (crate.crumbleAccum >= 0.72) {
            crate.crumbleAccum = 0;
            const st = crate.woodState;
            // Find exposed charred pixels (touching outer border, missing hole, or bottom!)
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

        crate.woodTickAccum += dt;
        let safety = 0;
        while (crate.woodTickAccum >= tickStep && safety < 3) {
          crate.woodTickAccum -= tickStep;
          safety++;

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
              for (const other of crates) {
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
        }

        if (b.invMass > 0) {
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

    // Split a ceramic pot cleanly into its REAL 7 fractured pieces (ON FIRE if it was a Fire Pot!)
    function splitPotIntoShards(pot) {
      const c = Math.cos(pot.angle);
      const s = Math.sin(pot.angle);
      const pieces = Sprites.potShardPieces;
      const isFiery = pot.type === "firepot" && pot.onFire;

      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const rx = pc.ox * c - pc.oy * s;
        const ry = pc.ox * s + pc.oy * c;
        const dist = Math.hypot(rx, ry) || 1;
        const dirX = rx / dist;
        const dirY = ry / dist;
        // Fire pot shards fly out faster from the explosion!
        const burst = (isFiery ? 115 : 55) + Math.random() * (isFiery ? 125 : 85);
        const maxLife = (isFiery ? 3.2 : 2.6) + Math.random() * 0.9;

        world.particles.push({
          kind: "shard",
          piece: pc,
          onFire: isFiery,
          x: pot.x + rx,
          y: pot.y + ry,
          vx: pot.vx * 0.55 + dirX * burst + (Math.random() - 0.5) * 40,
          vy: pot.vy * 0.55 + dirY * burst - (isFiery ? 85 : 45) - Math.random() * 40,
          angle: pot.angle,
          omega: pot.omega + (Math.random() - 0.5) * 12,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
        });
      }

      if (isFiery) {
        triggerFirePotBlast(pot);
      }
    }

    function damagePot(pot, impulse, impactSpeed) {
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
        splitPotIntoShards(pot);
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

    function triggerBallSquash(ball, nx, ny, impactSpeed) {
      if (ball.type !== "ball") return;
      const strength = Math.min(0.38, impactSpeed / 560);
      if (strength < 0.05) return;
      ball.squashAngle = Math.atan2(ny, nx);
      ball.squashX = Math.max(0.64, 1 - strength);
      ball.squashY = Math.min(1.42, 1 / ball.squashX);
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
        }

        if (b.invMass > 0 && gustSpeed > 25) {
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
            p.vx += pvx * 2.5 * dt;
            p.vy += pvy * 2.5 * dt;
            p.omega += (dx * pvy - dy * pvx) * 0.012 * dt;
          }
        }
      }
    }

    function playPairImpactAudio(a, b, impactSpeed, totalImpulse) {
      if (a.type === "ball" || b.type === "ball") {
        const vol = impactVol(impactSpeed, 55, 440, 0.65);
        if (vol > 0.02) Sfx.play("bounce", vol, 0.90 + Math.random() * 0.20);
      }

      if (a.type === "pot" || a.type === "firepot") damagePot(a, totalImpulse, impactSpeed);
      if (b.type === "pot" || b.type === "firepot") damagePot(b, totalImpulse, impactSpeed);
      if (a.type === "crate") damageCrate(a, totalImpulse, impactSpeed);
      if (b.type === "crate") damageCrate(b, totalImpulse, impactSpeed);

      const hasIron = a.type === "iron" || b.type === "iron";
      const hasWood = a.type === "crate" || b.type === "crate" || a.type === "ramp" || b.type === "ramp";
      const onlyBallOrPot =
        (a.type === "ball" || a.type === "pot" || a.type === "firepot") &&
        (b.type === "ball" || b.type === "pot" || b.type === "firepot");

      if (!onlyBallOrPot) {
        if (hasIron) {
          const vol = impactVol(impactSpeed, 45, 320, 0.90);
          if (vol > 0.02) Sfx.play("iron", vol, 0.85 + Math.random() * 0.14);
        } else if (hasWood && a.type !== "ball" && b.type !== "ball" && a.type !== "pot" && b.type !== "pot" && a.type !== "firepot" && b.type !== "firepot") {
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
          const launchSpeed = other.type === "ball" ? 450 : 340;
          other.vx += upX * launchSpeed;
          other.vy = Math.min(other.vy, 0) + upY * launchSpeed;
          spring.springTimer = 0.22;
          triggerBallSquash(other, upX, upY, 380);
          Sfx.play("spring", Math.min(0.75, 0.35 + impactSpeed / 400), 0.94 + Math.random() * 0.14);
        }
      }

      if (a.type === "firepot" && a.onFire && b.type === "crate" && contacts.length > 0) {
        igniteCrateAtWorld(b, contacts[0].x, contacts[0].y);
      } else if (b.type === "firepot" && b.onFire && a.type === "crate" && contacts.length > 0) {
        igniteCrateAtWorld(a, contacts[0].x, contacts[0].y);
      }

      if (a.type === "ball") triggerBallSquash(a, nx, ny, impactSpeed);
      if (b.type === "ball") triggerBallSquash(b, -nx, -ny, impactSpeed);

      playPairImpactAudio(a, b, impactSpeed, totalImpulse);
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
              Sfx.play(p.isWood ? "wood" : "shard", vol, p.isWood ? (1.2 + Math.random() * 0.25) : (1.55 + Math.random() * 0.28));
            }
          }
        }
      }
      if (p.y < top) { p.y = top; if (p.vy < 0) p.vy = -p.vy * 0.35; }
      if (p.x < left) { p.x = left; if (p.vx < 0) { p.vx = -p.vx * 0.42; p.omega = -p.omega * 0.6; } }
      if (p.x > right) { p.x = right; if (p.vx > 0) { p.vx = -p.vx * 0.42; p.omega = -p.omega * 0.6; } }

      for (const b of world.bodies) {
        if (b.type !== "ramp") continue;
        const m = collideCircleBox(p, b);
        if (!m) continue;
        const pen = m.contacts[0].pen;
        p.x -= m.nx * pen;
        p.y -= m.ny * pen;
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

    function step(dt, dragState) {
      if (dt <= 0) return;
      world.simTime += dt;

      const substeps = 4;
      const solverIters = 6;
      const sdt = dt / substeps;
      const linDrag = Math.pow(0.996, sdt * 60);
      const angDrag = Math.pow(0.972, sdt * 60);
      const restLinDamp = Math.pow(0.82, sdt * 240);
      const restAngDamp = Math.pow(0.75, sdt * 240);

      if (world.shakeTimer > 0) {
        world.shakeTimer = Math.max(0, world.shakeTimer - dt);
      }

      for (let s = 0; s < substeps; s++) {
        if (dragState && dragState.body && !dragState.body.dead && !dragState.body.isStatic) {
          const b = dragState.body;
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

        for (const b of world.bodies) {
          if (b.invMass === 0 || b.dead) continue;
          b.vy += world.gravity * sdt;
          b.vx *= linDrag;
          b.vy *= linDrag;
          b.omega *= angDrag;
        }

        const pairManifolds = [];
        const n = world.bodies.length;
        for (let i = 0; i < n; i++) {
          const a = world.bodies[i];
          if (a.dead) continue;
          for (let j = i + 1; j < n; j++) {
            const b = world.bodies[j];
            if (b.dead || (a.invMass === 0 && b.invMass === 0)) continue;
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
              pairManifolds.push({
                a: bodyA, b: bodyB, nx: m.nx, ny: m.ny, contacts: m.contacts,
                e: maxImpact < 46 ? 0 : Math.max(bodyA.restitution, bodyB.restitution),
                mu: Math.sqrt(bodyA.friction * bodyB.friction),
                preImpact: maxImpact,
              });
            }
          }
        }

        const wallManifolds = [];
        for (const b of world.bodies) collectBoundaryManifolds(b, wallManifolds);
        for (const wm of wallManifolds) {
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
            const invMassSum = a.invMass + b.invMass;
            if (invMassSum === 0) continue;

            for (const cp of contacts) {
              const rAx = cp.x - a.x, rAy = cp.y - a.y;
              const rBx = cp.x - b.x, rBy = cp.y - b.y;
              const rvx = (b.vx - b.omega * rBy) - (a.vx - a.omega * rAy);
              const rvy = (b.vy + b.omega * rBx) - (a.vy + a.omega * rAx);
              const vn = rvx * nx + rvy * ny;

              const rACrossN = rAx * ny - rAy * nx;
              const rBCrossN = rBx * ny - rBy * nx;
              const kN = invMassSum + rACrossN * rACrossN * a.invInertia + rBCrossN * rBCrossN * b.invInertia;
              const bias = (baumgarte / sdt) * Math.max(0, cp.pen - slop);

              let dJ = (-(1 + e) * vn + bias) / kN;
              const oldJ = cp.jN;
              cp.jN = Math.max(0, oldJ + dJ);
              dJ = cp.jN - oldJ;

              const px = dJ * nx, py = dJ * ny;
              a.vx -= px * a.invMass; a.vy -= py * a.invMass;
              a.omega -= (rAx * py - rAy * px) * a.invInertia;
              b.vx += px * b.invMass; b.vy += py * b.invMass;
              b.omega += (rBx * py - rBy * px) * b.invInertia;

              const tx = -ny, ty = nx;
              const rvx2 = (b.vx - b.omega * rBy) - (a.vx - a.omega * rAy);
              const rvy2 = (b.vy + b.omega * rBx) - (a.vy + a.omega * rAx);
              const vt = rvx2 * tx + rvy2 * ty;
              const rACrossT = rAx * ty - rAy * tx;
              const rBCrossT = rBx * ty - rBy * tx;
              const kT = invMassSum + rACrossT * rACrossT * a.invInertia + rBCrossT * rBCrossT * b.invInertia;

              let dJt = -vt / kT;
              const maxT = mu * cp.jN;
              const oldJt = cp.jT;
              cp.jT = Math.max(-maxT, Math.min(maxT, oldJt + dJt));
              dJt = cp.jT - oldJt;

              const fx = dJt * tx, fy = dJt * ty;
              a.vx -= fx * a.invMass; a.vy -= fy * a.invMass;
              a.omega -= (rAx * fy - rAy * fx) * a.invInertia;
              b.vx += fx * b.invMass; b.vy += fy * b.invMass;
              b.omega += (rBx * fy - rBy * fx) * b.invInertia;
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
              const maxT = b.friction * cp.jN;
              const oldJt = cp.jT;
              cp.jT = Math.max(-maxT, Math.min(maxT, oldJt + dJt));
              dJt = cp.jT - oldJt;

              b.vx += dJt * tx * b.invMass;
              b.vy += dJt * ty * b.invMass;
              b.omega += (rx * (dJt * ty) - ry * (dJt * tx)) * b.invInertia;
            }
          }
        }

        for (const b of world.bodies) {
          if (b.invMass === 0 || b.dead) continue;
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

          if (b.type === "ball") {
            triggerBallSquash(b, -wm.nx, -wm.ny, wm.preImpact);
            const vol = impactVol(wm.preImpact, 55, 440, 0.65);
            if (vol > 0.02) Sfx.play("bounce", vol, 0.90 + Math.random() * 0.18);
          } else if (b.type === "pot" || b.type === "firepot") {
            damagePot(b, totalJ, wm.preImpact);
          } else if (b.type === "iron") {
            const vol = impactVol(wm.preImpact, 45, 320, 0.90);
            if (vol > 0.02) Sfx.play("iron", vol, 0.86 + Math.random() * 0.14);
          } else if (b.type === "crate" || b.type === "spring") {
            if (b.type === "crate") damageCrate(b, totalJ, wm.preImpact);
            if (!b.dead) {
              const vol = impactVol(wm.preImpact, 55, 350, 0.62);
              if (vol > 0.02) Sfx.play("wood", vol, 0.92 + Math.random() * 0.16);
            }
          }
        }
      }

      // Per-frame dt updates (squash relax, fire pot mouth flames, 1px wood fire)
      for (const b of world.bodies) {
        if (b.dead) continue;
        if (b.type === "ball") {
          const spd = Math.hypot(b.vx, b.vy);
          const airStretch = Math.min(0.18, Math.max(0, (spd - 140) / 1400));
          const targetSX = 1 + airStretch;
          const targetSY = 1 / targetSX;
          const relax = 1 - Math.exp(-16 * dt);
          b.squashX += (targetSX - b.squashX) * relax;
          b.squashY += (targetSY - b.squashY) * relax;
          if (airStretch > 0.04 && Math.abs(b.squashX - 1) < 0.22) {
            b.squashAngle = Math.atan2(b.vy, b.vx);
          }
        }

        if (b.springTimer > 0) {
          b.springTimer = Math.max(0, b.springTimer - dt);
        }
        if (b.shockTimer > 0) {
          b.shockTimer = Math.max(0, b.shockTimer - dt);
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

      if (world.bodies.some((b) => b.dead)) {
        world.bodies = world.bodies.filter((b) => !b.dead);
      }

      // Step split pot shards (including FLAMING shards from broken Fire Pots!) & fire sparks
      const sparkDrag = Math.pow(0.95, dt * 60);
      for (const p of world.particles) {
        p.life -= dt;
        if (p.kind === "shard") {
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
              // Flaming shard landing on a wooden crate ignites 1 pixel (unless wet!)
              for (const b of world.bodies) {
                if (b.type === "crate" && !b.dead) {
                  const dx = p.x - b.x;
                  const dy = p.y - b.y;
                  if (dx * dx + dy * dy < 16 * 16) {
                    igniteCrateAtWorld(b, p.x, p.y);
                  }
                }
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
            if (b.type === "crate" && !b.dead) {
              const dx = p.x - b.x;
              const dy = p.y - b.y;
              if (dx * dx + dy * dy < 15 * 15) {
                igniteCrateAtWorld(b, p.x, p.y);
              }
            }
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
        }
      }
      world.particles = world.particles.filter((p) => p.life > 0);
    }

    function zapBody(b, hitX, hitY, dirX, dirY, power = 1.0) {
      if (!b || b.dead) return;
      b.shockTimer = Math.max(b.shockTimer || 0, 0.28 + 0.16 * power);

      if (b.invMass > 0 && !b.pinned) {
        const kick = (195 + 115 * power) * Math.min(1.25, b.invMass * 1.45);
        b.vx += dirX * kick;
        b.vy += dirY * kick - (52 + 28 * power) * Math.min(1.2, b.invMass * 1.4);
        b.omega += ((hitX - b.x) * dirY - (hitY - b.y) * dirX) * 0.08 * power + (Math.random() - 0.5) * 4.5;
        if (b.type === "ball") {
          b.squashX = 1.28;
          b.squashY = 0.76;
          b.squashAngle = Math.atan2(dirY, dirX);
        }
      }

      if (b.type === "pot" || b.type === "firepot") {
        damagePot(b, 225 + 135 * power, 280 + 110 * power);
      } else if (b.type === "crate") {
        damageCrate(b, 210 + 150 * power, 250 + 90 * power);
        if (!b.dead) {
          // Lightning strikes ignite dry wood at the strike point (wet wood resists & puffs steam!)
          igniteCrateAtWorld(b, hitX, hitY);
          igniteCrateAtWorld(b, hitX + (Math.random() - 0.5) * 6, hitY + (Math.random() - 0.5) * 6);
        }
      } else if (b.type === "spring") {
        b.springTimer = 0.24;
        Sfx.play("spring", 0.55, 1.25);
      } else if (b.type === "iron") {
        Sfx.play("iron", 0.45, 1.55 + Math.random() * 0.25);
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
    world.step = step;
    world.findBodyAt = findBodyAt;
    world.setPinned = setPinned;
    world.applyFireImpulse = applyFireImpulse;
    world.igniteCrateAtWorld = igniteCrateAtWorld;
    world.zapBody = zapBody;
    return world;
  }

  return {
    createWorld,
    setPinned,
    getBoxVertices,
  };
})();
