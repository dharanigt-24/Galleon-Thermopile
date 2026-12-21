"use strict";

/**
 * GalleonDecks — Multi-deck architectural sections, exterior deck props,
 * and smooth cutaway cross-section interiors for the sunken galleon.
 *
 * Sections (in ship-local coordinates matching script.js drawGalleon):
 *   1. stern       — Quarterdeck & Captain's Cabin (aft, elevated)
 *   2. waist       — Upper Weather Deck & Main Waist (midship open)
 *   3. forecastle  — Forecastle Deck & Bowsprit (forward, elevated)
 *   4. gundeck     — Lower Gun Deck (interior cutaway middle tier)
 *   5. hold        — Flooded Cargo Hold & Thermopile Core (deepest bilge)
 */
window.GalleonDecks = (() => {
  const ZONES = [
    {
      id: "stern",
      label: "Stern Cabin",
      short: "Stern",
      depthHint: "Quarterdeck · Aft",
      // Bounds in ship-local coords
      x1: -252,
      x2: -124,
      y1: -116,
      y2: -44,
      // Ideal diver waypoint (local ship coords)
      wx: -186,
      wy: -76,
      interior: true,
    },
    {
      id: "waist",
      label: "Main Waist",
      short: "Waist",
      depthHint: "Weather Deck · Midship",
      x1: -124,
      x2: 114,
      y1: -124,
      y2: -42,
      wx: -12,
      wy: -86,
      interior: false,
    },
    {
      id: "forecastle",
      label: "Forecastle",
      short: "Bow",
      depthHint: "Forward Deck · Bowsprit",
      x1: 114,
      x2: 268,
      y1: -128,
      y2: -44,
      wx: 178,
      wy: -96,
      interior: false,
    },
    {
      id: "gundeck",
      label: "Gun Deck",
      short: "Gun Deck",
      depthHint: "Lower Battery · Interior",
      x1: -224,
      x2: 188,
      y1: -44,
      y2: 2,
      wx: -24,
      wy: -22,
      interior: true,
    },
    {
      id: "hold",
      label: "Cargo Hold",
      short: "Hold",
      depthHint: "Thermopile Bilge · Breach",
      x1: -198,
      x2: 178,
      y1: 2,
      y2: 48,
      wx: 52,
      wy: 22,
      interior: true,
    },
  ];

  function getZoneById(id) {
    return ZONES.find((z) => z.id === id) || null;
  }

  function getZoneAt(lx, ly) {
    for (const z of ZONES) {
      if (lx >= z.x1 && lx <= z.x2 && ly >= z.y1 && ly <= z.y2) {
        return z;
      }
    }
    return null;
  }

  function lampProximity(x, y, lampLocal, radius) {
    if (!lampLocal) return 0;
    const d = Math.hypot(x - lampLocal.x, y - lampLocal.y);
    return Math.max(0, 1 - d / radius);
  }

  /**
   * Subtle exterior weather-deck props visible on the open silhouette
   * (helm wheel, swaying brass bell, capstan, cargo hatch, anchor windlass).
   * Called inside the galleon's transformed coordinate space.
   */
  function drawDeckExteriorProps(ctx, t) {
    ctx.save();

    // --- Stern Quarterdeck: cracked ship's helm wheel ---
    ctx.save();
    ctx.translate(-188, -108);
    ctx.rotate(-0.18 + Math.sin(t * 0.45) * 0.04);
    ctx.strokeStyle = "#0a1c26";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(116, 178, 194, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 10, -2.3, -0.7);
    ctx.stroke();
    ctx.restore();

    // Ornate poop-deck balustrade railing
    ctx.strokeStyle = "rgba(16, 40, 52, 0.85)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-252, -126);
    ctx.lineTo(-144, -99);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let x = -246; x <= -150; x += 12) {
      const yTop = -124 + ((x + 252) / 108) * 26;
      ctx.beginPath();
      ctx.moveTo(x, yTop);
      ctx.lineTo(x, yTop + 9);
      ctx.stroke();
    }

    // --- Main Waist: iron capstan & cargo grating hatch ---
    // Capstan
    ctx.fillStyle = "#091b24";
    ctx.fillRect(36, -74, 12, 16);
    ctx.fillRect(32, -77, 20, 4);
    ctx.strokeStyle = "rgba(96, 168, 184, 0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(33, -76.5);
    ctx.lineTo(51, -76.5);
    ctx.stroke();

    // Slightly ajar wooden cargo hatch frame + bars
    ctx.fillStyle = "#040f16";
    ctx.fillRect(-52, -62, 30, 8);
    ctx.strokeStyle = "rgba(72, 124, 140, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-52, -62, 30, 8);
    // Open tilted hatch cover leaning slightly
    ctx.save();
    ctx.translate(-22, -62);
    ctx.rotate(-0.42);
    ctx.fillStyle = "#0c222e";
    ctx.fillRect(-20, -4, 20, 4);
    ctx.restore();

    // Coiled mooring rope beside mainmast
    ctx.strokeStyle = "rgba(116, 98, 70, 0.42)";
    ctx.lineWidth = 1.6;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.ellipse(-6, -54 - r * 2.2, 8 - r * 1.1, 2.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Swaying brass ship's bell hung on belfry bracket near forecastle break
    ctx.save();
    ctx.translate(108, -78);
    ctx.strokeStyle = "#0b1f29";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 12);
    ctx.lineTo(-6, -6);
    ctx.lineTo(6, -6);
    ctx.lineTo(6, 12);
    ctx.stroke();
    ctx.rotate(Math.sin(t * 1.1) * 0.14);
    ctx.fillStyle = "rgba(176, 134, 68, 0.65)";
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(-5, 6, -6.5, 9);
    ctx.lineTo(6.5, 9);
    ctx.quadraticCurveTo(5, 6, 4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // --- Forecastle: windlass & bow rail ---
    ctx.strokeStyle = "rgba(18, 44, 56, 0.85)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(132, -92);
    ctx.lineTo(212, -90);
    ctx.stroke();
    for (let x = 138; x <= 208; x += 14) {
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, -91);
      ctx.lineTo(x, -82);
      ctx.stroke();
    }
    // Anchor windlass drum
    ctx.fillStyle = "#091b24";
    ctx.fillRect(166, -93, 24, 9);
    ctx.strokeStyle = "rgba(92, 160, 176, 0.25)";
    ctx.lineWidth = 1;
    ctx.strokeRect(166, -93, 24, 9);

    ctx.restore();
  }

  /**
   * Renders the multi-deck cutaway cross-section inside the hull silhouette.
   * Called inside the galleon's transformed & hull-clipped space.
   */
  function drawDeckCutaway(ctx, t, alpha, activeZoneId, lampLocal, lanternEnabled) {
    if (alpha <= 0.015) return;

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Dark recessed timber interior cavity
    const cavGrad = ctx.createLinearGradient(0, -108, 0, 52);
    cavGrad.addColorStop(0, "rgba(6, 18, 26, 0.94)");
    cavGrad.addColorStop(0.5, "rgba(3, 10, 16, 0.96)");
    cavGrad.addColorStop(1, "rgba(2, 6, 11, 0.98)");
    ctx.fillStyle = cavGrad;
    ctx.fillRect(-256, -116, 480, 172);

    // Subtle vertical curved structural oak ribs spanning full interior
    ctx.strokeStyle = "rgba(28, 56, 70, 0.45)";
    ctx.lineWidth = 4;
    for (let rx = -228; rx <= 186; rx += 28) {
      ctx.beginPath();
      ctx.moveTo(rx, -102);
      ctx.quadraticCurveTo(rx + (rx < 0 ? -4 : 4), -22, rx, 52);
      ctx.stroke();
    }

    // Horizontal interior planking texture lines
    ctx.strokeStyle = "rgba(18, 42, 54, 0.28)";
    ctx.lineWidth = 1;
    for (let py = -94; py <= 44; py += 8) {
      ctx.beginPath();
      ctx.moveTo(-248, py);
      ctx.lineTo(206, py);
      ctx.stroke();
    }

    // 2. Heavy deck-separator floor beams dividing Upper / Gun Deck / Cargo Hold
    const deckBeams = [
      { x1: -246, x2: -124, y: -44 }, // Stern cabin floor
      { x1: -230, x2: 196, y: -4 }, // Gun deck floor / Hold ceiling
      { x1: -206, x2: 186, y: 42 }, // Cargo hold bilge floor
    ];
    for (const beam of deckBeams) {
      ctx.fillStyle = "#122632";
      ctx.fillRect(beam.x1, beam.y, beam.x2 - beam.x1, 6);
      ctx.fillStyle = "rgba(96, 168, 184, 0.26)";
      ctx.fillRect(beam.x1, beam.y, beam.x2 - beam.x1, 1.4);
    }

    // Gun deck ceiling beam
    ctx.fillStyle = "#10222c";
    ctx.fillRect(-124, -44, 308, 5);

    // Timber vertical support stanchions (Gun Deck)
    ctx.fillStyle = "#142936";
    for (const sx of [-112, -38, 36, 108]) {
      ctx.fillRect(sx - 2.5, -40, 5, 36);
    }
    // Companionway ladders linking decks vertically
    function drawLadder(x, yTop, yBot) {
      ctx.strokeStyle = "rgba(132, 110, 78, 0.52)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 4, yTop);
      ctx.lineTo(x + 2, yBot);
      ctx.moveTo(x + 4, yTop);
      ctx.lineTo(x + 10, yBot);
      ctx.stroke();
      ctx.lineWidth = 1.1;
      for (let i = 1; i < 6; i++) {
        const u = i / 6;
        const rx = x + u * 6;
        const ry = yTop + u * (yBot - yTop);
        ctx.beginPath();
        ctx.moveTo(rx - 4, ry);
        ctx.lineTo(rx + 4, ry);
        ctx.stroke();
      }
    }
    drawLadder(-96, -54, -4); // Waist -> Gun deck
    drawLadder(12, -4, 42); // Gun deck -> Hold
    drawLadder(-146, -86, -44); // Quarterdeck -> Stern cabin

    // =========================================================================
    // SECTION 1: STERN CAPTAIN'S CABIN (aft, warm amber atmosphere)
    // =========================================================================
    if (lanternEnabled) {
      const f = 0.78 + 0.16 * Math.sin(t * 4.5) + 0.06 * Math.sin(t * 12.1);
      const cabinGlow = ctx.createRadialGradient(-192, -74, 6, -192, -70, 78);
      cabinGlow.addColorStop(0, `rgba(255, 184, 92, ${0.42 * f})`);
      cabinGlow.addColorStop(0.55, `rgba(208, 116, 42, ${0.14 * f})`);
      cabinGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cabinGlow;
      ctx.beginPath();
      ctx.arc(-192, -70, 78, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ornate cabin bulkhead door
    ctx.fillStyle = "#16242c";
    ctx.fillRect(-138, -80, 10, 36);
    ctx.strokeStyle = "rgba(182, 138, 76, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-138, -80, 10, 36);

    // Chart table & rolled sea parchment
    ctx.fillStyle = "#2b1f15";
    ctx.fillRect(-208, -58, 38, 4);
    ctx.fillRect(-204, -54, 4, 10);
    ctx.fillRect(-178, -54, 4, 10);
    // Sea chart scroll on table
    ctx.fillStyle = "rgba(218, 198, 154, 0.62)";
    ctx.fillRect(-201, -61, 20, 3.2);
    // Brass compass/astrolabe glint
    ctx.fillStyle = "rgba(248, 202, 104, 0.85)";
    ctx.beginPath();
    ctx.arc(-176, -60, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Captain's wooden chair
    ctx.fillStyle = "#201711";
    ctx.fillRect(-218, -62, 4, 18);
    ctx.fillRect(-218, -52, 10, 3);
    ctx.fillRect(-211, -52, 3, 8);

    // Hanging cabin lantern gently swinging
    ctx.save();
    ctx.translate(-192, -96);
    ctx.rotate(Math.sin(t * 0.9) * 0.12);
    ctx.strokeStyle = "#3c3224";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 10);
    ctx.stroke();
    ctx.fillStyle = lanternEnabled ? "#ffca78" : "#182830";
    ctx.fillRect(-3.5, 10, 7, 8);
    ctx.restore();

    // =========================================================================
    // SECTION 4: LOWER GUN DECK (wheeled cannons, recoil ropes, port shafts)
    // =========================================================================
    // Cold diagonal light shafts slicing through square gunports into Gun Deck
    const portXs = [-165, -130, -60, 10, 82, 148];
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const px of portXs) {
      const shaft = ctx.createLinearGradient(px, -32, px + 24, -4);
      shaft.addColorStop(0, "rgba(116, 214, 232, 0.18)");
      shaft.addColorStop(1, "rgba(28, 92, 114, 0)");
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(px - 6, -34);
      ctx.lineTo(px + 6, -34);
      ctx.lineTo(px + 28, -4);
      ctx.lineTo(px + 8, -4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Wheeled broadside iron cannons sitting squarely on Gun Deck floor (y = -4)
    const cannonXs = [-172, -112, -56, 24, 92, 146];
    for (let i = 0; i < cannonXs.length; i++) {
      const cx = cannonXs[i];
      const cy = -4;
      const lit = lampProximity(cx, cy - 10, lampLocal, 115);

      // Recoil breeching rope
      ctx.strokeStyle = "rgba(132, 106, 72, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 10);
      ctx.quadraticCurveTo(cx - 4, cy - 3, cx + 6, cy - 10);
      ctx.stroke();

      // Stepped wooden carriage
      ctx.fillStyle = lit > 0.1 ? "#3a2a1d" : "#241911";
      ctx.fillRect(cx - 10, cy - 9, 20, 6);
      // Small carriage wheels
      ctx.fillStyle = "#0e171c";
      ctx.beginPath();
      ctx.arc(cx - 7, cy - 2.5, 2.8, 0, Math.PI * 2);
      ctx.arc(cx + 7, cy - 2.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      // Heavy tapered iron cannon barrel
      ctx.fillStyle = lit > 0.1 ? "#243944" : "#111f28";
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy - 15);
      ctx.lineTo(cx + 15, cy - 13);
      ctx.lineTo(cx + 15, cy - 8);
      ctx.lineTo(cx - 11, cy - 7);
      ctx.closePath();
      ctx.fill();
      // Specular edge glint on barrel when illuminated
      ctx.strokeStyle = `rgba(128, 206, 224, ${0.22 + lit * 0.55})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 14.5);
      ctx.lineTo(cx + 14, cy - 12.6);
      ctx.stroke();

      // Stacked cannonball pyramid beside alternating cannons
      if (i % 2 === 0) {
        const bx = cx - 18;
        ctx.fillStyle = "#0d1a22";
        for (let b = 0; b < 3; b++) {
          ctx.beginPath();
          ctx.arc(bx + b * 4, cy - 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(bx + 2, cy - 5.2, 2, 0, Math.PI * 2);
        ctx.arc(bx + 6, cy - 5.2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Swinging iron cage lanterns along Gun Deck ceiling
    for (const lx of [-76, 56]) {
      ctx.save();
      ctx.translate(lx, -39);
      ctx.rotate(Math.sin(t * 0.7 + lx) * 0.1);
      ctx.strokeStyle = "#36464f";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 7);
      ctx.stroke();
      const lg = ctx.createRadialGradient(0, 9, 1, 0, 9, 32);
      lg.addColorStop(0, "rgba(104, 212, 228, 0.35)");
      lg.addColorStop(1, "rgba(40, 128, 152, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, 9, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(168, 238, 248, 0.75)";
      ctx.fillRect(-2.2, 7, 4.4, 5);
      ctx.restore();
    }

    // =========================================================================
    // SECTION 5: FLOODED CARGO HOLD & THERMOPILE CORE (bilge floor y = +42)
    // =========================================================================
    // Stacked oak cargo barrels
    const barrels = [
      { x: -162, y: 28, r: 10 },
      { x: -144, y: 28, r: 10 },
      { x: -153, y: 14, r: 9 },
      { x: -102, y: 30, r: 9 },
      { x: 138, y: 30, r: 10 },
      { x: 156, y: 31, r: 8.5 },
    ];
    for (const b of barrels) {
      ctx.fillStyle = "#221810";
      ctx.beginPath();
      ctx.roundRect(b.x - b.r * 0.7, b.y - b.r, b.r * 1.4, b.r * 2 + 2, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(92, 114, 126, 0.42)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(b.x - b.r * 0.7, b.y - b.r * 0.45);
      ctx.lineTo(b.x + b.r * 0.7, b.y - b.r * 0.45);
      ctx.moveTo(b.x - b.r * 0.7, b.y + b.r * 0.45);
      ctx.lineTo(b.x + b.r * 0.7, b.y + b.r * 0.45);
      ctx.stroke();
    }

    // Terracotta amphorae leaning in bilge corner
    for (const [ax, ay, rot] of [
      [-122, 34, -0.35],
      [-115, 36, 0.25],
    ]) {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(rot);
      ctx.fillStyle = "#4d3326";
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-2, -10, 4, 4);
      ctx.restore();
    }

    // Sunken iron-banded treasure chests reacting brightly to diver headlamp!
    const chests = [
      { x: -62, y: 30, rot: -0.05 },
      { x: 112, y: 31, rot: 0.08 },
    ];
    for (const ch of chests) {
      const lit = lampProximity(ch.x, ch.y, lampLocal, 125);
      ctx.save();
      ctx.translate(ch.x, ch.y);
      ctx.rotate(ch.rot);
      ctx.fillStyle = "#2b1d12";
      ctx.fillRect(-14, -4, 28, 16);
      ctx.beginPath();
      ctx.arc(0, -4, 14, Math.PI, 0, false);
      ctx.fill();
      ctx.strokeStyle = `rgba(218, 174, 88, ${0.42 + lit * 0.55})`;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-9, -11, 3, 23);
      ctx.strokeRect(6, -11, 3, 23);
      // Warm gold lock glint
      ctx.fillStyle = `rgba(255, 224, 128, ${0.6 + lit * 0.4})`;
      ctx.fillRect(-2.5, -3, 5, 5);
      if (lit > 0.15) {
        const gg = ctx.createRadialGradient(0, -2, 1, 0, -2, 24);
        gg.addColorStop(0, `rgba(255, 214, 112, ${lit * 0.45})`);
        gg.addColorStop(1, "rgba(255, 180, 60, 0)");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, -2, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // --- SIGNATURE LANDMARK: GALLEON THERMOPILE CORE (hydrothermal copper coil fissure) ---
    const coreX = 48;
    const coreY = 26;
    const corePulse = 0.72 + 0.28 * Math.sin(t * 2.4);
    const coreGlow = ctx.createRadialGradient(coreX, coreY, 4, coreX, coreY, 82);
    coreGlow.addColorStop(0, `rgba(255, 186, 86, ${0.52 * corePulse})`);
    coreGlow.addColorStop(0.4, `rgba(218, 108, 42, ${0.22 * corePulse})`);
    coreGlow.addColorStop(0.75, `rgba(68, 214, 228, ${0.1 * corePulse})`);
    coreGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(coreX, coreY, 82, 0, Math.PI * 2);
    ctx.fill();

    // Copper-bronze turbine / thermopile fin housing bolted into keel
    ctx.fillStyle = "#16242b";
    ctx.beginPath();
    ctx.roundRect(coreX - 22, coreY - 12, 44, 28, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(212, 148, 76, 0.72)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Glowing vertical thermal coils
    for (let cx = -14; cx <= 14; cx += 7) {
      ctx.fillStyle = `rgba(255, 198, 108, ${0.68 + 0.28 * Math.sin(t * 3.8 + cx * 0.4)})`;
      ctx.fillRect(coreX + cx - 1.8, coreY - 7, 3.6, 18);
    }

    // Subtle highlighted border around whichever deck section is currently active
    if (activeZoneId) {
      const z = getZoneById(activeZoneId);
      if (z && z.interior) {
        ctx.strokeStyle = "rgba(103, 212, 230, 0.32)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 5]);
        ctx.strokeRect(z.x1 + 4, z.y1 + 2, z.x2 - z.x1 - 8, z.y2 - z.y1 - 4);
        ctx.setLineDash([]);
      }
    }

    ctx.restore();
  }

  /**
   * Optional refined architectural deck section labels & subtle framing brackets
   * drawn outside the clip when cutaway/blueprint view is toggled on.
   */
  function drawZoneLabels(ctx, activeZoneId, alpha, t) {
    if (alpha <= 0.05) return;
    ctx.save();
    ctx.globalAlpha = alpha * 0.88;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const z of ZONES) {
      const cx = (z.x1 + z.x2) * 0.5;
      const cy = z.y1 + (z.id === "hold" ? 12 : -10);
      const isAct = z.id === activeZoneId;

      ctx.font = isAct
        ? "600 9px system-ui, -apple-system, sans-serif"
        : "500 8px system-ui, -apple-system, sans-serif";
      const label = z.label.toUpperCase();
      const padX = 7;
      const w = ctx.measureText(label).width + padX * 2;
      const h = 15;

      // Subtle pill plate
      ctx.fillStyle = isAct ? "rgba(8, 36, 48, 0.86)" : "rgba(4, 16, 24, 0.68)";
      ctx.strokeStyle = isAct
        ? `rgba(116, 232, 248, ${0.62 + 0.2 * Math.sin(t * 3)})`
        : "rgba(116, 178, 194, 0.26)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx - w * 0.5, cy - h * 0.5, w, h, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isAct ? "rgba(218, 248, 255, 0.96)" : "rgba(164, 206, 218, 0.78)";
      ctx.fillText(label, cx, cy + 0.5);
    }

    ctx.restore();
  }

  return {
    ZONES,
    getZoneById,
    getZoneAt,
    drawDeckExteriorProps,
    drawDeckCutaway,
    drawZoneLabels,
  };
})();
