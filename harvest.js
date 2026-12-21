"use strict";

/**
 * GalleonHarvest — Heat Energy Harvesting, Storage & Thermal Discharge System.
 *
 * Core Loop:
 *   1. SIPHON (Hold [Q] or toggle Auto-Harvest pill):
 *      Connects a braided amber-cyan thermal siphon beam from the nearest
 *      active Heat Source (hydrothermal vent, Cargo Hold core, stern brazier)
 *      or glowing Cooling Ember into the diver's Thermopile Backpack.
 *      - Siphoning a Cooling Ember drains its temp into pale cyan quench steam.
 *      - Siphoning a Heat Source draws steady infinite hydrothermal current.
 *   2. STORE (0..100% Thermal Cell + lifetime Joules counter):
 *      Tops up diver boost energy and charges the diver's glowing pack cell.
 *   3. CHANNEL / DISCHARGE:
 *      - [E] near a dim ember spends 18% charge to super-stoke it to 100%.
 *      - [E] near a ballast valve spends 25% charge for instant winch engagement.
 *      - [X] (or Pulse button) unleashes a golden Thermal Discharge shockwave
 *        reheating all nearby embers and nudging nearby ballast counterweights!
 */
window.GalleonHarvest = (() => {
  const MAX_RANGE = 165;
  const EMBER_MIN_TEMP = 0.2;

  function createState() {
    return {
      stored: 28, // start partially charged so players can test spending right away
      maxStored: 100,
      totalJ: 0,
      autoHarvest: false,
      siphoning: false,
      beamAlpha: 0,
      target: null, // currently siphoning { x, y, kind, ref, rate, temp }
      nearTarget: null, // closest harvestable node in range (for prompt)
      orbs: [], // traveling energy orbs racing along siphon arc
      bursts: [], // expanding discharge shockwaves
      orbTimer: 0,
      fullNotified: false,
      dischargeFlash: 0,
    };
  }

  function findBestTarget(env) {
    const { diver, thermal, sensor } = env;
    if (!diver) return null;

    let best = null;
    let bestScore = Infinity;

    // 1. Check continuous hydrothermal Heat Sources (from sensor's screen-space list)
    if (sensor && sensor.sources) {
      for (const n of sensor.sources) {
        if (n.kind !== "vent" && n.kind !== "core" && n.kind !== "brazier") continue;
        const d = Math.hypot(n.x - diver.x, n.y - diver.y);
        if (d <= MAX_RANGE) {
          // Slight priority boost for continuous Heat Sources
          const score = d * 0.85;
          if (score < bestScore) {
            bestScore = score;
            best = {
              x: n.x,
              y: n.y,
              kind: n.kind,
              label: n.label || "HEAT SOURCE",
              rate: n.kind === "core" ? 28 : n.kind === "vent" ? 24 : 18,
              ref: null,
              dist: d,
            };
          }
        }
      }
    }

    // 2. Check glowing Cooling Embers
    if (thermal && thermal.embers) {
      for (const em of thermal.embers) {
        if (em.temp <= EMBER_MIN_TEMP) continue;
        const d = Math.hypot(em.x - diver.x, em.y - diver.y);
        if (d <= MAX_RANGE - 10) {
          const score = d + (1 - em.temp) * 35;
          if (score < bestScore) {
            bestScore = score;
            best = {
              x: em.x,
              y: em.y,
              kind: "ember",
              label: "EMBER",
              rate: 14 + em.temp * 18,
              ref: em,
              dist: d,
            };
          }
        }
      }
    }

    return best;
  }

  function spendCharge(h, amount) {
    if (h.stored < amount) return false;
    h.stored = Math.max(0, h.stored - amount);
    if (h.stored < h.maxStored * 0.96) h.fullNotified = false;
    return true;
  }

  function triggerDischarge(h, env) {
    const { diver, thermal, mech, tf, screenToShip, onDischarge } = env;
    if (!diver || h.stored < 20) return false;

    const spent = h.stored;
    const power = Math.min(1, spent / 65);
    h.stored = 0;
    h.fullNotified = false;
    h.dischargeFlash = 1;

    const blastR = 160 + power * 180;
    h.bursts.push({
      x: diver.x,
      y: diver.y - 6,
      r: 14,
      maxR: blastR,
      alpha: 0.95,
      power,
    });

    // Reheat all cooling embers inside shockwave radius
    if (thermal && thermal.embers) {
      for (const em of thermal.embers) {
        const dx = em.x - diver.x;
        const dy = em.y - diver.y;
        const d = Math.hypot(dx, dy);
        if (d < blastR) {
          const f = 1 - d / blastR;
          em.temp = Math.min(1, em.temp + (0.38 + 0.62 * power) * (0.4 + 0.6 * f));
          if (d > 1) {
            em.vx += (dx / d) * f * 85;
            em.vy += (dy / d) * f * 65;
          }
        }
      }
    }

    // Surge/impulse nearby rigging-ballast valves & counterweights
    if (mech && window.GalleonMechanisms && screenToShip && tf) {
      const local = screenToShip(diver.x, diver.y, tf);
      window.GalleonMechanisms.impulseNearby(mech, local.x, local.y, blastR * 1.15);
      for (const st of mech.stations) {
        const d = Math.hypot(local.x - st.valve.x, local.y - st.valve.y);
        if (d < 130 && st.target > 0.5) {
          st.charge = Math.min(1, st.charge + 0.35 * power);
          st.ventTimer = 0.85;
        }
      }
    }

    // Also top up diver's thermopile boost energy slightly on release
    diver.energy = Math.min(1, diver.energy + 0.28 * power);
    diver.exhausted = false;

    if (typeof onDischarge === "function") onDischarge(power);
    return true;
  }

  function update(h, dt, t, env) {
    const { diver, siphonHeld, onFullCharge } = env;
    const candidate = findBestTarget(env);
    h.nearTarget = candidate;

    const wantsHarvest = Boolean(siphonHeld || h.autoHarvest);
    const active = wantsHarvest && candidate !== null && h.stored < h.maxStored - 0.1;

    h.siphoning = active;
    h.target = active ? candidate : null;

    const alphaTarget = active ? 1 : 0;
    h.beamAlpha += (alphaTarget - h.beamAlpha) * (1 - Math.exp(-dt * 10));
    h.dischargeFlash = Math.max(0, h.dischargeFlash - dt * 2.6);

    if (active && candidate) {
      // Transfer thermal energy from source/ember -> diver cell
      let gain = candidate.rate * dt;

      if (candidate.kind === "ember" && candidate.ref) {
        const em = candidate.ref;
        const drain = Math.min(em.temp - EMBER_MIN_TEMP, dt * 0.28);
        if (drain > 0) {
          em.temp -= drain;
          // Gently pull harvested ember closer while siphoning
          const dx = diver.x - em.x;
          const dy = diver.y - em.y;
          const d = Math.hypot(dx, dy) || 1;
          em.vx += (dx / d) * 24 * dt;
          em.vy += (dy / d) * 24 * dt;
          gain = drain * 125;
        } else {
          gain = 0;
        }
      }

      if (gain > 0) {
        h.stored = Math.min(h.maxStored, h.stored + gain);
        h.totalJ += gain * 12; // display in scaled Joules
        // Siphoning also tops up diver suit boost energy smoothly
        if (diver && diver.energy < 1) {
          diver.energy = Math.min(1, diver.energy + dt * 0.22);
          if (diver.exhausted && diver.energy > 0.22) diver.exhausted = false;
        }

        if (h.stored >= h.maxStored - 0.1 && !h.fullNotified) {
          h.fullNotified = true;
          if (typeof onFullCharge === "function") onFullCharge();
        }
      }

      // Spawn glowing thermal orbs racing along siphon arc from source -> diver
      h.orbTimer -= dt;
      if (h.orbTimer <= 0) {
        h.orbTimer = 0.065;
        h.orbs.push({
          sx: candidate.x,
          sy: candidate.y,
          tx: diver.x - diver.flipScale * 8,
          ty: diver.y - 2,
          u: 0,
          speed: 1.8 + Math.random() * 0.8,
          bend: (Math.random() - 0.5) * 44,
          r: 2.2 + Math.random() * 2.2,
        });
      }
    }

    // Update traveling orbs
    for (let i = h.orbs.length - 1; i >= 0; i--) {
      const o = h.orbs[i];
      o.u += o.speed * dt;
      if (diver) {
        o.tx = diver.x - diver.flipScale * 8;
        o.ty = diver.y - 2;
      }
      if (o.u >= 1) h.orbs.splice(i, 1);
    }

    // Update discharge shockwaves
    for (let i = h.bursts.length - 1; i >= 0; i--) {
      const b = h.bursts[i];
      b.r += (320 + b.power * 180) * dt;
      b.alpha = Math.max(0, 1 - b.r / b.maxR);
      if (b.r >= b.maxR) h.bursts.splice(i, 1);
    }
  }

  function draw(ctx, h, t, env) {
    const { diver } = env;
    if (!diver) return;

    // 1. Subtle glowing stored-charge aura on diver's thermopile pack
    const chargeNorm = h.stored / h.maxStored;
    if (chargeNorm > 0.08 || h.dischargeFlash > 0.05) {
      const px = diver.x - diver.flipScale * 8;
      const py = diver.y - 2;
      const rad = 18 + chargeNorm * 22 + h.dischargeFlash * 28;
      const pg = ctx.createRadialGradient(px, py, 2, px, py, rad);
      pg.addColorStop(
        0,
        `rgba(255, 206, 114, ${Math.min(0.65, chargeNorm * 0.24 + h.dischargeFlash * 0.45)})`
      );
      pg.addColorStop(1, "rgba(240, 128, 36, 0)");
      ctx.save();
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Targeting bracket & [Q] HARVEST prompt on nearest harvestable heat source/ember
    if (h.nearTarget && !h.siphoning && h.stored < h.maxStored - 0.5) {
      const nt = h.nearTarget;
      const pulse = 0.72 + 0.28 * Math.sin(t * 4.5);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 198, 102, ${0.55 * pulse})`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(nt.x, nt.y, nt.kind === "ember" ? 15 : 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const label = h.autoHarvest ? "HARVESTING" : "[Q] HARVEST";
      ctx.font = "600 8px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lw = ctx.measureText(label).width + 12;
      const ly = nt.y - (nt.kind === "ember" ? 24 : 34);
      ctx.fillStyle = "rgba(18, 14, 10, 0.84)";
      ctx.strokeStyle = `rgba(248, 182, 86, ${0.65 * pulse})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(nt.x - lw * 0.5, ly - 7, lw, 14, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffe6ad";
      ctx.fillText(label, nt.x, ly + 0.5);
      ctx.restore();
    }

    // 3. Active Braided Amber-Cyan Thermal Siphon Beam
    if (h.beamAlpha > 0.04 && h.target) {
      const sx = h.target.x;
      const sy = h.target.y;
      const tx = diver.x - diver.flipScale * 8;
      const ty = diver.y - 2;
      const mx = (sx + tx) * 0.5;
      const my = (sy + ty) * 0.5;
      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const wave1 = Math.sin(t * 9) * 14;
      const wave2 = Math.cos(t * 7.5 + 1.1) * 12;

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = h.beamAlpha;

      // Soft outer cyan-ionization sheath
      ctx.strokeStyle = "rgba(96, 224, 244, 0.42)";
      ctx.lineWidth = 6.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx + nx * wave2, my + ny * wave2, tx, ty);
      ctx.stroke();

      // Core hot amber strand
      ctx.strokeStyle = "rgba(255, 188, 86, 0.85)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx + nx * wave1, my + ny * wave1, tx, ty);
      ctx.stroke();

      // Bright braided white-gold filament
      ctx.strokeStyle = "rgba(255, 244, 204, 0.92)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx - nx * wave1 * 0.7, my - ny * wave1 * 0.7, tx, ty);
      ctx.stroke();

      // Source extraction flare ring
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, 26);
      sg.addColorStop(0, "rgba(255, 232, 162, 0.78)");
      sg.addColorStop(1, "rgba(240, 132, 38, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // 4. Traveling harvested thermal energy orbs
    if (h.orbs.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (const o of h.orbs) {
        const u = o.u;
        const mx = (o.sx + o.tx) * 0.5;
        const my = (o.sy + o.ty) * 0.5 + o.bend;
        const inv = 1 - u;
        const x = inv * inv * o.sx + 2 * inv * u * mx + u * u * o.tx;
        const y = inv * inv * o.sy + 2 * inv * u * my + u * u * o.ty;

        const g = ctx.createRadialGradient(x, y, 0.4, x, y, o.r * 3.2);
        g.addColorStop(0, "rgba(255, 244, 198, 0.96)");
        g.addColorStop(0.45, "rgba(248, 166, 62, 0.55)");
        g.addColorStop(1, "rgba(240, 110, 24, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, o.r * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Thermal Discharge expanding golden shockwave rings
    if (h.bursts.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (const b of h.bursts) {
        const g = ctx.createRadialGradient(
          b.x,
          b.y,
          Math.max(1, b.r - 34),
          b.x,
          b.y,
          b.r + 8
        );
        g.addColorStop(0, "rgba(255, 180, 72, 0)");
        g.addColorStop(0.75, `rgba(255, 182, 74, ${b.alpha * 0.34})`);
        g.addColorStop(0.95, `rgba(255, 242, 188, ${b.alpha * 0.78})`);
        g.addColorStop(1, "rgba(255, 180, 72, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  return {
    createState,
    spendCharge,
    triggerDischarge,
    update,
    draw,
  };
})();
