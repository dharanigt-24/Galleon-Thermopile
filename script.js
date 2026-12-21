"use strict";

(() => {
  // Lightweight CanvasRenderingContext2D.roundRect fallback for older webviews
  if (
    typeof CanvasRenderingContext2D !== "undefined" &&
    !CanvasRenderingContext2D.prototype.roundRect
  ) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const rad = Math.min(typeof r === "number" ? r : 0, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
      this.moveTo(x + rad, y);
      this.arcTo(x + w, y, x + w, y + h, rad);
      this.arcTo(x + w, y + h, x, y + h, rad);
      this.arcTo(x, y + h, x, y, rad);
      this.arcTo(x, y, x + w, y, rad);
      this.closePath();
      return this;
    };
  }

  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d", { alpha: false });

  // Cached last DOM style values to avoid redundant per-frame style recalculations
  const domCache = {
    energyPct: -1,
    sensorLeft: -1,
    sensorDeg: -999,
    harvestPct: -1,
    bankStern: -1,
    bankMain: -1,
    bankBow: -1,
    floodPct: -1,
    progPct: -1,
  };

  function clearInputs() {
    state.keys.up = false;
    state.keys.down = false;
    state.keys.left = false;
    state.keys.right = false;
    state.keys.shift = false;
    state.keys.q = false;
    state.mouseCruise = false;
    state.touchStick.active = false;
    state.touchStick.moved = false;
  }

  // UI elements
  const hudTitle = document.getElementById("hud-title");
  const hudControls = document.getElementById("hud-controls");
  const hudDecks = document.getElementById("hud-decks");
  const hudAnim = document.getElementById("hud-anim");
  const btnLight = document.getElementById("btn-light");
  const btnLantern = document.getElementById("btn-lantern");
  const btnCutaway = document.getElementById("btn-cutaway");
  const btnThermal = document.getElementById("btn-thermal");
  const btnFog = document.getElementById("btn-fog");
  const btnAudio = document.getElementById("btn-audio");
  const btnSonar = document.getElementById("btn-sonar");
  const btnHide = document.getElementById("btn-hide");
  const btnPause = document.getElementById("btn-pause");
  const btnHelp = document.getElementById("btn-help");
  const hudLegend = document.getElementById("hud-legend");
  const btnShowHud = document.getElementById("btn-show-hud");
  const diverDepthEl = document.getElementById("diver-depth");
  const zoneSepEl = document.getElementById("zone-sep");
  const deckZoneLabelEl = document.getElementById("deck-zone-label");
  const deckButtons = Array.from(document.querySelectorAll(".deck-btn[data-deck]"));
  const ballastButtons = Array.from(document.querySelectorAll(".ballast-btn[data-ballast]"));
  const shipTrimEl = document.getElementById("ship-trim");
  const thermalCountEl = document.getElementById("thermal-count");
  const btnStoke = document.getElementById("btn-stoke");
  const sensorTempEl = document.getElementById("sensor-temp");
  const sensorMarkerEl = document.getElementById("sensor-marker");
  const sensorArrowEl = document.getElementById("sensor-arrow");
  const harvestFillEl = document.getElementById("harvest-fill");
  const harvestPctEl = document.getElementById("harvest-pct");
  const btnHarvest = document.getElementById("btn-harvest");
  const btnDischarge = document.getElementById("btn-discharge");
  const bankBarStern = document.getElementById("bank-bar-stern");
  const bankBarMain = document.getElementById("bank-bar-main");
  const bankBarBow = document.getElementById("bank-bar-bow");
  const bankTotalEl = document.getElementById("bank-total");
  const btnBankStore = document.getElementById("btn-bank-store");
  const btnBankDraw = document.getElementById("btn-bank-draw");
  const doorButtons = Array.from(document.querySelectorAll(".door-btn[data-door]"));
  const floodFillEl = document.getElementById("flood-fill");
  const floodPctEl = document.getElementById("flood-pct");
  const floodTimerEl = document.getElementById("flood-timer");
  const btnFloodPause = document.getElementById("btn-flood-pause");
  const btnFloodPump = document.getElementById("btn-flood-pump");
  const condHoldEl = document.getElementById("cond-hold");
  const condGundeckEl = document.getElementById("cond-gundeck");
  const condSternEl = document.getElementById("cond-stern");
  const leverButtons = Array.from(document.querySelectorAll(".lever-btn[data-lever]"));
  const hudProgress = document.getElementById("hud-progress");
  const survTimeEl = document.getElementById("surv-time");
  const survBestEl = document.getElementById("surv-best");
  const progPctEl = document.getElementById("prog-pct");
  const progFillEl = document.getElementById("prog-fill");
  const progDecksEl = document.getElementById("prog-decks");
  const progValvesEl = document.getElementById("prog-valves");
  const progDoorsEl = document.getElementById("prog-doors");
  const progSurgesEl = document.getElementById("prog-surges");
  const milestoneToastEl = document.getElementById("milestone-toast");
  const btnRunReset = document.getElementById("btn-run-reset");
  const hudLevels = document.getElementById("hud-levels");
  const levelButtons = Array.from(document.querySelectorAll(".lvl-btn[data-level]"));
  const btnNextLevel = document.getElementById("btn-next-level");
  const levelZoneEl = document.getElementById("level-zone");
  const wreckTitleEl = document.getElementById("wreck-title");
  const playerStateEl = document.getElementById("player-state");
  const playerEnergyEl = document.getElementById("player-energy");
  const animButtons = Array.from(document.querySelectorAll(".anim-btn[data-anim]"));
  const btnSlowMo = document.getElementById("btn-slowmo");

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Scene state
  const state = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    time: 0,
    lastFrame: performance.now(),
    lightEnabled: true,
    lanternEnabled: true,
    cutawayEnabled: false,
    interiorAlpha: 0,
    activeDeckId: null,
    navTargetDeckId: null,
    audioEnabled: false,
    hudHidden: false,
    pointerActive: false,
    targetMouseX: window.innerWidth * 0.56,
    targetMouseY: window.innerHeight * 0.44,
    mouseX: window.innerWidth * 0.56,
    mouseY: window.innerHeight * 0.44,
    parallaxX: 0,
    parallaxY: 0,
    targetParallaxX: 0,
    targetParallaxY: 0,
    sonarPulses: [],
    keys: {
      up: false,
      down: false,
      left: false,
      right: false,
      shift: false,
      q: false,
    },
    legendOpen: false,
    mouseCruise: false,
    touchStick: {
      active: false,
      id: null,
      originX: 0,
      originY: 0,
      currX: 0,
      currY: 0,
      moved: false,
    },
    lastKeyTap: {
      up: 0,
      down: 0,
      left: 0,
      right: 0,
    },
    cameraShake: 0,
  };

  const diver = window.GalleonPlayer.createDiver(
    window.innerWidth * 0.28,
    window.innerHeight * 0.5
  );
  const mech = window.GalleonMechanisms.createState();
  const thermal = window.GalleonThermal.createState();
  const sensor = window.GalleonSensor.createState();
  const harvest = window.GalleonHarvest.createState();
  const storage = window.GalleonStorage.createState(harvest);
  const doors = window.GalleonDoors.createState();
  const water = window.GalleonWater.createState();
  const levers = window.GalleonLevers.createState();
  const obstacles = window.GalleonObstacles.createState();
  const lighting = window.GalleonLighting.createState();
  const horror = window.GalleonHorror.createState();
  const progress = window.GalleonProgress.createState();
  const levels = window.GalleonLevels.createState();
  const screens = window.GalleonScreens.createState();
  let screenUI = null;

  function getSeabedY(x) {
    const tf = getShipTransform();
    const distShip = (x - tf.cx) / (tf.scale * 290);
    const mound = Math.exp(-distShip * distShip * 1.45) * (40 * tf.scale);
    const wave =
      Math.sin(x * 0.0065 + state.parallaxX * 0.6) * 12 +
      Math.cos(x * 0.017) * 5;
    return tf.seabedBaseY - mound + wave;
  }

  // Seeded pseudo-random for deterministic wreckage geometry
  function createRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Ship transform helper (computed on resize/draw so keel always rests inside seabed)
  function getShipTransform() {
    const { width, height, parallaxX, parallaxY } = state;
    const scale = Math.max(0.44, Math.min(width / 1180, height / 670));
    const seabedBaseY = height * 0.84 - parallaxY * 6;
    const cx = width * 0.49 - parallaxX * 16;
    const lift = mech ? mech.liftOffset : 0;
    const tiltOff = mech ? mech.tiltOffset : 0;
    const baseTilt = levels && levels.current ? levels.current.baseTilt : 0.125;
    const cy = seabedBaseY - (46 - lift) * scale;
    const tilt = baseTilt + tiltOff;
    return { cx, cy, scale, tilt, seabedBaseY };
  }

  // Convert ship-local coordinates to screen coordinates
  function shipToScreen(lx, ly, tf) {
    const cos = Math.cos(tf.tilt);
    const sin = Math.sin(tf.tilt);
    return {
      x: tf.cx + (lx * cos - ly * sin) * tf.scale,
      y: tf.cy + (lx * sin + ly * cos) * tf.scale,
    };
  }

  // Convert screen coordinates into ship-local coordinates
  function screenToShip(sx, sy, tf) {
    const dx = (sx - tf.cx) / tf.scale;
    const dy = (sy - tf.cy) / tf.scale;
    const cos = Math.cos(-tf.tilt);
    const sin = Math.sin(-tf.tilt);
    return {
      x: dx * cos - dy * sin,
      y: dx * sin + dy * cos,
    };
  }

  // Offscreen subtle grain & wood texture
  const noiseCanvas = document.createElement("canvas");
  noiseCanvas.width = 160;
  noiseCanvas.height = 160;
  const nCtx = noiseCanvas.getContext("2d");
  {
    const img = nCtx.createImageData(160, 160);
    const rng = createRng(90421);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(rng() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 10;
    }
    nCtx.putImageData(img, 0, 0);
  }
  let noisePattern = null;

  // Environmental entities
  const entities = {
    rays: [],
    snow: [],
    bubbles: [],
    kelpBack: [],
    kelpFront: [],
    fish: [],
    jellies: [],
    manta: {
      x: -0.25,
      y: 0.24,
      speed: 0.022,
      scale: 0.9,
      phase: 0.4,
      active: true,
    },
    barnacles: [],
    hullMoss: [],
    debrisRocks: [],
    corals: [],
  };

  function initEntities() {
    const rng = createRng(20261221);

    // Volumetric god rays from undulating surface
    entities.rays = [];
    for (let i = 0; i < 11; i++) {
      entities.rays.push({
        xFrac: 0.08 + i * 0.085 + (rng() - 0.5) * 0.04,
        widthTop: 28 + rng() * 68,
        widthBot: 110 + rng() * 220,
        alpha: 0.032 + rng() * 0.065,
        speed: 0.25 + rng() * 0.45,
        phase: rng() * Math.PI * 2,
        skew: 0.18 + rng() * 0.16,
      });
    }

    // Marine snow & suspended silt
    entities.snow = [];
    for (let i = 0; i < 155; i++) {
      const depth = 0.2 + rng() * 0.9; // 0.2 far, 1.1 near
      entities.snow.push({
        x: rng(),
        y: rng(),
        r: 0.55 + depth * 1.45,
        vx: 0.002 + rng() * 0.008,
        vy: 0.003 + rng() * 0.011,
        depth,
        alpha: 0.14 + rng() * 0.34,
        phase: rng() * Math.PI * 2,
        biolum: rng() > 0.87,
        glow: 0,
      });
    }

    // Rising bubble streams anchored to ship breach, ports, stern, and chest
    entities.bubbles = [];
    const emitters = [
      { lx: 92, ly: 8, rate: 0.6 }, // hull breach
      { lx: 112, ly: 16, rate: 0.5 }, // breach edge
      { lx: 48, ly: 18, rate: 0.7 }, // thermopile core hydrothermal vent
      { lx: -235, ly: -52, rate: 0.28 }, // stern window seam
      { lx: -16, ly: -18, rate: 0.24 }, // midship deck crack
      { lx: 222, ly: -32, rate: 0.2 }, // anchor hawsehole
      { lx: -320, ly: 118, rate: 0.25 }, // seabed vent/chest left
    ];
    for (let i = 0; i < 64; i++) {
      const em = emitters[i % emitters.length];
      entities.bubbles.push({
        emitter: em,
        life: rng(),
        speed: 0.065 + rng() * 0.09,
        size: 1.4 + rng() * 3.8,
        wobbleAmp: 4 + rng() * 14,
        wobbleFreq: 1.6 + rng() * 2.2,
        phase: rng() * Math.PI * 2,
        xOff: (rng() - 0.5) * 18,
      });
    }

    // Swaying kelp forests (back & foreground framing)
    entities.kelpBack = [];
    const backFracs = [0.02, 0.055, 0.095, 0.14, 0.83, 0.87, 0.91, 0.95, 0.985];
    for (const xf of backFracs) {
      entities.kelpBack.push({
        xFrac: xf + (rng() - 0.5) * 0.02,
        yBase: 0.82 + rng() * 0.08,
        segments: 7 + Math.floor(rng() * 5),
        segLen: 18 + rng() * 18,
        phase: rng() * Math.PI * 2,
        hue: rng() > 0.5 ? "rgba(10, 44, 46, 0.58)" : "rgba(7, 34, 38, 0.62)",
      });
    }

    entities.kelpFront = [];
    const frontFracs = [0.015, 0.048, 0.082, 0.115, 0.885, 0.92, 0.955, 0.99];
    for (const xf of frontFracs) {
      entities.kelpFront.push({
        xFrac: xf + (rng() - 0.5) * 0.015,
        yBase: 0.96 + rng() * 0.07,
        segments: 8 + Math.floor(rng() * 6),
        segLen: 22 + rng() * 22,
        phase: rng() * Math.PI * 2,
        hue: rng() > 0.5 ? "rgba(4, 22, 26, 0.88)" : "rgba(3, 16, 20, 0.92)",
      });
    }

    // School of small fish silhouettes
    entities.fish = [];
    const fishBaseX = 0.28;
    const fishBaseY = 0.29;
    for (let i = 0; i < 24; i++) {
      entities.fish.push({
        x: fishBaseX + (rng() - 0.5) * 0.22,
        y: fishBaseY + (rng() - 0.5) * 0.11,
        vx: 0.018 + rng() * 0.012,
        vy: (rng() - 0.5) * 0.004,
        size: 4.5 + rng() * 4.5,
        phase: rng() * Math.PI * 2,
        depth: i < 14 ? 0.5 : 0.85,
      });
    }

    // Deep-sea translucent jellyfish
    entities.jellies = [
      { x: 0.14, y: 0.34, size: 17, speed: 0.0055, phase: 0.2, hue: "110, 218, 232" },
      { x: 0.82, y: 0.28, size: 22, speed: 0.0042, phase: 2.1, hue: "95, 198, 224" },
      { x: 0.72, y: 0.52, size: 12, speed: 0.0068, phase: 4.4, hue: "120, 232, 220" },
    ];

    // Barnacles & draped moss on hull
    entities.barnacles = [];
    for (let i = 0; i < 42; i++) {
      entities.barnacles.push({
        lx: -215 + rng() * 430,
        ly: -38 + rng() * 72,
        r: 1.5 + rng() * 3.4,
      });
    }

    entities.hullMoss = [];
    for (let i = 0; i < 26; i++) {
      entities.hullMoss.push({
        lx: -228 + rng() * 448,
        ly: -62 + rng() * 26,
        len: 14 + rng() * 36,
        phase: rng() * Math.PI * 2,
      });
    }

    // Foreground seabed rocks & sea fans
    entities.debrisRocks = [];
    for (let i = 0; i < 14; i++) {
      entities.debrisRocks.push({
        xFrac: rng(),
        yOff: rng() * 24,
        rx: 18 + rng() * 52,
        ry: 10 + rng() * 24,
        tint: rng() > 0.5 ? "#06161f" : "#041118",
      });
    }

    entities.corals = [
      { xFrac: 0.16, yOff: 12, scale: 1.0, phase: 0.4 },
      { xFrac: 0.21, yOff: 18, scale: 0.72, phase: 1.8 },
      { xFrac: 0.77, yOff: 14, scale: 0.9, phase: 2.9 },
      { xFrac: 0.84, yOff: 22, scale: 1.15, phase: 0.9 },
    ];
  }

  // Procedural Web Audio underwater soundscape
  const audio = {
    ctx: null,
    master: null,
    creakTimer: null,
    thrusterGain: null,
    thrusterFilter: null,
    siphonOsc: null,
    siphonGain: null,
  };

  function startAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!audio.ctx) {
      const a = new AudioCtx();
      const master = a.createGain();
      master.gain.value = 0.0001;
      master.connect(a.destination);

      // Deep ocean hydrophone noise (brownish rumble)
      const bufSize = a.sampleRate * 3;
      const noiseBuf = a.createBuffer(1, bufSize, a.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.1;
      }

      const noise = a.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;

      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 140;
      lp.Q.value = 0.8;

      const lfo = a.createOscillator();
      const lfoGain = a.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 42;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();

      const noiseGain = a.createGain();
      noiseGain.gain.value = 0.42;
      noise.connect(lp);
      lp.connect(noiseGain);
      noiseGain.connect(master);
      noise.start();

      // Subtle abyssal sub-drone
      const sub1 = a.createOscillator();
      const sub2 = a.createOscillator();
      sub1.type = "sine";
      sub2.type = "sine";
      sub1.frequency.value = 46;
      sub2.frequency.value = 69.2;
      const subGain = a.createGain();
      subGain.gain.value = 0.055;
      sub1.connect(subGain);
      sub2.connect(subGain);
      subGain.connect(master);
      sub1.start();
      sub2.start();

      // Continuous hydro-jet thruster rush (modulated by diver.dashWeight)
      const thrusterSrc = a.createBufferSource();
      thrusterSrc.buffer = noiseBuf;
      thrusterSrc.loop = true;
      const thrusterFilter = a.createBiquadFilter();
      thrusterFilter.type = "bandpass";
      thrusterFilter.frequency.value = 210;
      thrusterFilter.Q.value = 1.2;
      const thrusterGain = a.createGain();
      thrusterGain.gain.value = 0.0001;
      thrusterSrc.connect(thrusterFilter);
      thrusterFilter.connect(thrusterGain);
      thrusterGain.connect(master);
      thrusterSrc.start();

      audio.ctx = a;
      audio.master = master;
      audio.thrusterGain = thrusterGain;
      audio.thrusterFilter = thrusterFilter;

      // Continuous harmonic siphon hum modulated by heat harvesting beam
      const siphonOsc = a.createOscillator();
      siphonOsc.type = "sine";
      siphonOsc.frequency.value = 160;
      const siphonGain = a.createGain();
      siphonGain.gain.value = 0.0001;
      siphonOsc.connect(siphonGain);
      siphonGain.connect(master);
      siphonOsc.start();
      audio.siphonOsc = siphonOsc;
      audio.siphonGain = siphonGain;
    }

    if (audio.ctx.state === "suspended") {
      audio.ctx.resume();
    }
    audio.master.gain.cancelScheduledValues(audio.ctx.currentTime);
    audio.master.gain.setTargetAtTime(0.55, audio.ctx.currentTime, 0.35);

    if (!audio.creakTimer) {
      audio.creakTimer = setInterval(() => {
        if (!state.audioEnabled) return;
        if (Math.random() < 0.45) playWoodCreak();
      }, 6800);
    }
  }

  function stopAudio() {
    if (audio.ctx && audio.master) {
      audio.master.gain.cancelScheduledValues(audio.ctx.currentTime);
      audio.master.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.28);
    }
  }

  function playWoodCreak() {
    if (!audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "sawtooth";
    const startF = 58 + Math.random() * 34;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.62, now + 1.4);

    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(190, now);
    bp.Q.value = 6;

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.035, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);

    osc.connect(bp);
    bp.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 1.65);
  }

  function playSonarPing() {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(952, now + 1.8);

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 2.15);
  }

  function playSurgeThump() {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  function playWinchClank(engaged) {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(engaged ? 68 : 96, now);
    osc.frequency.exponentialRampToValueAtTime(engaged ? 104 : 52, now + 0.55);

    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(280, now);

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    osc.connect(lp);
    lp.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  function playEmberStoke() {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.14);

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  function playThermalTick(norm) {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(540 + norm * 420, now);

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.022 + norm * 0.018, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  function playFullChargeChime() {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    for (const [freq, delay] of [[523.25, 0], [659.25, 0.09], [783.99, 0.18]]) {
      const osc = a.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(0.055, now + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.45);
      osc.connect(g);
      g.connect(audio.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.48);
    }
  }

  function playDischargeBoom(power) {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(160 + power * 60, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.65);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  function fireThermalDischarge() {
    if (!window.GalleonHarvest) return false;
    const ok = window.GalleonHarvest.triggerDischarge(harvest, {
      diver,
      thermal,
      mech,
      tf: getShipTransform(),
      screenToShip,
      onDischarge: (power) => {
        state.cameraShake = Math.max(state.cameraShake, 0.78 * power + 0.25);
        playDischargeBoom(power);
        if (window.GalleonObstacles) {
          const local = screenToShip(diver.x, diver.y, getShipTransform());
          window.GalleonObstacles.impulseNearby(obstacles, local.x, local.y, 240, 110 * power);
        }
      },
    });
    return ok;
  }

  function playTransferTone(kind) {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "sine";
    if (kind === "deposit") {
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    } else {
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(310, now + 0.18);
    }
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  function doBankStore(specificBank) {
    if (!window.GalleonStorage) return false;
    const tf = getShipTransform();
    const bank =
      specificBank ||
      storage.nearBank ||
      window.GalleonStorage.findBestDepositBank(storage);
    if (!bank) return false;
    const bankScreen = shipToScreen(bank.lx, bank.ly, tf);
    const amt = window.GalleonStorage.deposit(
      storage,
      harvest,
      bank,
      { x: diver.x - diver.flipScale * 8, y: diver.y - 2 },
      bankScreen,
      30,
      (kind) => {
        playTransferTone(kind);
        window.GalleonStorage.saveState(storage, harvest);
      }
    );
    return amt > 0;
  }

  function doBankDraw(specificBank) {
    if (!window.GalleonStorage) return false;
    const tf = getShipTransform();
    const bank =
      specificBank ||
      storage.nearBank ||
      window.GalleonStorage.findBestDrawBank(storage);
    if (!bank) return false;
    const bankScreen = shipToScreen(bank.lx, bank.ly, tf);
    const amt = window.GalleonStorage.drawFromBank(
      storage,
      harvest,
      bank,
      { x: diver.x - diver.flipScale * 8, y: diver.y - 2 },
      bankScreen,
      30,
      (kind) => {
        playTransferTone(kind);
        window.GalleonStorage.saveState(storage, harvest);
      }
    );
    return amt > 0;
  }

  function playDoorTone(action) {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    const g = a.createGain();
    if (action === "locked") {
      osc.type = "square";
      osc.frequency.setValueAtTime(112, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.045, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    } else if (action === "activating") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.78);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.075, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
      osc.connect(g);
      g.connect(audio.master);
      osc.start(now);
      osc.stop(now + 0.85);
      return;
    } else if (action === "unlock" || action === "override") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.exponentialRampToValueAtTime(392, now + 0.28);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.085, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(action === "open" ? 84 : 118, now);
      osc.frequency.exponentialRampToValueAtTime(action === "open" ? 132 : 76, now + 0.24);
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 260;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      osc.connect(lp);
      lp.connect(g);
      g.connect(audio.master);
      osc.start(now);
      osc.stop(now + 0.34);
      return;
    }
    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  function onDoorEvent(action) {
    playDoorTone(action);
    if (action === "unlock" || action === "override") {
      state.cameraShake = Math.max(state.cameraShake, 0.38);
      if (window.GalleonStorage) window.GalleonStorage.saveState(storage, harvest);
    }
    if (action === "locked") {
      state.cameraShake = Math.max(state.cameraShake, 0.22);
    }
  }

  function playLeverClunk(submerged, isOn) {
    if (!state.audioEnabled || !audio.ctx || !audio.master) return;
    const a = audio.ctx;
    const now = a.currentTime;
    const osc = a.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isOn ? 148 : 112, now);
    osc.frequency.exponentialRampToValueAtTime(isOn ? 78 : 54, now + 0.16);

    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = submerged ? 220 : 620;

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.095, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(lp);
    lp.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function onLeverPull(lever) {
    playLeverClunk(lever.submerged, lever.isOn);
    state.cameraShake = Math.max(state.cameraShake, lever.submerged ? 0.34 : 0.24);

    if (lever.id === "bilge-lever" && window.GalleonWater) {
      water.pumping = lever.isOn;
    } else if (lever.id === "manifold-lever" && window.GalleonMechanisms) {
      const target = lever.isOn ? 1 : 0;
      for (const s of mech.stations) {
        if (s.target !== target) {
          s.target = target;
          s.swingVel += target > 0.5 ? 1.15 : -1.15;
          s.ventTimer = 0.65;
        }
      }
      syncBallastButtons();
      playWinchClank(target > 0.5);
    } else if (lever.id === "shunt-lever" && window.GalleonThermal) {
      window.GalleonThermal.stokeAll(thermal);
      if (window.GalleonHarvest) {
        harvest.stored = Math.min(harvest.maxStored, harvest.stored + 18);
      }
      playEmberStoke();
    } else if (lever.id === "bulkhead-lever" && window.GalleonDoors) {
      const openState = !lever.isOn;
      for (const d of doors.doors) {
        if (d.unlocked) d.isOpen = openState;
      }
      playDoorTone(openState ? "open" : "close");
    }
  }

  function onMechEvent(action) {
    state.cameraShake = Math.max(state.cameraShake, 0.42);
    playWinchClank(action === "engage");
    syncBallastButtons();
  }

  function syncBallastButtons() {
    for (const btn of ballastButtons) {
      const s = window.GalleonMechanisms.getStation(mech, btn.dataset.ballast);
      if (!s) continue;
      const active = s.target > 0.5;
      btn.classList.toggle("active", active);
      btn.classList.toggle("is-balanced", active && mech.isBalanced);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function triggerSonar(x, y) {
    state.sonarPulses.push({
      x,
      y,
      radius: 12,
      maxRadius: Math.hypot(state.width, state.height) * 0.85,
      alpha: 0.85,
    });
    window.GalleonPlayer.triggerSonar(diver);
    // Gently push nearby suspended ballast counterweights into pendulum sway
    if (window.GalleonMechanisms) {
      const local = screenToShip(x, y, getShipTransform());
      window.GalleonMechanisms.impulseNearby(mech, local.x, local.y, 290);
    }
    if (window.GalleonThermal) {
      window.GalleonThermal.impulseNearby(thermal, x, y, 220);
    }
    if (window.GalleonObstacles) {
      const local = screenToShip(x, y, getShipTransform());
      window.GalleonObstacles.impulseNearby(obstacles, local.x, local.y, 190, 56);
    }
    playSonarPing();
  }

  // Resize handling
  function resize() {
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    canvas.style.width = `${state.width}px`;
    canvas.style.height = `${state.height}px`;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    noisePattern = ctx.createPattern(noiseCanvas, "repeat");
  }

  // Drawing layers
  function drawAbyssBackdrop(t) {
    const { width, height } = state;
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, "#0b3140");
    grad.addColorStop(0.14, "#07222f");
    grad.addColorStop(0.42, "#04141f");
    grad.addColorStop(0.75, "#020b12");
    grad.addColorStop(1.0, "#01050a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Soft moonlit overhead caustic glow from the surface
    const surfaceGlow = ctx.createRadialGradient(
      width * 0.44 - state.parallaxX * 22,
      -height * 0.08,
      20,
      width * 0.44 - state.parallaxX * 22,
      height * 0.08,
      Math.max(width, height) * 0.72
    );
    surfaceGlow.addColorStop(0, "rgba(76, 168, 188, 0.24)");
    surfaceGlow.addColorStop(0.35, "rgba(32, 100, 122, 0.11)");
    surfaceGlow.addColorStop(0.75, "rgba(8, 32, 46, 0.03)");
    surfaceGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = surfaceGlow;
    ctx.fillRect(0, 0, width, height);

    // Distant rippling ocean surface sheen near top edge
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    const waveYBase = height * 0.055;
    for (let x = 0; x <= width; x += 24) {
      const y =
        waveYBase +
        Math.sin(x * 0.008 + t * 0.8) * 6 +
        Math.sin(x * 0.019 - t * 1.15) * 3.5;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, 0);
    ctx.closePath();
    const sGrad = ctx.createLinearGradient(0, 0, 0, waveYBase + 12);
    sGrad.addColorStop(0, "rgba(130, 212, 224, 0.22)");
    sGrad.addColorStop(1, "rgba(24, 88, 108, 0)");
    ctx.fillStyle = sGrad;
    ctx.fill();
    ctx.restore();
  }

  function drawGodRays(t) {
    const { width, height, parallaxX } = state;
    ctx.save();
    ctx.globalCompositeOperation = "screen";

    for (const ray of entities.rays) {
      const drift = Math.sin(t * ray.speed + ray.phase) * 0.025;
      const flicker = 0.72 + 0.28 * Math.sin(t * (ray.speed * 1.7) + ray.phase * 1.3);
      const topX = (ray.xFrac + drift) * width - parallaxX * 26;
      const botX = topX + height * ray.skew;

      const grad = ctx.createLinearGradient(topX, 0, botX, height * 0.92);
      const a = ray.alpha * flicker;
      grad.addColorStop(0, `rgba(118, 210, 224, ${a * 1.4})`);
      grad.addColorStop(0.45, `rgba(62, 148, 170, ${a * 0.55})`);
      grad.addColorStop(1, "rgba(20, 72, 92, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(topX - ray.widthTop * 0.5, -10);
      ctx.lineTo(topX + ray.widthTop * 0.5, -10);
      ctx.lineTo(botX + ray.widthBot * 0.5, height * 0.96);
      ctx.lineTo(botX - ray.widthBot * 0.5, height * 0.96);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  function drawDistantReef(t) {
    const { width, height, parallaxX } = state;
    const baseH = height * 0.74;

    // Far shadowy canyon ridge
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-40, height);
    for (let x = -40; x <= width + 40; x += 48) {
      const sx = x + parallaxX * 24;
      const ridge =
        Math.sin(sx * 0.0024) * 58 +
        Math.sin(sx * 0.0068 + 1.4) * 26 +
        Math.cos(sx * 0.0011) * 44;
      ctx.lineTo(x, baseH - 72 + ridge);
    }
    ctx.lineTo(width + 40, height);
    ctx.closePath();
    const farGrad = ctx.createLinearGradient(0, baseH - 140, 0, height);
    farGrad.addColorStop(0, "rgba(6, 26, 36, 0.52)");
    farGrad.addColorStop(1, "rgba(2, 10, 16, 0.95)");
    ctx.fillStyle = farGrad;
    ctx.fill();

    // Closer reef slope behind the galleon
    ctx.beginPath();
    ctx.moveTo(-40, height);
    for (let x = -40; x <= width + 40; x += 36) {
      const sx = x + parallaxX * 14;
      const ridge =
        Math.sin(sx * 0.0034 + 2.2) * 34 +
        Math.cos(sx * 0.0085) * 16 +
        (x < width * 0.16 ? -48 * (1 - x / (width * 0.16)) : 0) +
        (x > width * 0.84 ? -52 * ((x - width * 0.84) / (width * 0.16)) : 0);
      ctx.lineTo(x, baseH + 14 + ridge);
    }
    ctx.lineTo(width + 40, height);
    ctx.closePath();
    const midGrad = ctx.createLinearGradient(0, baseH - 40, 0, height);
    midGrad.addColorStop(0, "#051923");
    midGrad.addColorStop(0.55, "#030f17");
    midGrad.addColorStop(1, "#01070d");
    ctx.fillStyle = midGrad;
    ctx.fill();

    // Distant drifting manta ray silhouette
    const m = entities.manta;
    if (m.active) {
      const mx = m.x * width;
      const my = m.y * height + Math.sin(t * 0.5 + m.phase) * 14;
      const wing = Math.sin(t * 1.4 + m.phase) * 8;
      const ms = 24 * m.scale;
      ctx.save();
      ctx.translate(mx, my);
      ctx.fillStyle = "rgba(8, 34, 46, 0.55)";
      ctx.beginPath();
      ctx.moveTo(ms * 1.2, 0);
      ctx.quadraticCurveTo(ms * 0.2, -ms * 0.75 + wing, -ms * 0.75, -ms * 0.2 + wing * 0.6);
      ctx.quadraticCurveTo(-ms * 0.3, 0, -ms * 1.7, ms * 0.06);
      ctx.quadraticCurveTo(-ms * 0.3, ms * 0.05, -ms * 0.75, ms * 0.26 - wing * 0.4);
      ctx.quadraticCurveTo(ms * 0.2, ms * 0.72 - wing * 0.7, ms * 1.2, 0);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawKelpCluster(list, t, alphaMul) {
    const { width, height, parallaxX } = state;
    ctx.save();
    for (const stalk of list) {
      let x = stalk.xFrac * width - parallaxX * (alphaMul > 0.8 ? 34 : 18);
      let y = stalk.yBase * height;

      ctx.strokeStyle = stalk.hue;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = alphaMul > 0.8 ? 3.4 : 2.3;

      ctx.beginPath();
      ctx.moveTo(x, y);

      const pts = [{ x, y }];
      for (let i = 1; i <= stalk.segments; i++) {
        const sway =
          Math.sin(t * 0.9 + stalk.phase + i * 0.55) * (3 + i * 2.1) +
          Math.sin(t * 0.4 + stalk.phase) * 4;
        x += sway * 0.28;
        y -= stalk.segLen;
        ctx.lineTo(x, y);
        pts.push({ x, y });
      }
      ctx.stroke();

      // Leaf blades
      ctx.fillStyle = stalk.hue;
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i];
        const dir = i % 2 === 0 ? 1 : -1;
        const leafSway = Math.sin(t * 1.25 + stalk.phase + i * 0.9) * 0.22;
        const len = (alphaMul > 0.8 ? 16 : 11) * (1 - i / (pts.length + 3));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(dir * 0.58 + leafSway);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.45 * dir, -5, len * dir, -2);
        ctx.quadraticCurveTo(len * 0.45 * dir, 4, 0, 0);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawFishSchool(t, targetDepth) {
    const { width, height } = state;
    ctx.save();
    for (const f of entities.fish) {
      if ((targetDepth < 0.7 && f.depth >= 0.7) || (targetDepth >= 0.7 && f.depth < 0.7)) {
        continue;
      }
      const fx = f.x * width;
      const fy = f.y * height;
      const angle = Math.atan2(f.vy, f.vx);
      const tailWag = Math.sin(t * 7 + f.phase) * 0.35;
      const s = f.size;

      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(angle);
      ctx.fillStyle = f.depth < 0.7 ? "rgba(10, 42, 56, 0.5)" : "rgba(6, 28, 38, 0.78)";
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-s * 0.85, 0);
      ctx.lineTo(-s * 1.55, -s * 0.42 + tailWag * s);
      ctx.lineTo(-s * 1.55, s * 0.42 + tailWag * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawJellyfish(t) {
    const { width, height } = state;
    ctx.save();
    for (const j of entities.jellies) {
      const pulse = Math.sin(t * 1.45 + j.phase);
      const bellW = j.size * (0.94 + pulse * 0.14);
      const bellH = j.size * (0.72 - pulse * 0.1);
      const x = j.x * width + Math.sin(t * 0.4 + j.phase) * 18;
      const y = j.y * height;

      // Subtle bioluminescent halo
      const glow = ctx.createRadialGradient(x, y, 2, x, y, j.size * 2.5);
      glow.addColorStop(0, `rgba(${j.hue}, 0.14)`);
      glow.addColorStop(1, `rgba(${j.hue}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, j.size * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Trailing tentacles
      ctx.strokeStyle = `rgba(${j.hue}, 0.2)`;
      ctx.lineWidth = 1;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        const tx0 = x + k * (bellW * 0.22);
        ctx.moveTo(tx0, y + bellH * 0.22);
        const sway = Math.sin(t * 1.8 + j.phase + k * 0.7) * 6;
        ctx.bezierCurveTo(
          tx0 + sway,
          y + bellH * 0.9,
          tx0 - sway,
          y + bellH * 1.5,
          tx0 + sway * 0.5,
          y + bellH * 2.2
        );
        ctx.stroke();
      }

      // Bell dome
      const bellGrad = ctx.createRadialGradient(x, y - bellH * 0.2, 1, x, y, bellW);
      bellGrad.addColorStop(0, `rgba(${j.hue}, 0.34)`);
      bellGrad.addColorStop(0.7, `rgba(${j.hue}, 0.12)`);
      bellGrad.addColorStop(1, `rgba(${j.hue}, 0.03)`);
      ctx.fillStyle = bellGrad;
      ctx.beginPath();
      ctx.ellipse(x, y, bellW, bellH, 0, Math.PI, 0, false);
      ctx.quadraticCurveTo(x + bellW * 0.4, y + bellH * 0.32, x, y + bellH * 0.18);
      ctx.quadraticCurveTo(x - bellW * 0.4, y + bellH * 0.32, x - bellW, y);
      ctx.fill();
      ctx.strokeStyle = `rgba(${j.hue}, 0.35)`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Helper to draw billowing tattered sail ribbons on a yardarm
  function drawTatteredSail(x1, y1, x2, y2, drop, strips, t, seed) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    ctx.save();
    for (let i = 0; i < strips; i++) {
      const u0 = i / strips + 0.02;
      const u1 = (i + 0.88) / strips;
      if ((i * 7 + seed) % 5 === 0) continue; // missing torn panel

      const sx0 = x1 + dx * u0;
      const sy0 = y1 + dy * u0;
      const sx1 = x1 + dx * u1;
      const sy1 = y1 + dy * u1;
      const stripLen = drop * (0.48 + 0.52 * Math.abs(Math.sin(i * 1.9 + seed)));
      const billow = Math.sin(t * 0.9 + seed + i * 0.85) * 14 + 10;
      const sway = Math.cos(t * 0.65 + seed + i * 0.6) * 8;

      const grad = ctx.createLinearGradient(sx0, sy0, sx0 + billow, sy0 + stripLen);
      grad.addColorStop(0, "rgba(22, 46, 56, 0.72)");
      grad.addColorStop(0.55, "rgba(12, 30, 38, 0.52)");
      grad.addColorStop(1, "rgba(6, 18, 26, 0.06)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(sx1, sy1);
      ctx.quadraticCurveTo(
        sx1 + billow * 0.8 + sway,
        sy1 + stripLen * 0.55,
        sx1 + billow * 0.45 + sway * 1.2,
        sy1 + stripLen
      );
      ctx.lineTo(
        (sx0 + sx1) * 0.5 + billow * 0.6,
        (sy0 + sy1) * 0.5 + stripLen * 0.72
      );
      ctx.lineTo(
        sx0 + billow * 0.35 + sway,
        sy0 + stripLen * 0.92
      );
      ctx.quadraticCurveTo(sx0 + billow * 0.65, sy0 + stripLen * 0.45, sx0, sy0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShrouds(topX, topY, botX1, botY1, botX2, botY2, rungs) {
    ctx.save();
    ctx.strokeStyle = "rgba(8, 22, 30, 0.78)";
    ctx.lineWidth = 1.1;
    const cols = 4;
    for (let c = 0; c <= cols; c++) {
      const f = c / cols;
      ctx.beginPath();
      ctx.moveTo(topX + (f - 0.5) * 6, topY);
      ctx.lineTo(botX1 + (botX2 - botX1) * f, botY1 + (botY2 - botY1) * f);
      ctx.stroke();
    }

    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "rgba(18, 42, 54, 0.45)";
    for (let r = 1; r < rungs; r++) {
      const v = r / rungs;
      const lx = topX - 3 + (botX1 - (topX - 3)) * v;
      const ly = topY + (botY1 - topY) * v;
      const rx = topX + 3 + (botX2 - (topX + 3)) * v;
      const ry = topY + (botY2 - topY) * v;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(rx, ry);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGalleon(t, sonarBoost) {
    const tf = getShipTransform();

    ctx.save();
    ctx.translate(tf.cx, tf.cy);
    ctx.rotate(tf.tilt);
    ctx.scale(tf.scale, tf.scale);

    // Subtle rim-light ambient glow behind masts for dramatic silhouette separation
    const backHalo = ctx.createRadialGradient(-20, -140, 20, -20, -100, 380);
    backHalo.addColorStop(0, "rgba(62, 148, 168, 0.14)");
    backHalo.addColorStop(0.55, "rgba(22, 72, 90, 0.05)");
    backHalo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = backHalo;
    ctx.beginPath();
    ctx.arc(-20, -100, 380, 0, Math.PI * 2);
    ctx.fill();

    // --- 1. RIGGING STAYS (back layer) ---
    ctx.strokeStyle = "rgba(18, 42, 52, 0.56)";
    ctx.lineWidth = 1.1;
    const stays = [
      // Bowsprit to foremast & mainmast
      [392, -138, 123, -238],
      [348, -118, 123, -198],
      [288, -94, -20, -268],
      // Foremast to mainmast
      [122, -268, -20, -205],
      [124, -198, -20, -280],
      // Mainmast to mizzenmast & stern
      [-21, -278, -162, -192],
      [-20, -198, -165, -238],
      [-164, -225, -252, -112],
      // Snapped topgallant dangling stay
      [36, -356, 122, -252],
      [-22, -295, 22, -235],
    ];
    for (const [x1, y1, x2, y2] of stays) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      const midX = (x1 + x2) * 0.5;
      const midY = (y1 + y2) * 0.5 + 10 + Math.sin(t * 0.6 + x1 * 0.01) * 1.5;
      ctx.quadraticCurveTo(midX, midY, x2, y2);
      ctx.stroke();
    }

    // Shrouds & ratlines
    drawShrouds(-163, -190, -196, -80, -142, -72, 9); // mizzen
    drawShrouds(-20, -210, -64, -52, 16, -48, 12); // main
    drawShrouds(123, -205, 88, -56, 152, -62, 11); // fore

    // --- 2. MASTS, CROW'S NESTS, YARDARMS & TORN SAILS ---
    const woodDark = "#07151d";
    const woodMid = "#0d222d";

    // Mizzenmast (aft)
    ctx.strokeStyle = woodDark;
    ctx.lineCap = "round";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-158, -76);
    ctx.lineTo(-166, -245);
    ctx.stroke();
    // Lateen yardarm
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-228, -112);
    ctx.lineTo(-114, -228);
    ctx.stroke();
    drawTatteredSail(-226, -114, -118, -222, 68, 7, t, 3.1);

    // Mainmast (lower intact + dramatically snapped upper topgallant)
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-18, -48);
    ctx.lineTo(-22, -296);
    ctx.stroke();
    // Subtle cyan top rim highlight along mast edge
    ctx.strokeStyle = "rgba(74, 156, 174, 0.24)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-23, -52);
    ctx.lineTo(-27, -292);
    ctx.stroke();

    // Snapped upper mast leaning forward
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(-22, -292);
    ctx.lineTo(38, -356);
    ctx.stroke();
    // Splintered break tip
    ctx.strokeStyle = woodMid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-24, -295);
    ctx.lineTo(-16, -308);
    ctx.moveTo(-20, -292);
    ctx.lineTo(-28, -304);
    ctx.stroke();

    // Main yardarms (tilted askew)
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(-124, -138);
    ctx.lineTo(84, -168);
    ctx.stroke();
    drawTatteredSail(-120, -138, 80, -167, 86, 11, t, 1.2);

    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-98, -238);
    ctx.lineTo(54, -256);
    ctx.stroke();
    drawTatteredSail(-94, -238, 50, -255, 62, 8, t, 2.5);

    // Foremast
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(126, -66);
    ctx.lineTo(122, -280);
    ctx.stroke();
    ctx.strokeStyle = "rgba(74, 156, 174, 0.2)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(122, -70);
    ctx.lineTo(118, -276);
    ctx.stroke();

    // Fore yardarms
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(46, -158);
    ctx.lineTo(206, -138);
    ctx.stroke();
    drawTatteredSail(50, -158, 200, -139, 76, 9, t, 4.4);

    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(68, -234);
    ctx.lineTo(182, -220);
    ctx.stroke();
    drawTatteredSail(72, -234, 178, -221, 52, 7, t, 5.7);

    // Crow's nests
    const nests = [
      { x: -163, y: -190, w: 22, h: 9 },
      { x: -20, y: -210, w: 30, h: 11 },
      { x: 123, y: -205, w: 26, h: 10 },
    ];
    for (const n of nests) {
      ctx.fillStyle = "#06131b";
      ctx.beginPath();
      ctx.moveTo(n.x - n.w * 0.5, n.y - n.h);
      ctx.lineTo(n.x + n.w * 0.5, n.y - n.h);
      ctx.lineTo(n.x + n.w * 0.34, n.y);
      ctx.lineTo(n.x - n.w * 0.34, n.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(86, 166, 184, 0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Long billowing torn pennant from mainmast break
    ctx.save();
    ctx.fillStyle = "rgba(18, 42, 52, 0.7)";
    ctx.beginPath();
    ctx.moveTo(36, -354);
    const pw = 68;
    const w1 = Math.sin(t * 1.4) * 9;
    const w2 = Math.sin(t * 1.4 - 1.2) * 14;
    ctx.quadraticCurveTo(36 + pw * 0.45, -358 + w1, 36 + pw, -342 + w2);
    ctx.lineTo(36 + pw * 0.78, -337 + w2 * 0.7);
    ctx.lineTo(36 + pw * 0.92, -331 + w2 * 0.9);
    ctx.quadraticCurveTo(36 + pw * 0.4, -344 + w1, 36, -346);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // --- 3. BOWSPRIT & SPRITSAIL ---
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(196, -54);
    ctx.lineTo(408, -144);
    ctx.stroke();
    ctx.strokeStyle = "rgba(88, 174, 192, 0.26)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(200, -59);
    ctx.lineTo(406, -149);
    ctx.stroke();
    // Spritsail yard
    ctx.strokeStyle = woodDark;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(314, -84);
    ctx.lineTo(334, -142);
    ctx.stroke();
    drawTatteredSail(315, -88, 333, -138, 44, 5, t, 6.8);

    // --- 4. RUDDER (slightly unhinged) ---
    ctx.save();
    ctx.translate(-238, 8);
    ctx.rotate(0.18 + Math.sin(t * 0.35) * 0.025);
    ctx.fillStyle = "#06131b";
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(-22, -2);
    ctx.lineTo(-28, 48);
    ctx.lineTo(2, 44);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // --- 5. HULL SILHOUETTE & SHADING ---
    ctx.save();
    ctx.beginPath();
    // Start at top-aft poop deck corner
    ctx.moveTo(-258, -120);
    // Stern sheer descending forward to quarterdeck
    ctx.lineTo(-142, -92);
    ctx.lineTo(-124, -76);
    ctx.lineTo(-68, -68);
    // Midship waist curve dipping gracefully
    ctx.quadraticCurveTo(20, -48, 114, -64);
    // Forecastle step up
    ctx.lineTo(132, -84);
    ctx.lineTo(212, -82);
    // Ornate beakhead prow sweeping forward
    ctx.quadraticCurveTo(256, -86, 286, -98);
    ctx.quadraticCurveTo(272, -62, 232, -44);
    // Bow cutwater curving down into keel
    ctx.quadraticCurveTo(246, 8, 198, 48);
    ctx.lineTo(-208, 56);
    // Sternpost rising up to transom
    ctx.quadraticCurveTo(-244, 48, -242, -16);
    ctx.lineTo(-258, -120);
    ctx.closePath();

    const hullGrad = ctx.createLinearGradient(0, -120, 0, 62);
    hullGrad.addColorStop(0, "#122a36");
    hullGrad.addColorStop(0.28, "#0c1f29");
    hullGrad.addColorStop(0.7, "#06131b");
    hullGrad.addColorStop(1, "#02090e");
    ctx.fillStyle = hullGrad;
    ctx.fill();

    // Clip to hull for timber planking, wales, gunports, and breach
    ctx.save();
    ctx.clip();

    // Horizontal hull planking seams
    ctx.strokeStyle = "rgba(3, 10, 15, 0.72)";
    ctx.lineWidth = 1.2;
    for (let y = -108; y <= 50; y += 11) {
      ctx.beginPath();
      ctx.moveTo(-260, y);
      ctx.quadraticCurveTo(10, y + 18, 255, y - 6);
      ctx.stroke();
    }

    // Raised wooden wales (structural dark bands)
    ctx.strokeStyle = "rgba(2, 7, 11, 0.85)";
    ctx.lineWidth = 5;
    for (const wy of [-32, -12, 10]) {
      ctx.beginPath();
      ctx.moveTo(-255, wy - 14);
      ctx.quadraticCurveTo(20, wy + 12, 250, wy - 14);
      ctx.stroke();
    }

    // Subtle top-down underwater caustic sheen sweeping over upper hull
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 9; i++) {
      const cx = -210 + i * 54 + Math.sin(t * 0.8 + i * 1.4) * 16;
      const cy = -58 + Math.cos(t * 0.65 + i) * 6;
      const ca = 0.045 + 0.03 * Math.sin(t * 1.3 + i * 2.1);
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44);
      cg.addColorStop(0, `rgba(110, 210, 224, ${ca})`);
      cg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, 44, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";

    // Jagged hull breach revealing interior darkness & exposed oak ribs!
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(46, 0);
    ctx.lineTo(68, -14);
    ctx.lineTo(94, -8);
    ctx.lineTo(122, -18);
    ctx.lineTo(148, -2);
    ctx.lineTo(156, 22);
    ctx.lineTo(132, 34);
    ctx.lineTo(98, 28);
    ctx.lineTo(66, 36);
    ctx.lineTo(42, 18);
    ctx.closePath();
    ctx.fillStyle = "#010408";
    ctx.fill();

    // Exposed vertical curved hull ribs inside breach
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "#162d38";
    ctx.lineWidth = 5;
    for (let rx = 56; rx <= 144; rx += 17) {
      ctx.beginPath();
      ctx.moveTo(rx, -20);
      ctx.quadraticCurveTo(rx + 4, 10, rx - 3, 40);
      ctx.stroke();
    }
    ctx.restore();

    // Splintered rim around breach
    ctx.strokeStyle = "rgba(52, 92, 108, 0.42)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    // Subtle barnacle speckles on lower flank
    ctx.fillStyle = "rgba(52, 86, 98, 0.36)";
    for (const b of entities.barnacles) {
      ctx.beginPath();
      ctx.arc(b.lx, b.ly, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gunports & protruding iron cannon muzzles
    const lowerPorts = [-165, -130, -95, -60, -25, 10, 45, 165];
    for (let i = 0; i < lowerPorts.length; i++) {
      const px = lowerPorts[i];
      const py = -16 + Math.pow((px - 10) / 210, 2) * -10 + (px < -100 ? -8 : 0);
      ctx.fillStyle = "#02070c";
      ctx.fillRect(px - 6, py - 6, 12, 12);
      ctx.strokeStyle = "rgba(58, 102, 118, 0.34)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 6, py - 6, 12, 12);

      // Cannon barrel protruding slightly from select ports
      if (i % 2 === 0 || i === 5) {
        ctx.fillStyle = "#051018";
        ctx.fillRect(px - 4, py - 3, 14, 6);
        ctx.fillStyle = "rgba(92, 152, 168, 0.25)";
        ctx.fillRect(px - 3, py - 3, 12, 1.5);
      }
      // Open port lid hinged upward
      ctx.fillStyle = "#091b24";
      ctx.fillRect(px - 6, py - 12, 12, 5);
    }

    // Upper deck smaller ports
    const upperPorts = [-110, -78, -46, -14, 18, 50, 82, 114];
    for (const px of upperPorts) {
      const py = -42 + Math.pow((px - 10) / 220, 2) * -10;
      ctx.fillStyle = "#02070c";
      ctx.fillRect(px - 4.5, py - 4.5, 9, 9);
    }

    // Ornate stern gallery mullioned windows (flicker together during horror brownouts!)
    const horrorBlackout = Boolean(
      horror && horror.lanternCutout > 0.08 && Math.sin(t * 42) > 0
    );
    const lanternLive = state.lanternEnabled && !horrorBlackout;
    const lanternFlicker = lanternLive
      ? 0.72 + 0.22 * Math.sin(t * 4.3) + 0.08 * Math.sin(t * 11.7)
      : 0;

    // Lower stern gallery
    for (let i = 0; i < 4; i++) {
      const wx = -234 + i * 16;
      const wy = -66 + i * 3.2;
      ctx.fillStyle =
        lanternFlicker > 0 && i < 2
          ? `rgba(218, 134, 58, ${0.42 * lanternFlicker})`
          : "#05131c";
      ctx.fillRect(wx, wy, 10, 14);
      ctx.strokeStyle = "rgba(96, 138, 152, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(wx, wy, 10, 14);
    }

    // Upper captain's cabin windows
    for (let i = 0; i < 3; i++) {
      const wx = -242 + i * 17;
      const wy = -98 + i * 3.5;
      ctx.fillStyle =
        lanternFlicker > 0
          ? `rgba(242, 166, 78, ${(0.58 - i * 0.14) * lanternFlicker})`
          : "#04111a";
      ctx.fillRect(wx, wy, 12, 18);
      ctx.strokeStyle = "rgba(128, 156, 166, 0.42)";
      ctx.lineWidth = 1;
      ctx.strokeRect(wx, wy, 12, 18);
      // Cross mullion
      ctx.beginPath();
      ctx.moveTo(wx + 6, wy);
      ctx.lineTo(wx + 6, wy + 18);
      ctx.moveTo(wx, wy + 9);
      ctx.lineTo(wx + 12, wy + 9);
      ctx.stroke();
    }

    // Cross-section multi-deck interiors (smoothly revealed on cutaway or diver entry)
    if (window.GalleonDecks && state.interiorAlpha > 0.015) {
      const lampLocal = state.lightEnabled
        ? screenToShip(state.mouseX, state.mouseY, tf)
        : null;
      window.GalleonDecks.drawDeckCutaway(
        ctx,
        t,
        state.interiorAlpha,
        state.activeDeckId,
        lampLocal,
        state.lanternEnabled
      );
    }

    // Insulated copper thermal conduits running from Cargo Hold Core up to mast valves
    if (window.GalleonMechanisms) {
      window.GalleonMechanisms.drawConduits(ctx, mech, t, state.interiorAlpha);
    }

    // Per-compartment lower-deck flooding overlays & pressurized door seepage jets
    if (window.GalleonWater && state.interiorAlpha > 0.05) {
      window.GalleonWater.drawDeckFloodOverlays(ctx, water, t, state.interiorAlpha, doors);
    }

    ctx.restore(); // end clip

    // Exterior weather deck props (helm wheel, capstan, cargo hatch, ship's bell, windlass)
    if (window.GalleonDecks) {
      window.GalleonDecks.drawDeckExteriorProps(ctx, t);
    }

    // Rigging pulleys, tension cables, swaying ballast counterweights & thermopile valves
    if (window.GalleonMechanisms) {
      const dLocal = screenToShip(diver.x, diver.y, tf);
      const nearest = window.GalleonMechanisms.getNearest(mech, dLocal.x, dLocal.y, 68);
      window.GalleonMechanisms.drawRiggingAndBallast(ctx, mech, t, nearest);
    }

    // Shipboard brass-and-glass thermopile accumulator capacitor banks
    if (window.GalleonStorage) {
      window.GalleonStorage.drawBanks(ctx, storage, t, state.interiorAlpha);
    }

    // Power-gated auxiliary bulkhead doors & power feed wires
    if (window.GalleonDoors) {
      window.GalleonDoors.drawDoors(ctx, doors, t, state.interiorAlpha, harvest);
    }

    // Heavy submerged notched-quadrant control levers
    if (window.GalleonLevers) {
      window.GalleonLevers.drawLevers(ctx, levers, t, state.interiorAlpha);
    }

    // Shifting runaway cannons & loose iron ballast blocks across Gun Deck & Hold
    if (window.GalleonObstacles) {
      window.GalleonObstacles.drawObstacles(ctx, obstacles, t, state.interiorAlpha);
    }

    // Crisp rim highlight along upper hull sheer line
    ctx.strokeStyle =
      sonarBoost > 0
        ? `rgba(116, 232, 248, ${0.38 + sonarBoost * 0.6})`
        : "rgba(94, 178, 196, 0.38)";
    ctx.lineWidth = sonarBoost > 0 ? 2.1 : 1.5;
    ctx.beginPath();
    ctx.moveTo(-258, -120);
    ctx.lineTo(-142, -92);
    ctx.lineTo(-124, -76);
    ctx.lineTo(-68, -68);
    ctx.quadraticCurveTo(20, -48, 114, -64);
    ctx.lineTo(132, -84);
    ctx.lineTo(212, -82);
    ctx.quadraticCurveTo(256, -86, 286, -98);
    ctx.stroke();

    // Draped sea-moss & algae strips along bulwark
    ctx.strokeStyle = "rgba(12, 52, 48, 0.65)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (const m of entities.hullMoss) {
      const sway = Math.sin(t * 0.95 + m.phase) * 5;
      ctx.beginPath();
      ctx.moveTo(m.lx, m.ly);
      ctx.quadraticCurveTo(m.lx + sway, m.ly + m.len * 0.55, m.lx + sway * 1.4, m.ly + m.len);
      ctx.stroke();
    }

    // --- 6. ORNATE STERN LANTERN (warm eerie focal contrast) ---
    const lx = -260;
    const ly = -132;
    ctx.strokeStyle = "#08161f";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-254, -118);
    ctx.lineTo(lx, ly);
    ctx.stroke();

    ctx.fillStyle = "#0a161e";
    ctx.fillRect(lx - 6, ly - 10, 12, 16);
    if (lanternLive) {
      const flick = 0.78 + 0.16 * Math.sin(t * 4.9) + 0.06 * Math.sin(t * 14.3);
      // Warm amber glow spilling into dark teal water
      const lg = ctx.createRadialGradient(lx, ly - 2, 2, lx, ly - 2, 95);
      lg.addColorStop(0, `rgba(255, 198, 112, ${0.72 * flick})`);
      lg.addColorStop(0.22, `rgba(240, 146, 56, ${0.28 * flick})`);
      lg.addColorStop(0.6, `rgba(190, 96, 32, ${0.07 * flick})`);
      lg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly - 2, 95, 0, Math.PI * 2);
      ctx.fill();

      // Inner cabin glow aura
      const cg = ctx.createRadialGradient(-226, -86, 4, -226, -86, 72);
      cg.addColorStop(0, `rgba(246, 158, 66, ${0.24 * flick})`);
      cg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(-226, -86, 72, 0, Math.PI * 2);
      ctx.fill();

      // Flame glass core
      ctx.fillStyle = `rgba(255, 224, 158, ${0.95 * flick})`;
      ctx.fillRect(lx - 3.5, ly - 7, 7, 10);
    }

    // --- 7. BOW FIGUREHEAD DETAIL ---
    ctx.strokeStyle = "rgba(94, 168, 184, 0.34)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(266, -90);
    ctx.quadraticCurveTo(282, -104, 294, -96);
    ctx.quadraticCurveTo(288, -82, 276, -80);
    ctx.stroke();

    // Subtle deck section architectural labels when cutaway view is open
    if (window.GalleonDecks && (state.cutawayEnabled || state.interiorAlpha > 0.35)) {
      const labelAlpha = state.cutawayEnabled ? 1 : (state.interiorAlpha - 0.35) / 0.65;
      window.GalleonDecks.drawZoneLabels(ctx, state.activeDeckId, labelAlpha, t);
    }

    ctx.restore(); // end hull
    ctx.restore(); // end ship transform
  }

  function drawAnchorOnSeabed() {
    const tf = getShipTransform();
    const hawse = shipToScreen(212, -46, tf);
    const anchorX = tf.cx + 305 * tf.scale;
    const anchorY = tf.seabedBaseY + 6 * tf.scale;

    ctx.save();
    // Heavy sagging anchor chain draping from bow hawsehole onto sand
    ctx.strokeStyle = "#08141c";
    ctx.lineWidth = Math.max(2.6, 4.4 * tf.scale);
    ctx.beginPath();
    ctx.moveTo(hawse.x, hawse.y);
    ctx.bezierCurveTo(
      hawse.x + 8 * tf.scale,
      hawse.y + 62 * tf.scale,
      anchorX - 42 * tf.scale,
      anchorY - 2 * tf.scale,
      anchorX - 18 * tf.scale,
      anchorY + 2 * tf.scale
    );
    ctx.stroke();

    // Subtle chain link highlights
    ctx.strokeStyle = "rgba(94, 146, 160, 0.34)";
    ctx.lineWidth = Math.max(1.1, 1.8 * tf.scale);
    ctx.setLineDash([4 * tf.scale, 6 * tf.scale]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Admiralty anchor resting tilted & half-buried in foreground silt
    ctx.translate(anchorX, anchorY);
    ctx.rotate(-0.56);
    ctx.scale(tf.scale, tf.scale);
    ctx.strokeStyle = "#091822";
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(28, 0);
    ctx.stroke();
    ctx.strokeStyle = "rgba(98, 168, 184, 0.25)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-22, -2);
    ctx.lineTo(24, -2);
    ctx.stroke();
    ctx.strokeStyle = "#091822";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(-30, 0, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(14, -28);
    ctx.quadraticCurveTo(38, 0, 14, 28);
    ctx.stroke();
    ctx.restore();
  }

  function drawSeabedForeground(t) {
    const { width, height, parallaxX } = state;
    const tf = getShipTransform();
    const baseY = tf.seabedBaseY;

    // Soft contoured sandy silt dune burying the keel
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-40, height + 20);
    for (let x = -40; x <= width + 40; x += 28) {
      ctx.lineTo(x, getSeabedY(x));
    }
    ctx.lineTo(width + 40, height + 20);
    ctx.closePath();

    const sandGrad = ctx.createLinearGradient(0, baseY - 52 * tf.scale, 0, height);
    sandGrad.addColorStop(0, "#0a2430");
    sandGrad.addColorStop(0.28, "#05141c");
    sandGrad.addColorStop(0.7, "#020b10");
    sandGrad.addColorStop(1, "#010508");
    ctx.fillStyle = sandGrad;
    ctx.fill();

    // Subtle rim line along silt mound
    ctx.strokeStyle = "rgba(76, 152, 168, 0.16)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle animated caustic net shimmering on sand ridge
    ctx.save();
    ctx.clip();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 14; i++) {
      const cx = (i / 13) * width + Math.sin(t * 0.6 + i * 1.7) * 28;
      const cy = baseY + Math.cos(t * 0.5 + i) * 12;
      const rx = 55 + Math.sin(t * 0.9 + i) * 14;
      const a = 0.032 + 0.022 * Math.sin(t * 1.2 + i * 2.3);
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, `rgba(104, 204, 218, ${a})`);
      cg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, rx * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Ambient grounded shadow directly beneath hull contact line
    const hullShadow = ctx.createRadialGradient(
      tf.cx + 12 * tf.scale,
      baseY - 12 * tf.scale,
      20 * tf.scale,
      tf.cx + 12 * tf.scale,
      baseY - 10 * tf.scale,
      265 * tf.scale
    );
    hullShadow.addColorStop(0, "rgba(0, 3, 6, 0.65)");
    hullShadow.addColorStop(1, "rgba(0, 3, 6, 0)");
    ctx.fillStyle = hullShadow;
    ctx.beginPath();
    ctx.ellipse(
      tf.cx + 12 * tf.scale,
      baseY - 10 * tf.scale,
      265 * tf.scale,
      26 * tf.scale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Draw anchor chain & anchor resting visibly atop the seabed
    drawAnchorOnSeabed();

    // Foreground scattered shipwreck debris: wooden chest & fallen cannon
    const chestX = tf.cx - 210 * tf.scale;
    const chestY = baseY + 14 * tf.scale;
    ctx.save();
    ctx.translate(chestX, chestY);
    ctx.rotate(-0.14);
    ctx.scale(tf.scale, tf.scale);
    ctx.fillStyle = "#08171f";
    ctx.fillRect(-20, -14, 40, 22);
    ctx.beginPath();
    ctx.arc(0, -14, 20, Math.PI, 0, false);
    ctx.fill();
    ctx.strokeStyle = "rgba(156, 128, 82, 0.36)";
    ctx.lineWidth = 2;
    ctx.strokeRect(-14, -22, 4, 30);
    ctx.strokeRect(10, -22, 4, 30);
    ctx.fillStyle = "rgba(220, 178, 96, 0.5)";
    ctx.fillRect(-3, -12, 6, 6);
    ctx.restore();

    const canX = tf.cx + 128 * tf.scale;
    const canY = baseY + 18 * tf.scale;
    ctx.save();
    ctx.translate(canX, canY);
    ctx.rotate(0.2);
    ctx.scale(tf.scale, tf.scale);
    ctx.fillStyle = "#06131b";
    ctx.beginPath();
    ctx.moveTo(-28, -8);
    ctx.lineTo(28, -5);
    ctx.lineTo(28, 5);
    ctx.lineTo(-28, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(92, 168, 184, 0.28)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-26, -7.5);
    ctx.lineTo(26, -4.8);
    ctx.stroke();
    ctx.restore();

    // Boulders
    for (const r of entities.debrisRocks) {
      const rx = r.xFrac * width - parallaxX * 22;
      const ry = baseY + 28 + r.yOff;
      ctx.fillStyle = r.tint;
      ctx.beginPath();
      ctx.ellipse(rx, ry, r.rx, r.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sea fan coral silhouettes
    ctx.strokeStyle = "rgba(14, 48, 56, 0.65)";
    ctx.lineCap = "round";
    for (const c of entities.corals) {
      const cx = c.xFrac * width - parallaxX * 26;
      const cy = baseY + 24 + c.yOff;
      const sway = Math.sin(t * 0.7 + c.phase) * 0.08;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sway);
      ctx.scale(c.scale, c.scale);
      ctx.lineWidth = 2.4;
      for (let b = -3; b <= 3; b++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(b * 6, -24, b * 14, -44 + Math.abs(b) * 4);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function drawBubblesAndSnow(t) {
    const { width, height, mouseX, mouseY, lightEnabled } = state;
    const tf = getShipTransform();

    // Rising bubble streams
    ctx.save();
    for (const b of entities.bubbles) {
      const origin = shipToScreen(b.emitter.lx, b.emitter.ly, tf);
      const y = origin.y - b.life * (height * 0.68);
      if (y < -20) continue;
      const wobble = Math.sin(t * b.wobbleFreq + b.phase) * b.wobbleAmp * (0.4 + b.life);
      const x = origin.x + b.xOff * tf.scale + wobble;
      const r = b.size * (0.85 + b.life * 0.65);
      const a = Math.sin(b.life * Math.PI) * 0.42;

      ctx.strokeStyle = `rgba(148, 224, 236, ${a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny specular highlight
      ctx.fillStyle = `rgba(218, 246, 252, ${a * 0.85})`;
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Marine snow & bioluminescent plankton
    ctx.save();
    for (const s of entities.snow) {
      const sx = s.x * width;
      const sy = s.y * height;

      let boost = s.glow;
      if (lightEnabled) {
        const dx = sx - mouseX;
        const dy = sy - mouseY;
        const d2 = dx * dx + dy * dy;
        if (d2 < 210 * 210) {
          boost = Math.max(boost, (1 - Math.sqrt(d2) / 210) * 0.65);
        }
      }

      const alpha = Math.min(0.95, s.alpha + boost);
      if (s.biolum && (boost > 0.1 || Math.sin(t * 2 + s.phase) > 0.5)) {
        ctx.fillStyle = `rgba(104, 236, 248, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r * (1 + boost * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(176, 214, 226, ${alpha * 0.72})`;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawSearchlightAndSonar() {
    const { width, height, mouseX, mouseY, lightEnabled, sonarPulses } = state;

    // Interactive volumetric headlamp cone emanating straight from diver's helmet
    if (lightEnabled) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";

      const srcX = diver.lamp.x;
      const srcY = diver.lamp.y;
      const dx = mouseX - srcX;
      const dy = mouseY - srcY;
      const dist = Math.hypot(dx, dy) || 1;
      const angle = Math.atan2(dy, dx);
      const beamLen = Math.max(260, Math.min(540, dist + 140));
      const endX = srcX + Math.cos(angle) * beamLen;
      const endY = srcY + Math.sin(angle) * beamLen;
      const nx = -Math.sin(angle);
      const ny = Math.cos(angle);
      const coneSpread = Math.max(85, beamLen * 0.28);

      const beamGrad = ctx.createLinearGradient(srcX, srcY, endX, endY);
      beamGrad.addColorStop(0, "rgba(182, 240, 252, 0.22)");
      beamGrad.addColorStop(0.28, "rgba(116, 214, 230, 0.11)");
      beamGrad.addColorStop(0.7, "rgba(74, 174, 194, 0.045)");
      beamGrad.addColorStop(1, "rgba(40, 128, 148, 0)");

      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(srcX + nx * 4, srcY + ny * 4);
      ctx.lineTo(endX + nx * coneSpread, endY + ny * coneSpread);
      ctx.lineTo(endX - nx * coneSpread, endY - ny * coneSpread);
      ctx.lineTo(srcX - nx * 4, srcY - ny * 4);
      ctx.closePath();
      ctx.fill();

      // Localized illuminated pool at pointer
      const spot = ctx.createRadialGradient(mouseX, mouseY, 6, mouseX, mouseY, 195);
      spot.addColorStop(0, "rgba(148, 226, 238, 0.14)");
      spot.addColorStop(0.45, "rgba(74, 174, 194, 0.065)");
      spot.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.arc(mouseX, mouseY, 195, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // Expanding sonar pulse rings
    if (sonarPulses.length > 0) {
      ctx.save();
      for (const p of sonarPulses) {
        const g = ctx.createRadialGradient(
          p.x,
          p.y,
          Math.max(1, p.radius - 26),
          p.x,
          p.y,
          p.radius + 6
        );
        g.addColorStop(0, "rgba(96, 228, 246, 0)");
        g.addColorStop(0.78, `rgba(96, 228, 246, ${p.alpha * 0.22})`);
        g.addColorStop(0.96, `rgba(148, 244, 255, ${p.alpha * 0.58})`);
        g.addColorStop(1, "rgba(96, 228, 246, 0)");

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle filmic noise grain overlay
    if (noisePattern) {
      ctx.save();
      ctx.fillStyle = noisePattern;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Right-click hold swim-toward-beam target reticle
    if (state.mouseCruise) {
      ctx.save();
      ctx.strokeStyle = "rgba(103, 212, 230, 0.55)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(state.mouseX, state.mouseY, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(148, 238, 252, 0.72)";
      ctx.beginPath();
      ctx.arc(state.mouseX, state.mouseY, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating virtual thumbstick when dragging on touchscreens
    const ts = state.touchStick;
    if (ts.active && ts.moved) {
      const maxR = 52;
      const dx = ts.currX - ts.originX;
      const dy = ts.currY - ts.originY;
      const dist = Math.hypot(dx, dy);
      const clampD = Math.min(dist, maxR);
      const kx = dist > 0.01 ? ts.originX + (dx / dist) * clampD : ts.originX;
      const ky = dist > 0.01 ? ts.originY + (dy / dist) * clampD : ts.originY;
      const boosting = dist > maxR * 0.88;

      ctx.save();
      ctx.fillStyle = "rgba(4, 18, 28, 0.34)";
      ctx.strokeStyle = boosting ? "rgba(240, 168, 84, 0.65)" : "rgba(103, 212, 230, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ts.originX, ts.originY, maxR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = boosting ? "rgba(240, 168, 84, 0.72)" : "rgba(103, 212, 230, 0.62)";
      ctx.beginPath();
      ctx.arc(kx, ky, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Simulation update
  function update(dt) {
    if (window.GalleonScreens && window.GalleonScreens.isFrozen(screens)) {
      if (audio.ctx && audio.thrusterGain) {
        audio.thrusterGain.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.08);
      }
      if (audio.ctx && audio.siphonGain) {
        audio.siphonGain.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.08);
      }
      return 0;
    }
    const motion = prefersReducedMotion ? 0.25 : 1;
    state.time += dt * motion;

    // Smooth pointer & parallax easing
    const ease = 1 - Math.exp(-dt * 4.5);
    state.mouseX += (state.targetMouseX - state.mouseX) * ease;
    state.mouseY += (state.targetMouseY - state.mouseY) * ease;
    state.parallaxX += (state.targetParallaxX - state.parallaxX) * (1 - Math.exp(-dt * 2.5));
    state.parallaxY += (state.targetParallaxY - state.parallaxY) * (1 - Math.exp(-dt * 2.5));

    // Gentle idle drift for searchlight when pointer hasn't moved recently
    if (!state.pointerActive) {
      state.targetMouseX = state.width * (0.52 + Math.sin(state.time * 0.28) * 0.14);
      state.targetMouseY = state.height * (0.48 + Math.cos(state.time * 0.22) * 0.1);
    }

    // Marine snow
    for (const s of entities.snow) {
      s.x += (s.vx + Math.sin(state.time * 0.4 + s.phase) * 0.004) * dt * motion;
      s.y += s.vy * dt * motion;
      if (s.x > 1.03) s.x = -0.03;
      if (s.x < -0.03) s.x = 1.03;
      if (s.y > 1.03) s.y = -0.03;
      s.glow = Math.max(0, s.glow - dt * 1.1);
    }

    // Bubbles
    for (const b of entities.bubbles) {
      b.life += b.speed * dt * motion;
      if (b.life >= 1) b.life -= 1;
    }

    // Compute analog movement input from right-click cruise or touch virtual joystick
    let analogX = 0;
    let analogY = 0;
    let analogBoost = false;

    if (state.mouseCruise) {
      const dx = state.mouseX - diver.x;
      const dy = state.mouseY - diver.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 26) {
        const mag = Math.min(1, (dist - 18) / 140);
        analogX = (dx / dist) * mag;
        analogY = (dy / dist) * mag;
        if (dist > 250) analogBoost = true;
      }
    } else if (state.touchStick.active && state.touchStick.moved) {
      const maxR = 52;
      const dx = state.touchStick.currX - state.touchStick.originX;
      const dy = state.touchStick.currY - state.touchStick.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const mag = Math.min(1, dist / maxR);
        analogX = (dx / dist) * mag;
        analogY = (dy / dist) * mag;
        if (dist > maxR * 0.88) analogBoost = true;
      }
    }

    // Detect which galleon deck section the diver is exploring & handle click-to-swim waypoint
    const tfShip = getShipTransform();
    const hasManualInput =
      state.keys.up ||
      state.keys.down ||
      state.keys.left ||
      state.keys.right ||
      state.mouseCruise ||
      (state.touchStick.active && state.touchStick.moved);

    if (hasManualInput && state.navTargetDeckId) {
      state.navTargetDeckId = null;
    }

    if (state.navTargetDeckId && window.GalleonDecks) {
      const z = window.GalleonDecks.getZoneById(state.navTargetDeckId);
      if (z) {
        const dest = shipToScreen(z.wx, z.wy, tfShip);
        const dx = dest.x - diver.x;
        const dy = dest.y - diver.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 18) {
          const mag = Math.min(1, dist / 95);
          analogX = (dx / dist) * mag;
          analogY = (dy / dist) * mag;
          if (dist > 220) analogBoost = true;
        } else {
          state.navTargetDeckId = null;
        }
      } else {
        state.navTargetDeckId = null;
      }
    }

    // Update player diver character & animations
    window.GalleonPlayer.update(
      diver,
      {
        width: state.width,
        height: state.height,
        keys: state.keys,
        moveX: analogX,
        moveY: analogY,
        boostInput: analogBoost,
        mouseX: state.mouseX,
        mouseY: state.mouseY,
        pointerActive: state.pointerActive,
        shipScale: tfShip.scale,
        getSeabedY,
        onModeAuto: () => syncAnimButtons("auto"),
      },
      dt
    );

    // Update rigging-ballast thermopile mechanisms (drives ship tilt trim & pulleys)
    if (window.GalleonMechanisms) {
      window.GalleonMechanisms.update(mech, dt, state.time);
      if (mech.isBalanced && diver.energy < 1) {
        // Equilibrium bonus: faster thermopile suit recharge while wreck is balanced
        diver.energy = Math.min(1, diver.energy + dt * 0.16);
      }
      if (shipTrimEl) {
        const baseT = levels && levels.current ? levels.current.baseTilt : 0.125;
        const deg = ((baseT + mech.tiltOffset) * 180) / Math.PI;
        const txt = `${deg.toFixed(1)}°`;
        if (shipTrimEl.textContent !== txt) shipTrimEl.textContent = txt;
        shipTrimEl.classList.toggle("is-balanced", mech.isBalanced);
      }
      for (const btn of ballastButtons) {
        const s = window.GalleonMechanisms.getStation(mech, btn.dataset.ballast);
        if (s) btn.classList.toggle("is-balanced", s.target > 0.5 && mech.isBalanced);
      }
    }

    // Update hydrothermal heat sources & interactive cooling ember objects
    if (window.GalleonThermal) {
      window.GalleonThermal.update(thermal, dt, state.time, {
        width: state.width,
        height: state.height,
        parallaxX: state.parallaxX,
        tf: tfShip,
        shipToScreen,
        getSeabedY,
        diver,
        lanternEnabled: state.lanternEnabled,
        equilibrium: mech ? mech.equilibrium : 0,
      });
      if (thermalCountEl) {
        const txt = `${thermal.hotCount}/${thermal.embers.length}`;
        if (thermalCountEl.textContent !== txt) thermalCountEl.textContent = txt;
        thermalCountEl.classList.toggle("is-cold", thermal.hotCount <= 2);
      }
    }

    // Update 2D heat-gradient detection sensor & thermographic field
    if (window.GalleonSensor) {
      window.GalleonSensor.update(sensor, dt, {
        width: state.width,
        height: state.height,
        parallaxX: state.parallaxX,
        tf: tfShip,
        shipToScreen,
        getSeabedY,
        diver,
        lanternEnabled: state.lanternEnabled,
        thermal,
        mech,
        mouseX: state.mouseX,
        mouseY: state.mouseY,
        sonarPulses: state.sonarPulses,
        onThermalTick: playThermalTick,
      });

      if (sensorTempEl) {
        const tStr = `${sensor.diverTemp.toFixed(1)}°C`;
        if (sensorTempEl.textContent !== tStr) sensorTempEl.textContent = tStr;
        const col = window.GalleonSensor.tempToCss(sensor.diverTemp, 0.96);
        sensorTempEl.style.color = col;
        if (sensorMarkerEl) {
          const sLeft = Math.round(
            window.GalleonSensor.tempToNorm(sensor.diverTemp) * 100
          );
          if (sLeft !== domCache.sensorLeft) {
            domCache.sensorLeft = sLeft;
            sensorMarkerEl.style.left = `${sLeft}%`;
          }
        }
        if (sensorArrowEl) {
          const deg = Math.round((sensor.gradAngle * 180) / Math.PI);
          if (deg !== domCache.sensorDeg) {
            domCache.sensorDeg = deg;
            sensorArrowEl.style.transform = `rotate(${deg}deg)`;
          }
          sensorArrowEl.style.opacity = sensor.gradMag > 0.8 ? "1" : "0.28";
          sensorArrowEl.style.color = col;
        }
      }
    }

    // Update heat energy harvesting siphon, stored cell & thermal discharge bursts
    if (window.GalleonHarvest) {
      window.GalleonHarvest.update(harvest, dt, state.time, {
        diver,
        thermal,
        sensor,
        siphonHeld: state.keys.q,
        onFullCharge: playFullChargeChime,
      });

      if (harvestFillEl) {
        const pct = Math.round((harvest.stored / harvest.maxStored) * 100);
        if (pct !== domCache.harvestPct) {
          domCache.harvestPct = pct;
          harvestFillEl.style.width = `${pct}%`;
          if (harvestPctEl) harvestPctEl.textContent = `${pct}%`;
        }
        harvestFillEl.classList.toggle("is-full", pct >= 99);
      }
      if (btnDischarge) {
        btnDischarge.classList.toggle("is-ready", harvest.stored >= 20);
      }
      if (audio.ctx && audio.siphonGain && audio.siphonOsc) {
        const now = audio.ctx.currentTime;
        const activeAmt = state.audioEnabled ? harvest.beamAlpha : 0;
        audio.siphonGain.gain.setTargetAtTime(0.0001 + activeAmt * 0.045, now, 0.08);
        audio.siphonOsc.frequency.setTargetAtTime(
          145 + (harvest.stored / harvest.maxStored) * 200,
          now,
          0.1
        );
      }
    }

    // Update shipboard accumulator storage banks & autosave to localStorage
    if (window.GalleonStorage) {
      window.GalleonStorage.update(storage, dt, {
        diver,
        harvest,
        equilibrium: mech ? mech.equilibrium : 0,
        tf: tfShip,
        screenToShip,
        onAllFull: playFullChargeChime,
      });

      const bStern = window.GalleonStorage.getBank(storage, "stern");
      const bMain = window.GalleonStorage.getBank(storage, "main");
      const bBow = window.GalleonStorage.getBank(storage, "bow");
      if (bankBarStern && bStern) {
        const v = Math.round(bStern.level);
        if (v !== domCache.bankStern) {
          domCache.bankStern = v;
          bankBarStern.style.height = `${v}%`;
        }
      }
      if (bankBarMain && bMain) {
        const v = Math.round(bMain.level);
        if (v !== domCache.bankMain) {
          domCache.bankMain = v;
          bankBarMain.style.height = `${v}%`;
        }
      }
      if (bankBarBow && bBow) {
        const v = Math.round(bBow.level);
        if (v !== domCache.bankBow) {
          domCache.bankBow = v;
          bankBarBow.style.height = `${v}%`;
        }
      }
      if (bankTotalEl) {
        const txt = storage.allFull
          ? "FULL"
          : `${Math.round(storage.totalStored)}/${storage.totalCapacity}`;
        if (bankTotalEl.textContent !== txt) bankTotalEl.textContent = txt;
        bankTotalEl.classList.toggle("is-full", storage.allFull);
      }
    }

    // Update power-gated auxiliary bulkhead doors & interior barriers
    if (window.GalleonDoors) {
      window.GalleonDoors.update(doors, dt, {
        diver,
        storage,
        harvest,
        tf: tfShip,
        screenToShip,
        shipToScreen,
      });
      for (const btn of doorButtons) {
        const d = window.GalleonDoors.getDoor(doors, btn.dataset.door);
        if (!d) continue;
        btn.classList.toggle("is-locked", !d.unlocked && !d.powered && !d.activating);
        btn.classList.toggle("is-ready", !d.unlocked && d.powered && !d.activating);
        btn.classList.toggle("is-activating", d.activating);
        btn.classList.toggle("is-unlocked", d.unlocked);
        btn.classList.toggle("is-open", d.unlocked && d.isOpen);
      }
    }

    // Update rising water-level flood mechanics & bilge pumping
    if (window.GalleonWater) {
      window.GalleonWater.update(water, dt, state.time, {
        width: state.width,
        height: state.height,
        tf: tfShip,
        diver,
        doors,
        thermal,
        harvest,
        storage,
        equilibrium: mech ? mech.equilibrium : 0,
        screenToShip,
        onSurge: () => {
          state.cameraShake = Math.max(state.cameraShake, 0.36);
          playSurgeThump();
          if (window.GalleonObstacles) {
            window.GalleonObstacles.applySurgeRocking(obstacles, 1.0);
          }
          if (window.GalleonHorror) {
            window.GalleonHorror.triggerSurgeScare(horror, audio.ctx, audio.master, state.audioEnabled);
          }
          if (window.GalleonProgress) {
            window.GalleonProgress.recordSurge(progress);
          }
        },
        onDeckFlooded: () => {
          state.cameraShake = Math.max(state.cameraShake, 0.28);
          if (state.audioEnabled) playWoodCreak();
        },
      });
      // Sync individual lower-deck condition chips (H: Cargo Hold, G: Gun Deck, S: Stern)
      const shortStatus = { dry: "DRY", seeping: "SEEP", flooded: "FLOOD", submerged: "SUBM" };
      for (const [id, el, prefix] of [
        ["hold", condHoldEl, "H"],
        ["gundeck", condGundeckEl, "G"],
        ["stern", condSternEl, "S"],
      ]) {
        if (!el || !water.decks[id]) continue;
        const c = water.decks[id];
        const nextText = `${prefix}: ${shortStatus[c.status] || "DRY"}`;
        if (el.lastChild && el.lastChild.textContent !== nextText) {
          el.lastChild.textContent = nextText;
        }
        el.title = `${c.label}: ${Math.round(c.fill * 100)}% (${c.status})`;
        el.className = `cond-chip is-${c.status}`;
      }
      if (floodFillEl && floodPctEl) {
        const pct = Math.round(water.level * 100);
        const isHigh = water.level >= 0.56 && water.level < 0.82;
        const isCrit = water.level >= 0.82;
        if (pct !== domCache.floodPct) {
          domCache.floodPct = pct;
          floodFillEl.style.width = `${pct}%`;
          floodPctEl.textContent = `${pct}%`;
        }
        floodFillEl.classList.toggle("is-high", isHigh);
        floodFillEl.classList.toggle("is-critical", isCrit);
        floodPctEl.classList.toggle("is-high", isHigh);
        floodPctEl.classList.toggle("is-critical", isCrit);
      }
      if (floodTimerEl) {
        const secs = Math.max(1, Math.ceil(water.surgeTimer));
        const txt = water.surgeFlash > 0.35
          ? "SURGE!"
          : water.paused
          ? "HOLD"
          : water.targetLevel >= 1
          ? "MAX"
          : `+${secs}s`;
        if (floodTimerEl.textContent !== txt) floodTimerEl.textContent = txt;
        floodTimerEl.classList.toggle("is-soon", !water.paused && water.targetLevel < 1 && secs <= 3 && water.surgeFlash <= 0.35);
        floodTimerEl.classList.toggle("is-surge", water.surgeFlash > 0.35);
      }
      if (btnFloodPump) {
        btnFloodPump.classList.toggle("active", water.pumping);
        btnFloodPump.setAttribute("aria-pressed", String(water.pumping));
      }
    }

    // Update submerged mechanical control levers
    if (window.GalleonLevers) {
      window.GalleonLevers.update(levers, dt, state.time, {
        diver,
        water,
        tf: tfShip,
        screenToShip,
        shipToScreen,
      });
      for (const btn of leverButtons) {
        const l = window.GalleonLevers.getLever(levers, btn.dataset.lever);
        if (!l) continue;
        btn.classList.toggle("active", l.isOn);
        btn.classList.toggle("is-submerged", l.submerged);
        btn.setAttribute("aria-pressed", String(l.isOn));
      }
    }

    // Update shifting cannon & loose iron ballast obstacles + full collision detection
    if (window.GalleonObstacles) {
      window.GalleonObstacles.update(obstacles, dt, state.time, {
        tf: tfShip,
        width: state.width,
        parallaxX: state.parallaxX,
        diver,
        doors,
        water,
        thermal,
        getSeabedY,
        screenToShip,
        shipToScreen,
        onImpact: (intensity) => {
          state.cameraShake = Math.max(state.cameraShake, 0.16 + intensity * 0.28);
          playLeverClunk(true, intensity > 0.5);
        },
      });
    }

    // Update abyssal horror audio cues, leviathan shadow, wisps, ash & blinking reef eyes
    if (window.GalleonLevels) {
      window.GalleonLevels.update(levels, dt);
    }
    if (window.GalleonHorror) {
      window.GalleonHorror.update(horror, dt, state.time, {
        width: state.width,
        height: state.height,
        water,
        lighting,
        diver,
        lightEnabled: state.lightEnabled,
        audioEnabled: state.audioEnabled,
        audioCtx: audio.ctx,
        audioMaster: audio.master,
      });
    }

    // Update live survival timer & wreck recovery progress HUD
    if (window.GalleonProgress) {
      window.GalleonProgress.update(progress, dt, {
        activeDeckId: state.activeDeckId,
        mech,
        doors,
        storage,
        water,
        onMilestone: () => playFullChargeChime(),
      });

      if (survTimeEl) {
        const tStr = window.GalleonProgress.formatTime(progress.elapsedSec);
        if (survTimeEl.textContent !== tStr) survTimeEl.textContent = tStr;
      }
      if (survBestEl) {
        const bStr = `BEST ${window.GalleonProgress.formatTime(progress.bestSec)}`;
        if (survBestEl.textContent !== bStr) survBestEl.textContent = bStr;
      }
      if (progPctEl) {
        const pStr = `${progress.overallPct}%`;
        if (progPctEl.textContent !== pStr) progPctEl.textContent = pStr;
        progPctEl.classList.toggle("is-complete", progress.overallPct >= 100);
      }
      if (progFillEl && progress.overallPct !== domCache.progPct) {
        domCache.progPct = progress.overallPct;
        progFillEl.style.width = `${progress.overallPct}%`;
      }
      if (progDecksEl) {
        const dStr = `DECK ${progress.decksDone}/5`;
        if (progDecksEl.textContent !== dStr) progDecksEl.textContent = dStr;
        progDecksEl.classList.toggle("is-done", progress.decksDone >= 5);
      }
      if (progValvesEl) {
        const vStr = `TRIM ${progress.valvesDone}/3`;
        if (progValvesEl.textContent !== vStr) progValvesEl.textContent = vStr;
        progValvesEl.classList.toggle("is-done", progress.valvesDone >= 3);
      }
      if (progDoorsEl) {
        const drStr = `DOOR ${progress.doorsDone}/3`;
        if (progDoorsEl.textContent !== drStr) progDoorsEl.textContent = drStr;
        progDoorsEl.classList.toggle("is-done", progress.doorsDone >= 3);
      }
      if (progSurgesEl) {
        const sStr = `SURGE ${progress.surgesSurvived}`;
        if (progSurgesEl.textContent !== sStr) progSurgesEl.textContent = sStr;
      }
      if (milestoneToastEl) {
        const show = progress.bannerTimer > 0 && !state.hudHidden;
        milestoneToastEl.classList.toggle("hidden", !show);
        if (show && milestoneToastEl.textContent !== progress.bannerText) {
          milestoneToastEl.textContent = progress.bannerText;
        }
      }
      if (progress.overallPct >= 100 && window.GalleonLevels) {
        window.GalleonLevels.markCompleted(levels, levels.current.id);
        syncLevelButtons();
        if (btnNextLevel) {
          btnNextLevel.classList.toggle("hidden", levels.currentIndex >= levels.levels.length - 1);
        }
        if (screenUI && !screens.victoryDismissed && screens.mode === "playing") {
          clearInputs();
          playFullChargeChime();
          screenUI.show("victory", getScreenSnap());
        }
      }
      if (
        water &&
        water.level >= 0.995 &&
        !water.paused &&
        screenUI &&
        !screens.failureTriggered &&
        screens.mode === "playing"
      ) {
        screens.failureTriggered = true;
        clearInputs();
        if (state.audioEnabled) playWoodCreak();
        if (window.GalleonHorror) {
          window.GalleonHorror.triggerSurgeScare(horror, audio.ctx, audio.master, state.audioEnabled);
        }
        screenUI.show("failure", getScreenSnap());
      }
    }

    // Update active deck zone & smoothly cross-fade cutaway hull interior
    if (window.GalleonDecks) {
      const diverLocal = screenToShip(diver.x, diver.y, tfShip);
      const zone = window.GalleonDecks.getZoneAt(diverLocal.x, diverLocal.y);
      const nextId = zone ? zone.id : null;
      if (nextId !== state.activeDeckId) {
        state.activeDeckId = nextId;
        for (const btn of deckButtons) {
          btn.classList.toggle("active", btn.dataset.deck === nextId);
        }
        if (deckZoneLabelEl && zoneSepEl) {
          deckZoneLabelEl.textContent = zone ? zone.label.toUpperCase() : "";
          zoneSepEl.classList.toggle("hidden", !zone);
        }
      }
      const wantsInterior = state.cutawayEnabled || Boolean(zone && zone.interior);
      const targetAlpha = wantsInterior ? 1 : 0;
      state.interiorAlpha += (targetAlpha - state.interiorAlpha) * (1 - Math.exp(-dt * 4.2));
    }

    // Blend diver world position gently into wreck parallax for expansive 3D feel
    const diverPx = (diver.x / state.width - 0.5) * 2;
    const diverPy = (diver.y / state.height - 0.5) * 2;
    state.targetParallaxX = state.pointerActive
      ? (state.mouseX / state.width - 0.5) * 1.15 + diverPx * 0.85
      : diverPx * 1.1;
    state.targetParallaxY = state.pointerActive
      ? (state.mouseY / state.height - 0.5) * 1.1 + diverPy * 0.7
      : diverPy * 0.9;

    // Decay subtle surge camera impulse shake
    state.cameraShake = Math.max(0, state.cameraShake - dt * 3.2);

    // Modulate hydro-jet thruster audio rush smoothly with boost/surge intensity
    if (audio.ctx && audio.thrusterGain && audio.thrusterFilter && state.audioEnabled) {
      const now = audio.ctx.currentTime;
      const thrust = Math.min(1, diver.dashWeight + (diver.surgeTimer > 0 ? 0.5 : 0));
      audio.thrusterGain.gain.setTargetAtTime(0.0001 + thrust * 0.22, now, 0.06);
      audio.thrusterFilter.frequency.setTargetAtTime(160 + thrust * 280, now, 0.08);
    } else if (audio.ctx && audio.thrusterGain) {
      audio.thrusterGain.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.1);
    }

    // Sync live abyssal depth readout offset by active ship level
    if (diverDepthEl) {
      const baseD = levels && levels.current ? levels.current.baseDepth : 412;
      const depthM = Math.round(baseD - 20 + (diver.y / Math.max(1, state.height)) * 30);
      const depthStr = String(depthM);
      if (diverDepthEl.textContent !== depthStr) {
        diverDepthEl.textContent = depthStr;
      }
    }

    // Sync HUD diver animation state badge & thermopile energy bar
    if (playerStateEl) {
      const label = diver.state === "dash" ? "BOOST" : diver.state.toUpperCase();
      if (playerStateEl.textContent !== label) {
        playerStateEl.textContent = label;
      }
      playerStateEl.classList.toggle("is-dash", diver.state === "dash");
    }
    if (playerEnergyEl) {
      const ePct = Math.round(diver.energy * 100);
      if (ePct !== domCache.energyPct) {
        domCache.energyPct = ePct;
        playerEnergyEl.style.width = `${ePct}%`;
      }
      playerEnergyEl.classList.toggle("is-exhausted", diver.exhausted);
    }

    // Fish school
    const pmx = state.mouseX / state.width;
    const pmy = state.mouseY / state.height;
    const dvx = diver.x / state.width;
    const dvy = diver.y / state.height;
    for (const f of entities.fish) {
      // Gentle steering away from active pointer
      if (state.pointerActive) {
        const dx = f.x - pmx;
        const dy = f.y - pmy;
        const d = Math.hypot(dx, dy);
        if (d < 0.12 && d > 0.001) {
          f.vx += (dx / d) * 0.09 * dt;
          f.vy += (dy / d) * 0.07 * dt;
        }
      }
      // Scatter gracefully when player swims close
      const dxD = f.x - dvx;
      const dyD = f.y - dvy;
      const dD = Math.hypot(dxD, dyD);
      if (dD < 0.14 && dD > 0.001) {
        f.vx += (dxD / dD) * 0.16 * dt;
        f.vy += (dyD / dD) * 0.12 * dt;
      }
      // Relax back to calm rightward school drift
      f.vx += (0.022 - f.vx) * 0.6 * dt;
      f.vy += (Math.sin(state.time * 0.7 + f.phase) * 0.008 - f.vy) * 0.8 * dt;
      f.x += f.vx * dt * motion;
      f.y += f.vy * dt * motion;
      if (f.x > 1.12) {
        f.x = -0.12;
        f.y = 0.18 + Math.random() * 0.34;
      }
      if (f.x < -0.15) f.x = 1.1;
    }

    // Manta ray
    entities.manta.x += entities.manta.speed * dt * motion;
    if (entities.manta.x > 1.25) {
      entities.manta.x = -0.25;
      entities.manta.y = 0.16 + Math.random() * 0.24;
    }

    // Jellyfish gentle pulse ascent
    for (const j of entities.jellies) {
      const pulse = Math.max(0, Math.sin(state.time * 1.45 + j.phase));
      j.y -= j.speed * (0.4 + pulse * 1.1) * dt * motion;
      if (j.y < -0.12) {
        j.y = 0.88;
        j.x = 0.08 + Math.random() * 0.84;
      }
    }

    // Sonar pulses & bioluminescent particle excitation
    let sonarBoost = 0;
    const tf = getShipTransform();
    for (let i = state.sonarPulses.length - 1; i >= 0; i--) {
      const p = state.sonarPulses[i];
      p.radius += Math.max(260, state.width * 0.38) * dt;
      p.alpha = Math.max(0, 1 - p.radius / p.maxRadius);

      // Highlight galleon rim when ring crosses ship center
      const dShip = Math.hypot(tf.cx - p.x, tf.cy - p.y);
      if (Math.abs(dShip - p.radius) < 110) {
        sonarBoost = Math.max(sonarBoost, p.alpha);
      }

      // Excite nearby marine snow particles
      for (const s of entities.snow) {
        if (!s.biolum) continue;
        const d = Math.hypot(s.x * state.width - p.x, s.y * state.height - p.y);
        if (Math.abs(d - p.radius) < 28) {
          s.glow = Math.max(s.glow, p.alpha * 0.9);
        }
      }

      if (p.radius >= p.maxRadius) {
        state.sonarPulses.splice(i, 1);
      }
    }

    return sonarBoost;
  }

  function render(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - state.lastFrame) / 1000));
    state.lastFrame = now;

    const sonarBoost = update(dt);
    const t = state.time;

    ctx.save();
    if (state.cameraShake > 0.01) {
      const amt = state.cameraShake * 4.5;
      ctx.translate((Math.random() - 0.5) * amt, (Math.random() - 0.5) * amt);
    }

    drawAbyssBackdrop(t);
    drawGodRays(t);
    drawDistantReef(t);
    if (window.GalleonHorror) {
      window.GalleonHorror.drawBackground(ctx, horror, t, state.width, state.height);
    }
    drawFishSchool(t, 0.5);
    drawKelpCluster(entities.kelpBack, t, 0.6);
    drawGalleon(t, sonarBoost);
    drawFishSchool(t, 0.85);
    drawJellyfish(t);
    drawSeabedForeground(t);
    // Sync lantern blackout into thermal brazier & cutscene interior glow
    const lanternLiveRender =
      state.lanternEnabled &&
      !(horror && horror.lanternCutout > 0.08 && Math.sin(t * 42) > 0);
    if (window.GalleonThermal) {
      window.GalleonThermal.draw(ctx, thermal, t, {
        width: state.width,
        parallaxX: state.parallaxX,
        tf: getShipTransform(),
        shipToScreen,
        getSeabedY,
        diver,
        lanternEnabled: lanternLiveRender,
      });
    }
    if (window.GalleonWater) {
      window.GalleonWater.draw(ctx, water, t, {
        width: state.width,
        height: state.height,
        tf: getShipTransform(),
      });
    }
    window.GalleonPlayer.draw(ctx, diver, {
      shipScale: getShipTransform().scale,
      lightEnabled: state.lightEnabled,
    });
    if (window.GalleonHarvest) {
      window.GalleonHarvest.draw(ctx, harvest, t, { diver });
    }
    if (window.GalleonStorage) {
      window.GalleonStorage.drawEffects(ctx, storage);
    }
    drawKelpCluster(entities.kelpFront, t, 1.0);
    drawBubblesAndSnow(t);
    drawSearchlightAndSonar();
    if (window.GalleonLighting) {
      window.GalleonLighting.draw(ctx, lighting, t, {
        width: state.width,
        height: state.height,
        tf: getShipTransform(),
        diver,
        lightEnabled: state.lightEnabled,
        lanternEnabled: state.lanternEnabled && !(horror && horror.lanternCutout > 0.1 && Math.sin(t * 42) > 0),
        thermal,
        mech,
        storage,
        water,
        sensor,
        harvest,
        sonarPulses: state.sonarPulses,
        shipToScreen,
        getSeabedY,
        parallaxX: state.parallaxX,
        interiorAlpha: state.interiorAlpha,
        mouseX: state.mouseX,
        mouseY: state.mouseY,
      });
    }
    if (window.GalleonHorror) {
      window.GalleonHorror.drawForeground(ctx, horror, t, {
        width: state.width,
        height: state.height,
        tf: getShipTransform(),
        shipToScreen,
      });
    }
    if (window.GalleonSensor) {
      window.GalleonSensor.draw(ctx, sensor, t, {
        width: state.width,
        height: state.height,
        diver,
        mouseX: state.mouseX,
        mouseY: state.mouseY,
        pointerActive: state.pointerActive,
      });
    }
    if (window.GalleonLevels) {
      window.GalleonLevels.drawOverlay(ctx, levels, state.width, state.height);
    }
    ctx.restore();

    requestAnimationFrame(render);
  }

  // Event listeners
  window.addEventListener("resize", resize);

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    state.pointerActive = true;
    state.targetMouseX = e.clientX;
    state.targetMouseY = e.clientY;
  });

  window.addEventListener("pointerleave", () => {
    state.pointerActive = false;
    state.mouseCruise = false;
  });

  // Suppress browser context menu on canvas so right-click hold can steer diver smoothly
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") {
      const ts = state.touchStick;
      ts.active = true;
      ts.id = e.pointerId;
      ts.originX = e.clientX;
      ts.originY = e.clientY;
      ts.currX = e.clientX;
      ts.currY = e.clientY;
      ts.moved = false;
      state.pointerActive = true;
      state.targetMouseX = e.clientX;
      state.targetMouseY = e.clientY;
      return;
    }

    if (e.button === 2 || e.button === 1) {
      state.mouseCruise = true;
      state.pointerActive = true;
      state.targetMouseX = e.clientX;
      state.targetMouseY = e.clientY;
      return;
    }

    // Allow left-clicking directly on any glowing rigging-ballast valve
    if (window.GalleonMechanisms) {
      const clickLocal = screenToShip(e.clientX, e.clientY, getShipTransform());
      const hit = window.GalleonMechanisms.toggleNearest(
        mech,
        clickLocal.x,
        clickLocal.y,
        34,
        onMechEvent
      );
      if (hit) return;

      // Allow left-clicking directly on any shipboard capacitor bank to store/draw
      if (window.GalleonStorage) {
        const bank = window.GalleonStorage.getNearestBank(storage, clickLocal.x, clickLocal.y, 28);
        if (bank) {
          if (harvest.stored >= 12 && bank.level < bank.max - 1) {
            doBankStore(bank);
          } else {
            doBankDraw(bank);
          }
          return;
        }
      }

      // Allow left-clicking directly on any auxiliary bulkhead door
      if (window.GalleonDoors) {
        const door = window.GalleonDoors.getNearestDoor(doors, clickLocal.x, clickLocal.y, 26);
        if (door) {
          window.GalleonDoors.interactDoor(doors, door, storage, harvest, onDoorEvent);
          return;
        }
      }

      // Allow left-clicking directly on any submerged control lever
      if (window.GalleonLevers) {
        const lv = window.GalleonLevers.getNearestLever(levers, clickLocal.x, clickLocal.y, 26);
        if (lv) {
          window.GalleonLevers.pull(levers, lv, onLeverPull);
          return;
        }
      }
    }

    // Allow left-clicking directly on any cooling ember to stoke & nudge it
    if (window.GalleonThermal) {
      const stoked = window.GalleonThermal.stokeAt(thermal, e.clientX, e.clientY, 26);
      if (stoked) {
        playEmberStoke();
        return;
      }
    }

    triggerSonar(diver.x + diver.flipScale * 14, diver.y - 10);
  });

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "touch") return;
    const ts = state.touchStick;
    if (!ts.active || ts.id !== e.pointerId) return;
    ts.currX = e.clientX;
    ts.currY = e.clientY;
    if (Math.hypot(ts.currX - ts.originX, ts.currY - ts.originY) > 10) {
      ts.moved = true;
    }
    state.targetMouseX = e.clientX;
    state.targetMouseY = e.clientY;
  });

  function endPointerControl(e) {
    if (e.pointerType === "touch") {
      const ts = state.touchStick;
      if (ts.active && ts.id === e.pointerId) {
        if (!ts.moved) {
          // Quick tap triggers sonar pulse
          triggerSonar(diver.x + diver.flipScale * 14, diver.y - 10);
        }
        ts.active = false;
        ts.id = null;
        ts.moved = false;
      }
    } else if (e.button === 2 || e.button === 1) {
      state.mouseCruise = false;
    }
  }

  window.addEventListener("pointerup", endPointerControl);
  window.addEventListener("pointercancel", endPointerControl);

  function syncAnimButtons(mode) {
    for (const btn of animButtons) {
      const isMatch = btn.dataset.anim === mode;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", String(isMatch));
    }
  }

  for (const btn of animButtons) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.anim;
      diver.previewMode = mode;
      syncAnimButtons(mode);
    });
  }

  if (btnSlowMo) {
    btnSlowMo.addEventListener("click", () => {
      diver.slowMo = !diver.slowMo;
      btnSlowMo.classList.toggle("active", diver.slowMo);
      btnSlowMo.setAttribute("aria-pressed", String(diver.slowMo));
    });
  }

  btnLight.addEventListener("click", () => {
    state.lightEnabled = !state.lightEnabled;
    btnLight.classList.toggle("active", state.lightEnabled);
    btnLight.setAttribute("aria-pressed", String(state.lightEnabled));
  });

  btnLantern.addEventListener("click", () => {
    state.lanternEnabled = !state.lanternEnabled;
    btnLantern.classList.toggle("active", state.lanternEnabled);
    btnLantern.setAttribute("aria-pressed", String(state.lanternEnabled));
  });

  if (btnCutaway) {
    btnCutaway.addEventListener("click", () => {
      state.cutawayEnabled = !state.cutawayEnabled;
      btnCutaway.classList.toggle("active", state.cutawayEnabled);
      btnCutaway.setAttribute("aria-pressed", String(state.cutawayEnabled));
    });
  }

  if (btnThermal) {
    btnThermal.addEventListener("click", () => {
      sensor.enabled = !sensor.enabled;
      btnThermal.classList.toggle("active", sensor.enabled);
      btnThermal.setAttribute("aria-pressed", String(sensor.enabled));
    });
  }

  if (btnFog) {
    const fogLabels = { moody: "Fog: Moody", abyss: "Fog: Abyss", clear: "Fog: Clear" };
    btnFog.addEventListener("click", () => {
      const mode = window.GalleonLighting.cycleMode(lighting);
      const dot = btnFog.querySelector(".dot");
      if (btnFog.lastChild) {
        btnFog.lastChild.textContent = fogLabels[mode] || "Fog: Moody";
      }
      btnFog.classList.toggle("active", mode !== "clear");
      if (dot) dot.style.opacity = mode === "clear" ? "0.45" : "1";
    });
  }

  if (btnStoke) {
    btnStoke.addEventListener("click", () => {
      window.GalleonThermal.stokeAll(thermal);
      playEmberStoke();
    });
  }

  if (btnHarvest) {
    btnHarvest.addEventListener("click", () => {
      harvest.autoHarvest = !harvest.autoHarvest;
      btnHarvest.classList.toggle("active", harvest.autoHarvest);
      btnHarvest.setAttribute("aria-pressed", String(harvest.autoHarvest));
    });
  }

  if (btnDischarge) {
    btnDischarge.addEventListener("click", () => {
      fireThermalDischarge();
    });
  }

  if (btnBankStore) {
    btnBankStore.addEventListener("click", () => {
      doBankStore();
    });
  }

  if (btnBankDraw) {
    btnBankDraw.addEventListener("click", () => {
      doBankDraw();
    });
  }

  for (const btn of doorButtons) {
    btn.addEventListener("click", () => {
      const d = window.GalleonDoors.getDoor(doors, btn.dataset.door);
      if (d) window.GalleonDoors.interactDoor(doors, d, storage, harvest, onDoorEvent);
    });
  }

  if (btnFloodPause) {
    btnFloodPause.addEventListener("click", () => {
      water.paused = !water.paused;
      btnFloodPause.classList.toggle("active", water.paused);
      btnFloodPause.setAttribute("aria-pressed", String(water.paused));
      btnFloodPause.textContent = water.paused ? "Resume" : "Pause";
    });
  }

  if (btnFloodPump) {
    btnFloodPump.addEventListener("click", () => {
      water.pumping = !water.pumping;
      btnFloodPump.classList.toggle("active", water.pumping);
      btnFloodPump.setAttribute("aria-pressed", String(water.pumping));
    });
  }

  for (const btn of leverButtons) {
    btn.addEventListener("click", () => {
      const l = window.GalleonLevers.getLever(levers, btn.dataset.lever);
      if (l) window.GalleonLevers.pull(levers, l, onLeverPull);
    });
  }

  function syncLevelButtons() {
    for (const btn of levelButtons) {
      const idx = Number(btn.dataset.level);
      const lvl = window.GalleonLevels.getLevel(levels, idx);
      btn.classList.toggle("active", idx === levels.currentIndex);
      btn.classList.toggle("is-cleared", Boolean(lvl && levels.completed[lvl.id]));
    }
  }

  function loadShipLevel(idx) {
    if (!window.GalleonLevels) return;
    const lvl = window.GalleonLevels.applyLevel(levels, idx, {
      water,
      lighting,
      thermal,
      harvest,
      storage,
      doors,
      mech,
      obstacles,
      progress,
      diver,
      width: state.width,
      height: state.height,
    });
    if (wreckTitleEl) wreckTitleEl.textContent = lvl.name;
    if (levelZoneEl) levelZoneEl.textContent = lvl.subtitle;
    if (btnFog && btnFog.lastChild) {
      const fogLabels = { moody: "Fog: Moody", abyss: "Fog: Abyss", clear: "Fog: Clear" };
      btnFog.lastChild.textContent = fogLabels[lvl.fogMode] || "Fog: Moody";
      btnFog.classList.toggle("active", lvl.fogMode !== "clear");
    }
    if (btnFloodPause) {
      btnFloodPause.classList.remove("active");
      btnFloodPause.setAttribute("aria-pressed", "false");
      btnFloodPause.textContent = "Pause";
    }
    if (btnFloodPump) {
      btnFloodPump.classList.remove("active");
      btnFloodPump.setAttribute("aria-pressed", "false");
    }
    // Reset DOM cache so all gauges repaint cleanly for the new wreck
    domCache.energyPct = -1;
    domCache.sensorLeft = -1;
    domCache.sensorDeg = -999;
    domCache.harvestPct = -1;
    domCache.bankStern = -1;
    domCache.bankMain = -1;
    domCache.bankBow = -1;
    domCache.floodPct = -1;
    domCache.progPct = -1;
    if (btnNextLevel) btnNextLevel.classList.add("hidden");
    if (screenUI) screenUI.resetFlags();
    clearInputs();
    syncLevelButtons();
    syncBallastButtons();
    syncAnimButtons("auto");
    playFullChargeChime();
  }

  function getScreenSnap() {
    return {
      level: levels.current,
      levels,
      progress,
      water,
      audioEnabled: state.audioEnabled,
    };
  }

  screenUI = window.GalleonScreens.initDOM(screens, {
    onRestart: () => loadShipLevel(levels.currentIndex),
    onSelectLevel: (idx) => loadShipLevel(idx),
    onNextLevel: () => {
      if (levels.currentIndex < levels.levels.length - 1) {
        loadShipLevel(levels.currentIndex + 1);
      }
    },
    onToggleAudio: () => btnAudio.click(),
  });

  if (btnPause) {
    btnPause.addEventListener("click", () => {
      if (screens.mode === "playing") {
        clearInputs();
        screenUI.show("paused", getScreenSnap());
      } else if (screens.mode === "paused" || screens.mode === "restart") {
        screenUI.hide();
      }
    });
  }

  for (const btn of levelButtons) {
    btn.addEventListener("click", () => loadShipLevel(Number(btn.dataset.level)));
  }

  if (btnNextLevel) {
    btnNextLevel.addEventListener("click", () => {
      if (levels.currentIndex < levels.levels.length - 1) {
        loadShipLevel(levels.currentIndex + 1);
      }
    });
  }

  // Apply persisted last-selected level visuals silently at boot
  if (levels && levels.current) {
    if (wreckTitleEl) wreckTitleEl.textContent = levels.current.name;
    if (levelZoneEl) levelZoneEl.textContent = levels.current.subtitle;
    water.surgeIntervalOverride = levels.current.surgeInterval;
    water.surgeStepOverride = levels.current.surgeStep;
    obstacles.speedMult = levels.current.obstacleSpeed;
    syncLevelButtons();
  }

  if (btnRunReset) {
    btnRunReset.addEventListener("click", () => {
      if (screenUI) {
        screenUI.show("restart", getScreenSnap());
      } else {
        loadShipLevel(levels.currentIndex);
      }
    });
  }

  for (const btn of ballastButtons) {
    btn.addEventListener("click", () => {
      window.GalleonMechanisms.toggle(mech, btn.dataset.ballast, onMechEvent);
    });
  }

  for (const btn of deckButtons) {
    btn.addEventListener("click", () => {
      const deckId = btn.dataset.deck;
      const z = window.GalleonDecks && window.GalleonDecks.getZoneById(deckId);
      if (!z) return;
      diver.previewMode = "auto";
      syncAnimButtons("auto");
      state.navTargetDeckId = deckId;
      // Gently pulse deck interior visibility when selecting an interior room
      if (z.interior && !state.cutawayEnabled) {
        state.interiorAlpha = Math.max(state.interiorAlpha, 0.25);
      }
      // Subtle sonar cue on arriving deck jump
      const tf = getShipTransform();
      const dest = shipToScreen(z.wx, z.wy, tf);
      state.sonarPulses.push({
        x: dest.x,
        y: dest.y,
        radius: 8,
        maxRadius: 150,
        alpha: 0.55,
      });
    });
  }

  btnAudio.addEventListener("click", () => {
    state.audioEnabled = !state.audioEnabled;
    btnAudio.classList.toggle("active", state.audioEnabled);
    btnAudio.setAttribute("aria-pressed", String(state.audioEnabled));
    if (state.audioEnabled) {
      startAudio();
    } else {
      stopAudio();
    }
  });

  btnSonar.addEventListener("click", () => {
    triggerSonar(diver.x + diver.flipScale * 14, diver.y - 10);
  });

  function toggleLegend(open) {
    state.legendOpen = typeof open === "boolean" ? open : !state.legendOpen;
    if (hudLegend) hudLegend.classList.toggle("hidden", !state.legendOpen);
    if (btnHelp) {
      btnHelp.classList.toggle("active", state.legendOpen);
      btnHelp.setAttribute("aria-expanded", String(state.legendOpen));
    }
  }

  if (btnHelp) {
    btnHelp.addEventListener("click", () => toggleLegend());
  }

  function toggleHud(hide) {
    state.hudHidden = typeof hide === "boolean" ? hide : !state.hudHidden;
    hudTitle.classList.toggle("hidden", state.hudHidden);
    hudControls.classList.toggle("hidden", state.hudHidden);
    if (hudDecks) hudDecks.classList.toggle("hidden", state.hudHidden);
    if (hudProgress) hudProgress.classList.toggle("hidden", state.hudHidden);
    if (hudLevels) hudLevels.classList.toggle("hidden", state.hudHidden);
    if (hudAnim) hudAnim.classList.toggle("hidden", state.hudHidden);
    if (hudLegend && state.hudHidden) hudLegend.classList.add("hidden");
    else if (hudLegend && state.legendOpen) hudLegend.classList.remove("hidden");
    btnShowHud.classList.toggle("hidden", !state.hudHidden);
  }

  btnHide.addEventListener("click", () => toggleHud(true));
  btnShowHud.addEventListener("click", () => toggleHud(false));

  function tryDoubleTapSurge(dirKey, dx, dy) {
    const now = performance.now();
    const prev = state.lastKeyTap[dirKey] || 0;
    state.lastKeyTap[dirKey] = now;
    if (now - prev <= 260) {
      state.lastKeyTap[dirKey] = 0;
      const fired = window.GalleonPlayer.triggerSurge(diver, dx, dy);
      if (fired) {
        state.cameraShake = 0.65;
        playSurgeThump();
        syncAnimButtons("auto");
      }
    }
  }

  function handleKeyChange(e, pressed) {
    const k = e.key.toLowerCase();
    const isFresh = pressed && !e.repeat;
    if (k === "w" || k === "arrowup") {
      state.keys.up = pressed;
      if (k === "arrowup") e.preventDefault();
      if (isFresh) tryDoubleTapSurge("up", 0, -1);
    } else if (k === "s" || k === "arrowdown") {
      state.keys.down = pressed;
      if (k === "arrowdown") e.preventDefault();
      if (isFresh) tryDoubleTapSurge("down", 0, 1);
    } else if (k === "a" || k === "arrowleft") {
      state.keys.left = pressed;
      if (k === "arrowleft") e.preventDefault();
      if (isFresh) tryDoubleTapSurge("left", -1, 0);
    } else if (k === "d" || k === "arrowright") {
      state.keys.right = pressed;
      if (k === "arrowright") e.preventDefault();
      if (isFresh) tryDoubleTapSurge("right", 1, 0);
    } else if (e.key === "Shift") {
      state.keys.shift = pressed;
    } else if (k === "q") {
      state.keys.q = pressed;
    }
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && screenUI) {
      e.preventDefault();
      if (screens.mode === "playing") {
        clearInputs();
        screenUI.show("paused", getScreenSnap());
      } else if (screens.mode === "paused" || screens.mode === "restart") {
        screenUI.hide();
      }
      return;
    }
    if (window.GalleonScreens && window.GalleonScreens.isFrozen(screens)) {
      return;
    }
    handleKeyChange(e, true);
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === "h") {
      toggleHud();
    } else if (k === "f") {
      btnLight.click();
    } else if (k === "l") {
      btnLantern.click();
    } else if (k === "c") {
      if (btnCutaway) btnCutaway.click();
    } else if (k === "t") {
      if (btnThermal) btnThermal.click();
    } else if (k === "o") {
      if (btnFog) btnFog.click();
    } else if (k === "x") {
      fireThermalDischarge();
    } else if (k === "g") {
      doBankStore();
    } else if (k === "v") {
      doBankDraw();
    } else if (k === "p") {
      if (btnFloodPump) btnFloodPump.click();
    } else if (k === "b") {
      if (window.GalleonObstacles) {
        obstacles.debugBounds = !obstacles.debugBounds;
      }
    } else if (k === "r") {
      state.navTargetDeckId = null;
      window.GalleonPlayer.reset(diver, state.width * 0.28, state.height * 0.5);
      syncAnimButtons("auto");
    } else if (k === "?" || k === "/") {
      toggleLegend();
    } else if (k === "e") {
      // Context-smart [E]: pick physically CLOSEST interactive (valve, door, or lever)
      const dLocal = screenToShip(diver.x, diver.y, getShipTransform());
      let bestKind = null;
      let bestObj = null;
      let bestDist = Infinity;

      if (window.GalleonMechanisms) {
        const v = window.GalleonMechanisms.getNearest(mech, dLocal.x, dLocal.y, 68);
        if (v) {
          const d = Math.hypot(dLocal.x - v.valve.x, dLocal.y - v.valve.y);
          if (d < bestDist) {
            bestDist = d;
            bestKind = "valve";
            bestObj = v;
          }
        }
      }
      if (window.GalleonDoors) {
        const dr = window.GalleonDoors.getNearestDoor(doors, dLocal.x, dLocal.y, 68);
        if (dr) {
          const d = Math.hypot(dLocal.x - dr.lx, dLocal.y - dr.ly);
          if (d < bestDist) {
            bestDist = d;
            bestKind = "door";
            bestObj = dr;
          }
        }
      }
      if (window.GalleonLevers) {
        const lv = window.GalleonLevers.getNearestLever(levers, dLocal.x, dLocal.y, 60);
        if (lv) {
          const d = Math.hypot(dLocal.x - lv.lx, dLocal.y - (lv.ly - 10));
          if (d < bestDist) {
            bestDist = d;
            bestKind = "lever";
            bestObj = lv;
          }
        }
      }

      if (bestKind === "valve" && bestObj) {
        const toggled = window.GalleonMechanisms.toggle(mech, bestObj.id, onMechEvent);
        if (toggled && window.GalleonHarvest && window.GalleonHarvest.spendCharge(harvest, 25)) {
          toggled.charge = Math.max(toggled.charge, toggled.target > 0.5 ? 0.68 : 0.2);
          toggled.ventTimer = 0.9;
        }
        return;
      }
      if (bestKind === "door" && bestObj) {
        window.GalleonDoors.interactDoor(doors, bestObj, storage, harvest, onDoorEvent);
        return;
      }
      if (bestKind === "lever" && bestObj) {
        window.GalleonLevers.pull(levers, bestObj, onLeverPull);
        return;
      }

      if (window.GalleonThermal) {
        const nearEmber = window.GalleonThermal.getNearestEmber(thermal, diver.x, diver.y, 96);
        if (nearEmber) {
          const paid = window.GalleonHarvest && window.GalleonHarvest.spendCharge(harvest, 18);
          window.GalleonThermal.stokeAt(thermal, nearEmber.x, nearEmber.y, paid ? 60 : 32);
          if (paid) {
            window.GalleonThermal.stokeAt(thermal, nearEmber.x, nearEmber.y, 60);
          }
          playEmberStoke();
          return;
        }
      }
      triggerSonar(diver.x + diver.flipScale * 14, diver.y - 10);
    } else if (e.key === " ") {
      e.preventDefault();
      triggerSonar(diver.x + diver.flipScale * 14, diver.y - 10);
    }
  });

  window.addEventListener("keyup", (e) => {
    handleKeyChange(e, false);
  });

  window.addEventListener("blur", clearInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearInputs();
    } else {
      state.lastFrame = performance.now();
    }
  });

  // Boot
  resize();
  initEntities();
  requestAnimationFrame(render);
})();
