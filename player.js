"use strict";

/**
 * GalleonPlayer — Articulated deep-sea salvage diver character & animation system.
 * Features:
 *  - Multi-segment skeletal rig (back arm, back leg + flexible fin, thermopile pack,
 *    torso pressure suit, rounded helmet + visor, physics tether ribbon, front leg + fin,
 *    aimed front arm + wrist sonar gauntlet)
 *  - Smooth blended animation state machine: Idle, Swim, Boost (Dash), Sonar Flare
 *  - Pointer-tracked head/arm headlamp aiming & smooth horizontal turn flip
 *  - Dedicated particle system (helmet exhalation bubbles, fin kick bubbles,
 *    amber thermopile boost plume, seabed silt kick-up clouds, sonar gauntlet flare)
 *  - Preview/showcase lock modes (auto | idle | swim | dash | sonar) & slow-motion
 */
window.GalleonPlayer = (() => {
  const TETHER_NODES = 8;
  const TETHER_SEG_LEN = 5.4;

  function createDiver(startX, startY) {
    const tether = [];
    for (let i = 0; i < TETHER_NODES; i++) {
      tether.push({
        x: startX - i * TETHER_SEG_LEN,
        y: startY + i * 2,
        px: startX - i * TETHER_SEG_LEN,
        py: startY + i * 2,
      });
    }

    return {
      // World position & velocity
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      // Facing & orientation
      facing: 1, // +1 right, -1 left
      flipScale: 1, // smoothly eased between -1 and +1 for graceful turn
      pitch: -0.18, // body pitch (rad) in facing-right space
      aimAngle: -0.05, // local aim angle (rad)
      worldAimAngle: -0.05,
      // Thermopile boost energy (0..1)
      energy: 1,
      exhausted: false,
      // Animation clocks & blended state weights
      state: "idle", // active displayed state: idle | swim | dash | sonar
      previewMode: "auto", // auto | idle | swim | dash
      slowMo: false,
      animTime: 0,
      kickPhase: 0,
      breathTimer: 0.4,
      swimWeight: 0,
      dashWeight: 0,
      sonarTimer: 0, // > 0 during sonar pulse animation
      surgeTimer: 0, // > 0 during double-tap surge impulse
      surgeCooldown: 0,
      landSquish: 0, // subtle cushion when brushing seabed
      bubbleCooldown: 0,
      siltCooldown: 0,
      // World-space lamp output (read by searchlight cone renderer)
      lamp: {
        x: startX + 18,
        y: startY - 26,
        angle: 0,
        active: true,
      },
      // Physics-driven trailing tether ribbon
      tether,
      // Diver-owned particles
      bubbles: [],
      plume: [],
      silt: [],
      flares: [],
      wakes: [],
    };
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function getCharScale(shipScale) {
    return clamp(shipScale * 1.12, 0.72, 1.24);
  }

  function spawnBubble(diver, x, y, vx, vy, r, life) {
    if (diver.bubbles.length > 90) diver.bubbles.shift();
    diver.bubbles.push({
      x,
      y,
      vx,
      vy,
      r,
      life: life || 1.4 + Math.random() * 1.1,
      age: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: 6 + Math.random() * 10,
    });
  }

  function spawnPlume(diver, x, y, vx, vy) {
    if (diver.plume.length > 48) diver.plume.shift();
    diver.plume.push({
      x,
      y,
      vx,
      vy,
      r: 3 + Math.random() * 4.5,
      age: 0,
      life: 0.34 + Math.random() * 0.24,
      hot: Math.random() > 0.35,
    });
  }

  function spawnSilt(diver, x, y, dirX) {
    if (diver.silt.length > 36) diver.silt.shift();
    diver.silt.push({
      x: x + (Math.random() - 0.5) * 20,
      y: y - Math.random() * 4,
      vx: dirX * (18 + Math.random() * 28) + (Math.random() - 0.5) * 20,
      vy: -8 - Math.random() * 16,
      r: 8 + Math.random() * 12,
      age: 0,
      life: 1.2 + Math.random() * 0.9,
    });
  }

  function triggerSonar(diver) {
    diver.sonarTimer = 0.78;
    const flareOrigin = shipPoint(diver, 18, -8, 1);
    diver.flares.push({
      x: flareOrigin.x,
      y: flareOrigin.y,
      r: 6,
      alpha: 0.92,
    });
    // Excited exhalation bubble burst on sonar ping
    for (let i = 0; i < 6; i++) {
      spawnBubble(
        diver,
        diver.x + diver.flipScale * (4 + Math.random() * 8),
        diver.y - 24,
        (Math.random() - 0.5) * 24,
        -26 - Math.random() * 28,
        1.6 + Math.random() * 2.4,
        1.2 + Math.random() * 0.7
      );
    }
  }

  function triggerSurge(diver, dirX, dirY) {
    if (diver.surgeCooldown > 0 || diver.exhausted || diver.energy < 0.22) {
      return false;
    }
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len;
    const ny = dirY / len;

    diver.previewMode = "auto";
    diver.energy = Math.max(0, diver.energy - 0.26);
    if (diver.energy <= 0.01) diver.exhausted = true;
    diver.surgeTimer = 0.34;
    diver.surgeCooldown = 0.4;
    diver.vx += nx * 365;
    diver.vy += ny * 340;
    const spd = Math.hypot(diver.vx, diver.vy);
    if (spd > 430) {
      diver.vx = (diver.vx / spd) * 430;
      diver.vy = (diver.vy / spd) * 430;
    }
    if (Math.abs(nx) > 0.2) diver.facing = nx > 0 ? 1 : -1;

    // Wake shock ring behind diver
    diver.wakes.push({
      x: diver.x - nx * 12,
      y: diver.y - ny * 10,
      angle: Math.atan2(ny, nx),
      r: 8,
      alpha: 0.82,
    });

    // Dense burst of thruster bubbles & amber sparks
    for (let i = 0; i < 12; i++) {
      spawnBubble(
        diver,
        diver.x - nx * (8 + Math.random() * 10),
        diver.y - ny * (8 + Math.random() * 10),
        -nx * (45 + Math.random() * 65) + (Math.random() - 0.5) * 45,
        -ny * (45 + Math.random() * 65) + (Math.random() - 0.5) * 40,
        1.5 + Math.random() * 3.0,
        0.95 + Math.random() * 0.75
      );
      if (i % 2 === 0) {
        spawnPlume(
          diver,
          diver.x - nx * 10,
          diver.y - ny * 10,
          -nx * (95 + Math.random() * 75) + (Math.random() - 0.5) * 35,
          -ny * (95 + Math.random() * 75) + (Math.random() - 0.5) * 35
        );
      }
    }
    return true;
  }

  function reset(diver, x, y) {
    diver.x = x;
    diver.y = y;
    diver.vx = 0;
    diver.vy = 0;
    diver.facing = 1;
    diver.flipScale = 1;
    diver.pitch = -0.14;
    diver.energy = 1;
    diver.exhausted = false;
    diver.surgeTimer = 0;
    diver.previewMode = "auto";
    for (let i = 0; i < diver.tether.length; i++) {
      diver.tether[i].x = x - i * TETHER_SEG_LEN;
      diver.tether[i].y = y + i * 2;
      diver.tether[i].px = diver.tether[i].x;
      diver.tether[i].py = diver.tether[i].y;
    }
  }

  // Transform a local point inside the diver's rotated/flipped frame properly
  function shipPoint(diver, lx, ly, scale) {
    const rot = diver.pitch * diver.flipScale;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const sx = lx * diver.flipScale * scale;
    const sy = ly * scale;
    return {
      x: diver.x + sx * cos - sy * sin,
      y: diver.y + sx * sin + sy * cos,
    };
  }

  function updateTether(diver, anchorX, anchorY, dt, t, scale) {
    const nodes = diver.tether;
    const segLen = TETHER_SEG_LEN * scale;
    nodes[0].x = anchorX;
    nodes[0].y = anchorY;

    const drag = Math.pow(0.88, dt * 60);
    const currentX = -diver.flipScale * 22 + Math.sin(t * 1.3) * 14;
    const currentY = 14; // gentle sink weight

    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i];
      const vx = (n.x - n.px) * drag;
      const vy = (n.y - n.py) * drag;
      n.px = n.x;
      n.py = n.y;
      n.x += vx + (currentX + Math.sin(t * 2.6 + i * 0.7) * 18) * dt * dt * 26;
      n.y += vy + (currentY + Math.cos(t * 1.9 + i * 0.6) * 8) * dt * dt * 24;
    }

    // Distance constraint relaxation
    for (let iter = 0; iter < 4; iter++) {
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
      for (let i = 1; i < nodes.length; i++) {
        const prev = nodes[i - 1];
        const curr = nodes[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const diff = (d - segLen) / d;
        curr.x -= dx * diff;
        curr.y -= dy * diff;
      }
    }
  }

  function update(diver, env, dtRaw) {
    const timeScale = diver.slowMo ? 0.38 : 1;
    const dt = dtRaw * timeScale;
    const { width, height, keys, mouseX, mouseY, pointerActive, shipScale, getSeabedY } = env;
    const scale = getCharScale(shipScale);

    diver.animTime += dt;
    const t = diver.animTime;

    // Input vector (unified keyboard + analog joystick / mouse cruise)
    let ix = env.moveX || 0;
    let iy = env.moveY || 0;
    if (keys.left) ix -= 1;
    if (keys.right) ix += 1;
    if (keys.up) iy -= 1;
    if (keys.down) iy += 1;

    const inputLenRaw = Math.hypot(ix, iy);
    if (inputLenRaw > 1) {
      ix /= inputLenRaw;
      iy /= inputLenRaw;
    }
    const inputLen = Math.min(1, inputLenRaw);

    // If user actively moves while in preview lock, return smoothly to live auto control
    if (inputLen > 0.08) {
      if (diver.previewMode !== "auto") {
        diver.previewMode = "auto";
        if (typeof env.onModeAuto === "function") env.onModeAuto();
      }
    }

    if (diver.surgeCooldown > 0) diver.surgeCooldown = Math.max(0, diver.surgeCooldown - dtRaw);
    if (diver.surgeTimer > 0) diver.surgeTimer = Math.max(0, diver.surgeTimer - dt);

    // Preview mode simulation flags (so users can inspect every animation cleanly in-scene)
    let isSwimming = false;
    let isDashing = false;
    const preview = diver.previewMode;

    if (preview === "idle") {
      diver.vx *= Math.pow(0.86, dt * 60);
      diver.vy *= Math.pow(0.86, dt * 60);
      isSwimming = false;
      isDashing = false;
    } else if (preview === "swim") {
      isSwimming = true;
      isDashing = false;
      diver.energy = Math.min(1, diver.energy + dt * 0.28);
      // Gentle stationary cruise feel
      diver.vx = lerp(diver.vx, diver.facing * 90, 1 - Math.exp(-dt * 4));
      diver.vy = lerp(diver.vy, Math.sin(t * 1.4) * 14, 1 - Math.exp(-dt * 4));
    } else if (preview === "dash") {
      isSwimming = true;
      isDashing = true;
      diver.energy = 0.72 + Math.sin(t * 3) * 0.14;
      diver.vx = lerp(diver.vx, diver.facing * 230, 1 - Math.exp(-dt * 5));
      diver.vy = lerp(diver.vy, Math.sin(t * 2.2) * 10, 1 - Math.exp(-dt * 4));
    } else {
      // Live interactive underwater physics
      const boostHeld = Boolean(keys.shift || env.boostInput);
      const wantsDash =
        (boostHeld && inputLen > 0.05 && !diver.exhausted && diver.energy > 0.03) ||
        diver.surgeTimer > 0;
      if (boostHeld && inputLen > 0.05 && !diver.exhausted && diver.surgeTimer <= 0) {
        diver.energy = Math.max(0, diver.energy - dt * 0.4);
        if (diver.energy <= 0.01) diver.exhausted = true;
      } else if (diver.surgeTimer <= 0) {
        diver.energy = Math.min(1, diver.energy + dt * 0.27);
        if (diver.exhausted && diver.energy > 0.26) diver.exhausted = false;
      }

      const accel = wantsDash ? 700 : 370;
      const maxSpeed = diver.surgeTimer > 0 ? 430 : wantsDash ? 305 : 158;
      diver.vx += ix * accel * dt;
      diver.vy += iy * accel * dt;

      // Subtle living ocean tidal current when drifting
      const currentX = Math.sin(t * 0.28) * 9;
      if (inputLen < 0.08 && diver.surgeTimer <= 0) {
        diver.vx += (currentX - diver.vx) * 0.28 * dt;
        diver.vy += Math.sin(t * 1.35) * 18 * dt;
      }

      // Water drag (exponential damping)
      const drag = inputLen > 0.05 || diver.surgeTimer > 0 ? 0.948 : 0.92;
      diver.vx *= Math.pow(drag, dt * 60);
      diver.vy *= Math.pow(drag, dt * 60);

      const spd = Math.hypot(diver.vx, diver.vy);
      if (spd > maxSpeed) {
        const s = maxSpeed / spd;
        diver.vx *= s;
        diver.vy *= s;
      }

      diver.x += diver.vx * dt;
      diver.y += diver.vy * dt;

      isDashing = wantsDash;
      isSwimming = inputLen > 0.05 || spd > 26;
    }

    // Soft viewport bounds + pixel-exact seabed collision with slope sliding
    const padX = 48 * scale;
    const minY = Math.max(76, height * 0.11);
    const floorY = getSeabedY(diver.x) - 24 * scale;

    if (diver.x < padX) {
      diver.x = padX;
      diver.vx = Math.max(0, diver.vx);
    } else if (diver.x > width - padX) {
      diver.x = width - padX;
      diver.vx = Math.min(0, diver.vx);
    }

    if (diver.y < minY) {
      diver.y = minY;
      diver.vy = Math.max(0, diver.vy);
    }

    if (diver.y > floorY) {
      const impact = Math.min(1, diver.vy / 120);
      if (impact > 0.15) {
        diver.landSquish = Math.max(diver.landSquish, impact * 0.7);
        spawnSilt(diver, diver.x, floorY + 24 * scale, Math.sign(diver.vx) || 1);
      }
      // Compute seabed dune tangent slope so swimming along the floor glides smoothly
      const slope = (getSeabedY(diver.x + 8) - getSeabedY(diver.x - 8)) / 16;
      const pushY = diver.vx * slope;
      diver.y = floorY;
      if (diver.vy > pushY) {
        diver.vy = Math.min(pushY, diver.vy * -0.1);
      }
    }
    diver.landSquish = Math.max(0, diver.landSquish - dt * 2.4);

    // Kick up drifting sand silt when swimming close to seabed
    const distFloor = floorY - diver.y;
    diver.siltCooldown -= dt;
    if (distFloor < 34 * scale && (isSwimming || Math.abs(diver.vx) > 25) && diver.siltCooldown <= 0) {
      spawnSilt(diver, diver.x - diver.flipScale * 14 * scale, floorY + 24 * scale, -diver.flipScale);
      diver.siltCooldown = isDashing ? 0.055 : 0.15;
    }

    // Keep preview dive nicely centered if drifting slightly while testing swim/dash
    if (preview === "swim" || preview === "dash") {
      const homeX = width * 0.5;
      const homeY = Math.min(floorY - 70 * scale, height * 0.52);
      diver.x = lerp(diver.x, homeX, 1 - Math.exp(-dt * 2.2));
      diver.y = lerp(diver.y, homeY + Math.sin(t * 1.4) * 10, 1 - Math.exp(-dt * 2.2));
    }

    // Facing direction:
    //  - strong boost/cruise faces travel direction
    //  - hovering or gentle reverse backpedal tracks pointer so headlamp stays aimed on target
    if (preview === "auto" && (isDashing || Math.abs(ix) > 0.55 && !pointerActive)) {
      if (Math.abs(ix) > 0.12) diver.facing = ix > 0 ? 1 : -1;
    } else if (preview === "auto" && Math.abs(ix) > 0.45 && Math.abs(mouseX - diver.x) < 120) {
      diver.facing = ix > 0 ? 1 : -1;
    } else if (pointerActive && Math.abs(mouseX - diver.x) > 16) {
      diver.facing = mouseX >= diver.x ? 1 : -1;
    } else if (preview === "auto" && Math.abs(ix) > 0.15) {
      diver.facing = ix > 0 ? 1 : -1;
    }

    // Smooth horizontal flip easing (avoids snapping!)
    diver.flipScale = lerp(diver.flipScale, diver.facing, 1 - Math.exp(-dt * 9.5));
    if (Math.abs(diver.flipScale) < 0.08) {
      diver.flipScale = diver.facing >= 0 ? 0.08 : -0.08;
    }

    // Blended animation state weights
    const targetSwim = isSwimming ? 1 : 0;
    const targetDash = isDashing ? 1 : 0;
    diver.swimWeight = lerp(diver.swimWeight, targetSwim, 1 - Math.exp(-dt * 7));
    diver.dashWeight = lerp(diver.dashWeight, targetDash, 1 - Math.exp(-dt * 9));

    if (diver.sonarTimer > 0) {
      diver.sonarTimer = Math.max(0, diver.sonarTimer - dt);
    }

    // Reported state label
    if (diver.sonarTimer > 0.28) {
      diver.state = "sonar";
    } else if (diver.dashWeight > 0.45) {
      diver.state = "dash";
    } else if (diver.swimWeight > 0.35) {
      diver.state = "swim";
    } else {
      diver.state = "idle";
    }

    // Pitch: leans horizontal forward into velocity when swimming, gentle diagonal upright when idle
    let targetPitch = -0.14 + Math.sin(t * 1.1) * 0.045;
    if (isDashing) {
      const dashAng =
        preview === "dash"
          ? 0.04
          : Math.atan2(diver.vy, Math.abs(diver.vx) + 45);
      targetPitch = clamp(dashAng + 1.05, 0.72, 1.38);
    } else if (isSwimming) {
      const swimAng =
        preview === "swim"
          ? 0.02
          : Math.atan2(diver.vy, Math.abs(diver.vx) + 60);
      targetPitch = clamp(swimAng + 0.72, 0.32, 1.18);
    }
    diver.pitch = lerp(diver.pitch, targetPitch, 1 - Math.exp(-dt * 5.2));

    // Kick cycle clock scales fluidly with state
    const kickFreq = lerp(
      lerp(1.55, 6.4, diver.swimWeight),
      11.2,
      diver.dashWeight
    );
    diver.kickPhase += dt * kickFreq;

    // Independent head/arm headlamp aim angle tracking pointer
    const headWorld = shipPoint(diver, 5, -26, scale);
    const dxAim = (pointerActive ? mouseX : diver.x + diver.facing * 240) - headWorld.x;
    const dyAim = (pointerActive ? mouseY : diver.y - 10) - headWorld.y;
    const rawWorldAngle = Math.atan2(dyAim, dxAim);
    diver.worldAimAngle = rawWorldAngle;

    // Convert aim angle into diver local facing-right coordinate space
    const relX = dxAim * diver.flipScale;
    const rawLocal = Math.atan2(dyAim, Math.max(24, relX)) - diver.pitch;
    diver.aimAngle = lerp(diver.aimAngle, clamp(rawLocal, -1.15, 0.95), 1 - Math.exp(-dt * 8));

    // Output world headlamp emitter coordinates for the volumetric light cone
    const lampWorld = shipPoint(diver, 13, -34, scale);
    diver.lamp.x = lampWorld.x;
    diver.lamp.y = lampWorld.y;
    diver.lamp.angle = rawWorldAngle;

    // Rhythmic helmet exhalation bubbles
    diver.breathTimer -= dt * (1 + diver.swimWeight * 0.45 + diver.dashWeight * 0.9);
    if (diver.breathTimer <= 0) {
      diver.breathTimer = 1.65 + Math.random() * 0.55;
      const valve = shipPoint(diver, 0, -24, scale);
      for (let i = 0; i < 4; i++) {
        spawnBubble(
          diver,
          valve.x + (Math.random() - 0.5) * 4,
          valve.y + (Math.random() - 0.5) * 3,
          -diver.flipScale * (12 + Math.random() * 14) + (Math.random() - 0.5) * 10,
          -28 - Math.random() * 24,
          1.4 + Math.random() * 2.5,
          1.5 + Math.random() * 1.1
        );
      }
    }

    // Fin kick & backpack vent micro-bubbles
    diver.bubbleCooldown -= dt;
    if (diver.bubbleCooldown <= 0 && (diver.swimWeight > 0.2 || diver.dashWeight > 0.2)) {
      const finPos = shipPoint(diver, -12, 34, scale);
      spawnBubble(
        diver,
        finPos.x + (Math.random() - 0.5) * 8,
        finPos.y + (Math.random() - 0.5) * 8,
        -diver.vx * 0.2 + (Math.random() - 0.5) * 14,
        -18 - Math.random() * 20,
        1.1 + Math.random() * (diver.dashWeight > 0.4 ? 2.4 : 1.4),
        0.9 + Math.random() * 0.8
      );
      diver.bubbleCooldown = lerp(0.14, 0.032, diver.dashWeight);
    }

    // Thermopile thruster plume particles during Boost
    if (diver.dashWeight > 0.3) {
      const nozzle = shipPoint(diver, -14, 4, scale);
      for (let i = 0; i < 2; i++) {
        spawnPlume(
          diver,
          nozzle.x + (Math.random() - 0.5) * 5,
          nozzle.y + (Math.random() - 0.5) * 5,
          -Math.cos(diver.pitch - Math.PI * 0.5) * diver.flipScale * (70 + Math.random() * 65) +
            (Math.random() - 0.5) * 26,
          -Math.sin(diver.pitch - Math.PI * 0.5) * (70 + Math.random() * 65) +
            (Math.random() - 0.5) * 26
        );
      }
    }

    // Update trailing tether ribbon anchored to diver waist ring
    const beltAnchor = shipPoint(diver, -8, 2, scale);
    updateTether(diver, beltAnchor.x, beltAnchor.y, dt, t, scale);

    // Update diver particles
    for (let i = diver.bubbles.length - 1; i >= 0; i--) {
      const b = diver.bubbles[i];
      b.age += dt;
      b.x += (b.vx + Math.sin(b.age * 4.5 + b.wobblePhase) * b.wobbleAmp) * dt;
      b.y += b.vy * dt;
      b.vy -= 14 * dt; // buoyancy acceleration
      b.vx *= Math.pow(0.96, dt * 60);
      if (b.age >= b.life) diver.bubbles.splice(i, 1);
    }

    for (let i = diver.plume.length - 1; i >= 0; i--) {
      const p = diver.plume[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.92, dt * 60);
      p.vy *= Math.pow(0.92, dt * 60);
      if (p.age >= p.life) diver.plume.splice(i, 1);
    }

    for (let i = diver.silt.length - 1; i >= 0; i--) {
      const s = diver.silt[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.95, dt * 60);
      s.vy *= Math.pow(0.96, dt * 60);
      s.r += 9 * dt;
      if (s.age >= s.life) diver.silt.splice(i, 1);
    }

    for (let i = diver.flares.length - 1; i >= 0; i--) {
      const f = diver.flares[i];
      f.r += 155 * dt;
      f.alpha = Math.max(0, f.alpha - dt * 1.9);
      if (f.alpha <= 0.01) diver.flares.splice(i, 1);
    }

    for (let i = diver.wakes.length - 1; i >= 0; i--) {
      const w = diver.wakes[i];
      w.r += 96 * dt;
      w.alpha = Math.max(0, w.alpha - dt * 2.1);
      if (w.alpha <= 0.01) diver.wakes.splice(i, 1);
    }
  }

  // Helper: articulated leg + flexible bending dive fin
  function drawLegAndFin(ctx, hipX, hipY, hipAng, kneeAng, finFlex, isFront) {
    const suitBase = isFront ? "#18303b" : "#0e1f28";
    const suitRim = isFront ? "rgba(104, 198, 214, 0.42)" : "rgba(62, 134, 150, 0.16)";
    const bootColor = isFront ? "#0c1b22" : "#071218";
    const finColor = isFront ? "#112832" : "#08171f";
    const finAccent = isFront ? "rgba(214, 138, 62, 0.45)" : "rgba(130, 88, 42, 0.2)";

    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(hipAng);

    // Thigh
    ctx.fillStyle = suitBase;
    ctx.beginPath();
    ctx.roundRect(-4.6, -2, 9.2, 16, 4.5);
    ctx.fill();
    ctx.strokeStyle = suitRim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(3.8, 0);
    ctx.lineTo(3.8, 12);
    ctx.stroke();

    // Knee joint -> Calf
    ctx.translate(0, 12.5);
    ctx.rotate(kneeAng);
    ctx.fillStyle = bootColor;
    ctx.beginPath();
    ctx.roundRect(-3.8, -1.5, 7.6, 15, 3.8);
    ctx.fill();

    // Knee pad subtle highlight
    if (isFront) {
      ctx.fillStyle = "#203d4a";
      ctx.beginPath();
      ctx.ellipse(2.2, 0.5, 2.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ankle -> Streamlined flexible rubber dive flipper blade extending along +y
    ctx.translate(0, 12.5);
    ctx.rotate(-0.18 + finFlex * 0.2);

    const bladeLen = 19 + Math.abs(finFlex) * 1.5;
    const tipBend = finFlex * 6.8;

    ctx.fillStyle = finColor;
    ctx.beginPath();
    ctx.moveTo(-3.2, -1);
    ctx.quadraticCurveTo(-4.4 + tipBend * 0.3, bladeLen * 0.55, -2.6 + tipBend, bladeLen);
    ctx.lineTo(3.4 + tipBend, bladeLen - 0.8);
    ctx.quadraticCurveTo(4.2 + tipBend * 0.3, bladeLen * 0.55, 3.0, -1);
    ctx.closePath();
    ctx.fill();

    // Copper trim rail down fin spine
    ctx.strokeStyle = finAccent;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.quadraticCurveTo(tipBend * 0.35, bladeLen * 0.52, tipBend * 0.92, bladeLen - 1.5);
    ctx.stroke();

    ctx.restore();
  }

  // Helper: articulated arm with optional salvage wrist gauntlet
  function drawArm(ctx, shX, shY, upperAng, elbowAng, isFront, sonarGlow) {
    const sleeve = isFront ? "#1a3542" : "#0e202a";
    const cuff = isFront ? "#244959" : "#122630";
    const rim = isFront ? "rgba(116, 212, 228, 0.48)" : "rgba(62, 134, 150, 0.14)";

    ctx.save();
    ctx.translate(shX, shY);
    ctx.rotate(upperAng);

    // Upper arm
    ctx.fillStyle = sleeve;
    ctx.beginPath();
    ctx.roundRect(-3.6, -2.5, 7.2, 13.5, 3.5);
    ctx.fill();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(3, 0);
    ctx.lineTo(3, 9);
    ctx.stroke();

    // Forearm
    ctx.translate(0, 10.5);
    ctx.rotate(elbowAng);
    ctx.fillStyle = cuff;
    ctx.beginPath();
    ctx.roundRect(-3.1, -2, 6.2, 12.5, 3);
    ctx.fill();

    // Heavy insulated dive glove
    ctx.fillStyle = isFront ? "#0a171e" : "#061016";
    ctx.beginPath();
    ctx.arc(0, 11, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Front arm wrist sonar emitter ring
    if (isFront) {
      const glow = 0.45 + sonarGlow * 0.55;
      ctx.fillStyle = `rgba(98, 228, 246, ${glow})`;
      ctx.fillRect(-3.2, 6.2, 6.4, 2.2);
      if (sonarGlow > 0.05) {
        const g = ctx.createRadialGradient(0, 7.3, 1, 0, 7.3, 16 * (0.6 + sonarGlow));
        g.addColorStop(0, `rgba(148, 244, 255, ${sonarGlow * 0.85})`);
        g.addColorStop(1, "rgba(96, 228, 246, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 7.3, 16 * (0.6 + sonarGlow), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function draw(ctx, diver, env) {
    const { shipScale, lightEnabled } = env;
    const scale = getCharScale(shipScale);
    const t = diver.animTime;

    // 1. World-space diver particles behind character (silt clouds, boost plume, bubbles)
    ctx.save();
    for (const s of diver.silt) {
      const p = s.age / s.life;
      const a = Math.sin(p * Math.PI) * 0.24;
      const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, s.r);
      g.addColorStop(0, `rgba(52, 108, 122, ${a})`);
      g.addColorStop(1, "rgba(18, 46, 56, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of diver.plume) {
      const lifeRatio = 1 - p.age / p.life;
      const a = lifeRatio * 0.65;
      const g = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.r * (1.2 + (1 - lifeRatio)));
      if (p.hot) {
        g.addColorStop(0, `rgba(255, 212, 128, ${a})`);
        g.addColorStop(0.5, `rgba(232, 128, 52, ${a * 0.55})`);
        g.addColorStop(1, "rgba(200, 80, 20, 0)");
      } else {
        g.addColorStop(0, `rgba(148, 238, 248, ${a * 0.85})`);
        g.addColorStop(1, "rgba(40, 168, 198, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1.2 + (1 - lifeRatio)), 0, Math.PI * 2);
      ctx.fill();
    }

    for (const b of diver.bubbles) {
      const p = b.age / b.life;
      const a = (1 - p) * 0.58;
      const r = b.r * (0.8 + p * 0.65);
      ctx.strokeStyle = `rgba(164, 232, 244, ${a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(232, 250, 255, ${a * 0.85})`;
      ctx.beginPath();
      ctx.arc(b.x - r * 0.3, b.y - r * 0.3, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sonar wrist flare expanding rings directly on diver
    for (const f of diver.flares) {
      ctx.strokeStyle = `rgba(128, 240, 255, ${f.alpha})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Directional wake shock rings from double-tap jet surge
    for (const w of diver.wakes) {
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angle);
      ctx.strokeStyle = `rgba(248, 198, 118, ${w.alpha * 0.72})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, w.r * 0.42, w.r, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 2. Trailing physics-driven salvage tether ribbon (world space behind torso)
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(182, 108, 56, 0.72)";
    ctx.lineWidth = Math.max(1.8, 2.4 * scale);
    ctx.beginPath();
    ctx.moveTo(diver.tether[0].x, diver.tether[0].y);
    for (let i = 1; i < diver.tether.length - 1; i++) {
      const curr = diver.tether[i];
      const next = diver.tether[i + 1];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    const last = diver.tether[diver.tether.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();

    // 3. Soft subtle silhouette ambient halo around diver so they read clearly against dark hull
    ctx.save();
    const bodyGlow = ctx.createRadialGradient(diver.x, diver.y - 6 * scale, 4, diver.x, diver.y - 6 * scale, 52 * scale);
    bodyGlow.addColorStop(0, "rgba(86, 188, 208, 0.14)");
    bodyGlow.addColorStop(0.55, "rgba(28, 92, 114, 0.05)");
    bodyGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = bodyGlow;
    ctx.beginPath();
    ctx.arc(diver.x, diver.y - 6 * scale, 52 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. Articulated Skeletal Diver Rig
    const bob =
      (1 - diver.swimWeight) * Math.sin(t * 1.45) * 3.8 +
      diver.swimWeight * Math.sin(diver.kickPhase * 0.5) * 1.8;
    const squishY = 1 - diver.landSquish * 0.16;
    const squishX = 1 + diver.landSquish * 0.14;

    const kp = diver.kickPhase;
    const sw = diver.swimWeight;
    const dw = diver.dashWeight;
    const sonarGlow = clamp(diver.sonarTimer / 0.65, 0, 1);

    // Leg kinematics blended smoothly across Idle / Swim / Dash
    const legAmp = lerp(lerp(0.24, 0.56, sw), 0.72, dw);
    const baseLegBias = lerp(lerp(0.18, 0.12, sw), 0.08, dw);
    const hipBack = baseLegBias + Math.sin(kp + Math.PI) * legAmp;
    const hipFront = baseLegBias + Math.sin(kp) * legAmp;
    const kneeBack = Math.max(0.06, 0.22 + Math.sin(kp + Math.PI - 0.85) * lerp(0.18, 0.44, Math.max(sw, dw)));
    const kneeFront = Math.max(0.06, 0.22 + Math.sin(kp - 0.85) * lerp(0.18, 0.44, Math.max(sw, dw)));
    const finFlexBack = Math.sin(kp + Math.PI - 1.35) * lerp(0.35, 1.0, Math.max(sw, dw));
    const finFlexFront = Math.sin(kp - 1.35) * lerp(0.35, 1.0, Math.max(sw, dw));

    // Arm kinematics
    const backArmAng =
      lerp(lerp(0.36 + Math.sin(t * 1.6) * 0.18, 0.92 + Math.sin(kp) * 0.14, sw), 1.24, dw);
    const backElbow = lerp(lerp(-0.55, -0.22, sw), -0.1, dw);

    // Front arm smoothly aims torch / sonar gauntlet toward pointer
    const idleFrontArm = -0.68 + Math.sin(t * 1.45 + 0.8) * 0.16;
    const swimFrontArm = -1.15 + diver.aimAngle * 0.65;
    const sonarArmOverride = sonarGlow > 0.2 ? -1.65 + diver.aimAngle * 0.35 : null;
    const frontArmAng =
      sonarArmOverride !== null
        ? lerp(swimFrontArm, sonarArmOverride, sonarGlow)
        : lerp(idleFrontArm, swimFrontArm, 0.55 + sw * 0.35);
    const frontElbow = lerp(-0.46, -0.14, sonarGlow);

    ctx.save();
    ctx.translate(diver.x, diver.y + bob * scale);
    ctx.rotate(diver.pitch * diver.flipScale);
    ctx.scale(diver.flipScale * scale * squishX, scale * squishY);

    // --- BACK ARM ---
    drawArm(ctx, 2, -11, backArmAng, backElbow, false, 0);

    // --- BACK LEG + FLIPPER ---
    drawLegAndFin(ctx, -3, 3, hipBack, kneeBack, finFlexBack, false);

    // --- THERMOPILE BACKPACK & TWIN TANKS ---
    ctx.save();
    ctx.translate(-9.5, -2);
    ctx.rotate(-0.08);
    // Slate pressure cylinder
    ctx.fillStyle = "#10232c";
    ctx.beginPath();
    ctx.roundRect(-6.5, -13, 10, 24, 4.5);
    ctx.fill();
    // Brass tank shoulder collar
    ctx.fillStyle = "#5c4a32";
    ctx.fillRect(-5.5, -11, 8, 2.5);
    ctx.fillRect(-5.5, 4, 8, 2.5);
    // Glowing copper-amber thermopile heat-sink core!
    const corePulse = 0.52 + 0.25 * Math.sin(t * 3.1) + dw * 0.55;
    ctx.fillStyle = `rgba(244, 158, 66, ${clamp(corePulse * 0.85, 0.3, 1)})`;
    ctx.fillRect(-5.5, -6, 3.2, 8);
    // Soft amber pack glow halo
    const packGlow = ctx.createRadialGradient(-4, -2, 1, -4, -2, lerp(14, 30, dw));
    packGlow.addColorStop(0, `rgba(255, 178, 86, ${lerp(0.24, 0.68, dw)})`);
    packGlow.addColorStop(1, "rgba(240, 120, 40, 0)");
    ctx.fillStyle = packGlow;
    ctx.beginPath();
    ctx.arc(-4, -2, lerp(14, 30, dw), 0, Math.PI * 2);
    ctx.fill();
    // Exhaust thruster nozzle
    ctx.fillStyle = "#08141a";
    ctx.beginPath();
    ctx.moveTo(-4, 10.5);
    ctx.lineTo(-1, 10.5);
    ctx.lineTo(0.5, 14);
    ctx.lineTo(-6, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // --- TORSO / ATMOSPHERIC SUIT ---
    const torsoGrad = ctx.createLinearGradient(-8, -16, 9, 8);
    torsoGrad.addColorStop(0, "#244858");
    torsoGrad.addColorStop(0.55, "#132934");
    torsoGrad.addColorStop(1, "#091820");
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(-7, -14);
    ctx.quadraticCurveTo(4, -18, 9, -11);
    ctx.quadraticCurveTo(10, -2, 6, 8);
    ctx.lineTo(-6, 8);
    ctx.quadraticCurveTo(-9, -4, -7, -14);
    ctx.closePath();
    ctx.fill();

    // Harness straps & brass buckle
    ctx.strokeStyle = "#3c3224";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-5, -13);
    ctx.lineTo(5, 4);
    ctx.moveTo(4, -14);
    ctx.lineTo(-4, 4);
    ctx.stroke();

    // Weight utility belt
    ctx.fillStyle = "#0a171e";
    ctx.fillRect(-7, 2.5, 14, 4.2);
    ctx.fillStyle = "#c49658";
    ctx.fillRect(1, 3.2, 3.8, 2.8);

    // Subtle chest telemetry indicator dot
    ctx.fillStyle = sonarGlow > 0.1 ? "#9ef4ff" : "rgba(96, 224, 240, 0.72)";
    ctx.beginPath();
    ctx.arc(4.2, -5.2, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Rim-light along chest/shoulder
    ctx.strokeStyle = "rgba(126, 222, 238, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.quadraticCurveTo(5, -17.5, 8.5, -10.5);
    ctx.stroke();

    // --- HELMET / HEAD (tracks pointer aim angle!) ---
    ctx.save();
    ctx.translate(2.5, -16);
    ctx.rotate(clamp(diver.aimAngle * 0.42, -0.45, 0.42));

    // Heavy bronze-slate neck collar ring
    ctx.fillStyle = "#4d402c";
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 8.8, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(218, 178, 118, 0.35)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Helmet shell
    const helmGrad = ctx.createRadialGradient(2.5, -13, 2, 0, -9, 13);
    helmGrad.addColorStop(0, "#2f5766");
    helmGrad.addColorStop(0.6, "#162d38");
    helmGrad.addColorStop(1, "#0a171f");
    ctx.fillStyle = helmGrad;
    ctx.beginPath();
    ctx.arc(0, -9.5, 11, 0, Math.PI * 2);
    ctx.fill();

    // Large curved glass faceplate visor (warm-cyan inner reflection)
    ctx.fillStyle = "#5c4a30"; // bronze bezel
    ctx.beginPath();
    ctx.ellipse(4.8, -9.2, 6.8, 7.6, 0.08, 0, Math.PI * 2);
    ctx.fill();

    const visorGrad = ctx.createRadialGradient(6.5, -11.5, 1, 5.2, -9.2, 7);
    visorGrad.addColorStop(0, lightEnabled ? "rgba(182, 244, 255, 0.9)" : "rgba(74, 148, 166, 0.55)");
    visorGrad.addColorStop(0.45, lightEnabled ? "rgba(56, 164, 188, 0.65)" : "rgba(22, 64, 78, 0.6)");
    visorGrad.addColorStop(1, "#061a24");
    ctx.fillStyle = visorGrad;
    ctx.beginPath();
    ctx.ellipse(5.1, -9.2, 5.4, 6.2, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Specular curved glass glint
    ctx.strokeStyle = "rgba(226, 250, 255, 0.62)";
    ctx.lineWidth = 1.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(4.8, -9.5, 4.4, -2.15, -1.05);
    ctx.stroke();

    // Brow-mounted Headlamp Housing & Lens
    ctx.fillStyle = "#2b3d46";
    ctx.beginPath();
    ctx.roundRect(2.5, -20.5, 8.5, 5, 2);
    ctx.fill();
    if (lightEnabled) {
      ctx.fillStyle = "#e6fcff";
      ctx.beginPath();
      ctx.ellipse(10.8, -18, 1.8, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      const flare = ctx.createRadialGradient(11, -18, 1, 11, -18, 15);
      flare.addColorStop(0, "rgba(210, 250, 255, 0.85)");
      flare.addColorStop(0.45, "rgba(104, 218, 236, 0.35)");
      flare.addColorStop(1, "rgba(104, 218, 236, 0)");
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(11, -18, 15, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore(); // end helmet

    // --- FRONT LEG + FLIPPER ---
    drawLegAndFin(ctx, 1, 3.5, hipFront, kneeFront, finFlexFront, true);

    // --- FRONT ARM (wrist sonar gauntlet) ---
    drawArm(ctx, 3.5, -10.5, frontArmAng, frontElbow, true, sonarGlow);

    ctx.restore(); // end skeletal rig
  }

  return {
    createDiver,
    update,
    draw,
    triggerSonar,
    triggerSurge,
    reset,
  };
})();
