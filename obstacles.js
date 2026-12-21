"use strict";

/**
 * GalleonObstacles — Shifting Wheeled Cannons & Loose Iron Ballast Obstacles.
 *
 * Five heavy physics-driven obstacles roll and slide across the lower Gun Deck
 * and flooded Cargo Hold responding to:
 *   - Live galleon tilt trim (engaging rigging-ballast valves changes roll force!)
 *   - 10-second flood surges (rocks cannons & ballast blocks across the decks)
 *   - Sealed auxiliary bulkhead doors (act as physical stops with impact sparks)
 *   - Sonar pulses & Thermal Discharges (impulse nearby loose mass)
 *
 * Obstacles physically deflect/knock back the diver on contact with impact
 * sparks, bubble puffs, and optional muffled metallic clangs.
 */
window.GalleonObstacles = (() => {
  function createState() {
    return {
      items: [
        // --- Gun Deck wheeled runaway iron cannons (deck floor y = -4) ---
        {
          id: "cannon-aft",
          kind: "cannon",
          deckId: "gundeck",
          x: -142,
          y: -4,
          minX: -196,
          maxX: -94,
          halfW: 15,
          height: 16,
          vx: 0,
          wheelRot: 0,
          mass: 1.15,
          flash: 0,
          doorId: "gundeck-door",
          doorSide: -1, // blocked by closed gundeck-door on right
        },
        {
          id: "cannon-mid",
          kind: "cannon",
          deckId: "gundeck",
          x: -24,
          y: -4,
          minX: -70,
          maxX: 30,
          halfW: 16,
          height: 17,
          vx: 14,
          wheelRot: 0,
          mass: 1.25,
          flash: 0,
          doorId: "gundeck-door",
          doorSide: 1, // blocked by closed gundeck-door on left
        },
        {
          id: "cannon-fore",
          kind: "cannon",
          deckId: "gundeck",
          x: 112,
          y: -4,
          minX: 48,
          maxX: 162,
          halfW: 15,
          height: 16,
          vx: -10,
          wheelRot: 0,
          mass: 1.1,
          flash: 0,
          doorId: null,
          doorSide: 0,
        },
        // --- Cargo Hold heavy sliding iron ballast blocks (bilge floor y = +42) ---
        {
          id: "ballast-aft",
          kind: "ballast",
          deckId: "hold",
          x: -98,
          y: 42,
          minX: -168,
          maxX: -4,
          halfW: 14,
          height: 14,
          vx: 8,
          wheelRot: 0,
          mass: 1.6,
          flash: 0,
          doorId: "hold-door",
          doorSide: -1,
        },
        {
          id: "ballast-fore",
          kind: "ballast",
          deckId: "hold",
          x: 84,
          y: 42,
          minX: 28,
          maxX: 158,
          halfW: 15,
          height: 15,
          vx: -12,
          wheelRot: 0,
          mass: 1.7,
          flash: 0,
          doorId: "hold-door",
          doorSide: 1,
        },
      ],
      sparks: [],
      dust: [],
    };
  }

  function spawnImpactSparks(os, lx, ly, dirX, count) {
    for (let i = 0; i < count; i++) {
      if (os.sparks.length > 48) os.sparks.shift();
      os.sparks.push({
        lx,
        ly,
        vx: dirX * (22 + Math.random() * 44) + (Math.random() - 0.5) * 28,
        vy: -14 - Math.random() * 34,
        age: 0,
        life: 0.28 + Math.random() * 0.24,
      });
    }
  }

  function spawnDust(os, lx, ly, dirX) {
    if (os.dust.length > 36) os.dust.shift();
    os.dust.push({
      lx,
      ly: ly - 2,
      vx: -dirX * (8 + Math.random() * 14),
      vy: -5 - Math.random() * 10,
      r: 3 + Math.random() * 4,
      age: 0,
      life: 0.55 + Math.random() * 0.45,
    });
  }

  /**
   * Called on every 10-second flood surge to rock loose cannons & ballast!
   */
  function applySurgeRocking(os, strength = 1.0) {
    for (let i = 0; i < os.items.length; i++) {
      const it = os.items[i];
      const dir = i % 2 === 0 ? 1 : -1;
      it.vx += dir * (48 + Math.random() * 28) * strength / it.mass;
      it.flash = Math.max(it.flash, 0.5);
    }
  }

  /**
   * Called by Sonar pulses / Thermal Discharges to shove nearby shifting obstacles.
   */
  function impulseNearby(os, lx, ly, radius, force = 68) {
    for (const it of os.items) {
      const dx = it.x - lx;
      const dy = it.y - 8 - ly;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 1) {
        const f = (1 - d / radius) * force / it.mass;
        it.vx += (dx >= 0 ? 1 : -1) * f;
      }
    }
  }

  function update(os, dt, t, env) {
    const { tf, diver, doors, water, screenToShip, onImpact } = env;
    const tiltForce = Math.sin(tf.tilt) * 195; // positive tilt pulls bow-right (+x)

    for (const it of os.items) {
      // 1. Submerged viscous drag scaling from compartment flood depth
      const comp = water && water.decks && water.decks[it.deckId];
      const subFill = comp ? comp.fill : 0.2;
      const drag = it.kind === "cannon" ? 0.968 : 0.952;
      const waterDrag = drag - subFill * 0.018;

      // Gentle rhythmic hull roll wave + gravity down ship tilt
      const waveRock = Math.sin(t * 0.52 + it.x * 0.02) * 16;
      const accel = (tiltForce + waveRock) / it.mass;
      it.vx += accel * dt;
      it.vx *= Math.pow(waterDrag, dt * 60);

      // Clamp max sliding speed
      const maxV = it.kind === "cannon" ? 96 : 64;
      it.vx = Math.max(-maxV, Math.min(maxV, it.vx));

      it.x += it.vx * dt;
      it.wheelRot += (it.vx * dt) / 3.8;
      it.flash = Math.max(0, it.flash - dt * 2.2);

      // Skid dust when moving quickly
      if (Math.abs(it.vx) > 22 && Math.random() < dt * 9) {
        spawnDust(os, it.x - Math.sign(it.vx) * it.halfW * 0.6, it.y, Math.sign(it.vx));
      }

      // 2. Dynamic bounds including closed auxiliary bulkhead door barriers
      let leftBound = it.minX;
      let rightBound = it.maxX;
      if (it.doorId && doors && window.GalleonDoors) {
        const d = window.GalleonDoors.getDoor(doors, it.doorId);
        if (d && d.openProgress < 0.45) {
          if (it.doorSide === -1) {
            rightBound = Math.min(rightBound, d.lx - 6 - it.halfW);
          } else if (it.doorSide === 1) {
            leftBound = Math.max(leftBound, d.lx + 6 + it.halfW);
          }
        }
      }

      if (it.x < leftBound) {
        it.x = leftBound;
        if (Math.abs(it.vx) > 16) {
          it.flash = 0.8;
          spawnImpactSparks(os, it.x - it.halfW, it.y - 6, 1, 5);
          if (typeof onImpact === "function") onImpact(Math.abs(it.vx) / maxV);
        }
        it.vx = Math.abs(it.vx) * 0.42;
      } else if (it.x > rightBound) {
        it.x = rightBound;
        if (Math.abs(it.vx) > 16) {
          it.flash = 0.8;
          spawnImpactSparks(os, it.x + it.halfW, it.y - 6, -1, 5);
          if (typeof onImpact === "function") onImpact(Math.abs(it.vx) / maxV);
        }
        it.vx = -Math.abs(it.vx) * 0.42;
      }

      // 3. Physical diver collision & knockback impulse
      if (diver && screenToShip) {
        const dl = screenToShip(diver.x, diver.y, tf);
        const topY = it.y - it.height - 6;
        if (dl.y > topY && dl.y < it.y + 8) {
          const dx = dl.x - it.x;
          const minSep = it.halfW + 13;
          if (Math.abs(dx) < minSep) {
            const side = dx >= 0 ? 1 : -1;
            const knock = (92 + Math.abs(it.vx) * 1.4) * side;
            diver.vx += knock;
            diver.vy -= 48;
            diver.landSquish = Math.max(diver.landSquish, 0.45);
            it.flash = 0.9;
            it.vx -= side * 12;
            spawnImpactSparks(os, it.x + side * it.halfW, dl.y, side, 6);
            if (typeof onImpact === "function") onImpact(0.72);
          }
        }
      }
    }

    // 4. Update spark & skid dust pools
    for (let i = os.sparks.length - 1; i >= 0; i--) {
      const s = os.sparks[i];
      s.age += dt;
      s.lx += s.vx * dt;
      s.ly += s.vy * dt;
      s.vy += 46 * dt;
      if (s.age >= s.life) os.sparks.splice(i, 1);
    }
    for (let i = os.dust.length - 1; i >= 0; i--) {
      const d = os.dust[i];
      d.age += dt;
      d.lx += d.vx * dt;
      d.ly += d.vy * dt;
      d.r += 5 * dt;
      if (d.age >= d.life) os.dust.splice(i, 1);
    }
  }

  /**
   * Renders shifting wheeled cannons, loose brass-strapped iron ballast blocks,
   * skid dust, and metallic impact sparks inside ship-local coordinates.
   */
  function drawObstacles(ctx, os, t, interiorAlpha) {
    if (interiorAlpha <= 0.08) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, interiorAlpha * 0.98);

    // Skid dust puffs behind moving obstacles
    for (const d of os.dust) {
      const a = (1 - d.age / d.life) * 0.28;
      ctx.fillStyle = `rgba(116, 178, 194, ${a})`;
      ctx.beginPath();
      ctx.arc(d.lx, d.ly, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const it of os.items) {
      ctx.save();
      ctx.translate(it.x, it.y);

      const speedNorm = Math.min(1, Math.abs(it.vx) / 55);

      // Motion warning halo when sliding briskly or impacting
      if (speedNorm > 0.25 || it.flash > 0.05) {
        const a = Math.max(speedNorm * 0.28, it.flash * 0.48);
        const col = it.flash > 0.25 ? "255, 168, 86" : "240, 128, 72";
        const g = ctx.createRadialGradient(0, -8, 2, 0, -8, 28);
        g.addColorStop(0, `rgba(${col}, ${a})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -8, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      if (it.kind === "cannon") {
        // --- Loose Wheeled Runaway Iron Cannon ---
        // Stepped timber gun carriage
        ctx.fillStyle = it.flash > 0.1 ? "#4c3220" : "#342216";
        ctx.fillRect(-12, -10, 24, 6.5);
        ctx.strokeStyle = "rgba(182, 146, 98, 0.42)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-12, -10, 24, 6.5);

        // Spinning spoked carriage wheels
        for (const wx of [-8.5, 8.5]) {
          ctx.save();
          ctx.translate(wx, -3.2);
          ctx.rotate(it.wheelRot);
          ctx.fillStyle = "#0e1a22";
          ctx.beginPath();
          ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(164, 140, 102, 0.65)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-3, 0);
          ctx.lineTo(3, 0);
          ctx.moveTo(0, -3);
          ctx.lineTo(0, 3);
          ctx.stroke();
          ctx.restore();
        }

        // Heavy dark-iron cannon barrel
        const facing = it.vx >= 0 ? 1 : -1;
        ctx.fillStyle = "#142630";
        ctx.beginPath();
        ctx.moveTo(-13 * facing, -16);
        ctx.lineTo(15 * facing, -14);
        ctx.lineTo(15 * facing, -9.5);
        ctx.lineTo(-13 * facing, -8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle =
          speedNorm > 0.35
            ? `rgba(255, 188, 106, ${0.45 + speedNorm * 0.45})`
            : "rgba(116, 198, 218, 0.38)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Motion chevron arrow on fast-sliding cannon
        if (speedNorm > 0.38) {
          ctx.strokeStyle = `rgba(255, 178, 92, ${speedNorm * 0.72})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(facing * 18, -11);
          ctx.lineTo(facing * 23, -11);
          ctx.lineTo(facing * 20, -14);
          ctx.moveTo(facing * 23, -11);
          ctx.lineTo(facing * 20, -8);
          ctx.stroke();
        }
      } else {
        // --- Heavy Sliding Cast-Iron Ballast Block ---
        ctx.fillStyle = it.flash > 0.1 ? "#362b22" : "#12212a";
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(-11, -13);
        ctx.lineTo(11, -13);
        ctx.lineTo(14, 0);
        ctx.closePath();
        ctx.fill();

        // Riveted brass securing straps
        ctx.fillStyle = "rgba(186, 140, 74, 0.65)";
        ctx.fillRect(-8.5, -13, 2.8, 13);
        ctx.fillRect(5.7, -13, 2.8, 13);

        // Rim highlight shifting amber under high speed
        ctx.strokeStyle =
          speedNorm > 0.3
            ? `rgba(255, 194, 102, ${0.48 + speedNorm * 0.4})`
            : "rgba(116, 186, 204, 0.42)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Hazard diagonal gleam bar
        ctx.fillStyle = speedNorm > 0.3 ? "rgba(255, 166, 78, 0.85)" : "rgba(116, 172, 186, 0.4)";
        ctx.fillRect(-4, -7.5, 8, 2.2);
      }

      ctx.restore();
    }

    // Metallic collision sparks
    for (const s of os.sparks) {
      const a = 1 - s.age / s.life;
      ctx.fillStyle = `rgba(255, 224, 148, ${a})`;
      ctx.beginPath();
      ctx.arc(s.lx, s.ly, 1.8 * a + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  return {
    createState,
    applySurgeRocking,
    impulseNearby,
    update,
    drawObstacles,
  };
})();
