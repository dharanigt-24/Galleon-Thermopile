"use strict";

/**
 * GalleonLevers — Heavy Brass-and-Iron Submerged Control Levers.
 *
 * Four notched quadrant levers bolted inside the galleon's lower & stern decks:
 *   1. Bilge Pump Lever   (bilge-lever)    — Cargo Hold floor  -> toggles active bilge pump
 *   2. Ballast Trim Lever (manifold-lever) — Gun Deck midship  -> engages/releases all 3 ballast valves
 *   3. Thermal Shunt Lever(shunt-lever)    — Gun Deck forward  -> stokes embers + vents thermal pulse
 *   4. Bulkhead Seal Lever(bulkhead-lever) — Stern Cabin       -> seals/unseals all unlocked doors
 *
 * Each lever detects whether it is currently submerged beneath the live flood
 * plane: submerged levers swing with heavier viscous damping, emit trapped hinge
 * bubbles when thrown, and shimmer with a faint teal underwater meniscus ring.
 */
window.GalleonLevers = (() => {
  const INTERACT_RANGE = 60;

  function createState() {
    return {
      levers: [
        {
          id: "bilge-lever",
          label: "Bilge Pump",
          short: "Bilge",
          deckId: "hold",
          lx: 112,
          ly: 38,
          isOn: false,
          angle: -0.68, // -0.68 OFF .. +0.68 ON
          angleVel: 0,
          submerged: true,
          cooldown: 0,
          flash: 0,
        },
        {
          id: "manifold-lever",
          label: "Ballast Trim",
          short: "Trim",
          deckId: "gundeck",
          lx: -46,
          ly: -8,
          isOn: false,
          angle: -0.68,
          angleVel: 0,
          submerged: false,
          cooldown: 0,
          flash: 0,
        },
        {
          id: "shunt-lever",
          label: "Thermal Shunt",
          short: "Shunt",
          deckId: "gundeck",
          lx: 78,
          ly: -8,
          isOn: false,
          angle: -0.68,
          angleVel: 0,
          cooldown: 0,
          flash: 0,
        },
        {
          id: "bulkhead-lever",
          label: "Bulkhead Seal",
          short: "Seal",
          deckId: "stern",
          lx: -176,
          ly: -48,
          isOn: false,
          angle: -0.68,
          angleVel: 0,
          submerged: false,
          cooldown: 0,
          flash: 0,
        },
      ],
      nearLever: null,
      bubbles: [],
    };
  }

  function getLever(ls, id) {
    return ls.levers.find((l) => l.id === id) || null;
  }

  function getNearestLever(ls, lx, ly, maxDist = INTERACT_RANGE) {
    let best = null;
    let bestD = maxDist;
    for (const l of ls.levers) {
      const d = Math.hypot(lx - l.lx, ly - (l.ly - 10));
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    return best;
  }

  function spawnLeverBubbles(ls, lx, ly, count) {
    for (let i = 0; i < count; i++) {
      if (ls.bubbles.length > 52) ls.bubbles.shift();
      ls.bubbles.push({
        lx: lx + (Math.random() - 0.5) * 10,
        ly: ly - 4 + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 20,
        vy: -20 - Math.random() * 26,
        r: 1.4 + Math.random() * 2.4,
        age: 0,
        life: 0.9 + Math.random() * 0.8,
      });
    }
  }

  function pull(ls, lever, onPull) {
    if (!lever || lever.cooldown > 0) return false;
    lever.isOn = !lever.isOn;
    lever.cooldown = lever.submerged ? 0.55 : 0.35;
    lever.flash = 1.0;
    lever.angleVel = lever.isOn ? 5.2 : -5.2;

    spawnLeverBubbles(ls, lever.lx, lever.ly, lever.submerged ? 12 : 4);
    if (typeof onPull === "function") onPull(lever);
    return true;
  }

  function update(ls, dt, t, env) {
    const { diver, water, tf, screenToShip, shipToScreen } = env;

    // Nearest lever for diegetic [E] prompt
    if (diver && screenToShip && tf) {
      const dl = screenToShip(diver.x, diver.y, tf);
      ls.nearLever = getNearestLever(ls, dl.x, dl.y, INTERACT_RANGE);
    } else {
      ls.nearLever = null;
    }

    for (const l of ls.levers) {
      // Determine live submersion state from water plane & compartment fill
      let sub = false;
      if (water && tf && shipToScreen) {
        const sp = shipToScreen(l.lx, l.ly - 10, tf);
        const wy = window.GalleonWater ? window.GalleonWater.getWaterYAt(water, sp.x, t) : water.surfaceY;
        const comp = water.decks && water.decks[l.deckId];
        sub = sp.y > wy || (comp && comp.fill > 0.35);
      }
      l.submerged = sub;

      // Keep bilge lever visually synced if player toggled Pump via [P] or HUD
      if (l.id === "bilge-lever" && water) {
        if (l.isOn !== water.pumping && l.cooldown <= 0) {
          l.isOn = water.pumping;
        }
      }

      // Damped angular throw physics (heavier viscous drag when submerged!)
      const targetAng = l.isOn ? 0.68 : -0.68;
      const stiffness = sub ? 22 : 42;
      const damping = sub ? 8.5 : 10.5;
      l.angleVel += ((targetAng - l.angle) * stiffness - l.angleVel * damping) * dt;
      l.angle += l.angleVel * dt;

      l.cooldown = Math.max(0, l.cooldown - dt);
      l.flash = Math.max(0, l.flash - dt * 2.2);

      // Subtle continuous hinge micro-bubbles on submerged levers
      if (sub && Math.random() < dt * 1.4) {
        spawnLeverBubbles(ls, l.lx, l.ly, 1);
      }
    }

    // Update trapped lever bubbles
    for (let i = ls.bubbles.length - 1; i >= 0; i--) {
      const b = ls.bubbles[i];
      b.age += dt;
      b.lx += (b.vx + Math.sin(b.age * 7 + i) * 4) * dt;
      b.ly += b.vy * dt;
      if (b.age >= b.life) ls.bubbles.splice(i, 1);
    }
  }

  /**
   * Renders notched brass control levers, status lamps, submersion halos,
   * and diegetic [E] prompts inside ship-local coordinate space.
   */
  function drawLevers(ctx, ls, t, interiorAlpha) {
    const vis = Math.max(0.28, interiorAlpha);
    ctx.save();

    for (const l of ls.levers) {
      const isNear = ls.nearLever && ls.nearLever.id === l.id;
      const alpha = l.deckId === "stern" ? Math.max(0.76, vis) : vis;

      ctx.save();
      ctx.translate(l.lx, l.ly);
      ctx.globalAlpha = alpha;

      // Subtle ambient glow when submerged, active, flashed, or diver nearby
      if (l.isOn || l.flash > 0.05 || isNear || l.submerged) {
        const col = l.flash > 0.05
          ? "255, 224, 146"
          : l.isOn
          ? "116, 232, 248"
          : l.submerged
          ? "62, 168, 198"
          : "240, 180, 96";
        const a = l.flash > 0.05 ? l.flash * 0.55 : isNear ? 0.36 : l.isOn ? 0.28 : 0.14;
        const r = isNear ? 28 : 20;
        const g = ctx.createRadialGradient(0, -10, 2, 0, -10, r);
        g.addColorStop(0, `rgba(${col}, ${a})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -10, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Curved brass notched quadrant housing bolted to deck floor
      ctx.fillStyle = "#102028";
      ctx.beginPath();
      ctx.arc(0, 0, 10, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = l.submerged ? "rgba(104, 188, 206, 0.55)" : "rgba(182, 146, 92, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Engraved notch indicator pips (OFF left / ON right)
      ctx.fillStyle = l.isOn ? "rgba(62, 84, 96, 0.55)" : "#f0865a";
      ctx.beginPath();
      ctx.arc(-6.5, -4, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = l.isOn ? "#82f0ff" : "rgba(62, 84, 96, 0.55)";
      ctx.beginPath();
      ctx.arc(6.5, -4, 1.6, 0, Math.PI * 2);
      ctx.fill();

      // Pivoting heavy iron lever arm + weathered red-bronze ball grip
      ctx.save();
      ctx.rotate(l.angle);
      ctx.strokeStyle = "#8a9ea8";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(0, -18);
      ctx.stroke();

      // Ball grip knob
      ctx.fillStyle = l.isOn ? "#f5b858" : "#9c4838";
      ctx.beginPath();
      ctx.arc(0, -19, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = l.isOn ? "#fff0ba" : "rgba(255, 198, 178, 0.55)";
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();

      // Heavy cast-iron base plate
      ctx.fillStyle = "#0a171e";
      ctx.fillRect(-11, -2, 22, 4);

      // Subtle label & submersion dot beneath base in cutaway
      if (interiorAlpha > 0.42 || isNear) {
        ctx.font = "600 6.8px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = l.submerged ? "#7cdcf0" : "rgba(218, 196, 152, 0.8)";
        ctx.fillText(l.short.toUpperCase(), 0, 10);
      }

      // Diegetic [E] PULL prompt when diver swims close
      if (isNear) {
        const bob = Math.sin(t * 4) * 1.6;
        const prompt = `[E] PULL · ${l.label.toUpperCase()}${l.submerged ? " ~" : ""}`;
        ctx.font = "600 7.5px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const pw = ctx.measureText(prompt).width + 10;
        const py = -34 + bob;
        ctx.fillStyle = "rgba(4, 16, 26, 0.9)";
        ctx.strokeStyle = l.isOn ? "rgba(116, 234, 248, 0.8)" : "rgba(248, 192, 92, 0.8)";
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

    // Trapped lever hinge bubbles
    for (const b of ls.bubbles) {
      const a = (1 - b.age / b.life) * 0.55;
      ctx.strokeStyle = `rgba(176, 238, 250, ${a})`;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.arc(b.lx, b.ly, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  return {
    createState,
    getLever,
    getNearestLever,
    pull,
    update,
    drawLevers,
  };
})();
