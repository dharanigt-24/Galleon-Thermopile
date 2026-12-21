"use strict";

/**
 * GalleonLighting — Dynamic Offscreen Lightmap, Atmospheric Fog & Limited Visibility.
 *
 * Uses a half-resolution offscreen darkness canvas filled with deep abyssal
 * blue-black gloom, then punches soft dynamic light pools out via
 * `destination-out` compositing from every real light source in the world:
 *   - Diver's headlamp directional cone + soft personal suit halo
 *   - Stern amber lantern & captain's cabin glow
 *   - Bow beacon lantern (when Fore ballast engaged)
 *   - Hydrothermal basalt vents & Cargo Hold Thermopile Core
 *   - Glowing cooling embers (radius/intensity scales with ember.temp)
 *   - Charged shipboard capacitor banks & active valves
 *   - Expanding Sonar pulses & Thermal Discharge shockwaves
 *
 * Includes 3 visibility presets toggled via [O] or the HUD "Fog" pill:
 *   "moody" (default balanced darkness) | "abyss" (heavy limited visibility) | "clear"
 */
window.GalleonLighting = (() => {
  const MODES = ["moody", "abyss", "clear"];

  function createState() {
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = 480;
    maskCanvas.height = 270;
    return {
      mode: "moody", // moody | abyss | clear
      darkness: 0.62,
      maskCanvas,
      maskCtx: maskCanvas.getContext("2d"),
      dustMotes: Array.from({ length: 28 }, (_, i) => ({
        phase: i * 1.7 + Math.random() * 6,
        along: 0.12 + Math.random() * 0.82,
        spread: (Math.random() - 0.5) * 1.4,
        r: 1.0 + Math.random() * 1.8,
      })),
    };
  }

  function cycleMode(ls) {
    const idx = MODES.indexOf(ls.mode);
    ls.mode = MODES[(idx + 1) % MODES.length];
    return ls.mode;
  }

  function punchRadial(mCtx, sx, sy, r, strength, scaleX, scaleY) {
    if (r <= 1 || strength <= 0.01) return;
    const x = sx * scaleX;
    const y = sy * scaleY;
    const rad = r * ((scaleX + scaleY) * 0.5);
    const g = mCtx.createRadialGradient(x, y, rad * 0.08, x, y, rad);
    g.addColorStop(0, `rgba(0, 0, 0, ${Math.min(1, strength)})`);
    g.addColorStop(0.48, `rgba(0, 0, 0, ${Math.min(1, strength * 0.62)})`);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    mCtx.fillStyle = g;
    mCtx.beginPath();
    mCtx.arc(x, y, rad, 0, Math.PI * 2);
    mCtx.fill();
  }

  function draw(ctx, ls, t, env) {
    const {
      width,
      height,
      tf,
      diver,
      lightEnabled,
      lanternEnabled,
      thermal,
      mech,
      storage,
      water,
      sensor,
      harvest,
      sonarPulses,
      shipToScreen,
      getSeabedY,
      parallaxX,
      interiorAlpha,
    } = env;

    // 1. Target fog density by mode, water flood level, cutaway, and thermal scan
    const baseDark =
      ls.mode === "abyss" ? 0.88 : ls.mode === "clear" ? 0.16 : 0.6;
    const floodBonus = water ? water.level * (ls.mode === "clear" ? 0.06 : 0.12) : 0;
    const thermalSoft = sensor ? sensor.scanAlpha * 0.55 : 0;
    const cutawaySoft = interiorAlpha ? interiorAlpha * 0.12 : 0;
    const targetDark = Math.max(0.05, Math.min(0.92, baseDark + floodBonus - thermalSoft - cutawaySoft));
    ls.darkness += (targetDark - ls.darkness) * 0.12;

    if (ls.darkness < 0.04) return;

    // Cap offscreen lightmap at 640x360 max for silky bilinear softness & fast HiDPI fillrate
    const mw = Math.max(240, Math.min(640, Math.floor(width * 0.45)));
    const mh = Math.max(135, Math.min(360, Math.floor(height * 0.45)));
    if (ls.maskCanvas.width !== mw || ls.maskCanvas.height !== mh) {
      ls.maskCanvas.width = mw;
      ls.maskCanvas.height = mh;
    }

    const mCtx = ls.maskCtx;
    const sx = mw / Math.max(1, width);
    const sy = mh / Math.max(1, height);

    // 2. Fill offscreen darkness mask with deep abyssal navy-teal gloom
    mCtx.globalCompositeOperation = "source-over";
    mCtx.clearRect(0, 0, mw, mh);

    const fogGrad = mCtx.createLinearGradient(0, 0, 0, mh);
    const topFade = ls.mode === "abyss" ? 0.72 : 0.42;
    fogGrad.addColorStop(0, `rgba(2, 12, 22, ${ls.darkness * topFade})`);
    fogGrad.addColorStop(0.28, `rgba(2, 10, 18, ${ls.darkness * 0.88})`);
    fogGrad.addColorStop(1, `rgba(1, 5, 10, ${ls.darkness})`);
    mCtx.fillStyle = fogGrad;
    mCtx.fillRect(0, 0, mw, mh);

    // 3. Punch out dynamic light pools from every live emitter
    mCtx.globalCompositeOperation = "destination-out";

    // Soft faint upper surface god-ray glow opening
    punchRadial(mCtx, width * 0.46 - parallaxX * 20, height * 0.04, Math.max(width, height) * 0.42, 0.46, sx, sy);

    // Diver personal visibility bubble + bright headlamp directional cone
    if (diver) {
      const suitR = ls.mode === "abyss" ? 96 : 138;
      punchRadial(mCtx, diver.x, diver.y - 6, suitR, 0.92, sx, sy);

      if (lightEnabled && diver.lamp) {
        const lx = diver.lamp.x * sx;
        const ly = diver.lamp.y * sy;
        const ang = diver.lamp.angle;
        const len = (ls.mode === "abyss" ? 410 : 480) * ((sx + sy) * 0.5);
        const spread = len * 0.36;
        const ex = lx + Math.cos(ang) * len;
        const ey = ly + Math.sin(ang) * len;
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);

        const coneG = mCtx.createLinearGradient(lx, ly, ex, ey);
        coneG.addColorStop(0, "rgba(0, 0, 0, 1)");
        coneG.addColorStop(0.45, "rgba(0, 0, 0, 0.88)");
        coneG.addColorStop(0.82, "rgba(0, 0, 0, 0.38)");
        coneG.addColorStop(1, "rgba(0, 0, 0, 0)");

        mCtx.fillStyle = coneG;
        mCtx.beginPath();
        mCtx.moveTo(lx + nx * 5, ly + ny * 5);
        mCtx.lineTo(ex + nx * spread, ey + ny * spread);
        mCtx.lineTo(ex - nx * spread, ey - ny * spread);
        mCtx.lineTo(lx - nx * 5, ly - ny * 5);
        mCtx.closePath();
        mCtx.fill();

        // Warm-soft pool right at pointer aim tip
        punchRadial(mCtx, env.mouseX, env.mouseY, 165, 0.65, sx, sy);
      }
    }

    // Stern amber lantern & captain's cabin sanctuary
    if (lanternEnabled && shipToScreen && tf) {
      const flick = 0.86 + 0.14 * Math.sin(t * 4.5);
      const sternL = shipToScreen(-254, -124, tf);
      punchRadial(mCtx, sternL.x, sternL.y, 175 * tf.scale, 0.92 * flick, sx, sy);
      const cabinL = shipToScreen(-200, -76, tf);
      punchRadial(mCtx, cabinL.x, cabinL.y, 130 * tf.scale, 0.72 * flick, sx, sy);
    }

    // Hydrothermal vents, Cargo Hold Thermopile Core & cooling embers
    if (thermal) {
      if (thermal.sources) {
        for (const src of thermal.sources) {
          if (src.kind === "vent") {
            const vx = src.xFrac * width - parallaxX * 22;
            const vy = getSeabedY(vx) - 18;
            punchRadial(mCtx, vx, vy, 165, 0.88, sx, sy);
          } else if (src.kind === "core" && shipToScreen && tf) {
            const cp = shipToScreen(src.lx, src.ly, tf);
            punchRadial(mCtx, cp.x, cp.y, 170 * tf.scale, 0.94, sx, sy);
          } else if (src.kind === "brazier" && lanternEnabled && shipToScreen && tf) {
            const bp = shipToScreen(src.lx, src.ly, tf);
            punchRadial(mCtx, bp.x, bp.y, 105 * tf.scale, 0.76, sx, sy);
          }
        }
      }
      if (thermal.embers) {
        for (const em of thermal.embers) {
          if (em.temp <= 0.12) continue;
          punchRadial(mCtx, em.x, em.y, 30 + em.temp * 68, em.temp * 0.85, sx, sy);
        }
      }
    }

    // Rigging-ballast active valves & ignited Bow Beacon lantern
    if (mech && shipToScreen && tf) {
      const fore = mech.stations.find((s) => s.id === "fore");
      if (fore && (fore.charge > 0.1 || mech.equilibrium > 0.1)) {
        const bp = shipToScreen(282, -96, tf);
        const pwr = Math.max(fore.charge, mech.equilibrium);
        punchRadial(mCtx, bp.x, bp.y, 160 * tf.scale, 0.88 * pwr, sx, sy);
      }
      for (const s of mech.stations) {
        if (s.charge > 0.08) {
          const vp = shipToScreen(s.valve.x, s.valve.y, tf);
          punchRadial(mCtx, vp.x, vp.y, 72 * tf.scale, 0.52 * s.charge, sx, sy);
        }
      }
    }

    // Shipboard capacitor banks gently illuminate decks as they fill
    if (storage && shipToScreen && tf) {
      for (const b of storage.banks) {
        const fill = b.level / b.max;
        if (fill > 0.12) {
          const bp = shipToScreen(b.lx, b.ly, tf);
          punchRadial(mCtx, bp.x, bp.y, (56 + fill * 68) * tf.scale, 0.35 + fill * 0.45, sx, sy);
        }
      }
    }

    // Active harvest siphon beam cuts brightness across water
    if (harvest && harvest.beamAlpha > 0.1 && harvest.target) {
      punchRadial(mCtx, harvest.target.x, harvest.target.y, 92, 0.72 * harvest.beamAlpha, sx, sy);
    }

    // Expanding Sonar pulses & golden Thermal Discharge flashes temporarily clear fog
    if (sonarPulses) {
      for (const p of sonarPulses) {
        punchRadial(mCtx, p.x, p.y, Math.min(340, p.radius + 36), p.alpha * 0.62, sx, sy);
      }
    }
    if (harvest && harvest.bursts) {
      for (const b of harvest.bursts) {
        punchRadial(mCtx, b.x, b.y, b.r + 50, b.alpha * 0.96, sx, sy);
      }
    }

    // 4. Composite final soft darkness/visibility layer over scene
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(ls.maskCanvas, 0, 0, width, height);
    ctx.restore();

    // 5. Delicate illuminated drifting dust motes visible inside the headlamp beam
    if (lightEnabled && diver && diver.lamp) {
      ctx.save();
      const lx = diver.lamp.x;
      const ly = diver.lamp.y;
      const ang = diver.lamp.angle;
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      for (const m of ls.dustMotes) {
        const dist = m.along * 340 + Math.sin(t * 0.7 + m.phase) * 18;
        const lat = m.spread * dist * 0.24 + Math.cos(t * 0.9 + m.phase) * 8;
        const px = lx + Math.cos(ang) * dist + nx * lat;
        const py = ly + Math.sin(ang) * dist + ny * lat;
        const fade = (1 - m.along) * 0.36;
        ctx.fillStyle = `rgba(196, 240, 248, ${fade})`;
        ctx.beginPath();
        ctx.arc(px, py, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  return {
    MODES,
    createState,
    cycleMode,
    draw,
  };
})();
