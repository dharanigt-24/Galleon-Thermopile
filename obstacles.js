"use strict";

/**
 * GalleonObstacles — Full Collision Detection & Shifting Obstacle Movement.
 *
 * Manages:
 *  - 3 Gun Deck wheeled runaway cannons & 2 Cargo Hold cast-iron ballast blocks
 *  - Continuous underwater deck-roll movement + ship tilt gravity + 10s surge rocking
 *  - Full 4-side Minimum Translation Vector (MTV) Diver <-> Obstacle resolution
 *    (zero clipping/tunneling; lets diver skim cleanly over tops or bounce sideways)
 *  - Elastic Obstacle <-> Obstacle collisions on shared decks (with sparks & clang)
 *  - Closed Auxiliary Bulkhead Door barrier collisions
 *  - Cooling Ember scattering when hit by sliding heavy mass
 *  - Optional solid Vent Chimney basalt cone deflection in world space
 *  - Toggleable Collision Debug Overlay ([B] key) showing AABBs & velocity vectors
 */
window.GalleonObstacles = (() => {
  const DIVER_HALF_W = 13;
  const DIVER_HALF_H = 18;

  function createState() {
    return {
      debugBounds: false,
      items: [
        // --- Gun Deck wheeled runaway iron cannons (shared floor y = -4) ---
        {
          id: "cannon-aft",
          kind: "cannon",
          deckId: "gundeck",
          x: -154,
          y: -4,
          minX: -206,
          maxX: 162, // full deck rail — stopped dynamically by closed gundeck-door!
          halfW: 15,
          height: 16,
          vx: 22,
          wheelRot: 0,
          mass: 1.15,
          patrolPhase: 0.4,
          flash: 0,
          hitCooldown: 0,
        },
        {
          id: "cannon-mid",
          kind: "cannon",
          deckId: "gundeck",
          x: -24,
          y: -4,
          minX: -206,
          maxX: 162,
          halfW: 16,
          height: 17,
          vx: -18,
          wheelRot: 0,
          mass: 1.25,
          patrolPhase: 2.1,
          flash: 0,
          hitCooldown: 0,
        },
        {
          id: "cannon-fore",
          kind: "cannon",
          deckId: "gundeck",
          x: 118,
          y: -4,
          minX: -206,
          maxX: 162,
          halfW: 15,
          height: 16,
          vx: -16,
          wheelRot: 0,
          mass: 1.1,
          patrolPhase: 4.3,
          flash: 0,
          hitCooldown: 0,
        },
        // --- Cargo Hold heavy sliding iron ballast blocks (shared floor y = +42) ---
        {
          id: "ballast-aft",
          kind: "ballast",
          deckId: "hold",
          x: -102,
          y: 42,
          minX: -176,
          maxX: 160, // full bilge rail — stopped dynamically by closed hold-door!
          halfW: 14,
          height: 14,
          vx: 14,
          wheelRot: 0,
          mass: 1.6,
          patrolPhase: 1.2,
          flash: 0,
          hitCooldown: 0,
        },
        {
          id: "ballast-fore",
          kind: "ballast",
          deckId: "hold",
          x: 92,
          y: 42,
          minX: -176,
          maxX: 160,
          halfW: 15,
          height: 15,
          vx: -16,
          wheelRot: 0,
          mass: 1.7,
          patrolPhase: 3.6,
          flash: 0,
          hitCooldown: 0,
        },
      ],
      sparks: [],
      dust: [],
      contactCount: 0,
    };
  }

  function spawnImpactSparks(os, lx, ly, dirX, count) {
    for (let i = 0; i < count; i++) {
      if (os.sparks.length > 56) os.sparks.shift();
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
    if (os.dust.length > 40) os.dust.shift();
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

  function applySurgeRocking(os, strength = 1.0) {
    for (let i = 0; i < os.items.length; i++) {
      const it = os.items[i];
      const dir = i % 2 === 0 ? 1 : -1;
      it.vx += (dir * (52 + Math.random() * 28) * strength) / it.mass;
      it.flash = Math.max(it.flash, 0.55);
    }
  }

  function impulseNearby(os, lx, ly, radius, force = 68) {
    for (const it of os.items) {
      const dx = it.x - lx;
      const dy = it.y - 8 - ly;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 1) {
        const f = ((1 - d / radius) * force) / it.mass;
        it.vx += (dx >= 0 ? 1 : -1) * f;
      }
    }
  }

  function update(os, dt, t, env) {
    const {
      tf,
      width,
      parallaxX,
      diver,
      doors,
      water,
      thermal,
      getSeabedY,
      screenToShip,
      shipToScreen,
      onImpact,
    } = env;

    const tiltForce = Math.sin(tf.tilt) * 165;
    os.contactCount = 0;

    // 1. Move each obstacle along its shared deck floor with dynamic door stops
    for (const it of os.items) {
      const comp = water && water.decks && water.decks[it.deckId];
      const subFill = comp ? comp.fill : 0.2;
      const baseDrag = it.kind === "cannon" ? 0.976 : 0.962;
      const waterDrag = baseDrag - subFill * 0.015;

      // Combine live hull tilt gravity + continuous underwater surge roll
      const speedMult = os.speedMult || 1.0;
      const waveRoll = Math.sin(t * 0.72 + it.patrolPhase) * 42 * speedMult;
      const accel = (tiltForce + waveRoll) / it.mass;
      it.vx += accel * dt;
      it.vx *= Math.pow(waterDrag, dt * 60);

      const maxV = (it.kind === "cannon" ? 105 : 70) * speedMult;
      it.vx = Math.max(-maxV, Math.min(maxV, it.vx));

      const prevX = it.x;
      it.x += it.vx * dt;
      it.wheelRot += (it.vx * dt) / 3.8;
      it.flash = Math.max(0, it.flash - dt * 2.2);
      it.hitCooldown = Math.max(0, it.hitCooldown - dt);

      if (Math.abs(it.vx) > 22 && Math.random() < dt * 9) {
        spawnDust(os, it.x - Math.sign(it.vx) * it.halfW * 0.6, it.y, Math.sign(it.vx));
      }

      // Check closed auxiliary bulkhead doors along the obstacle's deck (swept side check!)
      let leftBound = it.minX;
      let rightBound = it.maxX;
      if (doors && window.GalleonDoors) {
        const doorId = it.deckId === "gundeck" ? "gundeck-door" : it.deckId === "hold" ? "hold-door" : null;
        const d = doorId ? window.GalleonDoors.getDoor(doors, doorId) : null;
        if (d && d.openProgress < 0.45) {
          if (prevX <= d.lx) {
            rightBound = Math.min(rightBound, d.lx - 6 - it.halfW);
          } else {
            leftBound = Math.max(leftBound, d.lx + 6 + it.halfW);
          }
        }
      }

      if (it.x < leftBound) {
        it.x = leftBound;
        if (Math.abs(it.vx) > 18 && it.hitCooldown <= 0) {
          it.flash = 0.85;
          it.hitCooldown = 0.2;
          spawnImpactSparks(os, it.x - it.halfW, it.y - 6, 1, 5);
          if (typeof onImpact === "function") onImpact(Math.abs(it.vx) / maxV);
        }
        it.vx = Math.abs(it.vx) * 0.55;
      } else if (it.x > rightBound) {
        it.x = rightBound;
        if (Math.abs(it.vx) > 18 && it.hitCooldown <= 0) {
          it.flash = 0.85;
          it.hitCooldown = 0.2;
          spawnImpactSparks(os, it.x + it.halfW, it.y - 6, -1, 5);
          if (typeof onImpact === "function") onImpact(Math.abs(it.vx) / maxV);
        }
        it.vx = -Math.abs(it.vx) * 0.55;
      }
    }

    // 2. Elastic Obstacle <-> Obstacle collisions on same deck (prevents pass-through!)
    for (let i = 0; i < os.items.length; i++) {
      for (let j = i + 1; j < os.items.length; j++) {
        const a = os.items[i];
        const b = os.items[j];
        if (a.deckId !== b.deckId) continue;

        const dx = b.x - a.x;
        const minDist = a.halfW + b.halfW + 2;
        if (Math.abs(dx) < minDist) {
          const sign = dx >= 0 ? 1 : -1;
          const overlap = minDist - Math.abs(dx);
          const totalM = a.mass + b.mass;
          // Positional separation weighted by inverse mass
          a.x -= sign * overlap * (b.mass / totalM);
          b.x += sign * overlap * (a.mass / totalM);

          // 1D elastic velocity impulse along X
          const relV = (b.vx - a.vx) * sign;
          if (relV < 0) {
            const restitution = 0.62;
            const impulse = (-(1 + restitution) * relV) / (1 / a.mass + 1 / b.mass);
            a.vx -= (impulse / a.mass) * sign;
            b.vx += (impulse / b.mass) * sign;

            if (Math.abs(relV) > 16 && a.hitCooldown <= 0 && b.hitCooldown <= 0) {
              const midX = (a.x + b.x) * 0.5;
              a.flash = 0.88;
              b.flash = 0.88;
              a.hitCooldown = 0.22;
              b.hitCooldown = 0.22;
              spawnImpactSparks(os, midX, a.y - 8, -sign, 4);
              spawnImpactSparks(os, midX, b.y - 8, sign, 4);
              if (typeof onImpact === "function") onImpact(Math.min(1, Math.abs(relV) / 90));
            }
          }
          os.contactCount += 1;
        }
      }
    }

    // 3. Full 4-side MTV Diver <-> Obstacle collision resolution (zero clipping!)
    if (diver && screenToShip && shipToScreen) {
      let dl = screenToShip(diver.x, diver.y, tf);
      for (const it of os.items) {
        const obsCx = it.x;
        const obsCy = it.y - it.height * 0.5;
        const obsHalfW = it.halfW;
        const obsHalfH = it.height * 0.5;

        const dx = dl.x - obsCx;
        const dy = dl.y - obsCy;
        const px = obsHalfW + DIVER_HALF_W - Math.abs(dx);
        const py = obsHalfH + DIVER_HALF_H - Math.abs(dy);

        if (px > 0 && py > 0) {
          os.contactCount += 1;
          if (py < px && dy < 0) {
            // Skim cleanly over top of rolling cannon/ballast
            dl.y = obsCy - obsHalfH - DIVER_HALF_H;
            const wp = shipToScreen(dl.x, dl.y, tf);
            diver.x = wp.x;
            diver.y = wp.y;
            if (diver.vy > 0) diver.vy = -18;
            diver.landSquish = Math.max(diver.landSquish, 0.25);
          } else {
            // Solid side pushout & momentum transfer
            const side = dx >= 0 ? 1 : -1;
            dl.x = obsCx + side * (obsHalfW + DIVER_HALF_W + 0.5);
            const wp = shipToScreen(dl.x, dl.y, tf);
            diver.x = wp.x;
            diver.y = wp.y;

            if (it.hitCooldown <= 0) {
              const knock = (92 + Math.abs(it.vx) * 1.45) * side;
              diver.vx = Math.sign(diver.vx) === side ? diver.vx + knock * 0.5 : knock;
              diver.vy -= 36;
              diver.landSquish = Math.max(diver.landSquish, 0.48);
              it.vx -= side * 14;
              it.flash = 0.92;
              it.hitCooldown = 0.24;
              spawnImpactSparks(os, it.x + side * it.halfW, dl.y, side, 6);
              if (typeof onImpact === "function") onImpact(0.74);
            }
          }
          dl = screenToShip(diver.x, diver.y, tf);
        }
      }
    }

    // 4. Obstacle <-> Cooling Ember scattering collision
    if (thermal && Array.isArray(thermal.embers) && shipToScreen) {
      for (const it of os.items) {
        if (Math.abs(it.vx) < 8) continue;
        const obScreen = shipToScreen(it.x, it.y - it.height * 0.5, tf);
        for (const em of thermal.embers) {
          const dx = em.x - obScreen.x;
          const dy = em.y - obScreen.y;
          const minR = it.halfW * tf.scale + em.r;
          if (Math.abs(dx) < minR && Math.abs(dy) < it.height * 0.65 * tf.scale + em.r) {
            const side = dx >= 0 ? 1 : -1;
            em.vx += side * (45 + Math.abs(it.vx) * 0.8);
            em.vy -= 22;
          }
        }
      }
    }

    // 5. Diver <-> Solid Seabed Hydrothermal Vent Chimneys deflection
    if (diver && thermal && Array.isArray(thermal.sources) && getSeabedY) {
      const vScale = Math.max(0.7, Math.min(1.18, tf.scale * 1.05));
      for (const src of thermal.sources) {
        if (src.kind !== "vent") continue;
        const vx = src.xFrac * width - parallaxX * 22;
        const vy = getSeabedY(vx) - 10 * vScale;
        const rx = 28 * vScale + 12;
        const ry = 22 * vScale + 12;
        const dx = (diver.x - vx) / rx;
        const dy = (diver.y - vy) / ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1 && d2 > 0.001) {
          const d = Math.sqrt(d2);
          diver.x = vx + (dx / d) * rx;
          diver.y = vy + (dy / d) * ry;
          diver.vy = Math.min(diver.vy, -24);
        }
      }
    }

    // 6. Update spark & skid dust pools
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

  function drawObstacles(ctx, os, t, interiorAlpha) {
    if (interiorAlpha <= 0.08 && !os.debugBounds) return;
    ctx.save();
    ctx.globalAlpha = os.debugBounds ? 1 : Math.min(1, interiorAlpha * 0.98);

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
        ctx.fillStyle = it.flash > 0.1 ? "#4c3220" : "#342216";
        ctx.fillRect(-12, -10, 24, 6.5);
        ctx.strokeStyle = "rgba(182, 146, 98, 0.42)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-12, -10, 24, 6.5);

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
        ctx.fillStyle = it.flash > 0.1 ? "#362b22" : "#12212a";
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(-11, -13);
        ctx.lineTo(11, -13);
        ctx.lineTo(14, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "rgba(186, 140, 74, 0.65)";
        ctx.fillRect(-8.5, -13, 2.8, 13);
        ctx.fillRect(5.7, -13, 2.8, 13);

        ctx.strokeStyle =
          speedNorm > 0.3
            ? `rgba(255, 194, 102, ${0.48 + speedNorm * 0.4})`
            : "rgba(116, 186, 204, 0.42)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = speedNorm > 0.3 ? "rgba(255, 166, 78, 0.85)" : "rgba(116, 172, 186, 0.4)";
        ctx.fillRect(-4, -7.5, 8, 2.2);
      }

      // Optional wireframe collision box & velocity vector overlay ([B])
      if (os.debugBounds) {
        ctx.strokeStyle = it.flash > 0.1 ? "#ff6b52" : "#5ef2ff";
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(-it.halfW, -it.height, it.halfW * 2, it.height);
        ctx.setLineDash([]);
        ctx.strokeStyle = "#ffd078";
        ctx.beginPath();
        ctx.moveTo(0, -it.height * 0.5);
        ctx.lineTo(it.vx * 0.45, -it.height * 0.5);
        ctx.stroke();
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
