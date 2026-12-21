"use strict";

/**
 * GalleonSensor — Real-time 2D Heat-Gradient Detection & Thermographic Imaging.
 *
 * Computes a continuous ambient water temperature field T(x, y) in °C
 * (2.4 °C frigid trench baseline up to ~90 °C near magma vents / thermopile core)
 * combining:
 *   - All active Hydrothermal Heat Sources (vents, Cargo Hold core, stern brazier)
 *   - All glowing Cooling Embers (weighted by ember.temp)
 *   - All charged Rigging-Ballast Thermopile valves & counterweights
 *
 * Evaluates exact 2D gradient vector ∇T = (dT/dx, dT/dy) at the diver & cursor via
 * central finite differences, driving:
 *   1. Passive diegetic diver thermal compass arc + gradient direction chevron
 *   2. Toggleable Thermal Scan mode (T): low-res bilinear-upscaled heatmap,
 *      pulsing isotherm contour rings, gradient flow vector field, and cursor probe
 *   3. Sonar thermal echo highlights (briefly tags heat nodes swept by sonar rings)
 */
window.GalleonSensor = (() => {
  const BASE_TEMP = 2.4; // °C abyssal trench floor

  // False-color thermographic ramp: 0..1 -> deep indigo -> cyan -> amber -> white-gold
  function rampColor(u, alpha) {
    const t = Math.max(0, Math.min(1, u));
    let r, g, b;
    if (t < 0.25) {
      const k = t / 0.25;
      r = Math.round(12 + k * 8);
      g = Math.round(28 + k * 92);
      b = Math.round(78 + k * 96);
    } else if (t < 0.52) {
      const k = (t - 0.25) / 0.27;
      r = Math.round(20 + k * 98);
      g = Math.round(120 + k * 86);
      b = Math.round(174 - k * 86);
    } else if (t < 0.78) {
      const k = (t - 0.52) / 0.26;
      r = Math.round(118 + k * 130);
      g = Math.round(206 - k * 42);
      b = Math.round(88 - k * 48);
    } else {
      const k = (t - 0.78) / 0.22;
      r = Math.round(248 + k * 7);
      g = Math.round(164 + k * 82);
      b = Math.round(40 + k * 168);
    }
    return [r, g, b, alpha];
  }

  function tempToNorm(tempC) {
    return Math.max(0, Math.min(1, (tempC - BASE_TEMP) / 62));
  }

  function tempToCss(tempC, alpha = 1) {
    const [r, g, b] = rampColor(tempToNorm(tempC), 255);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function createState() {
    const heatCanvas = document.createElement("canvas");
    heatCanvas.width = 88;
    heatCanvas.height = 50;
    const heatCtx = heatCanvas.getContext("2d");
    return {
      enabled: false,
      scanAlpha: 0, // smoothed 0..1 overlay visibility
      heatCanvas,
      heatCtx,
      heatImg: heatCtx.createImageData(heatCanvas.width, heatCanvas.height),
      heatTimer: 0,
      sources: [], // cached active thermal nodes in screen coords each frame
      diverTemp: BASE_TEMP,
      gradX: 0,
      gradY: 0,
      gradMag: 0, // °C per 100px
      gradAngle: 0,
      cursorTemp: BASE_TEMP,
      cursorGradMag: 0,
      pingEchoes: [], // brief sonar-revealed thermal markers
      tickTimer: 0,
    };
  }

  /**
   * Builds a flat list of current thermal emitter nodes in screen coordinates
   * so sampling stays silky fast even inside the heatmap & gradient field passes.
   */
  function collectSources(env) {
    const nodes = [];
    const { width, parallaxX, tf, shipToScreen, getSeabedY, lanternEnabled, thermal, mech } = env;

    if (thermal && thermal.sources) {
      for (const src of thermal.sources) {
        if (src.kind === "vent") {
          const sx = src.xFrac * width - parallaxX * 22;
          nodes.push({
            x: sx,
            y: getSeabedY(sx) - 10,
            sigma: src.radius * 0.78,
            deltaT: 78 * src.power,
            kind: "vent",
            label: "HYDROTHERMAL VENT",
          });
        } else if (src.kind === "core") {
          const p = shipToScreen(src.lx, src.ly, tf);
          nodes.push({
            x: p.x,
            y: p.y,
            sigma: src.radius * 0.85,
            deltaT: 84 * src.power,
            kind: "core",
            label: "THERMOPILE CORE",
          });
        } else if (src.kind === "brazier" && lanternEnabled) {
          const p = shipToScreen(src.lx, src.ly, tf);
          nodes.push({
            x: p.x,
            y: p.y,
            sigma: src.radius * 0.72,
            deltaT: 48 * src.power,
            kind: "brazier",
            label: "STERN BRAZIER",
          });
        }
      }
    }

    if (thermal && thermal.embers) {
      for (const em of thermal.embers) {
        if (em.temp <= 0.14) continue;
        nodes.push({
          x: em.x,
          y: em.y,
          sigma: 32 + em.temp * 42,
          deltaT: 36 * em.temp * em.temp,
          kind: "ember",
          label: null,
        });
      }
    }

    if (mech && mech.stations) {
      for (const st of mech.stations) {
        if (st.charge <= 0.08) continue;
        const vp = shipToScreen(st.valve.x, st.valve.y, tf);
        nodes.push({
          x: vp.x,
          y: vp.y,
          sigma: 46 + st.charge * 34,
          deltaT: 34 * st.charge,
          kind: "valve",
          label: `${st.short.toUpperCase()} VALVE`,
        });
      }
    }

    return nodes;
  }

  function sampleTemp(x, y, nodes) {
    let temp = BASE_TEMP;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const dx = x - n.x;
      const dy = y - n.y;
      const d2 = dx * dx + dy * dy;
      const s2 = n.sigma * n.sigma;
      if (d2 < s2 * 7.5) {
        temp += n.deltaT * Math.exp(-d2 / (2 * s2));
      }
    }
    return temp;
  }

  function sampleGradient(x, y, nodes) {
    const h = 10;
    const tC = sampleTemp(x, y, nodes);
    const tPx = sampleTemp(x + h, y, nodes);
    const tMx = sampleTemp(x - h, y, nodes);
    const tPy = sampleTemp(x, y + h, nodes);
    const tMy = sampleTemp(x, y - h, nodes);
    // Gradient in °C per 100px for readable display
    const gx = ((tPx - tMx) / (2 * h)) * 100;
    const gy = ((tPy - tMy) / (2 * h)) * 100;
    const mag = Math.hypot(gx, gy);
    return { temp: tC, gx, gy, mag, angle: Math.atan2(gy, gx) };
  }

  function registerSonarEchoes(sensor, pulse) {
    for (const n of sensor.sources) {
      if (n.deltaT < 12) continue;
      const d = Math.hypot(n.x - pulse.x, n.y - pulse.y);
      if (Math.abs(d - pulse.radius) < 28) {
        // Avoid duplicating an already fresh echo near the same spot
        const exists = sensor.pingEchoes.some(
          (e) => Math.hypot(e.x - n.x, e.y - n.y) < 18 && e.alpha > 0.65
        );
        if (!exists) {
          sensor.pingEchoes.push({
            x: n.x,
            y: n.y,
            temp: BASE_TEMP + n.deltaT,
            label: n.label,
            r: 10,
            alpha: 0.92,
          });
        }
      }
    }
  }

  function update(sensor, dt, env) {
    const targetAlpha = sensor.enabled ? 1 : 0;
    sensor.scanAlpha += (targetAlpha - sensor.scanAlpha) * (1 - Math.exp(-dt * 5.2));

    sensor.sources = collectSources(env);

    // Diver temperature & gradient sample
    if (env.diver) {
      const g = sampleGradient(env.diver.x, env.diver.y, sensor.sources);
      sensor.diverTemp += (g.temp - sensor.diverTemp) * (1 - Math.exp(-dt * 8));
      sensor.gradX = g.gx;
      sensor.gradY = g.gy;
      sensor.gradMag = g.mag;
      if (g.mag > 0.35) {
        sensor.gradAngle = g.angle;
      }
    }

    // Cursor probe reading
    const cg = sampleGradient(env.mouseX, env.mouseY, sensor.sources);
    sensor.cursorTemp = cg.temp;
    sensor.cursorGradMag = cg.mag;

    // Optional soft thermal audio ping cadence when swimming up steep gradients
    if (typeof env.onThermalTick === "function" && sensor.gradMag > 4.5 && sensor.diverTemp > 7.5) {
      sensor.tickTimer -= dt;
      if (sensor.tickTimer <= 0) {
        const norm = tempToNorm(sensor.diverTemp);
        env.onThermalTick(norm);
        sensor.tickTimer = Math.max(0.24, 1.15 - norm * 0.85);
      }
    } else {
      sensor.tickTimer = 0.2;
    }

    // Check active sonar pulses for thermal echoes
    if (env.sonarPulses && env.sonarPulses.length > 0) {
      for (const p of env.sonarPulses) {
        registerSonarEchoes(sensor, p);
      }
    }
    for (let i = sensor.pingEchoes.length - 1; i >= 0; i--) {
      const e = sensor.pingEchoes[i];
      e.r += 26 * dt;
      e.alpha = Math.max(0, e.alpha - dt * 0.42);
      if (e.alpha <= 0.02) sensor.pingEchoes.splice(i, 1);
    }

    // Update offscreen low-res heatmap when visible (reused buffer, throttled to ~15 Hz)
    if (sensor.scanAlpha > 0.03) {
      sensor.heatTimer -= dt;
      if (sensor.heatTimer <= 0) {
        sensor.heatTimer = 0.066;
        const hc = sensor.heatCanvas;
        const hCtx = sensor.heatCtx;
        const gw = hc.width;
        const gh = hc.height;
        const img = sensor.heatImg;
        const data = img.data;
        const sx = env.width / gw;
        const sy = env.height / gh;

        for (let py = 0; py < gh; py++) {
          const wy = (py + 0.5) * sy;
          for (let px = 0; px < gw; px++) {
            const wx = (px + 0.5) * sx;
            const temp = sampleTemp(wx, wy, sensor.sources);
            const u = tempToNorm(temp);
            const [r, g, b] = rampColor(u, 255);
            const a = Math.round(Math.min(185, 22 + Math.pow(u, 0.85) * 168));
            const idx = (py * gw + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = a;
          }
        }
        hCtx.putImageData(img, 0, 0);
      }
    } else {
      sensor.heatTimer = 0;
    }
  }

  function draw(ctx, sensor, t, env) {
    const { width, height, diver, mouseX, mouseY, pointerActive } = env;

    // 1. Full Thermographic Heatmap & Vector Field (when Thermal Scan active)
    if (sensor.scanAlpha > 0.02) {
      const a = sensor.scanAlpha;
      ctx.save();
      ctx.globalAlpha = a * 0.42;
      ctx.globalCompositeOperation = "screen";
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sensor.heatCanvas, 0, 0, width, height);
      ctx.restore();

      // Animated isotherm contour rings around strong thermal peaks
      ctx.save();
      ctx.globalAlpha = a * 0.65;
      for (const n of sensor.sources) {
        if (n.deltaT < 18) continue;
        const maxRings = n.deltaT > 55 ? 3 : 2;
        for (let k = 1; k <= maxRings; k++) {
          const ringR = n.sigma * (0.48 * k) + Math.sin(t * 1.8 - k * 1.1) * 3;
          const ringTemp = BASE_TEMP + n.deltaT * Math.exp(-(ringR * ringR) / (2 * n.sigma * n.sigma));
          ctx.strokeStyle = tempToCss(ringTemp, 0.55 - k * 0.12);
          ctx.lineWidth = k === 1 ? 1.25 : 0.9;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.arc(n.x, n.y, ringR, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.restore();

      // Local 2D gradient flow vector ticks around diver showing ∇T uphill direction
      if (diver) {
        ctx.save();
        ctx.globalAlpha = a * 0.72;
        const step = 68;
        const startX = Math.max(step, Math.floor((diver.x - 280) / step) * step);
        const endX = Math.min(width - step, diver.x + 280);
        const startY = Math.max(step, Math.floor((diver.y - 200) / step) * step);
        const endY = Math.min(height - step, diver.y + 200);

        for (let gy = startY; gy <= endY; gy += step) {
          for (let gx = startX; gx <= endX; gx += step) {
            const g = sampleGradient(gx, gy, sensor.sources);
            if (g.mag < 1.8) continue;
            const len = Math.min(18, 5 + g.mag * 0.32);
            const col = tempToCss(g.temp + g.mag * 0.35, Math.min(0.85, 0.25 + g.mag * 0.025));
            ctx.save();
            ctx.translate(gx, gy);
            ctx.rotate(g.angle);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.15;
            ctx.beginPath();
            ctx.moveTo(-len * 0.5, 0);
            ctx.lineTo(len * 0.5, 0);
            ctx.lineTo(len * 0.5 - 3.5, -2.5);
            ctx.moveTo(len * 0.5, 0);
            ctx.lineTo(len * 0.5 - 3.5, 2.5);
            ctx.stroke();
            ctx.restore();
          }
        }
        ctx.restore();
      }

      // Source thermal peak labels & live temperatures
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.font = "600 8px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const n of sensor.sources) {
        if (!n.label || n.deltaT < 20) continue;
        const peakT = (BASE_TEMP + n.deltaT).toFixed(0);
        const text = `${n.label} · ${peakT}°C`;
        const w = ctx.measureText(text).width + 12;
        const ly = n.y - (n.kind === "vent" ? 42 : 24);
        ctx.fillStyle = "rgba(4, 14, 22, 0.78)";
        ctx.strokeStyle = tempToCss(BASE_TEMP + n.deltaT, 0.65);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(n.x - w * 0.5, ly - 7, w, 14, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = tempToCss(BASE_TEMP + n.deltaT, 0.98);
        ctx.fillText(text, n.x, ly + 0.5);
      }
      ctx.restore();

      // Pointer thermal probe reticle
      if (pointerActive) {
        ctx.save();
        ctx.globalAlpha = a * 0.92;
        const probeColor = tempToCss(sensor.cursorTemp, 0.9);
        ctx.strokeStyle = probeColor;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(mouseX, mouseY, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mouseX - 15, mouseY);
        ctx.lineTo(mouseX - 7, mouseY);
        ctx.moveTo(mouseX + 7, mouseY);
        ctx.lineTo(mouseX + 15, mouseY);
        ctx.moveTo(mouseX, mouseY - 15);
        ctx.lineTo(mouseX, mouseY - 7);
        ctx.moveTo(mouseX, mouseY + 7);
        ctx.lineTo(mouseX, mouseY + 15);
        ctx.stroke();

        const label = `${sensor.cursorTemp.toFixed(1)}°C  ∇${sensor.cursorGradMag.toFixed(1)}`;
        ctx.font = "600 9px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const tw = ctx.measureText(label).width + 12;
        const lx = mouseX + 18;
        const ly = mouseY - 16;
        ctx.fillStyle = "rgba(4, 14, 24, 0.82)";
        ctx.strokeStyle = probeColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(lx, ly - 8, tw, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#eaf6fa";
        ctx.fillText(label, lx + 6, ly + 0.5);
        ctx.restore();
      }
    }

    // 2. Sonar-triggered transient thermal echo pings (works even when Thermal mode is off!)
    if (sensor.pingEchoes.length > 0) {
      ctx.save();
      for (const e of sensor.pingEchoes) {
        ctx.strokeStyle = tempToCss(e.temp, e.alpha * 0.72);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.stroke();

        if (e.label && sensor.scanAlpha < 0.4) {
          ctx.font = "600 8px system-ui, -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = tempToCss(e.temp, e.alpha * 0.92);
          ctx.fillText(`${e.temp.toFixed(0)}°C`, e.x, e.y - e.r - 6);
        }
      }
      ctx.restore();
    }

    // 3. Always-on subtle diegetic thermal gradient compass arc around diver
    if (diver && sensor.gradMag > 0.8) {
      ctx.save();
      const radius = 38;
      const col = tempToCss(sensor.diverTemp + Math.min(28, sensor.gradMag * 0.8), 0.75);
      const strength = Math.min(1, sensor.gradMag / 16);
      const arcSpan = 0.42 + strength * 0.52;

      ctx.translate(diver.x, diver.y - 6);
      ctx.rotate(sensor.gradAngle);

      // Soft curved directional arc facing uphill toward heat gradient ∇T
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.28 + strength * 0.52 + sensor.scanAlpha * 0.2;
      ctx.lineWidth = 1.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, radius, -arcSpan * 0.5, arcSpan * 0.5);
      ctx.stroke();

      // Tiny pointing gradient chevron arrow tip
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(radius + 6.5, 0);
      ctx.lineTo(radius + 1, -3.5);
      ctx.lineTo(radius + 1, 3.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  return {
    BASE_TEMP,
    createState,
    sampleTemp,
    sampleGradient,
    tempToNorm,
    tempToCss,
    update,
    draw,
  };
})();
