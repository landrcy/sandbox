// All 12 Mega Powers, Chain/Rope Rendering, Orbital Ion Cannon, Roaming Tornadoes,
// Fireworks, Stasis Bubble, Acid/Lava Streams, Dynamic Lighting & Power VFX.

window.MegaPowers = (() => {
  const FIREWORK_PALETTES = [
    ["#ff3868", "#ff96b2", "#fff0f4"],
    ["#2eeeff", "#8cf6ff", "#e8ffff"],
    ["#ffd62e", "#ffec8a", "#fffbe0"],
    ["#52ff72", "#a2ffae", "#e8ffec"],
    ["#cc5eff", "#e6a8ff", "#faf0ff"],
    ["#ff7828", "#ffb878", "#fff0e0"],
  ];

  function createController(env) {
    // Persistent active power entities
    const tornadoes = [];      // { x, y, vx, life, maxLife, phase }
    const shockwaves = [];     // { x, y, r, maxR, life, maxLife, color }
    const ionStrikes = [];     // { x, timer, fired, beamTimer, life }
    const fireworks = [];      // { x, y, vx, vy, targetY, palette, life }
    const arcs = [];           // { x1, y1, x2, y2, life, maxLife, color }
    const nukeFlashes = [];    // { x, y, life, maxLife }
    const resizeRings = [];    // { x, y, r, grow, life, maxLife }

    // Interactive pointer states for Mega Powers
    let meteorDraft = null;    // { sx, sy, x, y }
    let chainDraft = null;     // { bodyA, laX, laY, sx, sy, x, y }
    let shockCharge = null;    // { x, y, t }
    let stasisState = null;    // { x, y, active }
    let streamState = null;    // { tool, x, y, active, accum }
    let antiGravBrush = null;  // { x, y, mode: 1|-1, active }

    function clear() {
      tornadoes.length = 0;
      shockwaves.length = 0;
      ionStrikes.length = 0;
      fireworks.length = 0;
      arcs.length = 0;
      nukeFlashes.length = 0;
      resizeRings.length = 0;
      meteorDraft = null;
      chainDraft = null;
      shockCharge = null;
      stasisState = null;
      streamState = null;
      antiGravBrush = null;
    }

    function addArcVisual(x1, y1, x2, y2, duration, color) {
      arcs.push({
        x1, y1, x2, y2,
        life: duration || 0.22,
        maxLife: duration || 0.22,
        color: color || "#68f2ff",
      });
    }

    function onNukeVisual(x, y) {
      nukeFlashes.push({ x, y, life: 1.05, maxLife: 1.05 });
      shockwaves.push({ x, y, r: 12, maxR: 290, life: 0.55, maxLife: 0.55, color: "#ffe692" });
    }

    function isMegaPower(tool) {
      return !!(window.MegaCatalog && window.MegaCatalog.POWER_SET.has(tool));
    }

    function launchMeteor(targetX, targetY, dragDx, dragDy) {
      const world = env.getWorld();
      const megaPhys = env.getMegaPhysics();
      if (!world || !megaPhys) return null;

      // Spawn high near top edge aiming cleanly through target!
      let vx, vy;
      if (Math.hypot(dragDx || 0, dragDy || 0) > 14) {
        vx = dragDx * 4.2;
        vy = Math.max(120, dragDy * 4.2);
      } else {
        vx = (Math.random() < 0.5 ? 1 : -1) * (135 + Math.random() * 110);
        vy = 390 + Math.random() * 90;
      }
      const spd = Math.hypot(vx, vy) || 400;
      const scale = Math.min(620, Math.max(360, spd)) / spd;
      vx *= scale;
      vy *= scale;
      const startY = 18;
      const dtFlight = Math.max(0.05, (targetY - startY) / Math.max(120, vy));
      const startX = Math.max(24, Math.min(world.width - 24, targetX - vx * dtFlight));

      const m = megaPhys.spawnMegaBody("meteor_rock", startX, startY, { vx, vy });
      window.Sfx.play("fire_whoosh", 0.82, 0.72 + Math.random() * 0.14);
      return m;
    }

    function spawnTornado(x, y) {
      const world = env.getWorld();
      tornadoes.push({
        x,
        y: Math.min((world ? world.floorY : 240) - 2, y),
        vx: (Math.random() < 0.5 ? 1 : -1) * (28 + Math.random() * 24),
        life: 7.5,
        maxLife: 7.5,
        phase: Math.random() * 10,
      });
      window.Sfx.play("fire_whoosh", 0.65, 1.05);
    }

    function spawnFirework(x, y) {
      const world = env.getWorld();
      const floorY = world ? world.floorY : 260;
      const pal = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
      fireworks.push({
        x: x + (Math.random() - 0.5) * 26,
        y: floorY - 6,
        vx: (x - (x + (Math.random() - 0.5) * 26)) * 1.4 + (Math.random() - 0.5) * 32,
        vy: -(330 + Math.random() * 110),
        targetY: Math.max(26, Math.min(floorY - 40, y)),
        palette: pal,
        life: 1.6,
      });
      window.Sfx.play("fire_whoosh", 0.52, 1.55 + Math.random() * 0.25);
    }

    function triggerIonCannon(x) {
      ionStrikes.push({
        x,
        timer: 0.52,
        fired: false,
        beamTimer: 0.68,
        life: 1.25,
      });
      window.Sfx.play("zap", 0.55, 1.75);
    }

    function handlePointerDown(tool, x, y, button) {
      const world = env.getWorld();
      const megaPhys = env.getMegaPhysics();
      if (!world || !megaPhys) return false;

      if (tool === "meteor") {
        if (button === 0) {
          meteorDraft = { sx: x, sy: y, x, y };
          return true;
        }
        return false;
      }

      if (tool === "tornado") {
        if (button === 0) {
          spawnTornado(x, y);
          return true;
        }
        return false;
      }

      if (tool === "acid" || tool === "lava_power") {
        if (button === 0) {
          streamState = { tool, x, y, active: true, accum: 0.08 };
          return true;
        }
        return false;
      }

      if (tool === "shockwave") {
        if (button === 0) {
          shockCharge = { x, y, t: 0 };
          return true;
        }
        return false;
      }

      if (tool === "timewarp") {
        if (button === 0) {
          stasisState = { x, y, active: true };
          window.Sfx.play("clink", 0.42, 0.72);
          return true;
        }
        return false;
      }

      if (tool === "shrink_grow") {
        const b = world.findBodyAt(x, y);
        if (b && !b.dead) {
          const grow = button !== 2;
          if (world.resizeBody(b, grow ? 1.25 : 0.80)) {
            resizeRings.push({ x: b.x, y: b.y, r: 8, grow, life: 0.32, maxLife: 0.32 });
            window.Sfx.play("spring", 0.52, grow ? 0.78 : 1.62);
          }
        }
        return true;
      }

      if (tool === "clone_ray") {
        if (button === 0) {
          const b = world.findBodyAt(x, y);
          if (b && !b.dead) {
            megaPhys.cloneBody(b, env.spawnClassicClone);
          }
          return true;
        }
        return false;
      }

      if (tool === "paint_gun") {
        if (button === 0) {
          spawnFirework(x, y);
          return true;
        }
        return false;
      }

      if (tool === "gravity_flip") {
        const mode = button === 2 ? -1 : 1;
        antiGravBrush = { x, y, mode, active: true };
        applyAntiGravAt(x, y, mode);
        return true;
      }

      if (tool === "chain_link") {
        if (button === 0) {
          const b = world.findBodyAt(x, y);
          let laX = x, laY = y;
          if (b) {
            const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
            const dx = x - b.x, dy = y - b.y;
            laX = dx * c - dy * s;
            laY = dx * s + dy * c;
          }
          chainDraft = { bodyA: b || null, laX, laY, sx: x, sy: y, x, y };
          return true;
        }
        return false;
      }

      if (tool === "nuke_strike") {
        if (button === 0) {
          triggerIonCannon(x);
          return true;
        }
        return false;
      }

      return false;
    }

    function applyAntiGravAt(x, y, mode) {
      const world = env.getWorld();
      if (!world) return;
      for (const b of world.bodies) {
        if (b.dead || b.isStatic || b.pinned || b.isSensor) continue;
        const br = b.shape === "circle" ? b.r : Math.max(b.w, b.h) * 0.55;
        if (Math.hypot(b.x - x, b.y - y) <= 32 + br) {
          const want = mode > 0;
          if (b.gravFlip !== want) {
            b.gravFlip = want;
            world.wakeBody(b);
            if (want) b.vy = Math.min(b.vy, -45);
            window.Sfx.play("clink", 0.34, want ? 1.85 : 0.92);
          }
        }
      }
    }

    function handlePointerMove(x, y) {
      if (meteorDraft) { meteorDraft.x = x; meteorDraft.y = y; }
      if (chainDraft) { chainDraft.x = x; chainDraft.y = y; }
      if (shockCharge) { shockCharge.x = x; shockCharge.y = y; }
      if (stasisState && stasisState.active) { stasisState.x = x; stasisState.y = y; }
      if (streamState && streamState.active) { streamState.x = x; streamState.y = y; }
      if (antiGravBrush && antiGravBrush.active) {
        antiGravBrush.x = x; antiGravBrush.y = y;
        applyAntiGravAt(x, y, antiGravBrush.mode);
      }
    }

    function handlePointerUp(x, y) {
      const world = env.getWorld();
      const megaPhys = env.getMegaPhysics();

      if (meteorDraft) {
        const dx = (x !== undefined ? x : meteorDraft.x) - meteorDraft.sx;
        const dy = (y !== undefined ? y : meteorDraft.y) - meteorDraft.sy;
        launchMeteor(meteorDraft.sx, meteorDraft.sy, dx, dy);
        meteorDraft = null;
      }

      if (chainDraft && world) {
        const ex = x !== undefined ? x : chainDraft.x;
        const ey = y !== undefined ? y : chainDraft.y;
        const bodyB = world.findBodyAt(ex, ey);
        const a = chainDraft.bodyA;
        if (bodyB && bodyB !== a && !bodyB.dead) {
          const c = Math.cos(-bodyB.angle), s = Math.sin(-bodyB.angle);
          const dx = ex - bodyB.x, dy = ey - bodyB.y;
          const lbX = dx * c - dy * s;
          const lbY = dx * s + dy * c;
          const len = Math.max(18, Math.hypot(ex - chainDraft.sx, ey - chainDraft.sy));
          world.addRope(a, bodyB, chainDraft.laX, chainDraft.laY, lbX, lbY, len, false);
          world.wakeBody(bodyB);
          if (a) world.wakeBody(a);
          window.Sfx.play("iron", 0.56, 1.38);
        } else if (a && !a.dead && !bodyB) {
          // Link dynamic body A to fixed anchor at release point (ex, ey)!
          const len = Math.max(18, Math.hypot(ex - chainDraft.sx, ey - chainDraft.sy));
          world.addRope(null, a, ex, ey, chainDraft.laX, chainDraft.laY, len, false);
          world.wakeBody(a);
          window.Sfx.play("iron", 0.56, 1.38);
        }
        chainDraft = null;
      }

      if (shockCharge && megaPhys) {
        const power = Math.min(2.0, 0.85 + shockCharge.t * 1.15);
        const radius = 125 + power * 65;
        megaPhys.triggerSonicShockwave(shockCharge.x, shockCharge.y, radius, power);
        shockwaves.push({
          x: shockCharge.x, y: shockCharge.y, r: 8, maxR: radius,
          life: 0.38, maxLife: 0.38, color: "#98e8ff",
        });
        shockCharge = null;
      }

      stasisState = null;
      streamState = null;
      antiGravBrush = null;
    }

    // ==================== PER-FRAME UPDATE FOR ALL 12 POWERS ====================

    function step(dt) {
      const world = env.getWorld();
      const megaPhys = env.getMegaPhysics();
      if (!world || !megaPhys) return;

      // 1. Acid & Lava continuous pours
      if (streamState && streamState.active) {
        streamState.accum += dt;
        const rate = streamState.tool === "acid" ? 0.055 : 0.068;
        while (streamState.accum >= rate) {
          streamState.accum -= rate;
          const dropType = streamState.tool === "acid" ? "acid_drop" : "lava_drop";
          megaPhys.spawnMegaBody(dropType, streamState.x + (Math.random() - 0.5) * 6, streamState.y + (Math.random() - 0.5) * 4, {
            vx: (Math.random() - 0.5) * 58,
            vy: 40 + Math.random() * 48,
          });
        }
      }

      // 2. Shockwave charge timer
      if (shockCharge) {
        shockCharge.t = Math.min(1.4, shockCharge.t + dt);
      }

      // 3. Stasis Bubble: freeze every body inside dome!
      if (stasisState && stasisState.active) {
        const domeR = 96;
        for (const b of world.bodies) {
          if (b.dead || b.isStatic) continue;
          const d = Math.hypot(b.x - stasisState.x, b.y - stasisState.y);
          if (d <= domeR) {
            b.stasis = 0.24;
          }
        }
      }

      // 4. Roaming Tornadoes!
      for (let i = tornadoes.length - 1; i >= 0; i--) {
        const t = tornadoes[i];
        t.life -= dt;
        t.phase += dt * 11;
        t.x += t.vx * dt;
        if (t.x < 34) { t.x = 34; t.vx = Math.abs(t.vx); }
        if (t.x > world.width - 34) { t.x = world.width - 34; t.vx = -Math.abs(t.vx); }

        // Swirl everything in vertical funnel column!
        for (const b of world.bodies) {
          if (b.dead || b.invMass === 0 || b.pinned || b.isSensor) continue;
          const dx = b.x - t.x;
          const dy = t.y - b.y; // Height above funnel base
          if (dy < -24 || dy > 195) continue;
          const funnelHalfW = 24 + Math.max(0, dy) * 0.24;
          if (Math.abs(dx) > funnelHalfW + 22) continue;
          world.wakeBody(b);
          const pullX = -dx * 9.5 + Math.sin(t.phase + b.id) * 145;
          const liftY = -(world.gravity * 1.38 + 140) * Math.min(1.3, b.invMass * 1.15);
          b.vx += pullX * dt;
          b.vy += liftY * dt;
          b.omega += 9.5 * dt;
          const spd = Math.hypot(b.vx, b.vy);
          if (spd > 680) { b.vx = (b.vx / spd) * 680; b.vy = (b.vy / spd) * 680; }
        }
        // Swirl dust chips into the funnel
        if (Math.random() < dt * 22) {
          const h = Math.random() * 145;
          const w = 12 + h * 0.22;
          world.particles.push({
            kind: "dust_chip",
            x: t.x + (Math.random() - 0.5) * w * 2,
            y: t.y - h,
            vx: (Math.random() - 0.5) * 110,
            vy: -75 - Math.random() * 65,
            life: 0.35 + Math.random() * 0.30,
            maxLife: 0.65,
            size: Math.random() < 0.4 ? 2 : 1,
            tone: Math.floor(Math.random() * 3),
          });
        }
        if (t.life <= 0) tornadoes.splice(i, 1);
      }

      // 5. Fireworks skyrockets -> multi-color pixel star bursts!
      for (let i = fireworks.length - 1; i >= 0; i--) {
        const fw = fireworks[i];
        fw.life -= dt;
        fw.x += fw.vx * dt;
        fw.y += fw.vy * dt;
        fw.vy += 120 * dt;
        if (Math.random() < dt * 42) {
          world.particles.push({
            kind: "mega_spark",
            color: fw.palette[1],
            x: fw.x, y: fw.y + 4,
            vx: (Math.random() - 0.5) * 35,
            vy: 30 + Math.random() * 35,
            life: 0.22, maxLife: 0.22, size: 1,
          });
        }
        if (fw.y <= fw.targetY || fw.vy >= 0 || fw.life <= 0) {
          // Burst into dazzling star rosette!
          for (let k = 0; k < 42; k++) {
            const a = (k / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
            const ring = k % 3 === 0 ? 1.0 : k % 3 === 1 ? 0.65 : 0.38;
            const spd = (95 + Math.random() * 125) * ring;
            world.particles.push({
              kind: "mega_spark",
              color: fw.palette[k % 3],
              x: fw.x, y: fw.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              life: 0.55 + Math.random() * 0.55,
              maxLife: 1.1,
              size: ring > 0.7 ? 2 : 1,
            });
          }
          shockwaves.push({ x: fw.x, y: fw.y, r: 4, maxR: 72, life: 0.26, maxLife: 0.26, color: fw.palette[0] });
          // Gentle joyful radial pop on nearby toys
          for (const b of world.bodies) {
            if (b.dead || b.invMass === 0 || b.pinned) continue;
            const dx = b.x - fw.x, dy = b.y - fw.y;
            const d = Math.hypot(dx, dy);
            if (d > 82 || d < 1) continue;
            world.wakeBody(b);
            const k = (1 - d / 82) * 185 * Math.min(1.2, b.invMass * 1.2);
            b.vx += (dx / d) * k;
            b.vy += (dy / d) * k;
          }
          window.Sfx.play("fire_rumble", 0.62, 1.38 + Math.random() * 0.22);
          window.Sfx.play("clink", 0.45, 2.05);
          fireworks.splice(i, 1);
        }
      }

      // 6. Orbital Ion Cannon strikes!
      for (let i = ionStrikes.length - 1; i >= 0; i--) {
        const ion = ionStrikes[i];
        if (!ion.fired) {
          ion.timer -= dt;
          if (ion.timer <= 0) {
            ion.fired = true;
            world.shakeTimer = Math.max(world.shakeTimer, 0.58);
            world.shakeIntensity = Math.max(world.shakeIntensity, 12.5);
            shockwaves.push({ x: ion.x, y: world.floorY - 6, r: 10, maxR: 210, life: 0.45, maxLife: 0.45, color: "#68f8ff" });
            window.Sfx.play("zap", 1.0, 0.62);
            window.Sfx.play("fire_rumble", 0.96, 0.54);
          }
        } else {
          ion.beamTimer -= dt;
          // Vaporize / blast everything inside the 48px vertical beam column!
          for (const b of world.bodies) {
            if (b.dead) continue;
            const dx = b.x - ion.x;
            if (Math.abs(dx) > 34) continue;
            if (b.type === "obsidian") continue; // Even orbital cannon respects Volcanic Obsidian!
            if (b.invMass > 0 && !b.pinned) {
              world.wakeBody(b);
              const dir = dx >= 0 ? 1 : -1;
              b.vx += dir * 620 * dt;
              b.vy -= 440 * dt;
              b.omega += dir * 18 * dt;
            }
            if (Math.random() < dt * 16) {
              world.zapBody(b, b.x, b.y, dx >= 0 ? 1 : -1, -0.4, 1.25);
            }
            if (b.type === "crate") world.igniteCrateAtWorld(b, b.x, b.y);
            else if (b.type === "ice") world.meltIce(b, 140 * dt);
          }
          if (world.onHeatEmit && Math.random() < dt * 45) {
            world.onHeatEmit(ion.x + (Math.random() - 0.5) * 26, world.floorY - 8, 280, (Math.random() - 0.5) * 160, -110);
          }
          if (Math.random() < dt * 45) {
            world.particles.push({
              kind: "electric_spark",
              x: ion.x + (Math.random() - 0.5) * 28,
              y: world.floorY - 6 - Math.random() * 24,
              vx: (Math.random() - 0.5) * 290,
              vy: -95 - Math.random() * 195,
              life: 0.25 + Math.random() * 0.25,
              maxLife: 0.50,
              size: 2,
            });
          }
          if (ion.beamTimer <= 0) ionStrikes.splice(i, 1);
        }
      }

      // 7. Tick mega_spark particles (colorful firework/potion/geode/acid sparks!)
      const sDrag = Math.pow(0.94, dt * 60);
      for (let i = 0; i < world.particles.length; i++) {
        const p = world.particles[i];
        if (p.kind !== "mega_spark") continue;
        p.vy += world.gravity * 0.36 * dt;
        p.vx *= sDrag;
        p.vy *= sDrag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > world.floorY - 1) { p.y = world.floorY - 1; p.vy = -Math.abs(p.vy) * 0.35; }
      }

      // 8. Decay transient VFX
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const s = shockwaves[i];
        s.life -= dt;
        s.r = s.maxR * (1 - Math.max(0, s.life / s.maxLife));
        if (s.life <= 0) shockwaves.splice(i, 1);
      }
      for (let i = arcs.length - 1; i >= 0; i--) {
        arcs[i].life -= dt;
        if (arcs[i].life <= 0) arcs.splice(i, 1);
      }
      for (let i = nukeFlashes.length - 1; i >= 0; i--) {
        nukeFlashes[i].life -= dt;
        if (nukeFlashes[i].life <= 0) nukeFlashes.splice(i, 1);
      }
      for (let i = resizeRings.length - 1; i >= 0; i--) {
        const rr = resizeRings[i];
        rr.life -= dt;
        rr.r += (rr.grow ? 64 : -32) * dt;
        if (rr.life <= 0) resizeRings.splice(i, 1);
      }
    }

    // ==================== DYNAMIC LIGHTS FOR ALL MEGA ITEMS & POWERS ====================

    function collectLights(lights) {
      const world = env.getWorld();
      if (!world) return;
      for (const b of world.bodies) {
        if (b.dead) continue;
        if (b.type === "lantern") {
          lights.push({ kind: "fire", x: b.x, y: b.y, z: 42, radius: 112, strength: 1.15 });
        } else if (b.type === "magma") {
          lights.push({ kind: "fire", x: b.x, y: b.y, z: 38, radius: 92, strength: 0.96 });
        } else if (b.type === "charcoal" && b.onFire) {
          lights.push({ kind: "fire", x: b.x, y: b.y, z: 36, radius: 88, strength: 0.92 });
        } else if (b.type === "ufo" && !b.ufoCrashed) {
          lights.push({ kind: "electric", x: b.x, y: b.y + 18, z: 38, radius: 84, strength: 0.82 });
        } else if (b.type === "tesla" || b.type === "battery") {
          lights.push({ kind: "electric", x: b.x, y: b.y - 6, z: 36, radius: 72, strength: 0.68 });
        } else if (b.type === "meteor_rock" || (b.type === "rocket" && b.rocketLit)) {
          lights.push({ kind: "fire", x: b.x, y: b.y, z: 40, radius: 105, strength: 1.22 });
        } else if (b.type === "lava_drop") {
          lights.push({ kind: "fire", x: b.x, y: b.y, z: 26, radius: 44, strength: 0.56 });
        } else if (b.type === "blackhole_gen") {
          lights.push({ kind: b.orbRepel ? "fire" : "electric", x: b.x, y: b.y, z: 38, radius: 78, strength: 0.72 });
        } else if (b.type === "flamethrower" && (b.flameJetTimer || 0) > 0) {
          lights.push({ kind: "fire", x: b.x + Math.cos(b.angle) * 26, y: b.y + Math.sin(b.angle) * 26, z: 38, radius: 98, strength: 1.15 });
        }
      }
      for (const nf of nukeFlashes) {
        const k = nf.life / nf.maxLife;
        lights.push({ kind: "fire", x: nf.x, y: nf.y, z: 68, radius: 290 * k + 70, strength: 2.2 * k });
      }
      for (const ion of ionStrikes) {
        if (ion.fired) {
          lights.push({ kind: "electric", x: ion.x, y: world.floorY * 0.5, z: 62, radius: 220, strength: 1.75 });
        }
      }
      for (const fw of fireworks) {
        lights.push({ kind: "fire", x: fw.x, y: fw.y, z: 34, radius: 64, strength: 0.85 });
      }
      if (stasisState && stasisState.active) {
        lights.push({ kind: "fire", x: stasisState.x, y: stasisState.y, z: 48, radius: 118, strength: 0.85 });
      }
    }

    // ==================== RENDER ROPES, CHAINS, HALOS & POWER VFX ====================

    function renderChainsAndHalos(ctx, simTime) {
      const world = env.getWorld();
      if (!world) return;

      // 1. Render all Steel Chains & Pendulum Chains (world.ropes)
      for (let i = 0; i < world.ropes.length; i++) {
        const rp = world.ropes[i];
        if ((rp.a && rp.a.dead) || !rp.b || rp.b.dead) continue;
        let x1 = rp.laX, y1 = rp.laY;
        if (rp.a) {
          const ca = Math.cos(rp.a.angle), sa = Math.sin(rp.a.angle);
          x1 = rp.a.x + (rp.laX * ca - rp.laY * sa);
          y1 = rp.a.y + (rp.laX * sa + rp.laY * ca);
        }
        const cb = Math.cos(rp.b.angle), sb = Math.sin(rp.b.angle);
        const x2 = rp.b.x + (rp.lbX * cb - rp.lbY * sb);
        const y2 = rp.b.y + (rp.lbX * sb + rp.lbY * cb);
        drawPixelChain(ctx, x1, y1, x2, y2, rp.rigid);
      }

      // 2. Render Stasis & Anti-Grav halos around affected bodies
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (b.dead) continue;
        const rad = (b.shape === "circle" ? b.r : Math.max(b.w, b.h) * 0.55) + 3;
        if (b.stasis > 0) {
          ctx.save();
          ctx.strokeStyle = "rgba(255, 224, 96, 0.85)";
          ctx.lineWidth = 1;
          ctx.strokeRect(Math.round(b.x - rad), Math.round(b.y - rad), Math.round(rad * 2), Math.round(rad * 2));
          ctx.restore();
        }
        if (b.gravFlip) {
          const pulse = Math.sin(simTime * 8 + b.id) * 1.5;
          ctx.fillStyle = "rgba(72, 248, 255, 0.65)";
          ctx.fillRect(Math.round(b.x - rad - 1), Math.round(b.y - 2 + pulse), 2, 2);
          ctx.fillRect(Math.round(b.x + rad), Math.round(b.y - 2 - pulse), 2, 2);
        }
      }
    }

    function drawPixelChain(ctx, x1, y1, x2, y2, rigid) {
      const dx = x2 - x1, dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      const links = Math.max(2, Math.floor(dist / 5));
      for (let k = 0; k <= links; k++) {
        const t = k / links;
        const px = Math.round(x1 + dx * t);
        const py = Math.round(y1 + dy * t);
        ctx.fillStyle = "#161a24";
        ctx.fillRect(px - 2, py - 2, 4, 4);
        ctx.fillStyle = (k & 1) ? (rigid ? "#7c8ea4" : "#9aaec4") : (rigid ? "#526072" : "#687a90");
        ctx.fillRect(px - 1, py - 1, 2, 2);
        if ((k & 1) === 0) {
          ctx.fillStyle = "#d2e2f4";
          ctx.fillRect(px - 1, py - 1, 1, 1);
        }
      }
      // Rivet pins at endpoints
      ctx.fillStyle = "#ffe074";
      ctx.fillRect(Math.round(x1) - 1, Math.round(y1) - 1, 2, 2);
      ctx.fillRect(Math.round(x2) - 1, Math.round(y2) - 1, 2, 2);
    }

    function renderVFX(ctx, simTime) {
      const world = env.getWorld();
      if (!world) return;

      // 1. Render mega_spark particles
      for (let i = 0; i < world.particles.length; i++) {
        const p = world.particles[i];
        if (p.kind !== "mega_spark") continue;
        const a = Math.max(0, Math.min(1, p.life / (p.maxLife || 0.6)));
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color || "#ffffff";
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size || 1, p.size || 1);
      }
      ctx.globalAlpha = 1;

      // 2. Render Roaming Tornado Funnels!
      for (const t of tornadoes) {
        const fade = Math.min(1, t.life / 1.2);
        ctx.save();
        ctx.globalAlpha = 0.62 * fade;
        for (let h = 0; h < 150; h += 5) {
          const sway = Math.sin(t.phase + h * 0.08) * (4 + h * 0.05);
          const halfW = 5 + h * 0.22;
          ctx.fillStyle = (h % 10 === 0) ? "#b8c6d8" : "#7e8ea2";
          ctx.fillRect(Math.round(t.x + sway - halfW), Math.round(t.y - h), Math.round(halfW * 2), 3);
        }
        ctx.restore();
      }

      // 3. Render Rising Firework Skyrockets!
      for (const fw of fireworks) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(fw.x) - 1, Math.round(fw.y) - 2, 2, 4);
        ctx.fillStyle = fw.palette[0];
        ctx.fillRect(Math.round(fw.x) - 1, Math.round(fw.y) - 3, 2, 2);
      }

      // 4. Render Electric Arcs (Tesla Coil / Battery / EMP)!
      for (const arc of arcs) {
        const a = Math.max(0, arc.life / arc.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        const segs = 7;
        let px = arc.x1, py = arc.y1;
        ctx.strokeStyle = arc.color || "#68f2ff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        for (let s = 1; s < segs; s++) {
          const u = s / segs;
          const jx = (Math.random() - 0.5) * 14;
          const jy = (Math.random() - 0.5) * 14;
          ctx.lineTo(arc.x1 + (arc.x2 - arc.x1) * u + jx, arc.y1 + (arc.y2 - arc.y1) * u + jy);
        }
        ctx.lineTo(arc.x2, arc.y2);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Render Sonic Shockwave Rings!
      for (const s of shockwaves) {
        const a = Math.max(0, s.life / s.maxLife);
        ctx.save();
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = s.color || "#98e8ff";
        ctx.lineWidth = Math.max(1, 3.5 * a);
        ctx.beginPath();
        ctx.arc(Math.round(s.x), Math.round(s.y), Math.max(2, s.r), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 6. Render Resize Rings!
      for (const rr of resizeRings) {
        const a = Math.max(0, rr.life / rr.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = rr.grow ? "#62ff86" : "#ff6496";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(Math.round(rr.x), Math.round(rr.y), Math.max(4, rr.r), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Render Active Golden Stasis Bubble!
      if (stasisState && stasisState.active) {
        ctx.save();
        const cx = Math.round(stasisState.x), cy = Math.round(stasisState.y);
        ctx.fillStyle = "rgba(255, 224, 96, 0.12)";
        ctx.beginPath();
        ctx.arc(cx, cy, 96, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 234, 130, 0.82)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, 96, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // Rotating clock hand
        const ang = simTime * 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * 14, cy + Math.sin(ang) * 14);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Render Orbital Ion Cannon Lock-on & Space Beam!
      for (const ion of ionStrikes) {
        ctx.save();
        const ix = Math.round(ion.x);
        if (!ion.fired) {
          const pulse = 0.5 + 0.5 * Math.sin(simTime * 40);
          ctx.strokeStyle = `rgba(92, 244, 255, ${0.4 + 0.5 * pulse})`;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(ix, 0);
          ctx.lineTo(ix, world.floorY);
          ctx.stroke();
          ctx.setLineDash([]);
          const rad = 8 + ion.timer * 32;
          ctx.strokeStyle = "#ff4e6a";
          ctx.beginPath();
          ctx.arc(ix, world.floorY - 6, rad, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const k = Math.max(0, ion.beamTimer / 0.68);
          const halfW = 14 + 14 * k;
          ctx.fillStyle = `rgba(48, 220, 255, ${0.42 * k})`;
          ctx.fillRect(Math.round(ix - halfW * 1.5), 0, Math.round(halfW * 3), world.floorY);
          ctx.fillStyle = `rgba(140, 248, 255, ${0.78 * k})`;
          ctx.fillRect(Math.round(ix - halfW), 0, Math.round(halfW * 2), world.floorY);
          ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * k})`;
          ctx.fillRect(Math.round(ix - halfW * 0.45), 0, Math.round(halfW * 0.9), world.floorY);
        }
        ctx.restore();
      }

      // 9. Render Mini Nuke Blinding Flash Dome!
      for (const nf of nukeFlashes) {
        const k = Math.max(0, nf.life / nf.maxLife);
        ctx.save();
        ctx.globalAlpha = Math.min(0.85, k * 0.9);
        ctx.fillStyle = k > 0.72 ? "#ffffff" : k > 0.40 ? "#ffe474" : "#ff6e20";
        ctx.beginPath();
        ctx.arc(Math.round(nf.x), Math.round(nf.y - (1 - k) * 35), 24 + (1 - k) * 140, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 10. Render Aim / Drag Previews (Meteor aim, Chain drag, Shockwave charge)
      if (meteorDraft) {
        ctx.save();
        ctx.strokeStyle = "#ff8428";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(meteorDraft.sx, meteorDraft.sy);
        ctx.lineTo(meteorDraft.x, meteorDraft.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffe064";
        ctx.fillRect(Math.round(meteorDraft.sx) - 2, Math.round(meteorDraft.sy) - 2, 4, 4);
        ctx.restore();
      }

      if (chainDraft) {
        drawPixelChain(ctx, chainDraft.sx, chainDraft.sy, chainDraft.x, chainDraft.y, false);
      }

      if (shockCharge) {
        ctx.save();
        const r = 14 + shockCharge.t * 44;
        ctx.strokeStyle = "rgba(150, 236, 255, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(Math.round(shockCharge.x), Math.round(shockCharge.y), r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    return {
      clear,
      isMegaPower,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      step,
      collectLights,
      renderChainsAndHalos,
      renderVFX,
      addArcVisual,
      onNukeVisual,
      launchMeteor,
      spawnTornado,
      spawnFirework,
      triggerIonCannon,
      getStats: () => ({
        tornadoes: tornadoes.length,
        shockwaves: shockwaves.length,
        ionStrikes: ionStrikes.length,
        fireworks: fireworks.length,
      }),
    };
  }

  return { createController };
})();
