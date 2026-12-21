"use strict";

/**
 * GalleonThermal — Hydrothermal Heat Sources & Interactive Cooling Ember Objects.
 *
 * Heat Sources:
 *  - Left & right seabed basalt hydrothermal vents (anchored dynamically to getSeabedY)
 *  - Cargo Hold Thermopile Core heat zone (synced to ship transform)
 *  - Stern Quarterdeck hanging coal brazier (synced to ship transform & lantern toggle)
 *
 * Cooling Embers:
 *  - Scattered & buoyant underwater coal embers that visibly cool over time:
 *    white-gold -> molten amber -> cherry crimson -> quenched dark charcoal
 *    emitting pale cyan quenching steam wisps and micro-bubbles.
 *  - Embers drift warmer/higher when near Heat Sources or stoked by the diver
 *    (click ember, press E nearby, swim close with Boost, or sweep Sonar pulse),
 *    and slowly cool & settle onto the seabed when left in frigid open water.
 *  - Swimming close to any active Heat Source rapidly recharges diver boost energy!
 */
window.GalleonThermal = (() => {
  function createRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeEmberShape(rng, r) {
    const verts = 7;
    const pts = [];
    for (let i = 0; i < verts; i++) {
      const a = (i / verts) * Math.PI * 2;
      const rad = r * (0.72 + rng() * 0.42);
      pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }
    return pts;
  }

  function createState() {
    const rng = createRng(77419);

    const sources = [
      { id: "vent-left", kind: "vent", xFrac: 0.19, radius: 135, power: 1.0 },
      { id: "vent-right", kind: "vent", xFrac: 0.81, radius: 130, power: 0.92 },
      { id: "core-heat", kind: "core", lx: 48, ly: 26, radius: 118, power: 1.1 },
      { id: "stern-brazier", kind: "brazier", lx: -216, ly: -108, radius: 92, power: 0.78 },
    ];

    // Diverse starting temperatures so hot, cooling, and nearly-quenched embers
    // are immediately visible across the wreck & seabed!
    const emberSpecs = [
      { mode: "ship", lx: -198, ly: -92, temp: 0.94, r: 6.2 }, // stern deck hot coal
      { mode: "ship", lx: -68, ly: -58, temp: 0.62, r: 5.5 }, // waist cooling ember
      { mode: "ship", lx: 18, ly: -20, temp: 0.44, r: 5.8 }, // gun deck dimming
      { mode: "ship", lx: 66, ly: 16, temp: 0.98, r: 6.8 }, // cargo hold core ember
      { mode: "ship", lx: 96, ly: 26, temp: 0.32, r: 5.2 }, // breach edge cooling
      { mode: "ship", lx: 158, ly: -74, temp: 0.76, r: 5.4 }, // forecastle warm coal
      { mode: "world", xFrac: 0.195, yFrac: 0.72, temp: 0.92, r: 6.4 }, // above left vent
      { mode: "world", xFrac: 0.255, yFrac: 0.79, temp: 0.24, r: 5.6 }, // seabed cooling
      { mode: "world", xFrac: 0.795, yFrac: 0.71, temp: 0.84, r: 6.0 }, // above right vent
      { mode: "world", xFrac: 0.715, yFrac: 0.81, temp: 0.12, r: 5.4 }, // nearly quenched
    ];

    const embers = emberSpecs.map((spec, idx) => ({
      id: `ember-${idx}`,
      mode: spec.mode,
      lx: spec.lx || 0,
      ly: spec.ly || 0,
      xFrac: spec.xFrac || 0.5,
      yFrac: spec.yFrac || 0.75,
      // World-space position initialized on first update
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      initialized: false,
      temp: spec.temp, // 0 cold quenched .. 1 white-amber incandescent
      coolRate: 0.022 + rng() * 0.016,
      r: spec.r,
      rot: rng() * Math.PI * 2,
      rotVel: (rng() - 0.5) * 0.65,
      phase: rng() * Math.PI * 2,
      shape: makeEmberShape(rng, spec.r),
      steamTimer: rng() * 0.4,
    }));

    return {
      sources,
      embers,
      sparks: [],
      steam: [],
      hotCount: 0,
      diverWarmth: 0, // 0..1 when diver swims inside a Heat Source halo
    };
  }

  function getSourceScreenPos(src, env) {
    const { width, tf, getSeabedY, lanternEnabled } = env;
    if (src.kind === "vent") {
      const sx = src.xFrac * width - env.parallaxX * 22;
      return { x: sx, y: getSeabedY(sx) + 4, active: true };
    }
    if (src.kind === "core") {
      const p = env.shipToScreen(src.lx, src.ly, tf);
      return { x: p.x, y: p.y, active: true };
    }
    if (src.kind === "brazier") {
      const p = env.shipToScreen(src.lx, src.ly, tf);
      return { x: p.x, y: p.y, active: Boolean(lanternEnabled) };
    }
    return { x: 0, y: 0, active: false };
  }

  function spawnSpark(th, x, y, vx, vy, temp) {
    if (th.sparks.length > 96) th.sparks.shift();
    th.sparks.push({
      x,
      y,
      vx,
      vy,
      r: 1.1 + Math.random() * 2.0,
      temp: Math.max(0.25, temp),
      age: 0,
      life: 0.65 + Math.random() * 0.65,
    });
  }

  function spawnSteam(th, x, y, r, coolTint) {
    if (th.steam.length > 72) th.steam.shift();
    th.steam.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 14,
      vy: -16 - Math.random() * 18,
      r,
      coolTint,
      age: 0,
      life: 0.85 + Math.random() * 0.75,
    });
  }

  function stokeEmber(th, em, power, impulseX, impulseY) {
    em.temp = Math.min(1, em.temp + power);
    em.vx += impulseX;
    em.vy += impulseY;
    em.rotVel += (Math.random() - 0.5) * 2.2;
    for (let i = 0; i < 6; i++) {
      spawnSpark(
        th,
        em.x + (Math.random() - 0.5) * 6,
        em.y + (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 44,
        -24 - Math.random() * 36,
        em.temp
      );
    }
  }

  function stokeAt(th, sx, sy, radius) {
    let hit = false;
    for (const em of th.embers) {
      const dx = em.x - sx;
      const dy = em.y - sy;
      const d = Math.hypot(dx, dy);
      if (d <= radius) {
        const push = d > 1 ? 1 / d : 0;
        stokeEmber(
          th,
          em,
          0.55,
          dx * push * 38 + (Math.random() - 0.5) * 20,
          dy * push * 26 - 24
        );
        hit = true;
      }
    }
    return hit;
  }

  function stokeAll(th) {
    for (const em of th.embers) {
      stokeEmber(
        th,
        em,
        1.0,
        (Math.random() - 0.5) * 22,
        -18 - Math.random() * 16
      );
    }
  }

  function impulseNearby(th, sx, sy, radius) {
    for (const em of th.embers) {
      const dx = em.x - sx;
      const dy = em.y - sy;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 1) {
        const f = (1 - d / radius);
        em.vx += (dx / d) * f * 58;
        em.vy += (dy / d) * f * 42;
        em.temp = Math.min(1, em.temp + f * 0.22);
      }
    }
  }

  function getNearestEmber(th, sx, sy, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const em of th.embers) {
      const d = Math.hypot(sx - em.x, sy - em.y);
      if (d < bestD) {
        bestD = d;
        best = em;
      }
    }
    return best;
  }

  // Temperature color helper: dark quenched coal -> crimson -> amber -> white-gold
  function emberColor(temp, alpha) {
    const t = Math.max(0, Math.min(1, temp));
    let r, g, b;
    if (t < 0.25) {
      const u = t / 0.25;
      r = Math.round(32 + u * 84);
      g = Math.round(38 + u * 16);
      b = Math.round(46 - u * 16);
    } else if (t < 0.65) {
      const u = (t - 0.25) / 0.4;
      r = Math.round(116 + u * 124);
      g = Math.round(54 + u * 86);
      b = Math.round(30 + u * 14);
    } else {
      const u = (t - 0.65) / 0.35;
      r = Math.round(240 + u * 15);
      g = Math.round(140 + u * 98);
      b = Math.round(44 + u * 128);
    }
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function update(th, dt, t, env) {
    const { width, height, getSeabedY, diver, equilibrium } = env;

    // 1. Heat source ambient spark & convection emissions + diver warmth check
    let maxWarmth = 0;
    const activeSources = [];
    for (const src of th.sources) {
      const p = getSourceScreenPos(src, env);
      if (!p.active) continue;
      activeSources.push({ src, x: p.x, y: p.y });

      // Diver warmth recharge check
      if (diver) {
        const dd = Math.hypot(diver.x - p.x, diver.y - p.y);
        if (dd < src.radius) {
          const w = (1 - dd / src.radius) * src.power;
          maxWarmth = Math.max(maxWarmth, w);
        }
      }

      // Rising vent sparks & steam plumes
      const rate = src.kind === "vent" ? 9.5 : src.kind === "core" ? 5.5 : 3.2;
      if (Math.random() < dt * rate) {
        spawnSpark(
          th,
          p.x + (Math.random() - 0.5) * (src.kind === "vent" ? 18 : 14),
          p.y - (src.kind === "vent" ? 12 : 4),
          (Math.random() - 0.5) * 18,
          -28 - Math.random() * 34,
          0.75 + Math.random() * 0.25
        );
      }
      if (Math.random() < dt * (src.kind === "vent" ? 5.0 : 2.2)) {
        spawnSteam(
          th,
          p.x + (Math.random() - 0.5) * 14,
          p.y - 10,
          4 + Math.random() * 5,
          false
        );
      }
    }

    th.diverWarmth += (Math.min(1, maxWarmth) - th.diverWarmth) * (1 - Math.exp(-dt * 4));
    if (diver && th.diverWarmth > 0.12 && diver.energy < 1) {
      diver.energy = Math.min(1, diver.energy + dt * 0.32 * th.diverWarmth);
      if (diver.exhausted && diver.energy > 0.22) diver.exhausted = false;
    }

    // 2. Cooling Embers physics, thermal decay & reheating
    let hotCount = 0;
    for (const em of th.embers) {
      if (!em.initialized) {
        if (em.mode === "ship") {
          const sp = env.shipToScreen(em.lx, em.ly, env.tf);
          em.x = sp.x;
          em.y = sp.y;
        } else {
          em.x = em.xFrac * width;
          em.y = em.yFrac * height;
        }
        em.initialized = true;
      }

      // Compute nearest active heat source warming effect
      let heatGain = 0;
      for (const s of activeSources) {
        const d = Math.hypot(em.x - s.x, em.y - s.y);
        if (d < s.src.radius * 0.85) {
          heatGain += (1 - d / (s.src.radius * 0.85)) * 0.22 * s.src.power;
        }
      }
      // Subtle equilibrium warmth when all 3 rigging-ballast valves balance the galleon
      if (equilibrium > 0.3) heatGain += 0.015 * equilibrium;

      // Diver boost exhaust gently warms nearby embers!
      if (diver && diver.dashWeight > 0.25) {
        const dDiv = Math.hypot(em.x - diver.x, em.y - diver.y);
        if (dDiv < 95) {
          heatGain += (1 - dDiv / 95) * 0.28 * diver.dashWeight;
        }
      }

      // Natural underwater cooling vs reheating
      em.temp += (heatGain - em.coolRate) * dt;
      em.temp = Math.max(0, Math.min(1, em.temp));
      if (em.temp > 0.35) hotCount += 1;

      // Gentle buoyant convection lift when hot; sinks slowly toward sand when cold
      const buoyY = (em.temp - 0.38) * -22;
      const swayX = Math.sin(t * 0.85 + em.phase) * 9;
      em.vx += (swayX - em.vx) * 0.7 * dt;
      em.vy += (buoyY - em.vy) * 0.9 * dt;

      // If anchored near ship originally & gently displaced, soft return tether keeps wreck lively
      if (em.mode === "ship") {
        const home = env.shipToScreen(em.lx, em.ly, env.tf);
        em.vx += (home.x - em.x) * 0.28 * dt;
        em.vy += (home.y - em.y) * 0.35 * dt;
      }

      em.vx *= Math.pow(0.95, dt * 60);
      em.vy *= Math.pow(0.95, dt * 60);
      em.x += em.vx * dt;
      em.y += em.vy * dt;
      em.rot += em.rotVel * dt;

      // Keep inside viewport bounds & gently rest on seabed dune when quenched
      const floorY = getSeabedY(em.x) - em.r * 0.6;
      if (em.y > floorY) {
        em.y = floorY;
        em.vy = Math.min(0, em.vy * -0.15);
        em.vx *= 0.92;
      }
      if (em.y < height * 0.14) {
        em.y = height * 0.14;
        em.vy = Math.max(0, em.vy);
      }
      if (em.x < 36) {
        em.x = 36;
        em.vx = Math.abs(em.vx) * 0.4;
      } else if (em.x > width - 36) {
        em.x = width - 36;
        em.vx = -Math.abs(em.vx) * 0.4;
      }

      // Quenching steam wisps & rising hot micro-sparks
      em.steamTimer -= dt;
      if (em.steamTimer <= 0) {
        if (em.temp > 0.14 && em.temp < 0.72) {
          // Cooling hiss steam ring (pale cyan)
          spawnSteam(th, em.x, em.y - em.r * 0.5, 3 + (1 - em.temp) * 3.5, true);
          em.steamTimer = 0.28 + em.temp * 0.4;
        } else if (em.temp >= 0.72) {
          spawnSpark(
            th,
            em.x + (Math.random() - 0.5) * 4,
            em.y - em.r * 0.4,
            (Math.random() - 0.5) * 16,
            -22 - Math.random() * 20,
            em.temp
          );
          em.steamTimer = 0.22 + Math.random() * 0.2;
        } else {
          em.steamTimer = 0.6;
        }
      }
    }
    th.hotCount = hotCount;

    // 3. Update sparks & quenching steam pools
    for (let i = th.sparks.length - 1; i >= 0; i--) {
      const sp = th.sparks[i];
      sp.age += dt;
      sp.x += (sp.vx + Math.sin(sp.age * 5 + i) * 7) * dt;
      sp.y += sp.vy * dt;
      sp.vy *= Math.pow(0.985, dt * 60);
      sp.temp = Math.max(0.1, sp.temp - dt * 0.42);
      if (sp.age >= sp.life) th.sparks.splice(i, 1);
    }

    for (let i = th.steam.length - 1; i >= 0; i--) {
      const st = th.steam[i];
      st.age += dt;
      st.x += (st.vx + Math.sin(st.age * 3.5 + i) * 5) * dt;
      st.y += st.vy * dt;
      st.r += 7.5 * dt;
      if (st.age >= st.life) th.steam.splice(i, 1);
    }
  }

  function drawVentChimney(ctx, x, y, t, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    const pulse = 0.78 + 0.22 * Math.sin(t * 2.8 + x * 0.04);

    // Wide warm ambient glow cast onto seabed silt around vent
    const glow = ctx.createRadialGradient(0, -14, 4, 0, -18, 108);
    glow.addColorStop(0, `rgba(255, 178, 78, ${0.46 * pulse})`);
    glow.addColorStop(0.32, `rgba(218, 96, 36, ${0.2 * pulse})`);
    glow.addColorStop(0.7, "rgba(120, 42, 18, 0.05)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -18, 108, 0, Math.PI * 2);
    ctx.fill();

    // Dark jagged volcanic basalt chimney mound
    ctx.fillStyle = "#081218";
    ctx.beginPath();
    ctx.moveTo(-34, 10);
    ctx.lineTo(-22, -16);
    ctx.lineTo(-14, -26);
    ctx.lineTo(-4, -22);
    ctx.lineTo(8, -28);
    ctx.lineTo(18, -18);
    ctx.lineTo(34, 10);
    ctx.closePath();
    ctx.fill();

    // Warm rim highlights on inner chimney rock slopes
    ctx.strokeStyle = `rgba(248, 148, 56, ${0.42 * pulse})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-14, -26);
    ctx.lineTo(-4, -22);
    ctx.lineTo(8, -28);
    ctx.stroke();

    // Glowing molten magma fissure throat
    ctx.fillStyle = `rgba(255, 208, 114, ${0.86 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(-1, -22, 9.5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle rising convection heat shimmer wave arcs
    ctx.strokeStyle = `rgba(255, 198, 112, ${0.14 * pulse})`;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const yy = -34 - ((t * 28 + i * 24) % 72);
      const a = 1 - ((yy + 34) / -72);
      ctx.globalAlpha = Math.max(0, a * 0.35);
      ctx.beginPath();
      ctx.moveTo(-12, yy);
      ctx.quadraticCurveTo(Math.sin(t * 4 + i * 2) * 8, yy - 8, 12, yy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function drawBrazier(ctx, x, y, t, active, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (active) {
      const p = 0.78 + 0.22 * Math.sin(t * 5.4);
      const g = ctx.createRadialGradient(0, -2, 2, 0, -2, 52);
      g.addColorStop(0, `rgba(255, 192, 94, ${0.5 * p})`);
      g.addColorStop(0.45, `rgba(224, 112, 38, ${0.18 * p})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -2, 52, 0, Math.PI * 2);
      ctx.fill();
    }

    // Iron coal basket silhouette
    ctx.fillStyle = "#0e1d26";
    ctx.beginPath();
    ctx.moveTo(-8, -4);
    ctx.lineTo(8, -4);
    ctx.lineTo(5, 5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = active ? "rgba(232, 162, 82, 0.7)" : "rgba(74, 108, 122, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (active) {
      ctx.fillStyle = `rgba(255, 206, 116, ${0.75 + 0.2 * Math.sin(t * 7.2)})`;
      ctx.beginPath();
      ctx.ellipse(0, -4.5, 5.5, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function draw(ctx, th, t, env) {
    const scale = Math.max(0.7, Math.min(1.18, env.tf.scale * 1.05));

    // 1. Heat Source world visuals (hydrothermal basalt vents & stern brazier)
    for (const src of th.sources) {
      const p = getSourceScreenPos(src, env);
      if (src.kind === "vent") {
        drawVentChimney(ctx, p.x, p.y, t, scale);
      } else if (src.kind === "brazier") {
        drawBrazier(ctx, p.x, p.y, t, p.active, scale);
      }
    }

    // 2. Quenching steam wisps (pale cyan for cooling embers, warm mist for vents)
    ctx.save();
    for (const st of th.steam) {
      const ratio = 1 - st.age / st.life;
      const g = ctx.createRadialGradient(st.x, st.y, 1, st.x, st.y, st.r);
      if (st.coolTint) {
        g.addColorStop(0, `rgba(148, 224, 238, ${ratio * 0.2})`);
        g.addColorStop(1, "rgba(68, 152, 174, 0)");
      } else {
        g.addColorStop(0, `rgba(232, 178, 118, ${ratio * 0.16})`);
        g.addColorStop(1, "rgba(180, 96, 42, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Interactive Cooling Ember Objects
    const nearestEmber = env.diver
      ? getNearestEmber(th, env.diver.x, env.diver.y, 64)
      : null;

    ctx.save();
    for (const em of th.embers) {
      const flick = em.temp > 0.2 ? 0.86 + 0.14 * Math.sin(t * 7.5 + em.phase) : 1;
      const glowR = em.r * (1.8 + em.temp * 4.2) * flick;
      const isNear = nearestEmber && nearestEmber.id === em.id;

      // Ambient thermal halo (shrinks & cools smoothly as ember loses heat)
      if (em.temp > 0.08) {
        const g = ctx.createRadialGradient(em.x, em.y, 1, em.x, em.y, glowR);
        g.addColorStop(0, emberColor(em.temp, (0.58 * em.temp + 0.08) * flick));
        g.addColorStop(0.45, emberColor(em.temp * 0.65, 0.24 * em.temp * flick));
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(em.x, em.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jagged volcanic coal / ember rock silhouette
      ctx.save();
      ctx.translate(em.x, em.y);
      ctx.rotate(em.rot);
      ctx.fillStyle = em.temp < 0.18 ? "#0e1a22" : "#221612";
      ctx.beginPath();
      ctx.moveTo(em.shape[0].x, em.shape[0].y);
      for (let i = 1; i < em.shape.length; i++) {
        ctx.lineTo(em.shape[i].x, em.shape[i].y);
      }
      ctx.closePath();
      ctx.fill();

      // Cooling rim outline (subtle cold cyan sheen once quenched, warm orange when hot)
      ctx.strokeStyle =
        em.temp > 0.25
          ? emberColor(em.temp, 0.72 * flick)
          : "rgba(96, 156, 174, 0.36)";
      ctx.lineWidth = isNear ? 1.8 : 1.1;
      ctx.stroke();

      // Glowing molten inner fracture vein
      if (em.temp > 0.12) {
        ctx.strokeStyle = emberColor(Math.min(1, em.temp + 0.22), Math.min(1, em.temp * 1.1 * flick));
        ctx.lineWidth = 1.2 + em.temp * 1.4;
        ctx.beginPath();
        ctx.moveTo(-em.r * 0.45, -em.r * 0.18);
        ctx.lineTo(0, em.r * 0.1);
        ctx.lineTo(em.r * 0.48, -em.r * 0.24);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle ring indicator when diver swims close enough to stoke ember
      if (isNear) {
        ctx.strokeStyle = "rgba(255, 206, 118, 0.55)";
        ctx.lineWidth = 1.1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.r + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();

    // 4. Rising glowing ember sparks
    ctx.save();
    for (const sp of th.sparks) {
      const ratio = 1 - sp.age / sp.life;
      ctx.fillStyle = emberColor(sp.temp, ratio * 0.92);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * (0.5 + ratio * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Subtle warm ambient aura wrapping diver when recharging inside a Heat Source
    if (env.diver && th.diverWarmth > 0.1) {
      const dg = ctx.createRadialGradient(
        env.diver.x,
        env.diver.y,
        6,
        env.diver.x,
        env.diver.y,
        44
      );
      dg.addColorStop(0, `rgba(255, 186, 88, ${th.diverWarmth * 0.22})`);
      dg.addColorStop(1, "rgba(240, 120, 40, 0)");
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(env.diver.x, env.diver.y, 44, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    createState,
    getNearestEmber,
    stokeAt,
    stokeAll,
    impulseNearby,
    update,
    draw,
  };
})();
