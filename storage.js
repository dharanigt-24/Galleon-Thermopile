"use strict";

/**
 * GalleonStorage — Shipboard & Portable Thermopile Energy Storage System.
 *
 * Adds 3 physical brass-and-glass accumulator capacitor banks anchored across
 * the sunken galleon (Stern, Main/Gun Deck, Bow), each storing 0..100 Wh
 * (300 Wh total ship reserve) with localStorage persistence.
 *
 * Interactions:
 *   - Swim close to any bank & hold/press [G] to DEPOSIT diver CELL -> bank
 *   - Swim close & press [V] (or click bank) to DRAW bank -> diver CELL
 *   - Reaching Thermopile Equilibrium (all 3 ballast valves engaged) slowly
 *     trickle-charges all 3 banks from the flooded Cargo Hold core.
 */
window.GalleonStorage = (() => {
  const STORAGE_KEY = "galleon-thermopile-storage-v1";
  const BANK_MAX = 100;
  const INTERACT_RANGE = 88;

  function createDefaultBanks() {
    return [
      { id: "stern", label: "Stern Bank", lx: -216, ly: -56, level: 22, max: BANK_MAX, size: 0.92 },
      { id: "main", label: "Main Bank", lx: 24, ly: -18, level: 38, max: BANK_MAX, size: 1.18 },
      { id: "bow", label: "Bow Bank", lx: 186, ly: -74, level: 15, max: BANK_MAX, size: 0.9 },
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

  function saveState(st, harvest) {
    try {
      const payload = {
        banks: st.banks.map((b) => ({ id: b.id, level: Math.round(b.level * 10) / 10 })),
        stored: harvest ? Math.round(harvest.stored * 10) / 10 : 0,
        totalJ: harvest ? Math.round(harvest.totalJ) : 0,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }

  function createState(harvest) {
    const banks = createDefaultBanks();
    const saved = loadSaved();
    if (saved && Array.isArray(saved.banks)) {
      for (const sb of saved.banks) {
        const b = banks.find((x) => x.id === sb.id);
        if (b && typeof sb.level === "number" && Number.isFinite(sb.level)) {
          b.level = Math.max(0, Math.min(b.max, sb.level));
        }
      }
      if (harvest && typeof saved.stored === "number" && Number.isFinite(saved.stored)) {
        harvest.stored = Math.max(0, Math.min(harvest.maxStored, saved.stored));
      }
      if (harvest && typeof saved.totalJ === "number" && Number.isFinite(saved.totalJ)) {
        harvest.totalJ = Math.max(0, saved.totalJ);
      }
    }

    return {
      banks,
      totalStored: 0,
      totalCapacity: banks.length * BANK_MAX,
      allFull: false,
      fullChimePlayed: false,
      saveTimer: 0,
      arcs: [], // transient transfer beams (deposit/draw)
      orbs: [], // flying energy beads along transfer arcs
      nearBank: null,
    };
  }

  function getBank(st, id) {
    return st.banks.find((b) => b.id === id) || null;
  }

  function getNearestBank(st, lx, ly, maxDist = INTERACT_RANGE) {
    let best = null;
    let bestD = maxDist;
    for (const b of st.banks) {
      const d = Math.hypot(lx - b.lx, ly - b.ly);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  function spawnArc(st, fromX, fromY, toX, toY, color) {
    st.arcs.push({ fromX, fromY, toX, toY, color, alpha: 0.95 });
    for (let i = 0; i < 6; i++) {
      st.orbs.push({
        fromX,
        fromY,
        toX,
        toY,
        color,
        u: -i * 0.1,
        speed: 2.3 + Math.random() * 0.8,
        bend: (Math.random() - 0.5) * 32,
      });
    }
  }

  function deposit(st, harvest, bank, diverScreen, bankScreen, maxAmount = 30, onTransfer) {
    if (!bank || !harvest || harvest.stored < 1) return 0;
    const space = bank.max - bank.level;
    if (space < 0.5) return 0;
    const amt = Math.min(maxAmount, harvest.stored, space);
    harvest.stored = Math.max(0, harvest.stored - amt);
    bank.level = Math.min(bank.max, bank.level + amt);
    if (harvest.stored < harvest.maxStored * 0.96) harvest.fullNotified = false;

    if (diverScreen && bankScreen) {
      spawnArc(st, diverScreen.x, diverScreen.y, bankScreen.x, bankScreen.y, "255, 198, 96");
    }
    if (typeof onTransfer === "function") onTransfer("deposit", amt, bank);
    return amt;
  }

  function drawFromBank(st, harvest, bank, diverScreen, bankScreen, maxAmount = 30, onTransfer) {
    if (!bank || !harvest || bank.level < 1) return 0;
    const space = harvest.maxStored - harvest.stored;
    if (space < 0.5) return 0;
    const amt = Math.min(maxAmount, bank.level, space);
    bank.level = Math.max(0, bank.level - amt);
    harvest.stored = Math.min(harvest.maxStored, harvest.stored + amt);
    st.fullChimePlayed = false;

    if (diverScreen && bankScreen) {
      spawnArc(st, bankScreen.x, bankScreen.y, diverScreen.x, diverScreen.y, "118, 234, 248");
    }
    if (typeof onTransfer === "function") onTransfer("draw", amt, bank);
    return amt;
  }

  function findBestDepositBank(st) {
    // Prefer least-full bank
    let best = null;
    for (const b of st.banks) {
      if (b.level >= b.max - 0.5) continue;
      if (!best || b.level < best.level) best = b;
    }
    return best;
  }

  function findBestDrawBank(st) {
    // Prefer fullest bank
    let best = null;
    for (const b of st.banks) {
      if (b.level < 1) continue;
      if (!best || b.level > best.level) best = b;
    }
    return best;
  }

  function update(st, dt, env) {
    const { diver, harvest, equilibrium, tf, screenToShip, onAllFull } = env;

    // Nearest bank to diver for diegetic prompt
    if (diver && screenToShip && tf) {
      const local = screenToShip(diver.x, diver.y, tf);
      st.nearBank = getNearestBank(st, local.x, local.y, INTERACT_RANGE);
    } else {
      st.nearBank = null;
    }

    // Equilibrium passive trickle-charge from Cargo Hold Thermopile Core
    let sum = 0;
    for (const b of st.banks) {
      if (equilibrium > 0.45 && b.level < b.max) {
        b.level = Math.min(b.max, b.level + dt * 4.5 * equilibrium);
      }
      sum += b.level;
    }

    st.totalStored = sum;
    const isAllFull = sum >= st.totalCapacity - 0.5;
    st.allFull = isAllFull;
    if (isAllFull && !st.fullChimePlayed) {
      st.fullChimePlayed = true;
      if (typeof onAllFull === "function") onAllFull();
    } else if (!isAllFull && sum < st.totalCapacity - 5) {
      st.fullChimePlayed = false;
    }

    // Periodic autosave to localStorage
    st.saveTimer += dt;
    if (st.saveTimer >= 1.5) {
      st.saveTimer = 0;
      saveState(st, harvest);
    }

    // Update transient transfer arcs & orbs
    for (let i = st.arcs.length - 1; i >= 0; i--) {
      st.arcs[i].alpha -= dt * 2.2;
      if (st.arcs[i].alpha <= 0.02) st.arcs.splice(i, 1);
    }
    for (let i = st.orbs.length - 1; i >= 0; i--) {
      st.orbs[i].u += st.orbs[i].speed * dt;
      if (st.orbs[i].u >= 1) st.orbs.splice(i, 1);
    }
  }

  /**
   * Renders the 3 physical submarine brass-and-glass accumulator capacitor banks
   * inside the galleon's transformed ship coordinate space.
   */
  function drawBanks(ctx, st, t, interiorAlpha) {
    ctx.save();
    for (const b of st.banks) {
      const fill = b.level / b.max;
      const isNear = st.nearBank && st.nearBank.id === b.id;
      const pulse = 0.8 + 0.2 * Math.sin(t * 2.8 + b.lx * 0.03);
      // Exterior subtle peek on deck banks; full clarity on cutaway/interior
      const visAlpha = b.id === "main" ? Math.max(0.28, interiorAlpha) : Math.max(0.76, interiorAlpha);

      ctx.save();
      ctx.translate(b.lx, b.ly);
      ctx.scale(b.size, b.size);
      ctx.globalAlpha = visAlpha;

      // Ambient warm halo scaling with stored charge
      if (fill > 0.08 || isNear) {
        const haloR = 20 + fill * 24 + (isNear ? 10 : 0);
        const hg = ctx.createRadialGradient(0, 0, 2, 0, 0, haloR);
        const col = st.allFull ? "255, 224, 132" : isNear ? "118, 232, 248" : "248, 174, 72";
        hg.addColorStop(0, `rgba(${col}, ${(0.18 + fill * 0.34) * pulse})`);
        hg.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, 0, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Twin riveted brass-and-glass capacitor cylinder body
      ctx.fillStyle = "#0b1a22";
      ctx.beginPath();
      ctx.roundRect(-10, -14, 20, 26, 4);
      ctx.fill();

      // Inner dark glass reservoir
      ctx.fillStyle = "rgba(8, 24, 34, 0.92)";
      ctx.fillRect(-7, -10, 14, 18);

      // Rising molten amber-gold stored energy liquid level
      const fillH = Math.max(0, 18 * fill);
      if (fillH > 0.5) {
        const lg = ctx.createLinearGradient(0, 8, 0, 8 - fillH);
        lg.addColorStop(0, "#d86c22");
        lg.addColorStop(0.6, "#f4b24e");
        lg.addColorStop(1, st.allFull ? "#fff4c6" : "#ffe09a");
        ctx.fillStyle = lg;
        ctx.fillRect(-7, 8 - fillH, 14, fillH);
      }

      // Curved cyan glass highlight sheen
      ctx.fillStyle = "rgba(182, 242, 255, 0.24)";
      ctx.fillRect(-5.2, -9.5, 2.6, 17);

      // Brass protective end-caps & horizontal coil strap
      ctx.fillStyle = fill > 0.5 ? "#9c7440" : "#4d402e";
      ctx.fillRect(-11, -15, 22, 4);
      ctx.fillRect(-11, 9, 22, 4);
      ctx.fillRect(-9.5, -2, 19, 2.2);

      // Brass frame border
      ctx.strokeStyle = isNear ? "#86ecff" : fill > 0.85 ? "#f8ce74" : "rgba(148, 128, 92, 0.55)";
      ctx.lineWidth = isNear ? 1.5 : 1;
      ctx.beginPath();
      ctx.roundRect(-10, -14, 20, 26, 4);
      ctx.stroke();

      // Diegetic percentage label beneath bank when nearby or cutaway open
      if (isNear || interiorAlpha > 0.45) {
        const pct = `${Math.round(fill * 100)}%`;
        ctx.font = "600 7.5px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = fill > 0.85 ? "#ffe59e" : "#b8e4ef";
        ctx.fillText(pct, 0, 20);
      }

      // Diegetic [G] STORE / [V] DRAW prompt when diver swims close
      if (isNear) {
        const bob = Math.sin(t * 4) * 1.8;
        const prompt = "[G] STORE · [V] DRAW";
        ctx.font = "600 7.5px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const pw = ctx.measureText(prompt).width + 10;
        ctx.fillStyle = "rgba(4, 16, 26, 0.88)";
        ctx.strokeStyle = "rgba(255, 204, 108, 0.72)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -30 + bob, pw, 13, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe8b4";
        ctx.fillText(prompt, 0, -23.5 + bob);
      }

      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Renders transient glowing transfer beams & flying charge orbs in screen space.
   */
  function drawEffects(ctx, st) {
    if (st.arcs.length === 0 && st.orbs.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const a of st.arcs) {
      const mx = (a.fromX + a.toX) * 0.5;
      const my = (a.fromY + a.toY) * 0.5 - 18;
      ctx.strokeStyle = `rgba(${a.color}, ${a.alpha * 0.72})`;
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.fromX, a.fromY);
      ctx.quadraticCurveTo(mx, my, a.toX, a.toY);
      ctx.stroke();
    }

    for (const o of st.orbs) {
      if (o.u < 0) continue;
      const inv = 1 - o.u;
      const mx = (o.fromX + o.toX) * 0.5;
      const my = (o.fromY + o.toY) * 0.5 + o.bend;
      const x = inv * inv * o.fromX + 2 * inv * o.u * mx + o.u * o.u * o.toX;
      const y = inv * inv * o.fromY + 2 * inv * o.u * my + o.u * o.u * o.toY;
      const g = ctx.createRadialGradient(x, y, 0.5, x, y, 9);
      g.addColorStop(0, `rgba(255, 250, 224, 0.96)`);
      g.addColorStop(0.5, `rgba(${o.color}, 0.55)`);
      g.addColorStop(1, `rgba(${o.color}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    createState,
    getBank,
    getNearestBank,
    deposit,
    drawFromBank,
    findBestDepositBank,
    findBestDrawBank,
    saveState,
    update,
    drawBanks,
    drawEffects,
  };
})();
