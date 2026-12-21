"use strict";

/**
 * GalleonMechanisms — Interconnected Rigging-Ballast Thermopile System.
 *
 * Three deck-mounted copper thermopile valves are fed by thermal conduits
 * running up from the flooded Cargo Hold Thermopile Core (48, 26).
 * Engaging a station heats its conduit, spins its handwheel & overhead
 * mast pulley, lowers a heavy pendulum-physics ballast counterweight,
 * vents thermal bubble/steam plumes, and shifts the sunken galleon's
 * physical trim tilt!
 *
 * When all 3 stations are engaged simultaneously, the ship reaches
 * THERMOPILE EQUILIBRIUM: warm-gold conduits illuminate, ship levels out,
 * bow beacon ignites, and the diver's boost energy recharges faster.
 */
window.GalleonMechanisms = (() => {
  function createState() {
    return {
      stations: [
        {
          id: "stern",
          label: "Mizzen",
          short: "Aft",
          deckId: "stern",
          valve: { x: -162, y: -88 },
          pulley: { x: -163, y: -182 },
          ballastX: -182,
          yRaised: -154,
          yDropped: -112,
          tiltDelta: -0.028,
          weightSize: 1.0,
          // Copper conduit polyline from Thermopile Core (48, 26)
          pipe: [
            [48, 26],
            [-40, 26],
            [-148, 12],
            [-158, -42],
            [-162, -88],
          ],
          target: 0,
          charge: 0,
          wheelAngle: 0,
          pulleyAngle: 0,
          swing: 0,
          swingVel: 0,
          ventTimer: 0,
        },
        {
          id: "main",
          label: "Mainmast",
          short: "Main",
          deckId: "waist",
          valve: { x: -24, y: -56 },
          pulley: { x: -18, y: -156 },
          ballastX: 6,
          yRaised: -132,
          yDropped: -74,
          tiltDelta: -0.048,
          weightSize: 1.32,
          pipe: [
            [48, 26],
            [20, 18],
            [-14, 0],
            [-22, -38],
            [-24, -56],
          ],
          target: 0,
          charge: 0,
          wheelAngle: 0,
          pulleyAngle: 0,
          swing: 0,
          swingVel: 0,
          ventTimer: 0,
        },
        {
          id: "fore",
          label: "Foremast",
          short: "Fore",
          deckId: "forecastle",
          valve: { x: 130, y: -76 },
          pulley: { x: 126, y: -154 },
          ballastX: 150,
          yRaised: -128,
          yDropped: -90,
          tiltDelta: -0.028,
          weightSize: 0.95,
          pipe: [
            [48, 26],
            [96, 20],
            [118, -4],
            [126, -42],
            [130, -76],
          ],
          target: 0,
          charge: 0,
          wheelAngle: 0,
          pulleyAngle: 0,
          swing: 0,
          swingVel: 0,
          ventTimer: 0,
        },
      ],
      equilibrium: 0, // 0..1 when all 3 stations engaged
      isBalanced: false,
      activeCount: 0,
      tiltOffset: 0,
      liftOffset: 0,
      particles: [],
      pulses: [],
    };
  }

  function getStation(mechState, id) {
    return mechState.stations.find((s) => s.id === id) || null;
  }

  function getNearest(mechState, lx, ly, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const s of mechState.stations) {
      const d = Math.hypot(lx - s.valve.x, ly - s.valve.y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  function spawnVent(mechState, x, y, vx, vy, hot) {
    if (mechState.particles.length > 72) mechState.particles.shift();
    mechState.particles.push({
      x,
      y,
      vx,
      vy,
      r: hot ? 2 + Math.random() * 2.8 : 2.5 + Math.random() * 4.2,
      age: 0,
      life: hot ? 0.55 + Math.random() * 0.45 : 1.0 + Math.random() * 0.9,
      hot,
    });
  }

  function toggle(mechState, id, onEvent) {
    const s = getStation(mechState, id);
    if (!s) return null;
    s.target = s.target > 0.5 ? 0 : 1;
    // Kick damped pendulum swing on release/engage
    s.swingVel += (s.target > 0.5 ? 1 : -1) * (1.25 + Math.random() * 0.35);
    s.ventTimer = 0.72;

    // Immediate burst of thermal bubbles & sparks
    for (let i = 0; i < 8; i++) {
      spawnVent(
        mechState,
        s.valve.x + (Math.random() - 0.5) * 8,
        s.valve.y - 4,
        (Math.random() - 0.5) * 26,
        -18 - Math.random() * 32,
        s.target > 0.5 && i % 2 === 0
      );
    }

    // Launch visible glowing heat pulse along conduit pipe
    mechState.pulses.push({
      stationId: s.id,
      progress: s.target > 0.5 ? 0 : 1,
      dir: s.target > 0.5 ? 1 : -1,
      alpha: 1,
    });

    if (typeof onEvent === "function") {
      onEvent(s.target > 0.5 ? "engage" : "release", s);
    }
    return s;
  }

  function toggleNearest(mechState, lx, ly, maxDist, onEvent) {
    const s = getNearest(mechState, lx, ly, maxDist);
    if (!s) return null;
    return toggle(mechState, s.id, onEvent);
  }

  /**
   * Sonar pulses push nearby hanging ballast counterweights into gentle sway.
   */
  function impulseNearby(mechState, lx, ly, radius) {
    for (const s of mechState.stations) {
      const by = s.yRaised + (s.yDropped - s.yRaised) * s.charge;
      const d = Math.hypot(lx - s.ballastX, ly - by);
      if (d < radius) {
        const push = (1 - d / radius) * 1.45;
        s.swingVel += (s.ballastX >= lx ? 1 : -1) * push;
      }
    }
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

  function update(mechState, dt, t) {
    let targetTilt = 0;
    let activeCount = 0;

    for (const s of mechState.stations) {
      const prevCharge = s.charge;
      const diff = s.target - s.charge;
      const rate = s.target > s.charge ? 0.42 : 0.56;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
      s.charge += step;

      if (s.target > 0.5) activeCount += 1;
      targetTilt += s.tiltDelta * s.charge;

      // Spin handwheel & overhead pulley proportionally to travel
      const delta = s.charge - prevCharge;
      s.wheelAngle += delta * Math.PI * 5.2;
      s.pulleyAngle += delta * Math.PI * 3.8;

      // Damped underwater pendulum physics for suspended ballast counterweight
      const currentRest = Math.sin(t * 0.65 + s.ballastX * 0.02) * 0.055;
      const springK = 5.4;
      const damping = 1.6;
      s.swingVel += (-(s.swing - currentRest) * springK - s.swingVel * damping) * dt;
      s.swing += s.swingVel * dt;

      // Continuous subtle steam/bubble venting while valve is moving or charged
      if (s.ventTimer > 0) {
        s.ventTimer = Math.max(0, s.ventTimer - dt);
        if (Math.random() < dt * 16) {
          spawnVent(
            mechState,
            s.valve.x + (Math.random() - 0.5) * 6,
            s.valve.y - 3,
            (Math.random() - 0.5) * 18,
            -22 - Math.random() * 24,
            s.charge > 0.35 && Math.random() > 0.45
          );
        }
      } else if (s.charge > 0.6 && Math.random() < dt * 2.2) {
        spawnVent(
          mechState,
          s.valve.x + (Math.random() - 0.5) * 4,
          s.valve.y - 4,
          (Math.random() - 0.5) * 10,
          -18 - Math.random() * 14,
          Math.random() > 0.6
        );
      }
    }

    mechState.activeCount = activeCount;
    const balancedNow = activeCount === mechState.stations.length;
    mechState.isBalanced = balancedNow;

    const eqTarget = balancedNow ? 1 : 0;
    mechState.equilibrium += (eqTarget - mechState.equilibrium) * (1 - Math.exp(-dt * 2.4));

    // Smooth galleon trim tilt & slight buoyancy lift out of seabed silt
    mechState.tiltOffset += (targetTilt - mechState.tiltOffset) * (1 - Math.exp(-dt * 2.2));
    const liftTarget = mechState.equilibrium * -9;
    mechState.liftOffset += (liftTarget - mechState.liftOffset) * (1 - Math.exp(-dt * 1.8));

    // Update conduit flow pulses
    for (let i = mechState.pulses.length - 1; i >= 0; i--) {
      const p = mechState.pulses[i];
      p.progress += p.dir * dt * 0.95;
      p.alpha = Math.max(0, p.alpha - dt * 0.35);
      if (p.progress > 1.05 || p.progress < -0.05 || p.alpha <= 0.02) {
        mechState.pulses.splice(i, 1);
      }
    }

    // Update vent particles
    for (let i = mechState.particles.length - 1; i >= 0; i--) {
      const p = mechState.particles[i];
      p.age += dt;
      p.x += (p.vx + Math.sin(p.age * 5 + i) * 6) * dt;
      p.y += p.vy * dt;
      p.vy -= 10 * dt;
      if (!p.hot) p.r += 3.5 * dt;
      if (p.age >= p.life) mechState.particles.splice(i, 1);
    }
  }

  /**
   * Draws copper thermal conduits linking the Cargo Hold Thermopile Core
   * up to each mast rigging valve. Called inside the galleon's clipped hull space.
   */
  function drawConduits(ctx, mechState, t, interiorAlpha) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const s of mechState.stations) {
      const pts = s.pipe;
      const baseAlpha = Math.max(0.18, interiorAlpha * 0.92);

      // Outer slate conduit bracket pipe
      ctx.strokeStyle = `rgba(18, 36, 44, ${baseAlpha})`;
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();

      // Inner copper-amber thermal filament
      const heat = s.charge;
      const glow = 0.25 + heat * 0.75 + mechState.equilibrium * 0.22;
      ctx.strokeStyle =
        heat > 0.05
          ? `rgba(246, 168, 72, ${Math.min(1, baseAlpha * glow)})`
          : `rgba(112, 86, 56, ${baseAlpha * 0.45})`;
      ctx.lineWidth = 2.0 + heat * 0.9;
      ctx.stroke();

      // Animated traveling heat beads when charged
      if (heat > 0.15) {
        const beadCount = mechState.isBalanced ? 3 : 2;
        for (let b = 0; b < beadCount; b++) {
          const u = (t * (0.28 + heat * 0.28) + b / beadCount) % 1;
          const pos = samplePolyline(pts, u);
          const bg = ctx.createRadialGradient(pos.x, pos.y, 0.5, pos.x, pos.y, 9);
          bg.addColorStop(0, `rgba(255, 224, 146, ${heat * 0.85 * Math.max(0.35, interiorAlpha)})`);
          bg.addColorStop(1, "rgba(240, 140, 42, 0)");
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Transient surge pulses triggered on valve toggle
    for (const p of mechState.pulses) {
      const s = getStation(mechState, p.stationId);
      if (!s) continue;
      const pos = samplePolyline(s.pipe, p.progress);
      const pg = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, 16);
      pg.addColorStop(0, `rgba(255, 240, 186, ${p.alpha})`);
      pg.addColorStop(0.5, `rgba(248, 162, 62, ${p.alpha * 0.55})`);
      pg.addColorStop(1, "rgba(240, 120, 20, 0)");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Draws rotating overhead mast pulleys, taut tension cables,
   * swaying iron/brass ballast counterweights, deck valve handwheels,
   * forward bow beacon lantern, and diegetic [E] interaction prompts.
   */
  function drawRiggingAndBallast(ctx, mechState, t, nearestStation) {
    ctx.save();

    // Forward beakhead lantern ignited when Fore rigging-ballast station is engaged
    const fore = getStation(mechState, "fore");
    if (fore && (fore.charge > 0.05 || mechState.equilibrium > 0.05)) {
      const flick = 0.82 + 0.14 * Math.sin(t * 5.2) + 0.04 * Math.sin(t * 13);
      const power = Math.max(fore.charge, mechState.equilibrium) * flick;
      const lx = 282;
      const ly = -96;
      const bg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 78);
      bg.addColorStop(0, `rgba(176, 246, 255, ${0.78 * power})`);
      bg.addColorStop(0.35, `rgba(92, 204, 224, ${0.28 * power})`);
      bg.addColorStop(1, "rgba(40, 140, 168, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(lx, ly, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(226, 252, 255, ${0.95 * power})`;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const s of mechState.stations) {
      const heat = s.charge;
      const by = s.yRaised + (s.yDropped - s.yRaised) * s.charge;
      const isNear = nearestStation && nearestStation.id === s.id;

      // 1. Overhead Mast Pulley Bracket & Rotating Brass Sheave
      ctx.save();
      ctx.translate(s.pulley.x, s.pulley.y);
      ctx.fillStyle = "#0a1c26";
      ctx.fillRect(-5, -5, 10, 10);
      ctx.rotate(s.pulleyAngle);
      ctx.strokeStyle = heat > 0.15 ? "#d8a258" : "#6c5c42";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      ctx.stroke();
      ctx.restore();

      // 2. Rigging tension cable: valve -> pulley -> suspended ballast weight
      ctx.strokeStyle = heat > 0.2 ? "rgba(182, 168, 134, 0.72)" : "rgba(56, 86, 98, 0.65)";
      ctx.lineWidth = heat > 0.2 ? 1.55 : 1.25;
      ctx.beginPath();
      ctx.moveTo(s.valve.x, s.valve.y);
      // Slight tension curve straightens taut as counterweight drops
      const sag = (1 - heat) * 8;
      ctx.quadraticCurveTo(
        (s.valve.x + s.pulley.x) * 0.5 - sag,
        (s.valve.y + s.pulley.y) * 0.5,
        s.pulley.x,
        s.pulley.y
      );
      ctx.stroke();

      // Pendulum-swaying counterweight anchor point
      const hangLen = Math.max(20, by - s.pulley.y);
      const bx = s.pulley.x + (s.ballastX - s.pulley.x) * 0.5 + Math.sin(s.swing) * hangLen * 0.35;
      const bwY = s.pulley.y + Math.cos(s.swing * 0.65) * hangLen;

      ctx.strokeStyle = heat > 0.2 ? "rgba(218, 184, 118, 0.8)" : "rgba(74, 108, 120, 0.72)";
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(s.pulley.x, s.pulley.y + 4);
      ctx.lineTo(bx, bwY - 8 * s.weightSize);
      ctx.stroke();

      // 3. Heavy Suspended Iron-and-Brass Ballast Counterweight
      ctx.save();
      ctx.translate(bx, bwY);
      ctx.rotate(-s.swing * 0.6);
      ctx.scale(s.weightSize, s.weightSize);

      // Subtle glowing thermal cage aura when engaged
      if (heat > 0.1 || mechState.equilibrium > 0.1) {
        const wg = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
        const a = Math.max(heat * 0.36, mechState.equilibrium * 0.45);
        wg.addColorStop(0, `rgba(255, 192, 92, ${a})`);
        wg.addColorStop(1, "rgba(240, 120, 32, 0)");
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Iron ballast casing
      ctx.fillStyle = "#0e1d26";
      ctx.beginPath();
      ctx.moveTo(-7, -9);
      ctx.lineTo(7, -9);
      ctx.lineTo(10, 9);
      ctx.lineTo(-10, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = heat > 0.2 ? "rgba(226, 174, 92, 0.72)" : "rgba(88, 128, 142, 0.42)";
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Recessed thermopile coil slot inside counterweight
      ctx.fillStyle =
        heat > 0.08
          ? `rgba(255, 202, 108, ${0.42 + heat * 0.56})`
          : "rgba(38, 66, 78, 0.7)";
      ctx.fillRect(-3.5, -4, 7, 8);
      ctx.restore();

      // 4. Deck-Mounted Thermopile Valve Console & Spinning Handwheel
      ctx.save();
      ctx.translate(s.valve.x, s.valve.y);

      // Warm beacon glow when engaged or diver nearby
      if (heat > 0.05 || isNear) {
        const vg = ctx.createRadialGradient(0, 0, 2, 0, 0, isNear ? 36 : 26);
        const col = isNear ? "104, 232, 248" : "250, 174, 76";
        vg.addColorStop(0, `rgba(${col}, ${isNear ? 0.42 : heat * 0.48})`);
        vg.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(0, 0, isNear ? 36 : 26, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pedestal
      ctx.fillStyle = "#10232e";
      ctx.fillRect(-5, 0, 10, 14);
      ctx.fillStyle = "#4d3c28";
      ctx.fillRect(-6, -2, 12, 3);

      // Spinning brass valve wheel
      ctx.save();
      ctx.rotate(s.wheelAngle);
      ctx.strokeStyle = heat > 0.2 ? "#f0b45e" : isNear ? "#76e4f6" : "#7d684c";
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 7.2, Math.sin(a) * 7.2);
        ctx.stroke();
      }
      ctx.restore();

      // Center indicator gem
      ctx.fillStyle = heat > 0.4 ? "#ffe29c" : isNear ? "#9cf6ff" : "#284c5c";
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Diegetic [E] ring prompt when diver swims close
      if (isNear) {
        const bob = Math.sin(t * 4) * 2;
        const prompt = s.target > 0.5 ? "[E] RELEASE" : "[E] ENGAGE";
        ctx.font = "600 8px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const pw = ctx.measureText(prompt).width + 12;
        ctx.fillStyle = "rgba(4, 18, 28, 0.88)";
        ctx.strokeStyle = "rgba(116, 232, 248, 0.72)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -26 + bob, pw, 14, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#dcf8ff";
        ctx.fillText(prompt, 0, -18.5 + bob);
      }

      ctx.restore();
    }

    // Vent steam wisps & hot thermal sparks
    for (const p of mechState.particles) {
      const lifeRatio = 1 - p.age / p.life;
      if (p.hot) {
        ctx.fillStyle = `rgba(255, 206, 118, ${lifeRatio * 0.85})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * lifeRatio, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = `rgba(176, 232, 244, ${lifeRatio * 0.45})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  return {
    createState,
    getStation,
    getNearest,
    toggle,
    toggleNearest,
    impulseNearby,
    update,
    drawConduits,
    drawRiggingAndBallast,
  };
})();
