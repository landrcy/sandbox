// Individual Physics, Destruction, Synergy & Machine Mechanics for all 38 Physical Mega Expansion Entities
// Every single entity has unique, hand-crafted physical behavior — zero reskins or shortcuts.

window.MegaPhysics = (() => {
  const PENTATONIC_PITCHES = [0.75, 0.84, 0.94, 1.12, 1.26, 1.50, 1.68, 1.88, 2.05];
  const FIREWORK_COLORS = ["#ff4466", "#38e8ff", "#ffdf38", "#62ff78", "#d466ff", "#ff8428"];

  function install(world, env) {
    const I = world._internal;
    const Sfx = window.Sfx;
    const MegaSprites = window.MegaSprites;
    const Sprites = window.Sprites;

    function spawnShards(body, shardName, countScale, burstMin, burstMax, hitNx, hitNy, isWallHit, extraProps) {
      const pieces = MegaSprites && MegaSprites.getShards(shardName);
      if (!pieces || pieces.length === 0) return;
      const c = Math.cos(body.angle || 0);
      const s = Math.sin(body.angle || 0);
      const scale = body.sizeScale || 1;
      I.wakeNear(body.x, body.y, 68 * scale);

      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const rx = (pc.ox * c - pc.oy * s) * scale;
        const ry = (pc.ox * s + pc.oy * c) * scale;
        const dist = Math.hypot(rx, ry) || 1;
        const mom = I.computeBreakMomentum(body, rx, ry, hitNx || 0, hitNy || 0, !!isWallHit);
        const burst = burstMin + Math.random() * (burstMax - burstMin);
        const maxLife = 4.4 + Math.random() * 1.5;
        I.pushShardParticle(Object.assign({
          kind: "shard",
          piece: pc,
          onFire: false,
          x: body.x + rx,
          y: body.y + ry,
          vx: mom.vx + (rx / dist) * burst + (Math.random() - 0.5) * 32,
          vy: mom.vy + (ry / dist) * burst - 26 - Math.random() * 32,
          angle: body.angle || 0,
          omega: mom.omega + (Math.random() - 0.5) * 11,
          r: pc.r,
          life: maxLife,
          maxLife,
          bounces: 0,
          settled: false,
        }, extraProps || {}));
      }
    }

    function emitDustBurst(x, y, count, speedMin, speedMax, upward) {
      for (let k = 0; k < count; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        world.particles.push({
          kind: "dust_chip",
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 8,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - (upward || 30),
          life: 0.36 + Math.random() * 0.42,
          maxLife: 0.78,
          size: Math.random() < 0.38 ? 2 : 1,
          tone: Math.floor(Math.random() * 3),
        });
      }
    }

    function emitSparkBurst(x, y, count, kind, speedMin, speedMax, extra) {
      for (let k = 0; k < count; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        world.particles.push(Object.assign({
          kind: kind || "fire_spark",
          x: x + (Math.random() - 0.5) * 8,
          y: y + (Math.random() - 0.5) * 8,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 24,
          life: 0.24 + Math.random() * 0.34,
          maxLife: 0.58,
          size: Math.random() < 0.4 ? 2 : 1,
        }, extra || {}));
      }
    }

    // ==================== CUSTOM DESTRUCTION & DETONATION HANDLERS ====================

    function shatterPotion(b, hitNx, hitNy, isWallHit) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      spawnShards(b, "potion", 1, 52, 95, hitNx, hitNy, isWallHit, { isGlass: true });
      for (let k = 0; k < 22; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 145;
        world.particles.push({
          kind: "mega_spark",
          color: k % 3 === 0 ? "#ffb4f2" : "#e848d6",
          x: b.x + (Math.random() - 0.5) * 8,
          y: b.y + (Math.random() - 0.5) * 8,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 35,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.90,
          size: Math.random() < 0.5 ? 2 : 1,
        });
      }
      // Alchemical Elixir Splash: enlarges & super-bounces nearby toys!
      const splashR = 82 * (b.sizeScale || 1);
      for (const other of world.bodies) {
        if (other === b || other.dead || other.isStatic) continue;
        const dx = other.x - b.x;
        const dy = other.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist > splashR) continue;
        world.resizeBody(other, 1.24);
        if (other.invMass > 0 && !other.pinned) {
          I.wakeBody(other);
          const nx = dist > 1 ? dx / dist : 0;
          const ny = dist > 1 ? dy / dist : -1;
          other.vx += nx * 135;
          other.vy -= 195 + Math.random() * 75;
          other.restitution = Math.min(0.95, Math.max(other.restitution, 0.82));
        }
      }
      Sfx.play("shatter", 0.72, 1.98 + Math.random() * 0.22);
      Sfx.play("spring", 0.55, 1.55);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function hatchEgg(b, hitNx, hitNy, isWallHit) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      spawnShards(b, "egg", 1, 44, 88, hitNx, hitNy, isWallHit);
      const roll = Math.random();
      let spawned = null;
      if (roll < 0.26) {
        spawned = spawnMegaBody("duck", b.x, b.y - 3);
      } else if (roll < 0.48) {
        spawned = I.addBody({ type: "slime", shape: "box", x: b.x, y: b.y - 2, w: 16, h: 16, mass: 0.72, restitution: 0.95, friction: 0.42, isMini: true });
      } else if (roll < 0.68) {
        const cols = ["red", "blue", "yellow", "green"];
        spawned = I.addBody({ type: "balloon", shape: "circle", x: b.x, y: b.y - 4, r: 10.5, mass: 0.24, restitution: 0.76, friction: 0.35, color: cols[Math.floor(Math.random() * cols.length)] });
      } else if (roll < 0.86) {
        spawned = I.addBody({ type: "ball", shape: "circle", x: b.x, y: b.y - 2, r: 9.5, mass: 0.85, restitution: 0.88, friction: 0.42, color: Math.random() < 0.5 ? "red" : "blue" });
      } else {
        spawned = I.addBody({ type: "mini_bomb", shape: "circle", x: b.x, y: b.y - 3, r: 6.5, mass: 0.75, restitution: 0.60, friction: 0.45, fuseTimer: 0.72 });
      }
      if (spawned) {
        spawned.vx = (b.preVx || b.vx || 0) * 0.45 + (Math.random() - 0.5) * 60;
        spawned.vy = Math.min(-115, (b.preVy || b.vy || 0) * 0.3 - 125);
        spawned.preVx = spawned.vx;
        spawned.preVy = spawned.vy;
      }
      Sfx.play("shatter", 0.52, 2.05 + Math.random() * 0.20);
      Sfx.play("bounce", 0.46, 1.75);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function shatterLantern(b, hitNx, hitNy, isWallHit) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      spawnShards(b, "lantern", 1, 56, 108, hitNx, hitNy, isWallHit, { isGlass: true, onFire: true });
      emitSparkBurst(b.x, b.y, 16, "fire_spark", 40, 140);
      if (world.onHeatEmit) world.onHeatEmit(b.x, b.y, 260, 0, -40);
      for (const other of world.bodies) {
        if (other === b || other.dead) continue;
        const d = Math.hypot(other.x - b.x, other.y - b.y);
        if (d > 58) continue;
        if (other.type === "crate") I.igniteCrateAtWorld(other, b.x, b.y);
        else if (other.type === "tnt") I.igniteTNT(other, 0.6);
        else if (other.type === "charcoal") igniteCharcoal(other);
        else if (other.type === "oilbarrel") detonateOilBarrel(other);
        else if (other.type === "rocket") launchRocket(other);
      }
      Sfx.play("shatter", 0.68, 1.78 + Math.random() * 0.22);
      Sfx.play("fire_ignite", 0.42, 1.05);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function damageGeode(b, impulse, impactSpeed, hitNx, hitNy, isWallHit) {
      if (!b || b.dead) return;
      if (impulse < 210) {
        const vol = I.impactVol(impactSpeed, 48, 330, 0.56);
        if (vol > 0.02) Sfx.play("clink", vol, 1.15 + Math.random() * 0.18);
        return;
      }
      b.hp -= (impulse - 170) * 0.64;
      if (b.hp <= 0) {
        b.dead = true;
        world.smashedCount += 1;
        world.shakeTimer = Math.max(world.shakeTimer, 0.16);
        world.shakeIntensity = Math.max(world.shakeIntensity, 3.8);
        spawnShards(b, "geode", 1, 64, 128, hitNx, hitNy, isWallHit, { isGlass: true });
        for (let k = 0; k < 16; k++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 45 + Math.random() * 130;
          world.particles.push({
            kind: "mega_spark",
            color: k % 2 === 0 ? "#e2a2ff" : "#9c48e8",
            x: b.x + (Math.random() - 0.5) * 10,
            y: b.y + (Math.random() - 0.5) * 10,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd - 35,
            life: 0.42 + Math.random() * 0.4,
            maxLife: 0.82,
            size: Math.random() < 0.45 ? 2 : 1,
          });
        }
        Sfx.play("shatter", 0.74, 1.52 + Math.random() * 0.18);
        Sfx.play("clink", 0.68, 2.08 + Math.random() * 0.18);
        if (world.onSmash) world.onSmash(world.smashedCount);
      } else {
        const frac = b.hp / b.maxHp;
        const nextStage = frac < 0.45 ? 2 : 1;
        if (nextStage > b.damageStage) {
          b.damageStage = nextStage;
          Sfx.play("clink", 0.56, 1.78 + nextStage * 0.16);
        }
      }
    }

    function crumbleSandblock(b, hitNx, hitNy) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      I.wakeNear(b.x, b.y, 56);
      const baseVx = b.preVx || b.vx || 0;
      const baseVy = b.preVy || b.vy || 0;
      for (let k = 0; k < 14; k++) {
        const ox = ((k % 4) - 1.5) * 5.8 + (Math.random() - 0.5) * 2;
        const oy = (Math.floor(k / 4) - 1.3) * 5.8 + (Math.random() - 0.5) * 2;
        const grain = I.addBody({
          type: "sand_grain",
          shape: "circle",
          x: b.x + ox,
          y: b.y + oy,
          r: 2.8,
          mass: 0.14,
          restitution: 0.18,
          friction: 0.86,
          vx: baseVx * 0.65 + ox * 5 + (hitNx || 0) * 35 + (Math.random() - 0.5) * 52,
          vy: baseVy * 0.65 + oy * 4 + (hitNy || 0) * 35 - 24 - Math.random() * 44,
        });
        grain.preVx = grain.vx;
        grain.preVy = grain.vy;
      }
      emitDustBurst(b.x, b.y, 12, 35, 95, 25);
      Sfx.play("wood_break", 0.42, 1.38 + Math.random() * 0.18);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function igniteCharcoal(b) {
      if (!b || b.dead || b.type !== "charcoal") return;
      if (world.isWaterAt && world.isWaterAt(b.x, b.y)) return;
      const wasLit = b.onFire && b.burnFuel > 0;
      b.onFire = true;
      b.burnFuel = Math.max(b.burnFuel || 0, 45);
      I.wakeBody(b);
      if (!wasLit) Sfx.play("fire_ignite", 0.36, 0.86 + Math.random() * 0.14);
    }

    function launchRocket(b) {
      if (!b || b.dead || b.type !== "rocket" || b.rocketLit) return;
      if (world.isWaterAt && world.isWaterAt(b.x, b.y)) return;
      b.rocketLit = true;
      b.burnFuel = 1.65;
      if (b.pinned) I.setPinned(b, false);
      I.wakeBody(b);
      Sfx.play("fire_whoosh", 0.68, 1.35 + Math.random() * 0.18);
      Sfx.play("fire_ignite", 0.42, 1.25);
    }

    function explodeRocket(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.22);
      world.shakeIntensity = Math.max(world.shakeIntensity, 5.2);
      const colA = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      const colB = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      for (let k = 0; k < 34; k++) {
        const a = (k / 34) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
        const spd = 75 + Math.random() * 195;
        world.particles.push({
          kind: "mega_spark",
          color: k % 2 === 0 ? colA : colB,
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 20,
          life: 0.48 + Math.random() * 0.52,
          maxLife: 1.0,
          size: Math.random() < 0.48 ? 2 : 1,
        });
      }
      applyRadialExplosion(b.x, b.y, 118, 340, true, 0.72);
      if (world.onFireExplosion) world.onFireExplosion(b.x, b.y);
      Sfx.play("fire_rumble", 0.78, 1.08 + Math.random() * 0.16);
      Sfx.play("shatter", 0.52, 1.45 + Math.random() * 0.18);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function detonateOilBarrel(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.30);
      world.shakeIntensity = Math.max(world.shakeIntensity, 8.2);
      emitSparkBurst(b.x, b.y, 32, "fire_spark", 70, 260);
      emitDustBurst(b.x, b.y, 14, 60, 150, 45);
      // Launch 14 blazing oil firebolts!
      if (env && env.spawnFirebolt) {
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
          const spd = 115 + Math.random() * 185;
          env.spawnFirebolt(b.x, b.y, Math.cos(a) * spd, Math.sin(a) * spd - 65, 1.05);
        }
      }
      applyRadialExplosion(b.x, b.y, 148, 410, true, 0.9);
      if (world.onTNTExplosion) world.onTNTExplosion(b.x, b.y);
      Sfx.play("fire_rumble", 0.88, 0.72 + Math.random() * 0.10);
      Sfx.play("fire_whoosh", 0.84, 0.82 + Math.random() * 0.10);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function detonateCluster(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.22);
      world.shakeIntensity = Math.max(world.shakeIntensity, 5.5);
      emitSparkBurst(b.x, b.y, 18, "fire_spark", 55, 185);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 - Math.PI * 0.5 + (Math.random() - 0.5) * 0.25;
        const spd = 150 + Math.random() * 115;
        const mini = I.addBody({
          type: "mini_bomb",
          shape: "circle",
          x: b.x + Math.cos(a) * 8,
          y: b.y + Math.sin(a) * 8,
          r: 6.5,
          mass: 0.75,
          restitution: 0.62,
          friction: 0.45,
          fuseTimer: 0.42 + k * 0.075 + Math.random() * 0.08,
          vx: (b.preVx || b.vx || 0) * 0.35 + Math.cos(a) * spd,
          vy: (b.preVy || b.vy || 0) * 0.35 + Math.sin(a) * spd - 95,
          omega: (Math.random() - 0.5) * 14,
        });
        mini.preVx = mini.vx;
        mini.preVy = mini.vy;
      }
      if (world.onFireExplosion) world.onFireExplosion(b.x, b.y);
      Sfx.play("fire_rumble", 0.72, 1.15);
      Sfx.play("iron", 0.58, 1.25);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function detonateMiniBomb(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.16);
      world.shakeIntensity = Math.max(world.shakeIntensity, 4.4);
      emitSparkBurst(b.x, b.y, 16, "fire_spark", 55, 190);
      applyRadialExplosion(b.x, b.y, 102, 310, true, 0.65);
      if (world.onFireExplosion) world.onFireExplosion(b.x, b.y);
      Sfx.play("fire_rumble", 0.64, 1.28 + Math.random() * 0.16);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function triggerNukeBlast(x, y) {
      world.shakeTimer = Math.max(world.shakeTimer, 0.68);
      world.shakeIntensity = Math.max(world.shakeIntensity, 15.5);
      I.wakeAll();
      if (env && env.onNukeVisual) env.onNukeVisual(x, y);
      if (world.onTNTExplosion) world.onTNTExplosion(x, y);
      // Giant mushroom plume heat + firebolts!
      if (world.onHeatEmit) {
        for (let h = 0; h < 22; h++) {
          const rx = (Math.random() - 0.5) * 68;
          const ry = -Math.random() * 95;
          world.onHeatEmit(x + rx, y + ry, 280, rx * 0.9, -85 - Math.random() * 75);
        }
      }
      if (env && env.spawnFirebolt) {
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2;
          const spd = 140 + Math.random() * 240;
          env.spawnFirebolt(x, y, Math.cos(a) * spd, Math.sin(a) * spd - 90, 1.25);
        }
      }
      emitSparkBurst(x, y, 48, "fire_spark", 95, 360);
      emitDustBurst(x, y, 28, 85, 250, 75);
      applyRadialExplosion(x, y, 275, 760, true, 1.85);
      Sfx.play("fire_rumble", 1.0, 0.44);
      Sfx.play("shatter", 0.85, 0.55);
      Sfx.play("fire_whoosh", 0.95, 0.58);
    }

    function detonateNuke(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      triggerNukeBlast(b.x, b.y);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function detonateC4(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.30);
      world.shakeIntensity = Math.max(world.shakeIntensity, 8.8);
      emitSparkBurst(b.x, b.y, 26, "fire_spark", 70, 240);
      emitDustBurst(b.x, b.y, 12, 65, 175, 45);
      applyRadialExplosion(b.x, b.y, 165, 520, true, 1.15);
      if (world.onTNTExplosion) world.onTNTExplosion(b.x, b.y);
      Sfx.play("fire_rumble", 0.90, 0.78 + Math.random() * 0.10);
      Sfx.play("shatter", 0.65, 0.84);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function detonateAllC4() {
      const list = world.bodies.filter((b) => !b.dead && b.type === "c4");
      if (list.length === 0) return 0;
      for (const b of list) detonateC4(b);
      return list.length;
    }

    function smashBattery(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      world.shakeTimer = Math.max(world.shakeTimer, 0.24);
      world.shakeIntensity = Math.max(world.shakeIntensity, 6.2);
      emitSparkBurst(b.x, b.y, 32, "electric_spark", 80, 260);
      const empR = 155;
      for (const other of world.bodies) {
        if (other === b || other.dead) continue;
        const dx = other.x - b.x;
        const dy = other.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist > empR) continue;
        const nx = dist > 1 ? dx / dist : 0;
        const ny = dist > 1 ? dy / dist : -1;
        world.zapBody(other, other.x, other.y, nx, ny, 1.15 * (1 - dist / empR) + 0.35);
        if (env && env.addArcVisual) env.addArcVisual(b.x, b.y, other.x, other.y, 0.28);
      }
      Sfx.play("zap", 0.88, 0.92);
      Sfx.play("shatter", 0.65, 1.18);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function crashExplodeUFO(b) {
      if (!b || b.dead) return;
      b.dead = true;
      world.smashedCount += 1;
      emitSparkBurst(b.x, b.y, 24, "electric_spark", 65, 220);
      emitSparkBurst(b.x, b.y, 18, "fire_spark", 55, 180);
      applyRadialExplosion(b.x, b.y, 128, 340, true, 0.8);
      if (world.onFireExplosion) world.onFireExplosion(b.x, b.y);
      Sfx.play("fire_rumble", 0.78, 0.95);
      Sfx.play("zap", 0.75, 1.2);
      if (world.onSmash) world.onSmash(world.smashedCount);
    }

    function applyRadialExplosion(cx, cy, blastR, baseImpulse, fiery, dmgScale) {
      for (const b of world.bodies) {
        if (b.dead) continue;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > blastR) continue;
        const falloff = 1 - dist / blastR;
        const nx = dist > 1 ? dx / dist : (Math.random() - 0.5);
        const ny = dist > 1 ? dy / dist : -1;

        if (b.invMass > 0 && !b.pinned) {
          I.wakeBody(b);
          const imp = (baseImpulse * falloff + 75) * Math.min(1.5, b.invMass * 1.4);
          b.vx += nx * imp;
          b.vy += (ny - 0.38) * imp;
          b.omega += (Math.random() - 0.5) * 14 * falloff;
          b.preVx = b.vx;
          b.preVy = b.vy;
          b.preOmega = b.omega;
          if (b.type === "ball" || b.type === "slime") I.triggerBallSquash(b, nx, ny, 440 * falloff);
        }

        // Indestructible Volcanic Obsidian shrugs off all blast destruction!
        if (b.type === "obsidian") continue;

        const dS = dmgScale || 1.0;
        if (b.type === "tnt") I.igniteTNT(b, 0.08 + (dist / blastR) * 0.14);
        else if (b.type === "balloon") I.popBalloon(b);
        else if (b.type === "slime") I.splitSlime(b);
        else if (b.type === "sponge") I.squeezeSponge(b, 0.85);
        else if (b.type === "cannon") I.fireCannon(b, null);
        else if (b.type === "pot" || b.type === "firepot") I.damagePot(b, (360 * falloff + 130) * dS, 420 * falloff, nx, ny, false);
        else if (b.type === "glass") I.damageGlass(b, (390 * falloff + 150) * dS, 420 * falloff, nx, ny, false);
        else if (b.type === "ice") I.damageIce(b, (360 * falloff + 135) * dS, 400 * falloff, nx, ny, false);
        else if (b.type === "rock") I.damageRock(b, (540 * falloff + 180) * dS, 420 * falloff, nx, ny, false);
        else if (b.type === "crate") {
          const ex = b.x - nx * 12, ey = b.y - ny * 12;
          I.damageCrate(b, (560 * falloff + 220) * dS, 420 * falloff, ex, ey, nx, ny, false);
          if (!b.dead && fiery) I.igniteCrateAtWorld(b, ex, ey);
        }
        onBlast(b, dist, blastR, nx, ny, dS);
      }

      for (const p of world.particles) {
        if (p.kind !== "shard") continue;
        const dx = p.x - cx, dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > blastR || dist < 1) continue;
        const fall = 1 - dist / blastR;
        p.settled = false;
        p.vx += (dx / dist) * (baseImpulse * 0.7) * fall;
        p.vy += ((dy / dist) - 0.45) * (baseImpulse * 0.7) * fall;
        p.omega += (Math.random() - 0.5) * 16 * fall;
      }
    }

    function triggerSonicShockwave(cx, cy, radius, power) {
      I.wakeAll();
      world.shakeTimer = Math.max(world.shakeTimer, 0.20 * power);
      world.shakeIntensity = Math.max(world.shakeIntensity, 5.2 * power);
      for (const b of world.bodies) {
        if (b.dead) continue;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;
        const falloff = Math.pow(1 - dist / radius, 0.7);
        const nx = dist > 1 ? dx / dist : 0;
        const ny = dist > 1 ? dy / dist : -1;
        if (b.invMass > 0 && !b.pinned) {
          I.wakeBody(b);
          const imp = (420 * power * falloff + 95) * Math.min(1.4, b.invMass * 1.4);
          b.vx += nx * imp;
          b.vy += (ny - 0.28) * imp;
          b.omega += (Math.random() - 0.5) * 11 * falloff;
          b.preVx = b.vx; b.preVy = b.vy;
          if (b.type === "ball" || b.type === "slime") I.triggerBallSquash(b, nx, ny, 400 * falloff);
        }
        if (b.type === "glass" && falloff > 0.35) I.damageGlass(b, 260 * power, 340, nx, ny, false);
        else if (b.type === "potion" && falloff > 0.45) shatterPotion(b, nx, ny, false);
        else if (b.type === "sandblock" && falloff > 0.45) crumbleSandblock(b, nx, ny);
        else if (b.type === "noteblock") ringNoteBlock(b, 260);
      }
      for (const p of world.particles) {
        if (p.kind !== "shard" && p.kind !== "dust_chip") continue;
        const dx = p.x - cx, dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > radius || dist < 1) continue;
        const fall = 1 - dist / radius;
        if (p.kind === "shard") p.settled = false;
        p.vx += (dx / dist) * 340 * power * fall;
        p.vy += ((dy / dist) - 0.35) * 340 * power * fall;
      }
      Sfx.play("fire_whoosh", 0.78, 0.72 + Math.random() * 0.10);
      Sfx.play("spring", 0.52, 0.68);
    }

    function ringNoteBlock(b, impactSpeed) {
      if (!b || b.dead || b.type !== "noteblock") return;
      if ((b.noteTimer || 0) > 0.14) return;
      const normY = Math.max(0, Math.min(1, 1 - b.y / Math.max(120, world.floorY)));
      const idx = Math.min(PENTATONIC_PITCHES.length - 1, Math.floor(normY * PENTATONIC_PITCHES.length));
      const pitch = PENTATONIC_PITCHES[idx];
      const vol = Math.max(0.24, Math.min(0.78, impactSpeed / 260));
      Sfx.play("clink", vol, pitch);
      b.noteTimer = 0.28;
      const col = FIREWORK_COLORS[idx % FIREWORK_COLORS.length];
      for (let k = 0; k < 6; k++) {
        world.particles.push({
          kind: "mega_spark",
          color: col,
          x: b.x + (Math.random() - 0.5) * 14,
          y: b.y - 10,
          vx: (Math.random() - 0.5) * 58,
          vy: -42 - Math.random() * 55,
          life: 0.38 + Math.random() * 0.30,
          maxLife: 0.68,
          size: Math.random() < 0.5 ? 2 : 1,
        });
      }
    }

    // ==================== SPAWNER FOR ALL 38 PHYSICAL ENTITIES ====================

    function spawnMegaBody(type, x, y, opts) {
      const o = opts || {};
      const angle = o.angle || 0;
      let b = null;

      switch (type) {
        // ---- 12 OBJECTS ----
        case "anvil":
          b = I.addBody({ type: "anvil", shape: "box", x, y, w: 32, h: 22, mass: 11.5, restitution: 0.08, friction: 0.84, angle });
          break;
        case "plane":
          b = I.addBody({ type: "plane", shape: "box", x, y, w: 28, h: 12, mass: 0.28, restitution: 0.26, friction: 0.24, angle, vx: o.vx !== undefined ? o.vx : 120, vy: o.vy !== undefined ? o.vy : -20, flammable: true });
          break;
        case "duck":
          b = I.addBody({ type: "duck", shape: "box", x, y, w: 22, h: 19, mass: 0.52, restitution: 0.56, friction: 0.48, angle });
          break;
        case "potion":
          b = I.addBody({ type: "potion", shape: "box", x, y, w: 18, h: 24, mass: 0.95, hp: 65, restitution: 0.16, friction: 0.55, angle });
          break;
        case "wheel":
          b = I.addBody({ type: "wheel", shape: "circle", x, y, r: 13, mass: 2.1, restitution: 0.42, friction: 0.96, driveDir: o.driveDir !== undefined ? o.driveDir : 1 });
          break;
        case "rocket":
          b = I.addBody({ type: "rocket", shape: "box", x, y, w: 28, h: 12, mass: 0.95, restitution: 0.22, friction: 0.48, angle, flammable: true });
          break;
        case "nuke":
          b = I.addBody({ type: "nuke", shape: "box", x, y, w: 20, h: 26, mass: 4.8, restitution: 0.10, friction: 0.72, angle });
          break;
        case "cluster":
          b = I.addBody({ type: "cluster", shape: "circle", x, y, r: 11, mass: 2.4, restitution: 0.34, friction: 0.55 });
          break;
        case "mini_bomb":
          b = I.addBody({ type: "mini_bomb", shape: "circle", x, y, r: 6.5, mass: 0.75, restitution: 0.60, friction: 0.46, fuseTimer: o.fuseTimer || 0.65 });
          break;
        case "egg":
          b = I.addBody({ type: "egg", shape: "box", x, y, w: 17, h: 21, mass: 0.65, hp: 55, restitution: 0.18, friction: 0.55, angle });
          break;
        case "lantern":
          b = I.addBody({ type: "lantern", shape: "box", x, y, w: 18, h: 24, mass: 1.25, hp: 130, restitution: 0.16, friction: 0.65, onFire: true, angle });
          break;
        case "gyro":
          b = I.addBody({ type: "gyro", shape: "box", x, y, w: 22, h: 22, mass: 2.0, restitution: 0.34, friction: 0.18, gyroSpin: 28, angle });
          break;
        case "ufo":
          b = I.addBody({ type: "ufo", shape: "box", x, y, w: 30, h: 15, mass: 1.8, restitution: 0.32, friction: 0.45, hoverY: y });
          break;

        // ---- 12 BLOCKS ----
        case "geode":
          b = I.addBody({ type: "geode", shape: "box", x, y, w: 28, h: 28, mass: 3.4, hp: 250, restitution: 0.12, friction: 0.82, angle });
          break;
        case "honey":
          b = I.addBody({ type: "honey", shape: "box", x, y, w: 26, h: 26, mass: 1.85, restitution: 0.04, friction: 1.15, angle });
          break;
        case "obsidian":
          b = I.addBody({ type: "obsidian", shape: "box", x, y, w: 28, h: 28, mass: 9.2, hp: 999999, restitution: 0.08, friction: 0.86, angle });
          break;
        case "charcoal":
          b = I.addBody({ type: "charcoal", shape: "box", x, y, w: 26, h: 26, mass: 1.55, restitution: 0.12, friction: 0.82, flammable: true, angle });
          break;
        case "oilbarrel":
          b = I.addBody({ type: "oilbarrel", shape: "box", x, y, w: 22, h: 27, mass: 2.8, restitution: 0.18, friction: 0.62, flammable: true, angle });
          break;
        case "magma":
          b = I.addBody({ type: "magma", shape: "box", x, y, w: 27, h: 27, mass: 4.4, restitution: 0.10, friction: 0.80, angle });
          break;
        case "sandblock":
          b = I.addBody({ type: "sandblock", shape: "box", x, y, w: 27, h: 27, mass: 2.0, hp: 95, restitution: 0.08, friction: 0.88, angle });
          break;
        case "sand_grain":
          b = I.addBody({ type: "sand_grain", shape: "circle", x, y, r: 2.8, mass: 0.14, restitution: 0.18, friction: 0.86 });
          break;
        case "prism":
          b = I.addBody({ type: "prism", shape: "box", x, y, w: 27, h: 25, mass: 2.2, hp: 280, restitution: 0.16, friction: 0.45, angle });
          break;
        case "dryice":
          b = I.addBody({ type: "dryice", shape: "box", x, y, w: 26, h: 26, mass: 1.6, hp: 180, restitution: 0.12, friction: 0.08, angle });
          break;
        case "c4":
          b = I.addBody({ type: "c4", shape: "box", x, y, w: 21, h: 15, mass: 1.1, restitution: 0.05, friction: 0.95, angle });
          break;
        case "noteblock":
          b = I.addBody({ type: "noteblock", shape: "box", x, y, w: 26, h: 26, mass: 2.2, restitution: 0.56, friction: 0.65, angle });
          break;
        case "battery":
          b = I.addBody({ type: "battery", shape: "box", x, y, w: 20, h: 27, mass: 2.4, hp: 210, restitution: 0.16, friction: 0.65, angle });
          break;

        // ---- 14 STRUCTURES ----
        case "turret":
          b = I.addBody({ type: "turret", shape: "box", x, y, w: 24, h: 22, mass: 4.5, restitution: 0.15, friction: 0.72, angle, turretOn: o.turretOn !== undefined ? o.turretOn : true });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "tesla":
          b = I.addBody({ type: "tesla", shape: "box", x, y, w: 22, h: 30, mass: 4.8, restitution: 0.15, friction: 0.75, angle });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "saw":
          b = I.addBody({ type: "saw", shape: "circle", x, y, r: 17, mass: 4.5, restitution: 0.35, friction: 0.25 });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "piston":
          b = I.addBody({ type: "piston", shape: "box", x, y, w: 24, h: 20, mass: 4.5, restitution: 0.25, friction: 0.65, angle, pistonPhase: Math.random() * 1.3 });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "booster":
          b = I.addBody({ type: "booster", shape: "box", x, y, w: 36, h: 10, isStatic: true, isSensor: true, angle });
          break;
        case "blackhole_gen":
          b = I.addBody({ type: "blackhole_gen", shape: "circle", x, y, r: 12, mass: 4.0, restitution: 0.20, friction: 0.60, orbRepel: !!o.orbRepel });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "antigrav":
          b = I.addBody({ type: "antigrav", shape: "box", x, y, w: 38, h: 10, isStatic: true, restitution: 0.20, friction: 0.55, angle });
          break;
        case "trampoline":
          b = I.addBody({ type: "trampoline", shape: "box", x, y, w: 56, h: 12, isStatic: true, restitution: 0.96, friction: 0.55, angle });
          break;
        case "pendulum": {
          const anchor = I.addBody({ type: "pendulum", shape: "box", x, y, w: 16, h: 10, isStatic: true });
          const dropLen = Math.min(88, Math.max(40, world.floorY - y - 24));
          const ball = I.addBody({
            type: "wreck_ball",
            shape: "circle",
            x: x + dropLen * 0.55,
            y: y + dropLen * 0.82,
            r: 15,
            mass: 7.8,
            restitution: 0.26,
            friction: 0.55,
            vx: 55,
          });
          world.addRope(anchor, ball, 0, 4, 0, -14, dropLen, true);
          b = anchor;
          break;
        }
        case "wreck_ball":
          b = I.addBody({ type: "wreck_ball", shape: "circle", x, y, r: 15, mass: 7.8, restitution: 0.26, friction: 0.55 });
          break;
        case "seesaw":
          b = I.addBody({ type: "seesaw", shape: "box", x, y, w: 78, h: 10, mass: 3.5, pivotOnly: true, restitution: 0.20, friction: 0.72, angle });
          break;
        case "flamethrower":
          b = I.addBody({ type: "flamethrower", shape: "box", x, y, w: 26, h: 16, mass: 4.0, restitution: 0.16, friction: 0.72, angle });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "faucet":
          b = I.addBody({ type: "faucet", shape: "box", x, y, w: 22, h: 20, mass: 3.5, restitution: 0.15, friction: 0.72, faucetOn: o.faucetOn !== undefined ? o.faucetOn : true });
          I.setPinned(b, o.pinned !== undefined ? o.pinned : true);
          break;
        case "drain":
          b = I.addBody({ type: "drain", shape: "box", x, y, w: 28, h: 10, isStatic: true, restitution: 0.14, friction: 0.75 });
          break;
        case "telepad":
          b = I.addBody({ type: "telepad", shape: "box", x, y, w: 48, h: 8, mass: 1.8, pivotOnly: true, restitution: 0.14, friction: 0.65, angle });
          break;

        // ---- SUB-PROJECTILES ----
        case "turret_bolt":
          b = I.addBody({ type: "turret_bolt", shape: "circle", x, y, r: 3.5, mass: 0.45, restitution: 0.2, friction: 0.2, vx: o.vx || 0, vy: o.vy || 0, angle });
          b.burnFuel = 2.2;
          break;
        case "meteor_rock":
          b = I.addBody({ type: "meteor_rock", shape: "circle", x, y, r: 14, mass: 8.5, restitution: 0.18, friction: 0.65, vx: o.vx || 0, vy: o.vy || 0, onFire: true });
          break;
        case "lava_drop":
          b = I.addBody({ type: "lava_drop", shape: "circle", x, y, r: 4.5, mass: 0.35, restitution: 0.12, friction: 0.75, vx: o.vx || 0, vy: o.vy || 0, onFire: true });
          b.burnFuel = 9.0;
          break;
        case "acid_drop":
          b = I.addBody({ type: "acid_drop", shape: "circle", x, y, r: 4.2, mass: 0.24, restitution: 0.18, friction: 0.35, vx: o.vx || 0, vy: o.vy || 0 });
          b.burnFuel = 4.5;
          break;
        default:
          return null;
      }

      if (b && o.sizeScale && Math.abs(o.sizeScale - 1) > 0.02) {
        world.resizeBody(b, o.sizeScale);
      }
      if (b && o.gravFlip) b.gravFlip = true;
      return b;
    }

    // ==================== CONTACT & COLLISION HOOKS ====================

    function handleSingleImpact(b, other, nx, ny, impactSpeed, totalImpulse, cx, cy, isWall) {
      if (!b || b.dead) return;

      // 1. Anvil crushing shockwave & heavy clang!
      if (b.type === "anvil") {
        if (impactSpeed > 155) {
          emitDustBurst(cx, cy, 8, 45, 120, 28);
          if (impactSpeed > 230) {
            world.shakeTimer = Math.max(world.shakeTimer, 0.15);
            world.shakeIntensity = Math.max(world.shakeIntensity, Math.min(6.5, impactSpeed / 58));
          }
          const vol = I.impactVol(impactSpeed, 45, 320, 0.96);
          if (vol > 0.02) Sfx.play("iron", vol, 0.66 + Math.random() * 0.10);
        } else {
          const vol = I.impactVol(impactSpeed, 45, 300, 0.80);
          if (vol > 0.02) Sfx.play("iron", vol, 0.68 + Math.random() * 0.10);
        }
        return;
      }

      // 2. Rubber Duck squeak!
      if (b.type === "duck") {
        const vol = I.impactVol(impactSpeed, 48, 340, 0.56);
        if (vol > 0.03) Sfx.play("bounce", vol, 1.82 + Math.random() * 0.22);
        return;
      }

      // 3. Potion Flask shatter -> Elixir splash!
      if (b.type === "potion") {
        const cushioned = other && (other.type === "trampoline" || other.type === "slime" || other.type === "honey");
        if (!cushioned && totalImpulse >= 95) {
          b.hp -= (totalImpulse - 70) * 0.85;
          if (b.hp <= 0) shatterPotion(b, nx, ny, isWall);
        } else {
          const vol = I.impactVol(impactSpeed, 40, 280, 0.42);
          if (vol > 0.02) Sfx.play("clink", vol, 1.85 + Math.random() * 0.18);
        }
        return;
      }

      // 4. Mystery Egg hatch!
      if (b.type === "egg") {
        const cushioned = other && (other.type === "trampoline" || other.type === "slime" || other.type === "honey");
        if (!cushioned && totalImpulse >= 78) {
          b.hp -= (totalImpulse - 55) * 0.92;
          if (b.hp <= 0) hatchEgg(b, nx, ny, isWall);
        }
        return;
      }

      // 5. Glow Lantern shatter!
      if (b.type === "lantern") {
        const cushioned = other && (other.type === "trampoline" || other.type === "slime" || other.type === "honey");
        if (!cushioned && totalImpulse >= 210) {
          shatterLantern(b, nx, ny, isWall);
        } else {
          const vol = I.impactVol(impactSpeed, 45, 320, 0.46);
          if (vol > 0.02) Sfx.play("clink", vol, 1.56 + Math.random() * 0.18);
        }
        return;
      }

      // 6. Lit Bottle Rocket impact detonation!
      if (b.type === "rocket" && b.rocketLit && impactSpeed > 95) {
        explodeRocket(b);
        return;
      }

      // 7. Mini Nuke heavy slam detonation!
      if (b.type === "nuke" && totalImpulse >= 310) {
        if ((b.fuseTimer || 0) <= 0) b.fuseTimer = 0.25;
        return;
      }

      // 8. Cluster Bomb impact burst!
      if (b.type === "cluster" && totalImpulse >= 210) {
        detonateCluster(b);
        return;
      }

      // 9. Crashed UFO crash explosion!
      if (b.type === "ufo" && b.ufoCrashed && impactSpeed > 100) {
        crashExplodeUFO(b);
        return;
      }

      // 10. Spinning Gyro friction sparks!
      if (b.type === "gyro" && (b.gyroSpin || 0) > 10 && impactSpeed > 65) {
        emitSparkBurst(cx, cy, 4, "fire_spark", 45, 120);
        const vol = I.impactVol(impactSpeed, 55, 340, 0.48);
        if (vol > 0.02) Sfx.play("iron", vol, 1.52 + Math.random() * 0.18);
        return;
      }

      // 11. Amethyst Crystal Geode crack & shatter!
      if (b.type === "geode") {
        damageGeode(b, totalImpulse, impactSpeed, nx, ny, isWall);
        return;
      }

      // 12. Sandstone crumble into 14 bouncing sand grains!
      if (b.type === "sandblock") {
        const cushioned = other && (other.type === "trampoline" || other.type === "slime" || other.type === "honey");
        if (!cushioned && totalImpulse >= 115) {
          crumbleSandblock(b, nx, ny);
        }
        return;
      }

      // 13. Hazard Oil Barrel heavy impact explosion!
      if (b.type === "oilbarrel") {
        if (totalImpulse >= 340) detonateOilBarrel(b);
        else {
          const vol = I.impactVol(impactSpeed, 50, 320, 0.62);
          if (vol > 0.02) Sfx.play("iron", vol, 0.96 + Math.random() * 0.16);
        }
        return;
      }

      // 14. Optical Prism heavy slam shatter!
      if (b.type === "prism") {
        const cushioned = other && (other.type === "trampoline" || other.type === "slime" || other.type === "honey");
        if (!cushioned && totalImpulse >= 310) {
          b.hp -= (totalImpulse - 250) * 0.8;
          if (b.hp <= 0) {
            b.dead = true;
            world.smashedCount += 1;
            const pieces = Sprites && Sprites.glassShardPieces || [];
            for (const pc of pieces) {
              I.pushShardParticle({
                kind: "shard", piece: pc, isGlass: true, x: b.x + pc.ox, y: b.y + pc.oy,
                vx: (b.preVx || 0) * 0.5 + pc.ox * 8 + (Math.random() - 0.5) * 60,
                vy: (b.preVy || 0) * 0.5 + pc.oy * 8 - 40,
                angle: b.angle, omega: (Math.random() - 0.5) * 14, r: pc.r,
                life: 4.5, maxLife: 4.5, bounces: 0, settled: false,
              });
            }
            Sfx.play("shatter", 0.72, 2.05);
            if (world.onSmash) world.onSmash(world.smashedCount);
          }
        } else {
          const vol = I.impactVol(impactSpeed, 45, 300, 0.45);
          if (vol > 0.02) Sfx.play("clink", vol, 1.92 + Math.random() * 0.18);
        }
        return;
      }

      // 15. Sticky C4 Pack: sticks solidly to first surface touched!
      if (b.type === "c4" && !b.pinned && !b.stickTarget && impactSpeed > 18) {
        if (isWall || (other && (other.isStatic || other.pinned))) {
          I.setPinned(b, true);
          Sfx.play("wood", 0.34, 1.48);
        } else if (other && !other.dead && other.type !== "c4") {
          const c = Math.cos(-other.angle);
          const s = Math.sin(-other.angle);
          const dx = b.x - other.x;
          const dy = b.y - other.y;
          b.stickTarget = other;
          b.stickOx = dx * c - dy * s;
          b.stickOy = dx * s + dy * c;
          b.stickAngOff = b.angle - other.angle;
          b.isSensor = true;
          b.vx = 0; b.vy = 0; b.omega = 0;
          Sfx.play("wood", 0.34, 1.48);
        }
        return;
      }

      // 16. Tuned Marimba Note Block!
      if (b.type === "noteblock" && impactSpeed > 32) {
        ringNoteBlock(b, impactSpeed);
        return;
      }

      // 17. Tesla Battery smash -> EMP blast!
      if (b.type === "battery") {
        if (totalImpulse >= 260) smashBattery(b);
        else {
          const vol = I.impactVol(impactSpeed, 45, 320, 0.56);
          if (vol > 0.02) Sfx.play("iron", vol, 1.18 + Math.random() * 0.16);
        }
        return;
      }

      // 18. Sub-projectiles: Turret Bolt, Meteor Rock, Lava Drop, Acid Drop
      if (b.type === "turret_bolt") {
        b.dead = true;
        emitSparkBurst(cx, cy, 8, "electric_spark", 45, 130);
        if (other && !other.dead && other.type !== "obsidian") {
          if (other.type === "pot" || other.type === "firepot") I.damagePot(other, 220, 320, nx, ny, false);
          else if (other.type === "glass") I.damageGlass(other, 220, 320, nx, ny, false);
          else if (other.type === "balloon") I.popBalloon(other);
          else if (other.type === "tnt") I.igniteTNT(other, 0.35);
          else if (other.type === "potion") shatterPotion(other, nx, ny, false);
          else if (other.type === "egg") hatchEgg(other, nx, ny, false);
          else if (other.type === "sandblock") crumbleSandblock(other, nx, ny);
          else if (other.type === "noteblock") ringNoteBlock(other, 220);
        }
        Sfx.play("clink", 0.32, 1.85);
        return;
      }

      if (b.type === "meteor_rock") {
        b.dead = true;
        world.smashedCount += 1;
        world.shakeTimer = Math.max(world.shakeTimer, 0.38);
        world.shakeIntensity = Math.max(world.shakeIntensity, 10.5);
        emitSparkBurst(b.x, b.y, 34, "fire_spark", 85, 290);
        emitDustBurst(b.x, b.y, 18, 70, 210, 60);
        applyRadialExplosion(b.x, b.y, 172, 540, true, 1.25);
        if (world.onTNTExplosion) world.onTNTExplosion(b.x, b.y);
        Sfx.play("fire_rumble", 0.96, 0.62);
        Sfx.play("shatter", 0.78, 0.74);
        if (world.onSmash) world.onSmash(world.smashedCount);
        return;
      }

      if (b.type === "acid_drop") {
        if (other && !other.dead && other.type !== "obsidian" && other.type !== "acid_drop") {
          corrodeBody(other, cx, cy, 42);
          b.dead = true;
        }
        return;
      }

      if (b.type === "lava_drop") {
        if (other && !other.dead) {
          applyHeatContact(other, cx, cy);
        }
        return;
      }
    }

    function corrodeBody(other, hx, hy, dmg) {
      if (!other || other.dead || other.type === "obsidian" || other.isStatic) return;
      emitSparkBurst(hx, hy, 5, "mega_spark", 20, 75, { color: "#7eff32" });
      if (other.type === "crate") {
        I.damageCrate(other, 520, 220, hx, hy, 0, -1, false);
      } else if (other.type === "pot" || other.type === "firepot") {
        I.damagePot(other, 240, 220, 0, -1, false);
      } else if (other.type === "glass") {
        I.damageGlass(other, 250, 220, 0, -1, false);
      } else if (other.type === "ice") {
        I.meltIce(other, 32);
      } else if (other.type === "geode") {
        damageGeode(other, 260, 220, 0, -1, false);
      } else if (other.type === "sandblock") {
        crumbleSandblock(other, 0, -1);
      } else if (other.type === "balloon") {
        I.popBalloon(other);
      } else if (other.type === "oilbarrel") {
        detonateOilBarrel(other);
      } else if (other.type === "potion") {
        shatterPotion(other, 0, -1, false);
      } else if (other.type === "egg") {
        hatchEgg(other, 0, -1, false);
      } else {
        other.hp = (other.hp !== undefined ? other.hp : 100) - dmg;
        if (other.hp <= 0) {
          other.dead = true;
          world.smashedCount += 1;
          emitSparkBurst(other.x, other.y, 14, "mega_spark", 35, 110, { color: "#88ff3c" });
          if (world.onSmash) world.onSmash(world.smashedCount);
        }
      }
    }

    function applyHeatContact(target, hx, hy) {
      if (!target || target.dead) return;
      if (target.type === "crate") I.igniteCrateAtWorld(target, hx, hy);
      else if (target.type === "tnt") I.igniteTNT(target, 0.55);
      else if (target.type === "balloon") I.popBalloon(target);
      else if (target.type === "ice") I.meltIce(target, 20);
      else if (target.type === "charcoal") igniteCharcoal(target);
      else if (target.type === "rocket") launchRocket(target);
      else if (target.type === "oilbarrel") detonateOilBarrel(target);
      else if (target.type === "nuke" && (target.fuseTimer || 0) <= 0) target.fuseTimer = 0.72;
      else if (target.type === "cluster") detonateCluster(target);
      else if (target.type === "plane") target.onFire = true;
    }

    function onContact(a, b, nx, ny, impactSpeed, totalImpulse, contacts) {
      const cx = contacts && contacts.length > 0 ? contacts[0].x : (a.x + b.x) * 0.5;
      const cy = contacts && contacts.length > 0 ? contacts[0].y : (a.y + b.y) * 0.5;

      // ---- SPECIAL PAIR INTERACTIONS ----

      // Trampoline super-rebound (1.35x height, min 480 px/s!)
      if ((a.type === "trampoline" && !b.isStatic && !b.pinned) || (b.type === "trampoline" && !a.isStatic && !a.pinned)) {
        const tr = a.type === "trampoline" ? a : b;
        const other = a.type === "trampoline" ? b : a;
        const upX = Math.sin(tr.angle || 0);
        const upY = -Math.cos(tr.angle || 0);
        const rel = (other.x - tr.x) * upX + (other.y - tr.y) * upY;
        if (rel > -2 && impactSpeed > 32) {
          I.wakeBody(other);
          const boost = Math.min(780, Math.max(480, impactSpeed * 1.38));
          other.vx = other.vx * 0.75 + upX * boost;
          other.vy = upY * boost;
          other.preVx = other.vx; other.preVy = other.vy;
          tr.trampDip = 1.0;
          if (other.type === "ball" || other.type === "slime") I.triggerBallSquash(other, upX, upY, 400);
          Sfx.play("spring", Math.min(0.80, 0.36 + impactSpeed / 380), 0.78 + Math.random() * 0.14);
        }
      }

      // Sticky Golden Honey Block: viscous drag + gentle cling (unless wet in Water!)
      if ((a.type === "honey" && !b.isStatic) || (b.type === "honey" && !a.isStatic)) {
        const hon = a.type === "honey" ? a : b;
        const other = a.type === "honey" ? b : a;
        const wet = world.isWaterAt && (world.isWaterAt(hon.x, hon.y) || world.isWaterAt(other.x, other.y));
        if (!wet && other.invMass > 0 && !other.pinned) {
          other.vx = other.vx * 0.62 + hon.vx * 0.38;
          other.vy = other.vy * 0.62 + hon.vy * 0.38;
          other.omega *= 0.55;
          const dx = hon.x - other.x, dy = hon.y - other.y;
          const dl = Math.hypot(dx, dy) || 1;
          other.vx += (dx / dl) * 14;
          other.vy += (dy / dl) * 14;
        }
      }

      // Spinning Circular Buzzsaw: shreds crates, shatters fragiles, splits slime, sparks on steel!
      if ((a.type === "saw" && !b.isStatic) || (b.type === "saw" && !a.isStatic)) {
        const saw = a.type === "saw" ? a : b;
        const other = a.type === "saw" ? b : a;
        const dx = other.x - saw.x, dy = other.y - saw.y;
        const dl = Math.hypot(dx, dy) || 1;
        const tx = -dy / dl, ty = dx / dl;
        const kick = (saw.turboTimer > 0 ? 390 : 255);
        if (other.invMass > 0 && !other.pinned) {
          I.wakeBody(other);
          other.vx += tx * kick * Math.min(1.2, other.invMass * 1.2) + (dx / dl) * 75;
          other.vy += ty * kick * Math.min(1.2, other.invMass * 1.2) - 55;
          other.omega += 12;
        }
        if (other.type === "crate") {
          I.damageCrate(other, 560, 320, cx, cy, dx / dl, dy / dl, false);
        } else if (other.type === "pot" || other.type === "firepot") {
          I.damagePot(other, 320, 340, dx / dl, dy / dl, false);
        } else if (other.type === "glass") {
          I.damageGlass(other, 320, 340, dx / dl, dy / dl, false);
        } else if (other.type === "ice") {
          I.damageIce(other, 320, 340, dx / dl, dy / dl, false);
        } else if (other.type === "geode") {
          damageGeode(other, 320, 340, dx / dl, dy / dl, false);
        } else if (other.type === "sandblock") {
          crumbleSandblock(other, dx / dl, dy / dl);
        } else if (other.type === "potion") {
          shatterPotion(other, dx / dl, dy / dl, false);
        } else if (other.type === "egg") {
          hatchEgg(other, dx / dl, dy / dl, false);
        } else if (other.type === "balloon") {
          I.popBalloon(other);
        } else if (other.type === "slime" && !other.isMini) {
          I.splitSlime(other);
        } else if (other.type === "tnt") {
          I.detonateTNT(other);
        } else if (other.type === "oilbarrel") {
          detonateOilBarrel(other);
        } else if (other.type === "iron" || other.type === "anvil" || other.type === "obsidian" || other.type === "wreck_ball") {
          emitSparkBurst(cx, cy, 8, "fire_spark", 75, 190);
          Sfx.play("iron", 0.55, 1.72 + Math.random() * 0.20);
        }
      }

      // Molten Magma & Burning Coal contact heat!
      const aHeat = a.type === "magma" || (a.type === "charcoal" && a.onFire) || a.type === "lava_drop";
      const bHeat = b.type === "magma" || (b.type === "charcoal" && b.onFire) || b.type === "lava_drop";
      if (aHeat) applyHeatContact(b, cx, cy);
      if (bHeat) applyHeatContact(a, cx, cy);

      // Dry Ice contact frost chill!
      if (a.type === "dryice" && !b.isStatic && b.type !== "dryice") I.freezeBody(b, 2.8);
      if (b.type === "dryice" && !a.isStatic && a.type !== "dryice") I.freezeBody(a, 2.8);

      // Individual impact rules for A and B
      handleSingleImpact(a, b, -nx, -ny, impactSpeed, totalImpulse, cx, cy, b.invMass === 0);
      handleSingleImpact(b, a, nx, ny, impactSpeed, totalImpulse, cx, cy, a.invMass === 0);
    }

    function onWallHit(b, wm, totalJ, cx, cy) {
      handleSingleImpact(b, null, wm.nx, wm.ny, wm.preImpact, totalJ, cx, cy, true);
    }

    function onZap(b, hitX, hitY, dirX, dirY, power) {
      if (!b || b.dead || b.type === "obsidian") return;
      if (b.type === "rocket") {
        launchRocket(b);
      } else if (b.type === "nuke") {
        b.fuseTimer = 0.55;
      } else if (b.type === "cluster") {
        detonateCluster(b);
      } else if (b.type === "oilbarrel") {
        detonateOilBarrel(b);
      } else if (b.type === "c4") {
        detonateAllC4();
      } else if (b.type === "ufo") {
        b.ufoCrashed = true;
        b.omega += (Math.random() < 0.5 ? -1 : 1) * 16;
        emitSparkBurst(b.x, b.y, 12, "electric_spark", 55, 160);
      } else if (b.type === "wheel" || b.type === "saw" || b.type === "piston" || b.type === "turret") {
        b.turboTimer = Math.max(b.turboTimer || 0, 4.5);
        Sfx.play("iron", 0.50, 1.72);
      } else if (b.type === "blackhole_gen") {
        b.orbRepel = !b.orbRepel;
        Sfx.play("spring", 0.52, b.orbRepel ? 1.55 : 0.72);
      } else if (b.type === "battery") {
        smashBattery(b);
      } else if (b.type === "geode") {
        damageGeode(b, 290 + 110 * power, 320, dirX, dirY, false);
      } else if (b.type === "potion") {
        shatterPotion(b, dirX, dirY, false);
      } else if (b.type === "egg") {
        hatchEgg(b, dirX, dirY, false);
      } else if (b.type === "noteblock") {
        ringNoteBlock(b, 260);
      } else if (b.type === "charcoal") {
        igniteCharcoal(b);
      } else if (b.type === "sandblock") {
        crumbleSandblock(b, dirX, dirY);
      }
    }

    function onFireHit(b, px, py, dt) {
      if (!b || b.dead || b.type === "obsidian") return;
      if (b.type === "charcoal") igniteCharcoal(b);
      else if (b.type === "rocket") launchRocket(b);
      else if (b.type === "oilbarrel") detonateOilBarrel(b);
      else if (b.type === "nuke" && (b.fuseTimer || 0) <= 0) b.fuseTimer = 0.75;
      else if (b.type === "cluster") detonateCluster(b);
      else if (b.type === "c4") detonateC4(b);
      else if (b.type === "plane") b.onFire = true;
      else if (b.type === "dryice" && world.onSteam && Math.random() < dt * 18) world.onSteam(b.x, b.y - 10);
    }

    function onBlast(b, dist, blastR, nx, ny, dmgScale) {
      if (!b || b.dead || b.type === "obsidian") return;
      const falloff = 1 - dist / blastR;
      const dS = dmgScale || 1.0;
      if (b.type === "geode") damageGeode(b, (340 * falloff + 140) * dS, 380, nx, ny, false);
      else if (b.type === "potion") shatterPotion(b, nx, ny, false);
      else if (b.type === "egg") hatchEgg(b, nx, ny, false);
      else if (b.type === "lantern") shatterLantern(b, nx, ny, false);
      else if (b.type === "sandblock") crumbleSandblock(b, nx, ny);
      else if (b.type === "oilbarrel") detonateOilBarrel(b);
      else if (b.type === "cluster") detonateCluster(b);
      else if (b.type === "nuke" && (b.fuseTimer || 0) <= 0 && falloff > 0.32) b.fuseTimer = 0.28 + (dist / blastR) * 0.2;
      else if (b.type === "c4" && falloff > 0.3) detonateC4(b);
      else if (b.type === "rocket") launchRocket(b);
      else if (b.type === "charcoal") igniteCharcoal(b);
      else if (b.type === "battery" && falloff > 0.45) smashBattery(b);
      else if (b.type === "noteblock") ringNoteBlock(b, 260);
    }

    function onEarthquake(epicenterX, power) {
      for (const b of world.bodies) {
        if (b.dead) continue;
        if (b.type === "sandblock" && power >= 0.65) {
          crumbleSandblock(b, 0, -1);
        } else if (b.type === "noteblock") {
          ringNoteBlock(b, 200 * power);
        }
      }
    }

    // ==================== PER-FRAME SIMULATION STEP FOR ALL 38 ITEMS ====================

    function onStep(dt, dragState) {
      const bodies = world.bodies;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.dead) continue;

        if (b.noteTimer > 0) b.noteTimer = Math.max(0, b.noteTimer - dt);
        if (b.trampDip > 0) b.trampDip = Math.max(0, b.trampDip - dt * 5.5);

        // Skip active movement when frozen inside Time Stasis Bubble!
        if (b.stasis > 0) continue;

        // 1. Paper Airplane: real aerodynamic lift + nose weathervane alignment!
        if (b.type === "plane" && b.invMass > 0 && !b.pinned) {
          const wet = world.isWaterAt && world.isWaterAt(b.x, b.y);
          if (!wet) {
            const noseX = Math.cos(b.angle);
            const noseY = Math.sin(b.angle);
            const upX = Math.sin(b.angle);
            const upY = -Math.cos(b.angle);
            const fwdSpd = b.vx * noseX + b.vy * noseY;
            const perpSpd = b.vx * upX + b.vy * upY;
            // Aerodynamic lift cancels most gravity while gliding forward!
            const lift = Math.min(world.gravity * 1.12, Math.abs(fwdSpd) * 3.8);
            b.vy -= lift * dt;
            // Strong wing damping kills perpendicular slip -> true paper glider arcs!
            b.vx -= upX * perpSpd * Math.min(0.95, 5.5 * dt);
            b.vy -= upY * perpSpd * Math.min(0.95, 5.5 * dt);
            // Nose weathervanes smoothly into flight path
            const spd = Math.hypot(b.vx, b.vy);
            if (spd > 36) {
              const velAng = Math.atan2(b.vy, b.vx);
              let diff = velAng - b.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              b.omega += diff * 14 * dt;
              b.omega *= Math.exp(-6.5 * dt);
            }
            if (b.onFire) {
              b.vx += noseX * 145 * dt;
              b.vy += noseY * 145 * dt;
              if (world.onHeatEmit && Math.random() < dt * 20) world.onHeatEmit(b.x - noseX * 10, b.y - noseY * 10, 175, 0, -24);
              if (Math.random() < dt * 10) emitSparkBurst(b.x - noseX * 10, b.y - noseY * 10, 1, "fire_spark", 12, 38);
            }
          } else {
            b.onFire = false;
            b.vx *= Math.exp(-3.5 * dt);
            b.vy += world.gravity * 0.25 * dt;
          }
        }

        // 2. Rubber Duck: self-rights upright & actively paddles across Water!
        if (b.type === "duck" && b.invMass > 0 && !b.pinned) {
          let err = -b.angle;
          while (err > Math.PI) err -= Math.PI * 2;
          while (err < -Math.PI) err += Math.PI * 2;
          b.omega += err * 12 * dt;
          b.omega *= Math.exp(-3.5 * dt);
          if (world.isWaterAt && world.isWaterAt(b.x, b.y + 4)) {
            b.vx += 88 * dt;
            if (b.vx > 110) b.vx = 110;
          }
        }

        // 3. Motorized Self-Driving Wheel!
        if (b.type === "wheel" && b.invMass > 0 && !b.pinned) {
          const turbo = b.turboTimer > 0;
          const dir = b.driveDir || 1;
          const maxW = turbo ? 26 : 16.5;
          b.omega += dir * (turbo ? 36 : 21) * dt;
          if (Math.abs(b.omega) > maxW) b.omega = Math.sign(b.omega) * maxW;
          if (b.grounded) {
            b.vx += dir * (turbo ? 255 : 155) * dt;
            const maxV = turbo ? 340 : 210;
            if (Math.abs(b.vx) > maxV) b.vx = Math.sign(b.vx) * maxV;
          }
        }

        // 4. Firework Bottle Rocket thrust & burnout!
        if (b.type === "rocket" && b.rocketLit) {
          I.wakeBody(b);
          const nx = Math.cos(b.angle);
          const ny = Math.sin(b.angle);
          b.vx += nx * 940 * dt;
          b.vy += ny * 940 * dt;
          const spd = Math.hypot(b.vx, b.vy);
          if (spd > 760) { b.vx = (b.vx / spd) * 760; b.vy = (b.vy / spd) * 760; }
          if (world.onHeatEmit && Math.random() < dt * 36) {
            world.onHeatEmit(b.x - nx * 14, b.y - ny * 14, 240, -nx * 80, -ny * 80);
          }
          if (Math.random() < dt * 30) {
            world.particles.push({
              kind: "fire_spark",
              x: b.x - nx * 14, y: b.y - ny * 14,
              vx: -nx * 140 + (Math.random() - 0.5) * 45,
              vy: -ny * 140 + (Math.random() - 0.5) * 45,
              life: 0.22 + Math.random() * 0.20, maxLife: 0.42, size: 1,
            });
          }
          b.burnFuel = (b.burnFuel || 1.5) - dt;
          if (b.burnFuel <= 0) { explodeRocket(b); continue; }
        }

        // 5. Armed Mini Nuke countdown!
        if (b.type === "nuke" && (b.fuseTimer || 0) > 0) {
          I.wakeBody(b);
          b.fuseTimer -= dt;
          if (b.fuseTimer <= 0) { detonateNuke(b); continue; }
        }

        // 6. Cluster Mini-Bomblet fuse countdown!
        if (b.type === "mini_bomb" && (b.fuseTimer || 0) > 0) {
          I.wakeBody(b);
          b.fuseTimer -= dt;
          if (b.fuseTimer <= 0) { detonateMiniBomb(b); continue; }
        }

        // 7. Spinning Brass Gyroscope Top: self-balances upright!
        if (b.type === "gyro" && b.invMass > 0 && !b.pinned) {
          b.gyroSpin = Math.max(8, (b.gyroSpin || 26) - dt * 0.35);
          let err = -b.angle;
          while (err > Math.PI) err -= Math.PI * 2;
          while (err < -Math.PI) err += Math.PI * 2;
          b.omega += err * 24 * dt;
          b.omega *= Math.exp(-6.5 * dt);
        }

        // 8. Hovering Mini UFO + Emerald Tractor Beam!
        if (b.type === "ufo" && b.invMass > 0 && !b.pinned) {
          if (!b.ufoCrashed) {
            if (dragState && dragState.body === b) {
              b.hoverY = b.y;
            } else {
              const targetY = Math.max(36, Math.min(world.floorY - 68, b.hoverY || 90));
              const dy = targetY - b.y;
              b.vy += (dy * 18 - world.gravity - b.vy * 4.5) * dt;
              b.vx += (Math.sin(world.simTime * 1.4 + b.id) * 55 - b.vx * 1.6) * dt;
              let err = -b.angle;
              while (err > Math.PI) err -= Math.PI * 2;
              while (err < -Math.PI) err += Math.PI * 2;
              b.omega += err * 16 * dt;
              b.omega *= Math.exp(-6 * dt);
            }
            // Tractor beam lifts lightweight objects directly below saucer!
            for (let j = 0; j < bodies.length; j++) {
              const other = bodies[j];
              if (other === b || other.dead || other.invMass === 0 || other.pinned || other.isSensor) continue;
              const dx = other.x - b.x;
              const dy = other.y - b.y;
              if (dy > 8 && dy < 96 && Math.abs(dx) < 26 + dy * 0.16) {
                I.wakeBody(other);
                const lift = (world.gravity * 1.38) * Math.min(1.3, other.invMass * 1.15);
                other.vy -= lift * dt;
                other.vx -= dx * 2.4 * dt;
                if (other.vy < -175) other.vy = -175;
              }
            }
          } else {
            // Crashed UFO spirals down smoking!
            if (Math.random() < dt * 16) emitSparkBurst(b.x, b.y, 1, "electric_spark", 25, 90);
          }
        }

        // 9. Burning Furnace Coal & Molten Magma thermal radiation!
        if ((b.type === "charcoal" && b.onFire) || b.type === "magma") {
          if (b.type === "charcoal") {
            b.burnFuel = Math.max(0, (b.burnFuel || 0) - dt);
            if (b.burnFuel <= 0) { b.onFire = false; continue; }
          }
          if (world.onHeatEmit && Math.random() < dt * 14) {
            world.onHeatEmit(b.x + (Math.random() - 0.5) * 14, b.y - 10, b.type === "magma" ? 210 : 195, 0, -28);
          }
          if (Math.random() < dt * 4.5) {
            world.particles.push({
              kind: "fire_spark", x: b.x + (Math.random() - 0.5) * 14, y: b.y - 10,
              vx: (Math.random() - 0.5) * 26, vy: -34 - Math.random() * 34,
              life: 0.24 + Math.random() * 0.24, maxLife: 0.48, size: 1,
            });
          }
          // Radiate heat to close neighbors (melt ice, ignite crates/TNT)
          for (let j = 0; j < bodies.length; j++) {
            const other = bodies[j];
            if (other === b || other.dead) continue;
            const dx = other.x - b.x, dy = other.y - b.y;
            if (dx * dx + dy * dy > 38 * 38) continue;
            if (other.type === "ice") I.meltIce(other, 32 * dt);
            else if (other.type === "crate" && Math.random() < dt * 3.5) I.igniteCrateAtWorld(other, b.x, b.y);
            else if (other.type === "tnt" && Math.random() < dt * 4) I.igniteTNT(other, 0.7);
          }
        }

        // 10. Smoking Dry Ice: frost puffs & chills touching toys!
        if (b.type === "dryice") {
          if (Math.random() < dt * 7.5) {
            world.particles.push({
              kind: "frost_flake",
              x: b.x + (Math.random() - 0.5) * 18,
              y: b.y - 8 + (Math.random() - 0.5) * 8,
              vx: (Math.random() - 0.5) * 18,
              vy: -12 - Math.random() * 14,
              life: 0.45 + Math.random() * 0.35,
              maxLife: 0.80,
              size: Math.random() < 0.45 ? 2 : 1,
            });
          }
        }

        // 11. Stuck C4 Pack: follow parent body seamlessly!
        if (b.type === "c4" && b.stickTarget) {
          const t = b.stickTarget;
          if (t.dead) {
            b.stickTarget = null;
            b.isSensor = false;
            I.wakeBody(b);
          } else {
            const c = Math.cos(t.angle);
            const s = Math.sin(t.angle);
            b.x = t.x + (b.stickOx * c - b.stickOy * s);
            b.y = t.y + (b.stickOx * s + b.stickOy * c);
            b.angle = t.angle + b.stickAngOff;
            b.vx = t.vx; b.vy = t.vy; b.omega = t.omega;
          }
        }

        // 12. Tesla Battery Cell: auto-powers nearby machines into Turbo Overdrive!
        if (b.type === "battery") {
          b.flameJetTimer = (b.flameJetTimer || 0) - dt;
          if (b.flameJetTimer <= 0) {
            b.flameJetTimer = 1.05;
            for (let j = 0; j < bodies.length; j++) {
              const other = bodies[j];
              if (other === b || other.dead) continue;
              const isMach =
                other.type === "fan" || other.type === "magnet" || other.type === "conveyor" ||
                other.type === "spinner" || other.type === "saw" || other.type === "wheel" ||
                other.type === "piston" || other.type === "turret";
              if (!isMach) continue;
              const d = Math.hypot(other.x - b.x, other.y - b.y);
              if (d > 142) continue;
              if (other.type === "fan") other.fanTurboTimer = Math.max(other.fanTurboTimer || 0, 2.2);
              else if (other.type === "magnet") other.magBoostTimer = Math.max(other.magBoostTimer || 0, 2.2);
              else other.turboTimer = Math.max(other.turboTimer || 0, 2.2);
              if (env && env.addArcVisual) env.addArcVisual(b.x, b.y - 6, other.x, other.y, 0.20);
            }
          }
        }

        // 13. Auto-Tracking Sentry Turret!
        if (b.type === "turret" && b.turretOn !== false) {
          let best = null, bestD = 265;
          for (let j = 0; j < bodies.length; j++) {
            const other = bodies[j];
            if (other === b || other.dead || other.isStatic || other.pinned || other.isSensor) continue;
            if (other.type === "turret_bolt" || other.type === "sand_grain" || other.type === "lava_drop" || other.type === "acid_drop") continue;
            const d = Math.hypot(other.x - b.x, other.y - b.y);
            if (d < bestD) { bestD = d; best = other; }
          }
          if (best) {
            const targetAng = Math.atan2(best.y - b.y, best.x - b.x);
            let diff = targetAng - (b.aimAngle || 0);
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            b.aimAngle = (b.aimAngle || 0) + diff * Math.min(1, dt * 8.5);

            b.cannonCooldown = (b.cannonCooldown || 0) - dt;
            if (b.cannonCooldown <= 0 && Math.abs(diff) < 0.28) {
              b.cannonCooldown = b.turboTimer > 0 ? 0.45 : 0.98;
              const ax = Math.cos(b.aimAngle), ay = Math.sin(b.aimAngle);
              spawnMegaBody("turret_bolt", b.x + ax * 18, b.y + ay * 18, {
                vx: ax * 540, vy: ay * 540, angle: b.aimAngle,
              });
              Sfx.play("clink", 0.36, 1.95 + Math.random() * 0.16);
            }
          }
        }

        // 14. High-Voltage Tesla Coil!
        if (b.type === "tesla") {
          b.cannonCooldown = (b.cannonCooldown || 0) - dt;
          if (b.cannonCooldown <= 0) {
            let best = null, bestD = 165;
            for (let j = 0; j < bodies.length; j++) {
              const other = bodies[j];
              if (other === b || other.dead || other.type === "tesla" || other.isSensor) continue;
              const d = Math.hypot(other.x - b.x, other.y - b.y);
              if (d < bestD) { bestD = d; best = other; }
            }
            if (best) {
              b.cannonCooldown = 1.25;
              const dx = best.x - b.x, dy = best.y - b.y;
              const dl = Math.hypot(dx, dy) || 1;
              world.zapBody(best, best.x, best.y, dx / dl, dy / dl, 0.72);
              if (env && env.addArcVisual) env.addArcVisual(b.x, b.y - 11, best.x, best.y, 0.24);
              Sfx.play("zap", 0.56, 1.15 + Math.random() * 0.18);
            } else {
              b.cannonCooldown = 0.45;
            }
          }
        }

        // 15. Hydraulic Piston Ram: rhythmic punch extending 0 -> 22 -> 0!
        if (b.type === "piston") {
          const speed = b.turboTimer > 0 ? 1.85 : 1.0;
          const prevPhase = b.pistonPhase || 0;
          const nextPhase = (prevPhase + dt * speed) % 1.4;
          b.pistonPhase = nextPhase;
          const prevExt = b.pistonExt || 0;
          if (nextPhase < 0.16) b.pistonExt = (nextPhase / 0.16) * 22;
          else if (nextPhase < 0.45) b.pistonExt = 22;
          else if (nextPhase < 0.90) b.pistonExt = 22 * (1 - (nextPhase - 0.45) / 0.45);
          else b.pistonExt = 0;

          // Punch phase!
          if (b.pistonExt > prevExt + 0.5) {
            const dx = Math.cos(b.angle || 0), dy = Math.sin(b.angle || 0);
            const tipX = b.x + dx * (14 + b.pistonExt);
            const tipY = b.y + dy * (14 + b.pistonExt);
            let punched = false;
            for (let j = 0; j < bodies.length; j++) {
              const other = bodies[j];
              if (other === b || other.dead || other.invMass === 0 || other.pinned || other.isSensor) continue;
              const rx = other.x - tipX, ry = other.y - tipY;
              const reach = (other.shape === "circle" ? other.r : Math.max(other.w, other.h) * 0.52) + 12;
              if (rx * rx + ry * ry <= reach * reach) {
                I.wakeBody(other);
                const punchSpd = b.turboTimer > 0 ? 590 : 455;
                other.vx = other.vx * 0.35 + dx * punchSpd;
                other.vy = other.vy * 0.35 + dy * punchSpd - 35;
                other.preVx = other.vx; other.preVy = other.vy;
                if (other.type === "noteblock") ringNoteBlock(other, 320);
                punched = true;
              }
            }
            if (punched) Sfx.play("iron", 0.52, 1.08 + Math.random() * 0.14);
          }
        }

        // 16. Neon Speed Boost Pad!
        if (b.type === "booster") {
          const dx = Math.cos(b.angle || 0), dy = Math.sin(b.angle || 0);
          const c = Math.cos(-(b.angle || 0)), s = Math.sin(-(b.angle || 0));
          for (let j = 0; j < bodies.length; j++) {
            const other = bodies[j];
            if (other === b || other.dead || other.invMass === 0 || other.pinned || other.isSensor) continue;
            const ox = other.x - b.x, oy = other.y - b.y;
            const lx = ox * c - oy * s;
            const ly = ox * s + oy * c;
            const padR = other.shape === "circle" ? other.r : Math.max(other.w, other.h) * 0.45;
            if (Math.abs(lx) <= 20 + padR * 0.5 && Math.abs(ly) <= 8 + padR * 0.6) {
              I.wakeBody(other);
              other.vx = dx * 680;
              other.vy = dy * 680;
              other.preVx = other.vx; other.preVy = other.vy;
              if (Math.random() < 0.35) emitSparkBurst(other.x, other.y, 2, "mega_spark", 35, 95, { color: "#48ffbe" });
            }
          }
        }

        // 17. Permanent Mini Gravity Orb (Attract / Repel)!
        if (b.type === "blackhole_gen") {
          world.applyGravityWell(b.x, b.y, 132, 640, dt, !!b.orbRepel);
        }

        // 18. Anti-Gravity Levitation Pad!
        if (b.type === "antigrav") {
          const upX = Math.sin(b.angle || 0);
          const upY = -Math.cos(b.angle || 0);
          const rtX = Math.cos(b.angle || 0);
          const rtY = Math.sin(b.angle || 0);
          for (let j = 0; j < bodies.length; j++) {
            const other = bodies[j];
            if (other === b || other.dead || other.invMass === 0 || other.pinned || other.isSensor) continue;
            const dx = other.x - b.x, dy = other.y - b.y;
            const along = dx * upX + dy * upY;
            const across = Math.abs(dx * rtX + dy * rtY);
            if (along > 0 && along < 175 && across < 24) {
              I.wakeBody(other);
              const fall = 1 - along / 175;
              const lift = world.gravity * (1.36 + 0.35 * fall);
              other.vx += upX * lift * dt;
              other.vy += upY * lift * dt;
              if (other.vy < -240) other.vy = -240;
            }
          }
        }

        // 19. Balance Seesaw: smooth angle limit ±0.65 rad!
        if (b.type === "seesaw") {
          const maxA = 0.65;
          if (b.angle > maxA) { b.angle = maxA; if (b.omega > 0) b.omega = -b.omega * 0.25; }
          if (b.angle < -maxA) { b.angle = -maxA; if (b.omega < 0) b.omega = -b.omega * 0.25; }
          b.omega -= b.angle * 0.85 * dt;
        }

        // 20. Spring-Loaded Trapdoor (`telepad`): opens under weight then snaps back shut!
        if (b.type === "telepad") {
          const minA = -0.04, maxA = 1.38;
          if (b.angle < minA) { b.angle = minA; if (b.omega < 0) b.omega = 0; }
          if (b.angle > maxA) { b.angle = maxA; if (b.omega > 0) b.omega = -b.omega * 0.2; }
          b.omega -= b.angle * 16 * dt;
          b.omega *= Math.exp(-3.5 * dt);
        }

        // 21. Wall Flamethrower: rhythmic 0.8s ON / 0.9s OFF jets of 2D fire!
        if (b.type === "flamethrower") {
          b.pistonPhase = ((b.pistonPhase || 0) + dt) % 1.75;
          const firing = b.pistonPhase < 0.82;
          b.flameJetTimer = firing ? 0.12 : 0;
          if (firing) {
            const dx = Math.cos(b.angle || 0), dy = Math.sin(b.angle || 0);
            const mx = b.x + dx * 16, my = b.y + dy * 16;
            if (world.onHeatEmit) {
              world.onHeatEmit(mx + dx * 10, my + dy * 10, 260, dx * 210, dy * 210 - 15);
            }
            world.applyFireImpulse(mx + dx * 34, my + dy * 34, dx * 320, dy * 320, 32, 3.2, dt);
            if (Math.random() < dt * 24) {
              world.particles.push({
                kind: "fire_spark", x: mx, y: my,
                vx: dx * (160 + Math.random() * 140) + (Math.random() - 0.5) * 40,
                vy: dy * (160 + Math.random() * 140) + (Math.random() - 0.5) * 40,
                life: 0.22 + Math.random() * 0.18, maxLife: 0.40, size: 1,
              });
            }
          }
        }

        // 22. Sub-projectile lifetime ticks (turret_bolt, lava_drop, acid_drop)
        if (b.type === "turret_bolt" || b.type === "lava_drop" || b.type === "acid_drop") {
          b.burnFuel = (b.burnFuel || 2) - dt;
          if (b.type === "lava_drop" && world.onHeatEmit && Math.random() < dt * 10) {
            world.onHeatEmit(b.x, b.y - 2, 165, 0, -18);
          }
          if (b.burnFuel <= 0) b.dead = true;
        }
      }
    }

    // ==================== WATER INTEGRATION HOOKS ====================

    function stepMegaWater(dt, waterAPI) {
      if (!waterAPI) return;
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (b.dead) continue;

        // Workshop Faucet pours steady stream of real Eulerian water!
        if (b.type === "faucet" && b.faucetOn !== false) {
          waterAPI.pourAt(b.x + 7, b.y + 8, dt * 0.95);
        }

        // Cast-Iron Drain removes surrounding water cleanly!
        if (b.type === "drain") {
          waterAPI.drainAt(b.x, b.y - 2, 22, dt);
        }

        // Molten Magma cools into Indestructible Volcanic Obsidian when submerged in Water!
        if (b.type === "magma" && waterAPI.isWaterAt(b.x, b.y)) {
          b.type = "obsidian";
          b.hp = 999999;
          b.maxHp = 999999;
          b.mass = 9.2;
          b.invMass = b.pinned ? 0 : 1 / 9.2;
          if (world.onSteam) {
            for (let s = 0; s < 5; s++) world.onSteam(b.x + (Math.random() - 0.5) * 18, b.y - 10);
          }
          Sfx.play("fire_whoosh", 0.56, 1.55);
          Sfx.play("iron", 0.42, 0.72);
        }

        // Molten Lava drop cools into a sand/stone pebble in Water!
        if (b.type === "lava_drop" && waterAPI.isWaterAt(b.x, b.y)) {
          b.dead = true;
          if (world.onSteam) world.onSteam(b.x, b.y - 4);
        }

        // Burning Coal boils water & steams out!
        if (b.type === "charcoal" && b.onFire && waterAPI.isWaterAt(b.x, b.y)) {
          b.onFire = false;
          b.burnFuel = 0;
          if (world.onSteam) {
            world.onSteam(b.x - 4, b.y - 8);
            world.onSteam(b.x + 4, b.y - 8);
          }
          Sfx.play("fire_whoosh", 0.32, 1.72);
        }

        // Dry Ice fumes heavily in Water and freezes adjacent Water into real Ice!
        if (b.type === "dryice" && waterAPI.isWaterAt(b.x, b.y)) {
          if (world.onSteam && Math.random() < dt * 22) {
            world.onSteam(b.x + (Math.random() - 0.5) * 18, b.y - 10);
          }
          b.meltAccum = (b.meltAccum || 0) + dt;
          if (b.meltAccum >= 1.35) {
            b.meltAccum = 0;
            waterAPI.drainAt(b.x, b.y, 18, 0.45);
            I.addBody({
              type: "ice", shape: "box",
              x: b.x + (Math.random() < 0.5 ? -24 : 24),
              y: b.y - 6, w: 28, h: 28, mass: 1.9, hp: 160, restitution: 0.12, friction: 0.04,
            });
            Sfx.play("clink", 0.45, 1.85);
          }
        }
      }
    }

    // ==================== GRAB-CLICK TOGGLE & INTERACTION ====================

    function handleGrabClick(b) {
      if (!b || b.dead) return false;
      if (b.type === "faucet") {
        b.faucetOn = b.faucetOn === false;
        Sfx.play("clink", 0.42, b.faucetOn ? 1.45 : 0.92);
        return true;
      }
      if (b.type === "turret") {
        b.turretOn = b.turretOn === false;
        Sfx.play("clink", 0.42, b.turretOn ? 1.65 : 0.85);
        return true;
      }
      if (b.type === "blackhole_gen") {
        b.orbRepel = !b.orbRepel;
        Sfx.play("spring", 0.50, b.orbRepel ? 1.55 : 0.72);
        return true;
      }
      if (b.type === "rocket") {
        launchRocket(b);
        return true;
      }
      if (b.type === "noteblock") {
        ringNoteBlock(b, 260);
        return true;
      }
      return false;
    }

    // ==================== CLONE HELPER (for Clone Wand Power) ====================

    function cloneBody(src, spawnClassicFn) {
      if (!src || src.dead || src.type === "portal" || src.ragdollId) return null;
      const nx = Math.min(world.width - 24, Math.max(24, src.x + 28));
      const ny = Math.max(24, src.y - 10);
      let copy = null;
      if (window.MegaCatalog && window.MegaCatalog.BY_ID[src.type]) {
        copy = spawnMegaBody(src.type, nx, ny, {
          angle: src.angle,
          sizeScale: src.sizeScale,
          gravFlip: src.gravFlip,
          driveDir: src.driveDir,
          turretOn: src.turretOn,
          faucetOn: src.faucetOn,
          orbRepel: src.orbRepel,
          pinned: src.pinned,
        });
      } else if (spawnClassicFn) {
        copy = spawnClassicFn(src.type, nx, ny, src);
        if (copy && src.sizeScale && Math.abs(src.sizeScale - 1) > 0.02) {
          world.resizeBody(copy, src.sizeScale);
        }
        if (copy && src.gravFlip) copy.gravFlip = true;
      }
      if (copy) {
        copy.vy = -85;
        copy.vx = 45;
        I.wakeBody(copy);
        emitSparkBurst(copy.x, copy.y, 12, "mega_spark", 35, 110, { color: "#48f4ff" });
        Sfx.play("spring", 0.52, 1.72);
      }
      return copy;
    }

    // Register hooks on world!
    world.megaHooks = {
      onContact,
      onWallHit,
      onZap,
      onFireHit,
      onBlast,
      onEarthquake,
      onStep,
    };

    return {
      spawnMegaBody,
      stepMegaWater,
      handleGrabClick,
      detonateAllC4,
      triggerSonicShockwave,
      triggerNukeBlast,
      corrodeBody,
      applyHeatContact,
      launchRocket,
      explodeRocket,
      detonateOilBarrel,
      detonateNuke,
      detonateCluster,
      igniteCharcoal,
      ringNoteBlock,
      shatterPotion,
      hatchEgg,
      damageGeode,
      crumbleSandblock,
      cloneBody,
      emitSparkBurst,
    };
  }

  return { install };
})();
