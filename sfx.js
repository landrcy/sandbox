// Real CC0 Foley audio player using HTML5 <audio> with velocity-scaled material tiers
// Sources: OpenGameArt CC0 (75 Breaking/Falling/Hit SFX, 100 CC0 SFX, Fireball 01, Fireplace Loop, Rumble)

window.Sfx = (() => {
  const GROUPS = {
    // Tier 1: Delicate falling ceramic shard debris (tiny quiet ticks)
    shard:       { files: ["sounds/shard_1.ogg", "sounds/shard_2.ogg", "sounds/shard_3.ogg"], poolPerFile: 2, minGap: 60 },
    // Tier 2: Soft rubbery bouncy ball
    bounce:      { files: ["sounds/bounce_3.ogg", "sounds/bounce_4.ogg", "sounds/bounce_1.ogg"], poolPerFile: 3, minGap: 45 },
    // Tier 3: Intact ceramic pot knock/clink
    clink:       { files: ["sounds/clink_1.ogg", "sounds/clink_2.ogg", "sounds/clink_3.ogg"], poolPerFile: 3, minGap: 55 },
    // Tier 4: Wooden crate knock & break
    wood:        { files: ["sounds/wood_1.ogg", "sounds/wood_2.ogg"], poolPerFile: 3, minGap: 55 },
    wood_break:  { files: ["sounds/wood_break.ogg"], poolPerFile: 2, minGap: 80 },
    // Tier 5: Heavy iron block clang
    iron:        { files: ["sounds/iron_1.ogg", "sounds/iron_2.ogg"], poolPerFile: 2, minGap: 65 },
    // Tier 6: Ceramic pot shatter
    shatter:     { files: ["sounds/shatter_1.ogg", "sounds/shatter_2.ogg", "sounds/shatter_3.ogg", "sounds/shatter_4.ogg"], poolPerFile: 2, minGap: 70 },
    // Spring pad & lamp switch
    spring:      { files: ["sounds/spring_1.ogg", "sounds/spring_2.ogg"], poolPerFile: 2, minGap: 90 },
    switch:      { files: ["sounds/switch_1.ogg", "sounds/switch_2.ogg"], poolPerFile: 2, minGap: 60 },
    // Fire whoosh, rumble, and wood ignite
    fire_whoosh: { files: ["sounds/fire_whoosh.wav"], poolPerFile: 3, minGap: 280 },
    fire_rumble: { files: ["sounds/fire_rumble.mp3"], poolPerFile: 2, minGap: 240 },
    fire_ignite: { files: ["sounds/fire_ignite.ogg"], poolPerFile: 2, minGap: 200 },
  };

  let muted = false;
  let unlocked = false;
  const pools = {};
  const lastPlayed = {};

  for (const [name, cfg] of Object.entries(GROUPS)) {
    const entries = [];
    for (const src of cfg.files) {
      for (let i = 0; i < cfg.poolPerFile; i++) {
        const el = new Audio(src);
        el.preload = "auto";
        el.preservesPitch = false;
        el.mozPreservesPitch = false;
        el.webkitPreservesPitch = false;
        entries.push(el);
      }
    }
    pools[name] = { entries };
    lastPlayed[name] = 0;
  }

  // Ambient continuous fire crackle/roar loop (scales dynamically with live heat/fire!)
  const fireLoop = new Audio("sounds/fire_loop.wav");
  fireLoop.loop = true;
  fireLoop.volume = 0;
  let fireLoopActive = false;

  function unlock() {
    unlocked = true;
  }

  function updateFireAmbience(intensity, dt = 0.016) {
    if (muted || !unlocked) {
      if (fireLoopActive) {
        fireLoop.pause();
        fireLoopActive = false;
      }
      return;
    }
    const targetVol = Math.max(0, Math.min(0.42, intensity * 0.42));
    const lerp = 1 - Math.exp(-8 * dt);
    if (targetVol > 0.015) {
      if (!fireLoopActive) {
        const p = fireLoop.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
        fireLoopActive = true;
      }
      fireLoop.volume += (targetVol - fireLoop.volume) * lerp;
    } else if (fireLoopActive) {
      fireLoop.volume *= Math.exp(-9 * dt);
      if (fireLoop.volume < 0.01) {
        fireLoop.pause();
        fireLoopActive = false;
      }
    }
  }

  function play(name, volume = 0.7, playbackRate = 1.0) {
    if (muted || volume <= 0.01) return;
    const cfg = GROUPS[name];
    const group = pools[name];
    if (!cfg || !group) return;

    const now = performance.now();
    if (now - lastPlayed[name] < cfg.minGap) return;
    lastPlayed[name] = now;

    const n = group.entries.length;
    const start = Math.floor(Math.random() * n);
    let el = group.entries[start];
    for (let k = 0; k < n; k++) {
      const candidate = group.entries[(start + k) % n];
      if (candidate.paused || candidate.ended) {
        el = candidate;
        break;
      }
    }

    try {
      el.pause();
      el.currentTime = 0;
      el.volume = Math.max(0, Math.min(1, volume));
      el.playbackRate = Math.max(0.7, Math.min(2.2, playbackRate));
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (_) {}
  }

  function toggleMute() {
    muted = !muted;
    if (muted && fireLoopActive) {
      fireLoop.pause();
      fireLoopActive = false;
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  return { unlock, play, updateFireAmbience, toggleMute, isMuted };
})();
