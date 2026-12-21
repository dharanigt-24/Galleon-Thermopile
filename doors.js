"use strict";

/**
 * GalleonDoors — Power-Gated Auxiliary Bulkhead Doors Activated by Stored Energy.
 *
 * Three heavy submarine-grade bronze & iron doors partition the sunken galleon:
 *   1. Stern Vault   (stern-door)   — 40 Wh (Stern Bank -> diver CELL -> reserve)
 *   2. Gun Deck Seal (gundeck-door) — 60 Wh (Main Bank  -> diver CELL -> reserve)
 *   3. Core Chamber  (hold-door)    — 80 Wh (Bow Bank   -> diver CELL -> reserve)
 *
 * Activating a locked door consumes real stored energy from shipboard
 * accumulator banks and/or the diver's portable CELL, runs an animated
 * 0.85s hydraulic power-up sequence with glowing charge orbs racing along
 * the wire, snaps the seal open with a bubble burst, and persists permanently.
 */
window.GalleonDoors = (() => {
  const STORAGE_KEY = "galleon-thermopile-doors-v1";
  const INTERACT_RANGE = 68;
  const ACTIVATION_DURATION = 0.82; // seconds

  function createDefaultDoors() {
    return [
      {
        id: "stern-door",
        label: "Stern Vault",
        short: "Stern",
        bankId: "stern",
        cost: 40,
        lx: -132,
        ly: -64,
        halfH: 20,
        wire: [
          [-216, -56],
          [-182, -46],
          [-132, -46],
        ],
        unlocked: false,
        isOpen: false,
        openProgress: 0,
        activating: false,
        actProgress: 0,
        unsealFlash: 0,
        bumpFlash: 0,
        powered: false,
        available: 0,
        powerRatio: 0,
        lastSourceText: "",
      },
      {
        id: "gundeck-door",
        label: "Gun Deck Seal",
        short: "Gun",
        bankId: "main",
        cost: 60,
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
        activating: false,
        actProgress: 0,
        unsealFlash: 0,
        bumpFlash: 0,
        powered: false,
        available: 0,
        powerRatio: 0,
        lastSourceText: "",
      },
      {
        id: "hold-door",
        label: "Core Chamber",
        short: "Core",
        bankId: "bow",
        cost: 80,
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
        activating: false,
        actProgress: 0,
        unsealFlash: 0,
        bumpFlash: 0,
        powered: false,
        available: 0,
        powerRatio: 0,
        lastSourceText: "",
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
      wireOrbs: [], // golden energy orbs racing along power-feed wires
      toasts: [], // crisp floating world feedback badges
      lastEventCallback: null,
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

  function getTotalAvailable(door, storage, harvest) {
    let total = harvest ? harvest.stored : 0;
    if (storage && Array.isArray(storage.banks)) {
      for (const b of storage.banks) total += b.level;
    }
    return total;
  }

  /**
   * Computes priority stored-energy draw plan for a door:
   *  1. Primary linked shipboard bank
   *  2. Diver portable CELL
   *  3. Remaining shipboard reserve banks (fullest first)
   */
  function planEnergyDraw(door, storage, harvest) {
    let remaining = door.cost;
    const plan = [];

    if (storage && window.GalleonStorage) {
      const primary = window.GalleonStorage.getBank(storage, door.bankId);
      if (primary && primary.level > 0 && remaining > 0) {
        const take = Math.min(primary.level, remaining);
        plan.push({ type: "bank", bank: primary, amount: take });
        remaining -= take;
      }
    }

    if (harvest && harvest.stored > 0 && remaining > 0) {
      const take = Math.min(harvest.stored, remaining);
      plan.push({ type: "cell", harvest, amount: take });
      remaining -= take;
    }

    if (storage && Array.isArray(storage.banks) && remaining > 0) {
      const others = storage.banks
        .filter((b) => b.id !== door.bankId && b.level > 0)
        .sort((a, b) => b.level - a.level);
      for (const b of others) {
        if (remaining <= 0) break;
        const take = Math.min(b.level, remaining);
        plan.push({ type: "bank", bank: b, amount: take });
        remaining -= take;
      }
    }

    return { ok: remaining <= 0.2, remaining, plan };
  }

  function spawnDoorBubbles(ds, lx, ly, count) {
    for (let i = 0; i < count; i++) {
      if (ds.bubbles.length > 56) ds.bubbles.shift();
      ds.bubbles.push({
        lx: lx + (Math.random() - 0.5) * 10,
        ly: ly + (Math.random() - 0.5) * 28,
        vx: (Math.random() - 0.5) * 22,
        vy: -20 - Math.random() * 28,
        r: 1.5 + Math.random() * 3.0,
        age: 0,
        life: 1.1 + Math.random() * 0.9,
      });
    }
  }

  function spawnToast(ds, lx, ly, text, color) {
    ds.toasts.push({
      lx,
      ly,
      text,
      color,
      age: 0,
      life: 1.9,
    });
  }

  function samplePolyline(pts, u) {
    const clamped = Math.max(0, Math.min(1, u));
    let total = 0;
    const segs = [];
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      segs.push(len);
      total += len;
    }
    let dist = clamped * total;
    for (let i = 0; i < segs.length; i++) {
      if (dist <= segs[i] || i === segs.length - 1) {
        const f = segs[i] > 0.001 ? dist / segs[i] : 0;
        return {
          x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
          y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
        };
      }
      dist -= segs[i];
    }
    return { x: pts[0][0], y: pts[0][1] };
  }

  /**
   * Attempts to activate or toggle a door using real stored energy:
   *  - Unlocked door: toggles open <-> closed freely.
   *  - Already activating: ignores duplicate trigger.
   *  - Locked door with sufficient stored energy (primary bank + cell + reserve):
   *    deducts exact Wh from contributing sources, streams glowing charge orbs
   *    along the power conduit, and triggers the 0.82s unseal sequence!
   *  - Insufficient energy: flashes lock warning & displays missing Wh toast.
   */
  function interactDoor(ds, door, storage, harvest, onEvent) {
    if (!door) return { ok: false, reason: "missing" };
    if (typeof onEvent === "function") ds.lastEventCallback = onEvent;

    if (door.unlocked) {
      door.isOpen = !door.isOpen;
      spawnDoorBubbles(ds, door.lx, door.ly, 8);
      saveState(ds);
      if (typeof onEvent === "function") onEvent(door.isOpen ? "open" : "close", door);
      return { ok: true, action: door.isOpen ? "open" : "close" };
    }

    if (door.activating) {
      return { ok: false, reason: "activating" };
    }

    const result = planEnergyDraw(door, storage, harvest);
    if (!result.ok) {
      door.bumpFlash = 1;
      const missing = Math.ceil(result.remaining);
      spawnToast(ds, door.lx, door.ly - door.halfH - 28, `NEED ${missing} MORE Wh`, "#ff9882");
      if (typeof onEvent === "function") onEvent("locked", door);
      return { ok: false, reason: "insufficient", missing };
    }

    // Deduct stored energy from contributing sources in priority order
    const usedLabels = [];
    for (const step of result.plan) {
      if (step.type === "bank") {
        step.bank.level = Math.max(0, step.bank.level - step.amount);
        usedLabels.push(`${Math.round(step.amount)} ${step.bank.id.toUpperCase()}`);
      } else if (step.type === "cell") {
        if (window.GalleonHarvest) {
          window.GalleonHarvest.spendCharge(step.harvest, step.amount);
        } else {
          step.harvest.stored = Math.max(0, step.harvest.stored - step.amount);
        }
        usedLabels.push(`${Math.round(step.amount)} CELL`);
      }
    }

    // Immediately save reduced bank/cell levels
    if (storage && window.GalleonStorage) {
      storage.fullChimePlayed = false;
      window.GalleonStorage.saveState(storage, harvest);
    }

    door.activating = true;
    door.actProgress = 0;
    door.lastSourceText = usedLabels.join(" + ");

    // Launch stream of bright energy orbs racing along the wire into the lock
    for (let i = 0; i < 9; i++) {
      ds.wireOrbs.push({
        doorId: door.id,
        u: -i * 0.09,
        speed: 1.55 + Math.random() * 0.3,
        color: i % 2 === 0 ? "255, 224, 146" : "116, 236, 250",
      });
    }

    spawnToast(
      ds,
      door.lx,
      door.ly - door.halfH - 30,
      `ACTIVATING · -${door.cost} Wh`,
      "#ffd984"
    );
    if (typeof onEvent === "function") onEvent("activating", door);
    return { ok: true, action: "activating", sources: door.lastSourceText };
  }

  function update(ds, dt, env) {
    const { diver, storage, harvest, tf, screenToShip, shipToScreen } = env;

    // 1. Update live affordability, activation sequence & hydraulic sliding
    for (const d of ds.doors) {
      d.available = getTotalAvailable(d, storage, harvest);
      d.powerRatio = Math.min(1, d.available / d.cost);
      d.powered = d.unlocked || d.available >= d.cost - 0.2;

      if (d.activating) {
        d.actProgress += dt / ACTIVATION_DURATION;
        if (Math.random() < dt * 18) {
          spawnDoorBubbles(ds, d.lx, d.ly, 1);
        }
        if (d.actProgress >= 1) {
          d.activating = false;
          d.actProgress = 1;
          d.unlocked = true;
          d.isOpen = true;
          d.unsealFlash = 1;
          spawnDoorBubbles(ds, d.lx, d.ly, 18);
          spawnToast(ds, d.lx, d.ly - d.halfH - 30, `${d.label.toUpperCase()} UNSEALED`, "#8ef4ff");
          saveState(ds);
          if (typeof ds.lastEventCallback === "function") {
            ds.lastEventCallback("unlock", d);
          }
        }
      }

      const target = d.isOpen ? 1 : 0;
      d.openProgress += (target - d.openProgress) * (1 - Math.exp(-dt * 4.5));
      d.bumpFlash = Math.max(0, d.bumpFlash - dt * 2.8);
      d.unsealFlash = Math.max(0, d.unsealFlash - dt * 2.1);
    }

    // 2. Nearest door detection + physical barrier when closed inside ship
    if (diver && screenToShip && shipToScreen && tf) {
      const dl = screenToShip(diver.x, diver.y, tf);
      ds.nearDoor = getNearestDoor(ds, dl.x, dl.y, INTERACT_RANGE);

      for (const d of ds.doors) {
        if (d.openProgress > 0.55) continue;
        if (dl.y > d.ly - d.halfH && dl.y < d.ly + d.halfH) {
          const dx = dl.x - d.lx;
          if (Math.abs(dx) < 16) {
            const side = dx >= 0 ? 1 : -1;
            const worldP = shipToScreen(d.lx + side * 16.5, dl.y, tf);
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

    // 3. Update wire orbs, bubbles, and floating status toasts
    for (let i = ds.wireOrbs.length - 1; i >= 0; i--) {
      ds.wireOrbs[i].u += ds.wireOrbs[i].speed * dt;
      if (ds.wireOrbs[i].u > 1.05) ds.wireOrbs.splice(i, 1);
    }

    for (let i = ds.bubbles.length - 1; i >= 0; i--) {
      const b = ds.bubbles[i];
      b.age += dt;
      b.lx += (b.vx + Math.sin(b.age * 6 + i) * 5) * dt;
      b.ly += b.vy * dt;
      if (b.age >= b.life) ds.bubbles.splice(i, 1);
    }

    for (let i = ds.toasts.length - 1; i >= 0; i--) {
      const tm = ds.toasts[i];
      tm.age += dt;
      tm.ly -= 12 * dt;
      if (tm.age >= tm.life) ds.toasts.splice(i, 1);
    }
  }

  /**
   * Renders power-feed wires, racing charge orbs, twin-leaf doors, status pips,
   * unseal flashes, diegetic prompts, and floating feedback toasts in ship space.
   */
  function drawDoors(ctx, ds, t, interiorAlpha) {
    const vis = Math.max(0.24, interiorAlpha);
    ctx.save();

    // 1. Power-feed conduit wires linking Accumulator Banks -> Doors
    for (const d of ds.doors) {
      if (!d.wire || d.wire.length < 2) continue;
      ctx.save();
      ctx.globalAlpha = d.activating ? 0.96 : vis * 0.74;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#10222c";
      ctx.lineWidth = d.activating ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(d.wire[0][0], d.wire[0][1]);
      for (let i = 1; i < d.wire.length; i++) ctx.lineTo(d.wire[i][0], d.wire[i][1]);
      ctx.stroke();

      ctx.strokeStyle = d.unlocked
        ? "rgba(116, 234, 248, 0.78)"
        : d.activating
        ? "rgba(255, 224, 134, 0.95)"
        : d.powered
        ? `rgba(255, 198, 96, ${0.55 + 0.35 * Math.sin(t * 4.5)})`
        : `rgba(182, 92, 62, ${0.24 + d.powerRatio * 0.42})`;
      ctx.lineWidth = d.activating ? 2.1 : 1.25;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Racing golden-cyan energy orbs flowing along power wires during activation
    if (ds.wireOrbs.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (const o of ds.wireOrbs) {
        if (o.u < 0 || o.u > 1) continue;
        const d = getDoor(ds, o.doorId);
        if (!d || !d.wire) continue;
        const pos = samplePolyline(d.wire, o.u);
        const og = ctx.createRadialGradient(pos.x, pos.y, 0.5, pos.x, pos.y, 8.5);
        og.addColorStop(0, "rgba(255, 250, 228, 0.98)");
        og.addColorStop(0.5, `rgba(${o.color}, 0.65)`);
        og.addColorStop(1, `rgba(${o.color}, 0)`);
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 8.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Heavy twin-leaf hydraulic sliding bulkhead doors
    for (const d of ds.doors) {
      const isNear = ds.nearDoor && ds.nearDoor.id === d.id;
      const open = d.openProgress;
      const leafH = d.halfH * (1 - open * 0.86);

      ctx.save();
      ctx.translate(d.lx, d.ly);
      ctx.globalAlpha = d.id === "stern-door" ? Math.max(0.75, interiorAlpha) : vis;

      // Ambient glow spill during activation, unseal burst, open state, or bump
      if (d.activating || d.unsealFlash > 0.04 || open > 0.12 || d.bumpFlash > 0.05) {
        const col = d.bumpFlash > 0.05
          ? "248, 92, 74"
          : d.activating || d.unsealFlash > 0.08
          ? "255, 212, 118"
          : d.id === "hold-door"
          ? "255, 186, 86"
          : "118, 232, 248";
        const a = d.bumpFlash > 0.05
          ? d.bumpFlash * 0.55
          : d.unsealFlash > 0.04
          ? d.unsealFlash * 0.82
          : d.activating
          ? 0.28 + d.actProgress * 0.45
          : open * 0.34;
        const r = d.unsealFlash > 0.04 ? 48 : 34;
        const gg = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
        gg.addColorStop(0, `rgba(${col}, ${a})`);
        gg.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Armored door frame jambs
      ctx.fillStyle = "#0e1d26";
      ctx.fillRect(-6, -d.halfH - 2, 12, 4);
      ctx.fillRect(-6, d.halfH - 2, 12, 4);

      // Upper & lower sliding armored bulkhead leaves
      if (leafH > 1.2) {
        const shakeX = d.activating ? (Math.random() - 0.5) * 1.4 : 0;
        const leafColor = d.bumpFlash > 0.1
          ? "#4c2220"
          : d.activating
          ? "#3b2c1a"
          : d.unlocked
          ? "#18323e"
          : "#162129";
        ctx.fillStyle = leafColor;
        ctx.fillRect(-4.5 + shakeX, -d.halfH, 9, leafH);
        ctx.fillRect(-4.5 + shakeX, d.halfH - leafH, 9, leafH);

        const seamCol = d.bumpFlash > 0.1
          ? "#ff7a66"
          : d.activating
          ? "#ffe296"
          : d.unlocked
          ? "#72e6f6"
          : d.powered
          ? "#f8c064"
          : "#8f5446";
        ctx.strokeStyle = seamCol;
        ctx.lineWidth = d.activating ? 1.8 : 1.4;
        ctx.strokeRect(-4.5 + shakeX, -d.halfH, 9, leafH);
        ctx.strokeRect(-4.5 + shakeX, d.halfH - leafH, 9, leafH);

        // Central lock indicator gem when closed
        if (open < 0.25) {
          ctx.fillStyle = seamCol;
          ctx.beginPath();
          ctx.arc(shakeX, 0, d.activating ? 3.5 : 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3 diegetic power-requirement status pips above door frame
      const filledPips = d.unlocked
        ? 3
        : d.activating
        ? Math.ceil(d.actProgress * 3)
        : Math.floor(d.powerRatio * 3.01);
      for (let i = 0; i < 3; i++) {
        const px = -6 + i * 6;
        const py = -d.halfH - 6;
        const lit = i < filledPips;
        ctx.fillStyle = !lit
          ? "rgba(62, 82, 94, 0.55)"
          : d.unlocked
          ? "#76ecff"
          : d.activating
          ? "#fff0b2"
          : d.powered
          ? "#ffd078"
          : "#f08652";
        ctx.beginPath();
        ctx.arc(px, py, d.activating && lit ? 2.2 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Diegetic prompt when diver swims close
      if (isNear && !d.activating) {
        const bob = Math.sin(t * 4) * 1.6;
        let prompt;
        let strokeCol;
        if (d.unlocked) {
          prompt = d.isOpen ? "[E] CLOSE" : "[E] OPEN";
          strokeCol = "rgba(116, 232, 248, 0.8)";
        } else if (d.powered) {
          prompt = `[E] ACTIVATE -${d.cost} Wh`;
          strokeCol = "rgba(255, 206, 108, 0.88)";
        } else {
          prompt = `NEED ${d.cost} Wh (${Math.floor(d.available)}/${d.cost})`;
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
      } else if (d.activating) {
        ctx.font = "600 7.5px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#ffe59e";
        ctx.fillText(`POWERING ${Math.round(d.actProgress * 100)}%`, 0, -d.halfH - 16);
      }

      ctx.restore();
    }

    // 4. Unsealing bubble puffs
    for (const b of ds.bubbles) {
      const a = (1 - b.age / b.life) * 0.55;
      ctx.strokeStyle = `rgba(176, 236, 248, ${a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.lx, b.ly, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. Floating world status toasts
    ctx.font = "600 8px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const tm of ds.toasts) {
      const a = Math.max(0, 1 - tm.age / tm.life);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(4, 14, 22, 0.85)";
      const tw = ctx.measureText(tm.text).width + 10;
      ctx.beginPath();
      ctx.roundRect(tm.lx - tw * 0.5, tm.ly - 7, tw, 14, 999);
      ctx.fill();
      ctx.fillStyle = tm.color;
      ctx.fillText(tm.text, tm.lx, tm.ly + 0.5);
      ctx.restore();
    }

    ctx.restore();
  }

  return {
    createState,
    getDoor,
    getNearestDoor,
    planEnergyDraw,
    interactDoor,
    update,
    drawDoors,
  };
})();
