"use strict";

/**
 * GalleonDoors — Power-Gated Auxiliary Bulkhead Doors.
 *
 * Three heavy submarine-grade bronze & iron doors partition the sunken galleon:
 *   1. Stern Vault Door   (stern-door)   — req 40% Stern Bank OR 30% diver CELL
 *   2. Gun Deck Bulkhead  (gundeck-door) — req 60% Main Bank  OR 35% diver CELL
 *   3. Core Chamber Seal  (hold-door)    — req 80% Bow Bank   OR 45% diver CELL
 *
 * Features:
 *   - Animated twin-leaf hydraulic sliding geometry with glowing status pips
 *   - Faint copper power-feed wires connecting each bank -> its bulkhead door
 *   - Physical diver barrier when closed/locked (with bump spark ripple)
 *   - Persistent unlocked/open states saved in localStorage
 *   - Bubbles & warm light spill erupting as doors unseal
 */
window.GalleonDoors = (() => {
  const STORAGE_KEY = "galleon-thermopile-doors-v1";
  const INTERACT_RANGE = 68;

  function createDefaultDoors() {
    return [
      {
        id: "stern-door",
        label: "Stern Vault",
        short: "Stern",
        bankId: "stern",
        bankReq: 40,
        cellCost: 30,
        lx: -132,
        ly: -64,
        halfH: 20,
        // Power wire polyline from Stern Bank (-216, -56)
        wire: [
          [-216, -56],
          [-182, -46],
          [-132, -46],
        ],
        unlocked: false,
        isOpen: false,
        openProgress: 0, // 0 closed .. 1 open
        bumpFlash: 0,
        powered: false,
        powerRatio: 0,
      },
      {
        id: "gundeck-door",
        label: "Gun Deck Seal",
        short: "Gun",
        bankId: "main",
        bankReq: 60,
        cellCost: 35,
        lx: -82,
        ly: -24,
        halfH: 20,
        wire: [
          [24, -18],
          [-28, -42],
          [-82, -42],
        ],
        unlocked: false,
        isOpen: false,
        openProgress: 0,
        bumpFlash: 0,
        powered: false,
        powerRatio: 0,
      },
      {
        id: "hold-door",
        label: "Core Chamber",
        short: "Core",
        bankId: "bow",
        bankReq: 80,
        cellCost: 45,
        lx: 14,
        ly: 20,
        halfH: 22,
        wire: [
          [186, -74],
          [174, 4],
          [14, 4],
        ],
        unlocked: false,
        isOpen: false,
        openProgress: 0,
        bumpFlash: 0,
        powered: false,
        powerRatio: 0,
      },
    ];
  }

  function loadSaved() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveState(ds) {
    try {
      const data = ds.doors.map((d) => ({
        id: d.id,
        unlocked: d.unlocked,
        isOpen: d.isOpen,
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage errors
    }
  }

  function createState() {
    const doors = createDefaultDoors();
    const saved = loadSaved();
    if (Array.isArray(saved)) {
      for (const s of saved) {
        const d = doors.find((x) => x.id === s.id);
        if (!d) continue;
        if (s.unlocked) {
          d.unlocked = true;
          d.isOpen = Boolean(s.isOpen);
          d.openProgress = d.isOpen ? 1 : 0;
        }
      }
    }

    return {
      doors,
      nearDoor: null,
      bubbles: [],
    };
  }

  function getDoor(ds, id) {
    return ds.doors.find((d) => d.id === id) || null;
  }

  function getNearestDoor(ds, lx, ly, maxDist = INTERACT_RANGE) {
    let best = null;
    let bestD = maxDist;
    for (const d of ds.doors) {
      const dist = Math.hypot(lx - d.lx, ly - d.ly);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  }

  function spawnDoorBubbles(ds, lx, ly, count) {
    for (let i = 0; i < count; i++) {
      if (ds.bubbles.length > 48) ds.bubbles.shift();
      ds.bubbles.push({
        lx: lx + (Math.random() - 0.5) * 10,
        ly: ly + (Math.random() - 0.5) * 28,
        vx: (Math.random() - 0.5) * 18,
        vy: -18 - Math.random() * 26,
        r: 1.5 + Math.random() * 2.8,
        age: 0,
        life: 1.1 + Math.random() * 0.9,
      });
    }
  }

  /**
   * Attempts to unlock/toggle a door:
   *  - If already unlocked: smoothly toggles open <-> closed
   *  - If ship bank meets requirement (or total reserve >= 200): unlocks & opens free!
   *  - Else if diver portable CELL >= cellCost: spends cell charge to override-unlock & open!
   *  - Else flashes bump warning & fires 'locked' callback.
   */
  function interactDoor(ds, door, harvest, onEvent) {
    if (!door) return { ok: false, reason: "missing" };

    if (door.unlocked) {
      door.isOpen = !door.isOpen;
      spawnDoorBubbles(ds, door.lx, door.ly, 8);
      saveState(ds);
      if (typeof onEvent === "function") onEvent(door.isOpen ? "open" : "close", door);
      return { ok: true, action: door.isOpen ? "open" : "close" };
    }

    if (door.powered) {
      door.unlocked = true;
      door.isOpen = true;
      spawnDoorBubbles(ds, door.lx, door.ly, 14);
      saveState(ds);
      if (typeof onEvent === "function") onEvent("unlock", door);
      return { ok: true, action: "unlock" };
    }

    if (harvest && window.GalleonHarvest && window.GalleonHarvest.spendCharge(harvest, door.cellCost)) {
      door.unlocked = true;
      door.isOpen = true;
      spawnDoorBubbles(ds, door.lx, door.ly, 16);
      saveState(ds);
      if (typeof onEvent === "function") onEvent("override", door);
      return { ok: true, action: "override" };
    }

    door.bumpFlash = 1;
    if (typeof onEvent === "function") onEvent("locked", door);
    return { ok: false, reason: "locked" };
  }

  function update(ds, dt, env) {
    const { diver, storage, tf, screenToShip, shipToScreen } = env;

    // 1. Evaluate power status against shipboard Accumulator Banks
    const totalReserve = storage ? storage.totalStored : 0;
    for (const d of ds.doors) {
      let bankLevel = 0;
      if (storage && window.GalleonStorage) {
        const b = window.GalleonStorage.getBank(storage, d.bankId);
        bankLevel = b ? b.level : 0;
      }
      d.powerRatio = Math.max(
        Math.min(1, bankLevel / d.bankReq),
        Math.min(1, totalReserve / 200)
      );
      d.powered = d.unlocked || bankLevel >= d.bankReq || totalReserve >= 200;

      // Smooth hydraulic sliding animation
      const target = d.isOpen ? 1 : 0;
      d.openProgress += (target - d.openProgress) * (1 - Math.exp(-dt * 4.5));
      d.bumpFlash = Math.max(0, d.bumpFlash - dt * 2.8);
    }

    // 2. Nearest door detection + physical barrier when closed inside ship
    if (diver && screenToShip && shipToScreen && tf) {
      const dl = screenToShip(diver.x, diver.y, tf);
      ds.nearDoor = getNearestDoor(ds, dl.x, dl.y, INTERACT_RANGE);

      for (const d of ds.doors) {
        if (d.openProgress > 0.55) continue;
        // Check vertical overlap with bulkhead door slab
        if (dl.y > d.ly - d.halfH && dl.y < d.ly + d.halfH) {
          const dx = dl.x - d.lx;
          if (Math.abs(dx) < 16) {
            const side = dx >= 0 ? 1 : -1;
            const pushedLocalX = d.lx + side * 16.5;
            const worldP = shipToScreen(pushedLocalX, dl.y, tf);
            diver.x = worldP.x;
            if (Math.sign(diver.vx) !== side) {
              if (Math.abs(diver.vx) > 35 && d.bumpFlash < 0.2) {
                d.bumpFlash = 0.85;
              }
              diver.vx *= -0.15;
            }
          }
        }
      }
    } else {
      ds.nearDoor = null;
    }

    // 3. Update trapped door bubbles
    for (let i = ds.bubbles.length - 1; i >= 0; i--) {
      const b = ds.bubbles[i];
      b.age += dt;
      b.lx += (b.vx + Math.sin(b.age * 6 + i) * 5) * dt;
      b.ly += b.vy * dt;
      if (b.age >= b.life) ds.bubbles.splice(i, 1);
    }
  }

  /**
   * Renders auxiliary bulkhead doors, power conduits from banks, status pips,
   * and diegetic [E] prompts inside the galleon's transformed coordinate space.
   */
  function drawDoors(ctx, ds, t, interiorAlpha, harvest) {
    const vis = Math.max(0.22, interiorAlpha);
    ctx.save();

    // 1. Power-feed conduit wires linking Accumulator Banks -> Doors
    for (const d of ds.doors) {
      if (!d.wire || d.wire.length < 2) continue;
      ctx.save();
      ctx.globalAlpha = vis * 0.72;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#10222c";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(d.wire[0][0], d.wire[0][1]);
      for (let i = 1; i < d.wire.length; i++) ctx.lineTo(d.wire[i][0], d.wire[i][1]);
      ctx.stroke();

      ctx.strokeStyle = d.unlocked
        ? "rgba(116, 234, 248, 0.75)"
        : d.powered
        ? `rgba(255, 198, 96, ${0.55 + 0.35 * Math.sin(t * 4.5)})`
        : `rgba(182, 92, 62, ${0.22 + d.powerRatio * 0.4})`;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Heavy twin-leaf hydraulic sliding bulkhead doors
    for (const d of ds.doors) {
      const isNear = ds.nearDoor && ds.nearDoor.id === d.id;
      const open = d.openProgress;
      const leafH = d.halfH * (1 - open * 0.86);

      ctx.save();
      ctx.translate(d.lx, d.ly);
      ctx.globalAlpha = d.id === "stern-door" ? Math.max(0.75, interiorAlpha) : vis;

      // Ambient glow spill when open or bump-flashed
      if (open > 0.12 || d.bumpFlash > 0.05) {
        const col = d.bumpFlash > 0.05
          ? "248, 92, 74"
          : d.id === "hold-door"
          ? "255, 186, 86"
          : "118, 232, 248";
        const a = d.bumpFlash > 0.05 ? d.bumpFlash * 0.55 : open * 0.34;
        const gg = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
        gg.addColorStop(0, `rgba(${col}, ${a})`);
        gg.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
      }

      // Armored door frame jambs
      ctx.fillStyle = "#0e1d26";
      ctx.fillRect(-6, -d.halfH - 2, 12, 4);
      ctx.fillRect(-6, d.halfH - 2, 12, 4);

      // Upper & lower sliding armored bulkhead leaves
      if (leafH > 1.2) {
        const leafColor = d.bumpFlash > 0.1 ? "#4c2220" : d.unlocked ? "#18323e" : "#162129";
        ctx.fillStyle = leafColor;
        // Top leaf slides upward
        ctx.fillRect(-4.5, -d.halfH, 9, leafH);
        // Bottom leaf slides downward
        ctx.fillRect(-4.5, d.halfH - leafH, 9, leafH);

        // Riveted brass seal bar across seam
        const seamCol = d.bumpFlash > 0.1
          ? "#ff7a66"
          : d.unlocked
          ? "#72e6f6"
          : d.powered
          ? "#f8c064"
          : "#8f5446";
        ctx.strokeStyle = seamCol;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-4.5, -d.halfH, 9, leafH);
        ctx.strokeRect(-4.5, d.halfH - leafH, 9, leafH);

        // Central lock indicator gem when closed
        if (open < 0.25) {
          ctx.fillStyle = seamCol;
          ctx.beginPath();
          ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3 diegetic power-requirement status pips above door frame
      const filledPips = d.unlocked ? 3 : Math.floor(d.powerRatio * 3.01);
      for (let i = 0; i < 3; i++) {
        const px = -6 + i * 6;
        const py = -d.halfH - 6;
        const lit = i < filledPips;
        ctx.fillStyle = !lit
          ? "rgba(62, 82, 94, 0.55)"
          : d.unlocked
          ? "#76ecff"
          : d.powered
          ? "#ffd078"
          : "#f08652";
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Diegetic prompt when diver swims close
      if (isNear) {
        const bob = Math.sin(t * 4) * 1.6;
        const canOverride = harvest && harvest.stored >= d.cellCost;
        let prompt;
        let strokeCol;
        if (d.unlocked) {
          prompt = d.isOpen ? "[E] CLOSE" : "[E] OPEN";
          strokeCol = "rgba(116, 232, 248, 0.8)";
        } else if (d.powered) {
          prompt = "[E] UNLOCK";
          strokeCol = "rgba(255, 206, 108, 0.85)";
        } else if (canOverride) {
          prompt = `[E] OVERRIDE -${d.cellCost}%`;
          strokeCol = "rgba(255, 186, 86, 0.82)";
        } else {
          prompt = `NEED ${d.bankReq}% ${d.short.toUpperCase()}`;
          strokeCol = "rgba(238, 102, 82, 0.78)";
        }

        ctx.font = "600 7.5px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const pw = ctx.measureText(prompt).width + 10;
        const py = -d.halfH - 18 + bob;
        ctx.fillStyle = "rgba(4, 14, 22, 0.9)";
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, py - 7, pw, 14, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#eaf6fa";
        ctx.fillText(prompt, 0, py + 0.5);
      }

      ctx.restore();
    }

    // 3. Unsealing bubble puffs
    for (const b of ds.bubbles) {
      const a = (1 - b.age / b.life) * 0.55;
      ctx.strokeStyle = `rgba(176, 236, 248, ${a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.lx, b.ly, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  return {
    createState,
    getDoor,
    getNearestDoor,
    interactDoor,
    update,
    drawDoors,
  };
})();
