// Catalog of 50 Unique New Pixel Toybox Additions (Waves 4-Mega Expansion!)
// Organized cleanly across OBJECTS (12), BLOCKS (12), STRUCTURES (14), and POWERS (12) = 50 total.

window.MegaCatalog = (() => {
  const ITEMS = [
    // ==================== OBJECTS (12) ====================
    { id: "anvil",     name: "Anvil",      cat: "objects",    mode: "place", title: "Ultra-heavy cast-iron Blacksmith Anvil — crushes pots, glass, crates & sends dust shockwaves on hard landings!" },
    { id: "plane",     name: "Paper Jet",  cat: "objects",    mode: "place", title: "Aerodynamic Paper Airplane — glides on real lift physics, rides Wind & Fans, turns into a flaming glider in fire!" },
    { id: "duck",      name: "Duck",       cat: "objects",    mode: "place", title: "Squeaky floating Rubber Duck — self-rights and actively paddles across Water!" },
    { id: "potion",    name: "Potion",     cat: "objects",    mode: "place", title: "Glowing Alchemical Flask — glass bottle with sloshing elixir; shatters to enlarge & super-bounce nearby toys!" },
    { id: "wheel",     name: "Wheel",      cat: "objects",    mode: "place", title: "Motorized self-driving Wheel — climbs ramps & rolls on its own! Scroll flips direction; Lightning = Turbo!" },
    { id: "rocket",    name: "Rocket",     cat: "objects",    mode: "aim",   title: "Firework Bottle Rocket — click/drag to aim! Ignite with Fire/Laser/Lightning or Grab-click to launch & burst!" },
    { id: "nuke",      name: "Mini Nuke",  cat: "objects",    mode: "place", title: "Colossal Mini Nuke — fire, lightning, laser, or hard slam triggers a massive mushroom-cloud blast!" },
    { id: "cluster",   name: "Cluster",    cat: "objects",    mode: "place", title: "Brass Cluster Bomb — bursts into 6 live bouncing mini-bomblets that carpet-bomb the room!" },
    { id: "egg",       name: "Egg",        cat: "objects",    mode: "place", title: "Mystery Egg — breaks gently on impact and hatches a random surprise toy!" },
    { id: "lantern",   name: "Lantern",    cat: "objects",    mode: "place", title: "Warm Brass Glow Lantern — casts dynamic Bayer-dithered light wherever you carry or hang it!" },
    { id: "gyro",      name: "Gyro Top",   cat: "objects",    mode: "place", title: "Spinning Brass Gyroscope Top — balances upright on its tip and throws sparks on impact!" },
    { id: "ufo",       name: "Mini UFO",   cat: "objects",    mode: "place", title: "Hovering Saucer UFO — hovers in mid-air with a green tractor beam lifting objects underneath! Zap to crash!" },

    // ==================== BLOCKS (12) ====================
    { id: "geode",      name: "Geode",      cat: "blocks", mode: "place", title: "Amethyst Crystal Geode — rough stone shell cracks open to reveal glowing purple crystals & shatters into gems!" },
    { id: "honey",      name: "Honey",      cat: "blocks", mode: "place", title: "Sticky Golden Honey Block — clings to & slows objects touching it! Washes loose in Water." },
    { id: "obsidian",   name: "Obsidian",   cat: "blocks", mode: "place", title: "Indestructible Volcanic Obsidian — immune to TNT, Nukes, Fire & Acid, and reflects Lasers!" },
    { id: "charcoal",   name: "Coal",       cat: "blocks", mode: "place", title: "Furnace Coal Block — ignites and burns red-hot for 45s, melting Ice & boiling Water!" },
    { id: "oilbarrel",  name: "Oil Drum",   cat: "blocks", mode: "place", title: "Hazard Oil Barrel — rolls heavily and explodes into a blazing 14-bolt oil slick when breached!" },
    { id: "magma",      name: "Magma",      cat: "blocks", mode: "place", title: "Molten Magma Block — glows hot, ignites crates/TNT, melts Ice, and cools into Obsidian in Water!" },
    { id: "sandblock",  name: "Sandstone",  cat: "blocks", mode: "place", title: "Fragile Sandstone Block — crumbles into 14 bouncing sand grains on moderate bumps or Earthquakes!" },
    { id: "prism",      name: "Prism",      cat: "blocks", mode: "place", title: "Optical Rainbow Prism — splits Laser beams into 3 simultaneous Red, Green & Cyan beams!" },
    { id: "dryice",     name: "Dry Ice",    cat: "blocks", mode: "place", title: "Smoking Dry Ice Block — chills nearby objects, freezes adjacent Water into Ice, fumes in Water!" },
    { id: "c4",         name: "C4 Pack",    cat: "blocks", mode: "place", title: "Sticky Remote C4 — sticks to walls, crates & dummies! Right-click with C4 to detonate ALL charges!" },
    { id: "noteblock",  name: "Note Block", cat: "blocks", mode: "place", title: "Tuned Marimba Note Block — rings out real musical notes pitched by height when struck! Build pixel songs!" },
    { id: "battery",    name: "Battery",    cat: "blocks", mode: "place", title: "Tesla Battery Cell — auto-zaps nearby Fans, Magnets, Spinners & Conveyors into Turbo! EMP blast if smashed!" },

    // ==================== STRUCTURES (14) ====================
    { id: "turret",        name: "Turret",    cat: "structures", mode: "place", title: "Auto-Tracking Sentry Turret — locks onto nearby toys/dummies and fires energy bolts! Grab-click toggles ON/OFF." },
    { id: "tesla",         name: "Tesla Coil",cat: "structures", mode: "place", title: "High-Voltage Tesla Coil — periodically arcs lightning onto nearby toys, water & machines!" },
    { id: "saw",           name: "Buzzsaw",   cat: "structures", mode: "place", title: "Spinning Circular Sawblade — chips crates, shatters pots/glass/ice, splits slime & throws metal sparks!" },
    { id: "piston",        name: "Piston",    cat: "structures", mode: "aim",   title: "Hydraulic Piston Ram — click/drag to aim! Rhythmic punch slams objects; Lightning = Rapid-Fire!" },
    { id: "booster",       name: "Boost Pad", cat: "structures", mode: "aim",   title: "Neon Speed Boost Pad — click/drag to aim! Rockets anything crossing it at 680 px/s!" },
    { id: "blackhole_gen", name: "Grav Orb",  cat: "structures", mode: "place", title: "Mini Gravity Orb — permanent local orbit well! Grab-click or zap to flip Attract <-> Repel!" },
    { id: "antigrav",      name: "Lift Pad",  cat: "structures", mode: "place", title: "Anti-Gravity Levitation Pad — projects an upward turquoise beam floating objects & Dummies skyward!" },
    { id: "trampoline",    name: "Trampoline",cat: "structures", mode: "place", title: "Wide Elastic Trampoline — rebounds anything 1.35x higher without breaking Pots or Glass!" },
    { id: "pendulum",      name: "Pendulum",  cat: "structures", mode: "place", title: "Wrecking Ball Pendulum — ceiling-anchored iron wrecking ball on a real swinging chain!" },
    { id: "seesaw",        name: "Seesaw",    cat: "structures", mode: "place", title: "Balance Seesaw — center-pivoted catapult plank! Drop weight on one end to launch the other!" },
    { id: "flamethrower",  name: "Flame Jet", cat: "structures", mode: "aim",   title: "Wall Flamethrower — click/drag to aim! Blasts rhythmic jets of 2D fire, igniting crates & melting Ice!" },
    { id: "faucet",        name: "Faucet",    cat: "structures", mode: "place", title: "Workshop Water Faucet — pours continuous real Water! Click with Grab (1) to toggle valve ON/OFF." },
    { id: "drain",         name: "Drain",     cat: "structures", mode: "place", title: "Cast-Iron Water Drain — continuously drains surrounding Water to control pool levels!" },
    { id: "telepad",       name: "Trapdoor",  cat: "structures", mode: "place", title: "Spring-Loaded Trapdoor — hinged floor panel that swings open under weight then snaps back shut!" },

    // ==================== POWERS (12) ====================
    { id: "meteor",       name: "Meteor",     cat: "powers", mode: "power", title: "Meteor Strike — click & drag to aim a blazing molten meteor screaming down from the sky!" },
    { id: "tornado",      name: "Tornado",    cat: "powers", mode: "power", title: "Roaming Tornado — click to summon a wandering dust-devil funnel sucking up objects, water & fire!" },
    { id: "acid",         name: "Acid",       cat: "powers", mode: "power", title: "Corrosive Acid Spray — hold LMB to spray bubbling acid dissolving crates, iron, glass, ice & rocks!" },
    { id: "lava_power",   name: "Lava",       cat: "powers", mode: "power", title: "Molten Lava Pour — hold LMB to pour glowing lava drops that ignite crates & harden in Water!" },
    { id: "shockwave",    name: "Shockwave",  cat: "powers", mode: "power", title: "Sonic Shockwave — click or hold to charge an expanding sonic ring blasting everything outward!" },
    { id: "timewarp",     name: "Stasis",     cat: "powers", mode: "power", title: "Time Freeze Bubble — hold LMB to freeze everything inside the dome in mid-air while outside keeps moving!" },
    { id: "shrink_grow",  name: "Size Ray",   cat: "powers", mode: "power", title: "Size Ray — Left-click ENLARGES any object (up to 2.4x mass & size), Right-click SHRINKS it!" },
    { id: "clone_ray",    name: "Clone",      cat: "powers", mode: "power", title: "Clone Wand — click any object to duplicate it live with its exact size, color & angle!" },
    { id: "paint_gun",    name: "Fireworks",  cat: "powers", mode: "power", title: "Firework Launcher — click anywhere to launch a screaming skyrocket bursting into colorful pixel stars!" },
    { id: "gravity_flip", name: "Anti-Grav",  cat: "powers", mode: "power", title: "Anti-Grav Brush — LMB makes any object permanently float/reverse gravity; RMB restores normal gravity!" },
    { id: "chain_link",   name: "Chain",      cat: "powers", mode: "power", title: "Steel Chain Tool — click & drag between ANY two objects (or wall to object) to link them with a swinging chain!" },
    { id: "nuke_strike",  name: "Ion Cannon", cat: "powers", mode: "power", title: "Orbital Ion Cannon — click anywhere to lock on & fire a massive vertical orbital beam from space!" },
  ];

  const BY_ID = Object.create(null);
  const PLACE_SET = new Set();
  const AIM_SET = new Set();
  const POWER_SET = new Set();
  const RMB_EXEMPT_SET = new Set(["c4", "shrink_grow", "gravity_flip", "shockwave", "timewarp", "acid", "lava_power"]);

  for (const item of ITEMS) {
    BY_ID[item.id] = item;
    if (item.mode === "place") PLACE_SET.add(item.id);
    else if (item.mode === "aim") AIM_SET.add(item.id);
    else if (item.mode === "power") POWER_SET.add(item.id);
  }

  function injectSidebarButtons() {
    const grids = {
      objects: document.getElementById("grid-objects"),
      blocks: document.getElementById("grid-blocks"),
      structures: document.getElementById("grid-structures"),
      powers: document.getElementById("grid-powers"),
    };
    for (const item of ITEMS) {
      const grid = grids[item.cat];
      if (!grid) continue;
      const btn = document.createElement("button");
      btn.className = "tool-btn";
      btn.dataset.tool = item.id;
      btn.dataset.cat = item.cat;
      btn.dataset.name = item.name.toLowerCase();
      btn.title = item.title;
      btn.innerHTML =
        `<canvas class="tool-icon" width="24" height="24" data-icon="${item.id}"></canvas>` +
        `<span>${item.name}</span>`;
      grid.appendChild(btn);
    }

    // Tag existing static buttons with data-name for live search
    document.querySelectorAll("#sidebar-scroll .tool-btn").forEach((btn) => {
      if (!btn.dataset.name) {
        const sp = btn.querySelector("span");
        btn.dataset.name = (sp ? sp.textContent : btn.dataset.tool || "").toLowerCase();
      }
    });

    // Wire Category Filter tabs + live Search bar
    const searchEl = document.getElementById("tool-search");
    const catBtns = document.querySelectorAll(".cat-tab");
    let activeCat = "all";

    function applyFilter() {
      const q = searchEl ? searchEl.value.trim().toLowerCase() : "";
      document.querySelectorAll("#sidebar-scroll .sidebar-section[data-sec]").forEach((sec) => {
        const secCat = sec.dataset.sec;
        const catMatch = activeCat === "all" || activeCat === secCat;
        if (!catMatch && !q) {
          sec.style.display = "none";
          return;
        }
        let visibleBtns = 0;
        sec.querySelectorAll(".tool-btn").forEach((btn) => {
          const hay = (btn.dataset.name || "") + " " + (btn.dataset.tool || "") + " " + (btn.title || "").toLowerCase();
          const show = (catMatch || !!q) && (!q || hay.includes(q));
          btn.style.display = show ? "" : "none";
          if (show) visibleBtns++;
        });
        sec.style.display = visibleBtns > 0 ? "" : "none";
      });
    }

    catBtns.forEach((cb) => {
      cb.addEventListener("click", () => {
        activeCat = cb.dataset.cat;
        catBtns.forEach((b) => b.classList.toggle("active", b === cb));
        applyFilter();
      });
    });
    if (searchEl) {
      searchEl.addEventListener("input", applyFilter);
      searchEl.addEventListener("keydown", (e) => e.stopPropagation());
    }
  }

  return {
    ITEMS,
    BY_ID,
    PLACE_SET,
    AIM_SET,
    POWER_SET,
    RMB_EXEMPT_SET,
    injectSidebarButtons,
  };
})();
