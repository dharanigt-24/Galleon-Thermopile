"use strict";

/**
 * GalleonHorror — Procedural Abyssal Horror Sound Effects & Eerie Animations.
 *
 * Audio (synthesized pure Web Audio API when Audio is enabled):
 *   - Distant leviathan low horn / bowed-metal groan with cavernous echo
 *   - Hull crushing pressure groans (triggered randomly & on flood surges)
 *   - Phantom detuned ship's bell toll
 *   - Muffled bulkhead knock (double/triple wooden thuds)
 *   - Subtle tension heartbeat scaling with critical flood / abyssal darkness
 *
 * Visual Environmental Animations:
 *   - Colossal shadowy leviathan spine gliding deep behind the masts
 *   - Ghostly pale-cyan wisps orbiting stern gallery, snapped mast, and breach
 *   - Falling rust/ash flake plumes tumbling from broken yardarms
 *   - Distant blinking bioluminescent eye-pairs inside outer reef crevices
 *     that snap shut when swept by the diver's headlamp beam!
 *   - Subtle dread vignette pulse when flood is critical or in Abyss fog
 */
window.GalleonHorror = (() => {
  function createState() {
    return {
      eventTimer: 4.5, // seconds until next random ambient horror event
      beatTimer: 1.2,
      dread: 0, // 0..1 tension level from flood / abyss / submerged deck
      beatPulse: 0,
      lanternCutout: 0, // > 0 briefly flickers stern lantern
      // Colossal deep shadow creature gliding far behind wreck
      leviathan: {
        active: false,
        x: -0.35,
        y: 0.34,
        dir: 1,
        speed: 0.048,
        phase: 0,
        cooldown: 11,
      },
      // Falling rust/timber ash flakes
      ash: Array.from({ length: 34 }, () => ({
        x: Math.random(),
        y: Math.random(),
        vy: 0.012 + Math.random() * 0.022,
        vx: (Math.random() - 0.5) * 0.008,
        r: 0.9 + Math.random() * 1.9,
        alpha: 0.14 + Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2,
      })),
      // Spectral cold wisps anchored near iconic wreck spots (ship-local coords)
      wisps: [
        { lx: -224, ly: -102, phase: 0.4, r: 16 },
        { lx: 22, ly: -318, phase: 2.2, r: 14 },
        { lx: 102, ly: 8, phase: 4.1, r: 15 },
      ],
      // Distant outer-reef blinking eye glints (snap shut under headlamp beam!)
      eyes: [
        { xFrac: 0.07, yFrac: 0.72, blink: 0, timer: 5, open: false, shyTimer: 0 },
        { xFrac: 0.93, yFrac: 0.68, blink: 0, timer: 8.5, open: false, shyTimer: 0 },
        { xFrac: 0.12, yFrac: 0.54, blink: 0, timer: 12, open: false, shyTimer: 0 },
      ],
      echoNode: null,
    };
  }

  // Build simple cavernous feedback delay once for eerie underwater reverb
  function getEchoBus(audioCtx, master) {
    if (!audioCtx || !master) return null;
    if (audioCtx._horrorEcho) return audioCtx._horrorEcho;
    const delay = audioCtx.createDelay(2.0);
    delay.delayTime.value = 0.48;
    const fb = audioCtx.createGain();
    fb.gain.value = 0.38;
    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420;
    const wet = audioCtx.createGain();
    wet.gain.value = 0.48;
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(wet);
    wet.connect(master);
    audioCtx._horrorEcho = delay;
    return delay;
  }

  function playLeviathanCall(a, master) {
    if (!a || !master) return;
    const now = a.currentTime;
    const echo = getEchoBus(a, master);

    const osc = a.createOscillator();
    osc.type = "sawtooth";
    const startF = 62 + Math.random() * 14;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.64, now + 3.2);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.54, now + 4.8);

    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(160, now);
    lp.frequency.linearRampToValueAtTime(310, now + 1.4);
    lp.frequency.exponentialRampToValueAtTime(95, now + 4.8);
    lp.Q.value = 3.5;

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 5.0);

    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    if (echo) g.connect(echo);
    osc.start(now);
    osc.stop(now + 5.1);
  }

  function playHullGroan(a, master) {
    if (!a || !master) return;
    const now = a.currentTime;
    const echo = getEchoBus(a, master);

    const osc = a.createOscillator();
    osc.type = "triangle";
    const f0 = 48 + Math.random() * 20;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.linearRampToValueAtTime(f0 * 1.32, now + 0.7);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.58, now + 2.3);

    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(135, now);
    bp.Q.value = 4.2;

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);

    osc.connect(bp);
    bp.connect(g);
    g.connect(master);
    if (echo) g.connect(echo);
    osc.start(now);
    osc.stop(now + 2.5);
  }

  function playPhantomBell(a, master) {
    if (!a || !master) return;
    const now = a.currentTime;
    const echo = getEchoBus(a, master);
    const freqs = [246, 369, 498]; // slightly eerie detuned minor-metal overtones

    for (let i = 0; i < freqs.length; i++) {
      const osc = a.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.985, now + 2.6);

      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032 / (i + 1), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.8 - i * 0.4);

      osc.connect(g);
      g.connect(master);
      if (echo) g.connect(echo);
      osc.start(now);
      osc.stop(now + 2.9);
    }
  }

  function playHullKnock(a, master) {
    if (!a || !master) return;
    const now = a.currentTime;
    const knocks = Math.random() > 0.45 ? 3 : 2;
    for (let i = 0; i < knocks; i++) {
      const t0 = now + i * (0.28 + Math.random() * 0.14);
      const osc = a.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(92 - i * 6, t0);
      osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.075, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }
  }

  function playHeartbeat(a, master, strength) {
    if (!a || !master) return;
    const now = a.currentTime;
    for (const [offset, fStart, amp] of [
      [0, 56, 0.075],
      [0.2, 48, 0.052],
    ]) {
      const t0 = now + offset;
      const osc = a.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(28, t0 + 0.14);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(amp * Math.min(1, strength + 0.25), t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }
  }

  function triggerSurgeScare(hs, audioCtx, master, audioEnabled) {
    hs.lanternCutout = 0.55;
    if (audioEnabled && audioCtx && master) {
      playHullGroan(audioCtx, master);
    }
  }

  function update(hs, dt, t, env) {
    const {
      width,
      height,
      water,
      lighting,
      diver,
      lightEnabled,
      audioEnabled,
      audioCtx,
      audioMaster,
    } = env;

    // 1. Compute live dread level (0..1) from flood depth, Abyss fog, and submerged deck
    const floodDread = water ? Math.max(0, (water.level - 0.55) / 0.45) : 0;
    const fogDread = lighting && lighting.mode === "abyss" ? 0.55 : lighting && lighting.mode === "clear" ? 0 : 0.18;
    const subDread = water && water.diverDeckCondition ? 0.35 : 0;
    const targetDread = Math.min(1, Math.max(floodDread, fogDread + floodDread * 0.45, subDread + floodDread * 0.5));
    hs.dread += (targetDread - hs.dread) * (1 - Math.exp(-dt * 1.4));

    hs.lanternCutout = Math.max(0, hs.lanternCutout - dt);
    hs.beatPulse = Math.max(0, hs.beatPulse - dt * 2.8);

    // 2. Heartbeat cadence when dread is elevated
    if (hs.dread > 0.38) {
      hs.beatTimer -= dt;
      if (hs.beatTimer <= 0) {
        hs.beatTimer = Math.max(0.62, 1.55 - hs.dread * 0.88);
        hs.beatPulse = hs.dread;
        if (audioEnabled && audioCtx && audioMaster) {
          playHeartbeat(audioCtx, audioMaster, hs.dread);
        }
      }
    }

    // 3. Random eerie abyssal sound & lantern flicker events
    hs.eventTimer -= dt;
    if (hs.eventTimer <= 0) {
      hs.eventTimer = 7.5 + Math.random() * 8.5 - hs.dread * 2.5;
      const roll = Math.random();
      if (audioEnabled && audioCtx && audioMaster) {
        if (roll < 0.28) {
          playHullGroan(audioCtx, audioMaster);
          hs.lanternCutout = 0.38;
        } else if (roll < 0.52) {
          playPhantomBell(audioCtx, audioMaster);
        } else if (roll < 0.78) {
          playHullKnock(audioCtx, audioMaster);
        } else {
          playLeviathanCall(audioCtx, audioMaster);
        }
      } else if (roll < 0.3) {
        hs.lanternCutout = 0.35;
      }
    }

    // 4. Colossal shadowy leviathan drifting far behind the wreck
    const lv = hs.leviathan;
    if (lv.active) {
      lv.x += lv.dir * lv.speed * dt;
      if ((lv.dir > 0 && lv.x > 1.45) || (lv.dir < 0 && lv.x < -0.45)) {
        lv.active = false;
        lv.cooldown = 18 + Math.random() * 16;
      }
    } else {
      lv.cooldown -= dt;
      if (lv.cooldown <= 0) {
        lv.active = true;
        lv.dir = Math.random() > 0.5 ? 1 : -1;
        lv.x = lv.dir > 0 ? -0.4 : 1.4;
        lv.y = 0.22 + Math.random() * 0.26;
        lv.phase = Math.random() * Math.PI * 2;
        if (audioEnabled && audioCtx && audioMaster) {
          playLeviathanCall(audioCtx, audioMaster);
        }
      }
    }

    // 5. Falling rust/ash flake drift
    for (const a of hs.ash) {
      a.y += a.vy * dt * (1 + (water ? water.surgeFlash * 1.4 : 0));
      a.x += (a.vx + Math.sin(t * 0.6 + a.phase) * 0.005) * dt;
      if (a.y > 1.04) {
        a.y = -0.04;
        a.x = Math.random();
      }
      if (a.x < -0.04) a.x = 1.04;
      if (a.x > 1.04) a.x = -0.04;
    }

    // 6. Distant blinking reef eyes that snap shut under diver's headlamp cone
    for (const eye of hs.eyes) {
      const ex = eye.xFrac * width;
      const ey = eye.yFrac * height;
      let litByBeam = false;
      if (lightEnabled && diver && diver.lamp) {
        const dx = ex - diver.lamp.x;
        const dy = ey - diver.lamp.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 420) {
          const angTo = Math.atan2(dy, dx);
          let diff = angTo - diver.lamp.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) < 0.28) litByBeam = true;
        }
      }

      if (litByBeam) {
        eye.open = false;
        eye.shyTimer = 4.5 + Math.random() * 3;
      } else if (eye.shyTimer > 0) {
        eye.shyTimer -= dt;
      } else {
        eye.timer -= dt;
        if (eye.timer <= 0) {
          eye.open = !eye.open;
          eye.timer = eye.open ? 2.4 + Math.random() * 2.5 : 5 + Math.random() * 7;
        }
      }

      const targetB = eye.open ? 1 : 0;
      eye.blink += (targetB - eye.blink) * (1 - Math.exp(-dt * (litByBeam ? 16 : 6)));
    }
  }

  /**
   * Draws colossal shadowy leviathan silhouette deep behind the galleon masts.
   */
  function drawBackground(ctx, hs, t, width, height) {
    const lv = hs.leviathan;
    if (!lv.active) return;

    ctx.save();
    const headX = lv.x * width;
    const headY = lv.y * height;
    const segs = 14;
    const spacing = 28;
    const dir = lv.dir;

    ctx.strokeStyle = "rgba(2, 12, 20, 0.56)";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 0; i < segs; i++) {
      const u = i / segs;
      const sx = headX - dir * i * spacing;
      const sy = headY + Math.sin(t * 1.15 - i * 0.58 + lv.phase) * (18 + u * 16);
      const rad = Math.max(4, (1 - Math.pow(u, 0.85)) * 28);
      ctx.fillStyle = `rgba(3, 14, 22, ${0.42 * (1 - u * 0.45)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rad * 1.35, rad * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle ghostly pale eye dot on passing shadow
    ctx.fillStyle = "rgba(138, 226, 232, 0.28)";
    ctx.beginPath();
    ctx.arc(headX + dir * 14, headY - 4, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Draws spectral wisps, falling rust/ash, blinking distant reef eyes,
   * and subtle dread heartbeat vignette pulse above the darkness mask.
   */
  function drawForeground(ctx, hs, t, env) {
    const { width, height, tf, shipToScreen } = env;

    // 1. Ghostly pale-cyan wisps orbiting stern cabin, snapped mast, and breach
    if (shipToScreen && tf) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (const w of hs.wisps) {
        const sp = shipToScreen(
          w.lx + Math.sin(t * 0.8 + w.phase) * 14,
          w.ly + Math.cos(t * 1.05 + w.phase) * 10,
          tf
        );
        const flick = 0.45 + 0.55 * Math.sin(t * 2.2 + w.phase);
        const r = w.r * tf.scale * (0.85 + flick * 0.35);
        const g = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, r);
        g.addColorStop(0, `rgba(176, 246, 242, ${0.32 * flick})`);
        g.addColorStop(0.5, `rgba(68, 178, 194, ${0.14 * flick})`);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Falling rust/silt ash motes
    ctx.save();
    for (const a of hs.ash) {
      ctx.fillStyle = `rgba(132, 118, 102, ${a.alpha})`;
      ctx.beginPath();
      ctx.arc(a.x * width, a.y * height, a.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Distant blinking bioluminescent eye-pairs inside dark outer reefs
    ctx.save();
    for (const eye of hs.eyes) {
      if (eye.blink <= 0.04) continue;
      const ex = eye.xFrac * width;
      const ey = eye.yFrac * height;
      const h = Math.max(0.4, 2.2 * eye.blink);
      ctx.fillStyle = `rgba(136, 234, 236, ${eye.blink * 0.68})`;
      for (const off of [-6, 6]) {
        ctx.beginPath();
        ctx.ellipse(ex + off, ey, 2.4, h, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 4. Subtle dread heartbeat edge vignette pulse (+ faint critical flood crimson pressure)
    if (hs.beatPulse > 0.04 || hs.dread > 0.62) {
      ctx.save();
      const intensity = Math.max(hs.beatPulse * 0.36, (hs.dread - 0.62) * 0.65);
      const vg = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      vg.addColorStop(0, "rgba(0, 0, 0, 0)");
      vg.addColorStop(1, `rgba(28, 6, 10, ${Math.min(0.46, intensity)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // 5. Ultra-subtle horror film flicker line when hull groan triggers lantern brownout
    if (hs.lanternCutout > 0.08 && Math.sin(t * 53) > 0.45) {
      ctx.save();
      ctx.fillStyle = "rgba(182, 232, 240, 0.035)";
      const bandY = ((t * 420) % height);
      ctx.fillRect(0, bandY, width, 3);
      ctx.restore();
    }
  }

  return {
    createState,
    triggerSurgeScare,
    update,
    drawBackground,
    drawForeground,
  };
})();
