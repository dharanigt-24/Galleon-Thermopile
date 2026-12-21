"use strict";

/**
 * GalleonWater — Dynamic Rising Water-Level & Bilge Pumping Mechanics.
 *
 * A live undulating floodwater plane rises smoothly from the lowest seabed
 * bilge (0%) through the Cargo Hold, Gun Deck, Main Waist, and Stern Cabin
 * up to critical full submersion (100%):
 *   - Sealed auxiliary bulkhead doors slow the flood rise rate.
 *   - Submerged cooling embers quench faster and vent extra steam wisps.
 *   - Thermopile Equilibrium (all 3 ballast valves engaged) powers passive bilge pumping.
 *   - Pressing [P] or toggling Pump actively drains water using stored energy.
 *   - Crossing the meniscus crest spawns delicate surface splash ripples.
 */
window.GalleonWater = (() => {
  const SURGE_INTERVAL = 10.0; // seconds between rising water-level steps
  const SURGE_STEP = 0.12; // +12% water level per 10s surge (reduced by sealed doors)
  const PUMP_DRAIN_RATE = 0.085;
  const PUMP_ENERGY_COST = 10; // Wh / sec from diver CELL or banks

  function createState() {
    return {
      level: 0.22, // starts visibly lapping inside lower Cargo Hold bilge
      targetLevel: 0.22,
      surgeTimer: SURGE_INTERVAL,
      surgeFlash: 0, // > 0 briefly right after each 10s surge triggers
      targetWaveAmp: 1.0,
      paused: false,
      pumping: false,
      surfaceY: 0, // current screen-space mean water surface Y
      stage: "hold", // hold | gundeck | deck | critical
      netRate: 0, // > 0 rising, < 0 draining
      ripples: [],
      foam: Array.from({ length: 28 }, (_, i) => ({
        xFrac: (i + 0.35) / 28,
        phase: Math.random() * Math.PI * 2,
        r: 1.4 + Math.random() * 2.2,
      })),
      diverWasBelow: true,
      alertPulse: 0,
      // Per-compartment lower-deck flooding states (0..1 local depth + status)
      decks: {
        hold: { id: "hold", label: "HOLD", fill: 0.42, status: "seeping", x1: -198, x2: 178, yTop: 2, yBot: 46, doorId: "hold-door" },
        gundeck: { id: "gundeck", label: "GUN", fill: 0.0, status: "dry", x1: -224, x2: 188, yTop: -44, yBot: 2, doorId: "gundeck-door" },
        stern: { id: "stern", label: "STERN", fill: 0.0, status: "dry", x1: -248, x2: -128, yTop: -102, yBot: -44, doorId: "stern-door" },
      },
      diverDeckCondition: null, // active flooded lower deck condition at diver pos
    };
  }

  function statusForFill(fill) {
    if (fill < 0.08) return "dry";
    if (fill < 0.4) return "seeping";
    if (fill < 0.78) return "flooded";
    return "submerged";
  }

  /**
   * Computes screen-space mean water surface Y mapped smoothly across the
   * galleon's deck tiers: 0 -> keel/seabed, 1 -> high above stern poop deck.
   */
  function getSurfaceY(ws, tf, height) {
    const lowY = tf.cy + 58 * tf.scale; // Cargo Hold floor / seabed bilge
    const highY = tf.cy - 178 * tf.scale; // Above Stern Cabin & mast pulleys
    const clamped = Math.max(0, Math.min(1, ws.level));
    const y = lowY + (highY - lowY) * clamped;
    return Math.max(height * 0.14, Math.min(height * 0.9, y));
  }

  function waveOffset(x, t, ws) {
    const surgeAmp = 1 + ws.surgeFlash * 1.1;
    const amp =
      (ws.pumping ? 1.55 : ws.stage === "critical" ? 1.35 : 1.0) *
      ws.targetWaveAmp *
      surgeAmp;
    return (
      Math.sin(x * 0.014 + t * 1.65) * 4.5 * amp +
      Math.sin(x * 0.031 - t * 2.25) * 2.2 * amp +
      Math.cos(x * 0.007 + t * 0.85) * 2.8 * amp
    );
  }

  function getWaterYAt(ws, x, t) {
    return ws.surfaceY + waveOffset(x, t, ws);
  }

  function spawnRipple(ws, x) {
    if (ws.ripples.length > 18) ws.ripples.shift();
    ws.ripples.push({
      x,
      w: 14,
      alpha: 0.78,
    });
  }

  function drainPumpEnergy(dt, harvest, storage) {
    const need = PUMP_ENERGY_COST * dt;
    if (harvest && harvest.stored >= need) {
      if (window.GalleonHarvest) {
        window.GalleonHarvest.spendCharge(harvest, need);
      } else {
        harvest.stored -= need;
      }
      return true;
    }
    if (storage && Array.isArray(storage.banks)) {
      const fullest = storage.banks
        .filter((b) => b.level > 0.5)
        .sort((a, b) => b.level - a.level)[0];
      if (fullest && fullest.level >= need) {
        fullest.level = Math.max(0, fullest.level - need);
        storage.fullChimePlayed = false;
        return true;
      }
    }
    return false;
  }

  function update(ws, dt, t, env) {
    const { width, height, tf, diver, doors, thermal, harvest, storage, equilibrium, screenToShip, onSurge, onDeckFlooded } = env;

    // 1. Sealed bulkhead doors reduce the magnitude of each 10s surge step
    let sealedCount = 0;
    if (doors && Array.isArray(doors.doors)) {
      for (const d of doors.doors) {
        if (d.openProgress < 0.35) sealedCount += 1;
      }
    }
    const doorFactor = Math.max(0.5, 1 - sealedCount * 0.16);

    // 2. Discrete 10-second flood surge timer
    ws.surgeFlash = Math.max(0, ws.surgeFlash - dt * 0.9);
    if (!ws.paused && ws.targetLevel < 1) {
      ws.surgeTimer -= dt;
      if (ws.surgeTimer <= 0) {
        ws.surgeTimer = ws.surgeIntervalOverride || SURGE_INTERVAL;
        const step = (ws.surgeStepOverride || SURGE_STEP) * doorFactor;
        ws.targetLevel = Math.min(1, ws.targetLevel + step);
        ws.surgeFlash = 1.0;

        // Spawn surge wave ripples across waterline
        for (let i = 0; i < 5; i++) {
          spawnRipple(ws, width * (0.14 + i * 0.18 + (Math.random() - 0.5) * 0.06));
        }
        if (typeof onSurge === "function") onSurge(ws.targetLevel, step);
      }
    } else if (ws.targetLevel >= 1) {
      ws.surgeTimer = ws.surgeIntervalOverride || SURGE_INTERVAL;
    }

    // 3. Equilibrium passive bilge pump & active player pump [P]
    let drainRate = 0;
    if (equilibrium > 0.5) {
      drainRate += 0.008 * equilibrium;
    }

    let actuallyPumping = false;
    if (ws.pumping && ws.targetLevel > 0.01) {
      const paid = drainPumpEnergy(dt, harvest, storage);
      if (paid) {
        drainRate += PUMP_DRAIN_RATE;
        actuallyPumping = true;
      } else {
        ws.pumping = false;
      }
    }

    if (drainRate > 0) {
      ws.targetLevel = Math.max(0, ws.targetLevel - drainRate * dt);
    }

    // Smoothly animate live waterline toward targetLevel
    const prevLevel = ws.level;
    ws.level += (ws.targetLevel - ws.level) * (1 - Math.exp(-dt * 2.8));
    ws.level = Math.max(0, Math.min(1, ws.level));
    ws.netRate = dt > 0.0001 ? (ws.level - prevLevel) / dt : 0;
    ws.surfaceY = getSurfaceY(ws, tf, height);

    if (ws.level < 0.28) ws.stage = "hold";
    else if (ws.level < 0.56) ws.stage = "gundeck";
    else if (ws.level < 0.82) ws.stage = "deck";
    else ws.stage = "critical";

    ws.alertPulse = ws.stage === "critical" ? 0.5 + 0.5 * Math.sin(t * 5.2) : 0;

    // 3b. Update individual lower-deck compartment flooding conditions
    const ranges = {
      hold: [0.06, 0.36],
      gundeck: [0.28, 0.62],
      stern: [0.54, 0.86],
    };
    for (const id of ["hold", "gundeck", "stern"]) {
      const comp = ws.decks[id];
      const [startLvl, fullLvl] = ranges[id];
      let targetFill = Math.max(0, Math.min(1, (ws.level - startLvl) / (fullLvl - startLvl)));
      // Sealed bulkhead doors hold back ~32% of local compartment flooding!
      if (doors && window.GalleonDoors) {
        const d = window.GalleonDoors.getDoor(doors, comp.doorId);
        if (d && d.openProgress < 0.35 && targetFill > 0.12 && targetFill < 0.96) {
          targetFill = Math.max(0.08, targetFill * 0.68);
        }
      }
      const prevStatus = comp.status;
      comp.fill += (targetFill - comp.fill) * (1 - Math.exp(-dt * 1.9));
      comp.status = statusForFill(comp.fill);
      if (
        (prevStatus === "dry" || prevStatus === "seeping") &&
        (comp.status === "flooded" || comp.status === "submerged") &&
        typeof onDeckFlooded === "function"
      ) {
        onDeckFlooded(comp);
      }
    }

    // Track if diver is currently inside a flooded lower-deck compartment
    ws.diverDeckCondition = null;
    if (diver && screenToShip && tf) {
      const dl = screenToShip(diver.x, diver.y, tf);
      for (const id of ["hold", "gundeck", "stern"]) {
        const c = ws.decks[id];
        if (dl.x >= c.x1 && dl.x <= c.x2 && dl.y >= c.yTop && dl.y <= c.yBot && c.fill >= 0.38) {
          ws.diverDeckCondition = c;
          // Slightly heavier viscous flood drag + cold pressure drain inside flooded lower decks
          diver.vx *= Math.pow(0.985, dt * 60);
          diver.vy *= Math.pow(0.985, dt * 60);
          if (c.status === "submerged" && diver.energy > 0.18 && equilibrium < 0.4) {
            diver.energy = Math.max(0.18, diver.energy - dt * 0.045);
          }
          break;
        }
      }
    }

    // 3. Faster cooling of submerged ember objects + extra quench steam
    if (thermal && Array.isArray(thermal.embers)) {
      for (const em of thermal.embers) {
        const wy = getWaterYAt(ws, em.x, t);
        if (em.y > wy && em.temp > 0.05) {
          em.temp = Math.max(0, em.temp - dt * 0.036);
        }
        // Extra quench penalty when ember sits inside a flooded lower-deck compartment
        if (em.mode === "ship") {
          for (const id of ["hold", "gundeck", "stern"]) {
            const c = ws.decks[id];
            if (c.fill > 0.45 && em.lx >= c.x1 && em.lx <= c.x2 && em.ly >= c.yTop && em.ly <= c.yBot) {
              em.temp = Math.max(0, em.temp - dt * 0.028 * c.fill);
              break;
            }
          }
        }
      }
    }

    // 4. Diver surface crossing ripple & gentle submerged buoyancy lift
    if (diver) {
      const wy = getWaterYAt(ws, diver.x, t);
      const isBelow = diver.y > wy;
      if (isBelow !== ws.diverWasBelow) {
        ws.diverWasBelow = isBelow;
        spawnRipple(ws, diver.x);
      }
      if (isBelow && !actuallyPumping) {
        // Gentle hydrostatic buoyancy nudging diver slightly upward
        diver.vy -= 10 * dt;
      }
    }

    // 5. Update meniscus ripples
    for (let i = ws.ripples.length - 1; i >= 0; i--) {
      const r = ws.ripples[i];
      r.w += 52 * dt;
      r.alpha = Math.max(0, r.alpha - dt * 1.15);
      if (r.alpha <= 0.02) ws.ripples.splice(i, 1);
    }

    // 6. Auto-stop active pump once drained to keel floor
    if (ws.pumping && ws.level <= 0.015) {
      ws.pumping = false;
    }
  }

  function draw(ctx, ws, t, env) {
    const { width, height, tf } = env;
    if (ws.level <= 0.01) return;

    const isCrit = ws.stage === "critical";
    const crestColor = isCrit
      ? "rgba(248, 152, 92, 0.78)"
      : ws.pumping
      ? "rgba(255, 212, 118, 0.75)"
      : "rgba(138, 228, 244, 0.68)";

    ctx.save();

    // Sample undulating wave contour once per frame (reused for fill & crest stroke)
    const step = 22;
    const wavePts = [];
    for (let x = -20; x <= width + 20; x += step) {
      wavePts.push(x, getWaterYAt(ws, x, t));
    }

    // 1. Translucent tinted floodwater body below the undulating wave line
    ctx.beginPath();
    ctx.moveTo(-20, height + 20);
    for (let i = 0; i < wavePts.length; i += 2) {
      ctx.lineTo(wavePts[i], wavePts[i + 1]);
    }
    ctx.lineTo(width + 20, height + 20);
    ctx.closePath();

    const waterGrad = ctx.createLinearGradient(0, ws.surfaceY, 0, height);
    if (isCrit) {
      waterGrad.addColorStop(0, "rgba(16, 48, 62, 0.34)");
      waterGrad.addColorStop(0.18, "rgba(8, 26, 38, 0.44)");
      waterGrad.addColorStop(1, "rgba(2, 10, 18, 0.62)");
    } else {
      waterGrad.addColorStop(0, "rgba(14, 68, 84, 0.28)");
      waterGrad.addColorStop(0.15, "rgba(6, 36, 48, 0.34)");
      waterGrad.addColorStop(1, "rgba(2, 12, 20, 0.5)");
    }
    ctx.fillStyle = waterGrad;
    ctx.fill();

    // 2. Soft backlit caustic shimmer band right beneath the meniscus crest
    ctx.save();
    ctx.clip();
    const bandGrad = ctx.createLinearGradient(0, ws.surfaceY - 4, 0, ws.surfaceY + 26);
    bandGrad.addColorStop(
      0,
      isCrit ? "rgba(255, 162, 92, 0.22)" : "rgba(128, 232, 248, 0.24)"
    );
    bandGrad.addColorStop(1, "rgba(20, 92, 114, 0)");
    ctx.fillStyle = bandGrad;
    ctx.fillRect(0, ws.surfaceY - 6, width, 34);
    ctx.restore();

    // 3. Crisp glowing meniscus waterline curve (reusing sampled wave points)
    ctx.strokeStyle = crestColor;
    ctx.lineWidth = isCrit ? 2.2 : 1.7;
    ctx.beginPath();
    if (wavePts.length >= 2) {
      ctx.moveTo(wavePts[0], wavePts[1]);
      for (let i = 2; i < wavePts.length; i += 2) {
        ctx.lineTo(wavePts[i], wavePts[i + 1]);
      }
    }
    ctx.stroke();

    // 4. Tiny bobbing foam / air bubbles clinging to wave surface
    ctx.fillStyle = isCrit ? "rgba(255, 212, 168, 0.42)" : "rgba(198, 246, 255, 0.46)";
    for (const f of ws.foam) {
      const x = f.xFrac * width + Math.sin(t * 0.7 + f.phase) * 14;
      const y = getWaterYAt(ws, x, t) + 1.5;
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Diver surface-crossing splash ripples
    for (const r of ws.ripples) {
      const y = getWaterYAt(ws, r.x, t);
      ctx.strokeStyle = `rgba(182, 244, 255, ${r.alpha})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(r.x, y, r.w, 3.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6. Subtle vertical depth flood gauge along right screen margin
    const gaugeX = width - 20;
    const lowY = Math.min(height * 0.88, tf.cy + 58 * tf.scale);
    const highY = Math.max(height * 0.16, tf.cy - 178 * tf.scale);
    ctx.strokeStyle = "rgba(116, 178, 194, 0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gaugeX, highY);
    ctx.lineTo(gaugeX, lowY);
    ctx.stroke();

    // Filled gauge segment matching live water elevation
    ctx.strokeStyle = crestColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gaugeX, ws.surfaceY);
    ctx.lineTo(gaugeX, lowY);
    ctx.stroke();

    // Horizontal deck marker ticks
    ctx.font = "600 7px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const ticks = [
      { label: "CRIT", lvl: 0.82 },
      { label: "DECK", lvl: 0.56 },
      { label: "GUN", lvl: 0.28 },
      { label: "HOLD", lvl: 0.06 },
    ];
    for (const tk of ticks) {
      const ty = lowY + (highY - lowY) * tk.lvl;
      ctx.strokeStyle = "rgba(154, 198, 212, 0.34)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gaugeX - 6, ty);
      ctx.lineTo(gaugeX + 3, ty);
      ctx.stroke();
      ctx.fillStyle = ws.level >= tk.lvl ? crestColor : "rgba(148, 186, 198, 0.4)";
      ctx.fillText(tk.label, gaugeX - 10, ty);
    }

    ctx.restore();
  }

  /**
   * Renders per-compartment lower-deck flooding overlays, pressurized door
   * seam seepage jets, and compartment status tags inside ship-local coords.
   */
  function drawDeckFloodOverlays(ctx, ws, t, interiorAlpha, doors) {
    if (interiorAlpha <= 0.05) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, interiorAlpha * 0.95);

    for (const id of ["hold", "gundeck", "stern"]) {
      const c = ws.decks[id];
      if (c.fill > 0.04) {
        const h = (c.yBot - c.yTop) * c.fill;
        const surfY = c.yBot - h;

        const grad = ctx.createLinearGradient(0, surfY, 0, c.yBot);
        if (c.status === "submerged") {
          grad.addColorStop(0, "rgba(18, 76, 98, 0.56)");
          grad.addColorStop(1, "rgba(4, 24, 38, 0.72)");
        } else if (c.status === "flooded") {
          grad.addColorStop(0, "rgba(22, 92, 114, 0.44)");
          grad.addColorStop(1, "rgba(6, 34, 48, 0.58)");
        } else {
          grad.addColorStop(0, "rgba(42, 142, 166, 0.28)");
          grad.addColorStop(1, "rgba(8, 42, 58, 0.36)");
        }
        ctx.fillStyle = grad;
        ctx.fillRect(c.x1, surfY, c.x2 - c.x1, h);

        // Local undulating compartment meniscus shimmer
        ctx.strokeStyle =
          c.status === "submerged"
            ? "rgba(255, 164, 102, 0.65)"
            : "rgba(138, 232, 248, 0.62)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let x = c.x1; x <= c.x2; x += 14) {
          const wy = surfY + Math.sin(x * 0.045 + t * 2.8) * 1.8;
          if (x === c.x1) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();

        // Pressurized diagonal seepage spray jet when a sealed door is holding back water
        if (doors && window.GalleonDoors && c.fill > 0.22) {
          const d = window.GalleonDoors.getDoor(doors, c.doorId);
          if (d && d.openProgress < 0.35) {
            ctx.save();
            ctx.strokeStyle = "rgba(156, 236, 250, 0.52)";
            ctx.lineWidth = 1.2;
            ctx.setLineDash([3, 4]);
            for (let j = -1; j <= 1; j++) {
              const sy = d.ly + j * 7 + Math.sin(t * 9 + j) * 1.2;
              const dir = id === "hold" ? -1 : 1;
              ctx.beginPath();
              ctx.moveTo(d.lx + dir * 4, sy);
              ctx.quadraticCurveTo(
                d.lx + dir * 18,
                sy + 2,
                d.lx + dir * (24 + Math.sin(t * 11 + j) * 4),
                sy + 10
              );
              ctx.stroke();
            }
            ctx.setLineDash([]);
            ctx.restore();
          }
        }
      }

      // Subtle compartment flood status tag inside cutaway
      if (interiorAlpha > 0.38) {
        const tag = `${c.label} · ${c.status.toUpperCase()}`;
        const tx = (c.x1 + c.x2) * 0.5;
        const ty = c.yTop + 10;
        const col =
          c.status === "submerged"
            ? "#ff9274"
            : c.status === "flooded"
            ? "#f8c064"
            : c.status === "seeping"
            ? "#72d8ec"
            : "rgba(148, 206, 198, 0.72)";
        ctx.font = "600 7px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(3, 12, 20, 0.72)";
        const tw = ctx.measureText(tag).width + 8;
        ctx.beginPath();
        ctx.roundRect(tx - tw * 0.5, ty - 5.5, tw, 11, 999);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.fillText(tag, tx, ty + 2.5);
      }
    }

    ctx.restore();
  }

  return {
    createState,
    getWaterYAt,
    update,
    draw,
    drawDeckFloodOverlays,
  };
})();
