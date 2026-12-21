"use strict";

/**
 * GalleonLevels — Four Distinct Sunken Ship Exploration Levels.
 *
 * Each wreck features its own:
 *   - Vessel name, depth zone, & atmospheric color-grade tint
 *   - Starting floodwater level & 10s-based surge interval
 *   - Visibility fog preset ("moody" | "abyss" | "clear")
 *   - Starting bank reserve, diver CELL, cooling rate & obstacle intensity
 *   - Per-level completion tracking persisted in localStorage
 */
window.GalleonLevels = (() => {
  const STORAGE_KEY = "galleon-thermopile-levels-v1";

  const LEVELS = [
    {
      index: 0,
      id: "santa-vera",
      numeral: "I",
      name: "Santa Vera",
      subtitle: "TWILIGHT SHELF",
      baseDepth: 412,
      startFlood: 0.18,
      surgeInterval: 12.0,
      surgeStep: 0.1,
      fogMode: "moody",
      baseTilt: 0.115,
      obstacleSpeed: 0.85,
      emberCoolMult: 0.9,
      startCell: 35,
      startBanks: { stern: 26, main: 40, bow: 18 },
      tint: "rgba(10, 56, 72, 0.08)",
      accent: "#67d4e6",
    },
    {
      index: 1,
      id: "coldharbor",
      numeral: "II",
      name: "HMS Coldharbor",
      subtitle: "MIDNIGHT RIDGE",
      baseDepth: 580,
      startFlood: 0.3,
      surgeInterval: 10.0,
      surgeStep: 0.12,
      fogMode: "moody",
      baseTilt: 0.135,
      obstacleSpeed: 1.08,
      emberCoolMult: 1.15,
      startCell: 25,
      startBanks: { stern: 18, main: 28, bow: 12 },
      tint: "rgba(12, 26, 62, 0.18)",
      accent: "#78b4f0",
    },
    {
      index: 2,
      id: "valkyrie",
      numeral: "III",
      name: "Valkyrie of Ash",
      subtitle: "SULFUR TRENCH",
      baseDepth: 790,
      startFlood: 0.42,
      surgeInterval: 8.5,
      surgeStep: 0.13,
      fogMode: "abyss",
      baseTilt: 0.15,
      obstacleSpeed: 1.28,
      emberCoolMult: 1.35,
      startCell: 22,
      startBanks: { stern: 14, main: 20, bow: 10 },
      tint: "rgba(68, 24, 16, 0.16)",
      accent: "#f29d58",
    },
    {
      index: 3,
      id: "meridian",
      numeral: "IV",
      name: "Black Meridian",
      subtitle: "HADAL FLOOR",
      baseDepth: 1040,
      startFlood: 0.52,
      surgeInterval: 7.0,
      surgeStep: 0.14,
      fogMode: "abyss",
      baseTilt: 0.168,
      obstacleSpeed: 1.45,
      emberCoolMult: 1.55,
      startCell: 20,
      startBanks: { stern: 8, main: 12, bow: 4 },
      tint: "rgba(32, 16, 48, 0.24)",
      accent: "#c494f4",
    },
  ];

  function loadProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { completed: {}, lastLevel: 0 };
      const p = JSON.parse(raw);
      return {
        completed: p && typeof p.completed === "object" ? p.completed : {},
        lastLevel: typeof p.lastLevel === "number" ? p.lastLevel : 0,
      };
    } catch {
      return { completed: {}, lastLevel: 0 };
    }
  }

  function saveProgress(ls) {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          completed: ls.completed,
          lastLevel: ls.currentIndex,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  function createState() {
    const saved = loadProgress();
    const startIdx = Math.max(0, Math.min(LEVELS.length - 1, saved.lastLevel || 0));
    return {
      levels: LEVELS,
      currentIndex: startIdx,
      current: LEVELS[startIdx],
      completed: saved.completed,
      transitionAlpha: 0, // brief smooth depth fade when switching wrecks
    };
  }

  function getLevel(ls, index) {
    return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, index))];
  }

  function markCompleted(ls, levelId) {
    if (!ls.completed[levelId]) {
      ls.completed[levelId] = true;
      saveProgress(ls);
    }
  }

  /**
   * Applies the chosen ship level across all connected simulation modules.
   */
  function applyLevel(ls, index, ctxObjs) {
    const lvl = getLevel(ls, index);
    ls.currentIndex = lvl.index;
    ls.current = lvl;
    ls.transitionAlpha = 0.92;
    saveProgress(ls);

    const { water, lighting, thermal, harvest, storage, doors, mech, obstacles, progress, diver, width, height } = ctxObjs;

    if (water) {
      water.level = lvl.startFlood;
      water.targetLevel = lvl.startFlood;
      water.surgeTimer = lvl.surgeInterval;
      water.surgeIntervalOverride = lvl.surgeInterval;
      water.surgeStepOverride = lvl.surgeStep;
      water.pumping = false;
      water.paused = false;
      water.surgeFlash = 0.4;
    }

    if (lighting) {
      lighting.mode = lvl.fogMode;
    }

    if (thermal && Array.isArray(thermal.embers)) {
      for (const em of thermal.embers) {
        em.coolRate = (0.02 + Math.random() * 0.014) * lvl.emberCoolMult;
        em.temp = Math.max(0.18, Math.min(1, 0.32 + Math.random() * 0.68));
      }
    }

    if (harvest) {
      harvest.stored = lvl.startCell;
      harvest.fullNotified = false;
    }

    if (storage && Array.isArray(storage.banks)) {
      for (const b of storage.banks) {
        b.level = lvl.startBanks[b.id] != null ? lvl.startBanks[b.id] : 15;
      }
      storage.fullChimePlayed = false;
      window.GalleonStorage.saveState(storage, harvest);
    }

    if (doors && Array.isArray(doors.doors)) {
      for (const d of doors.doors) {
        d.unlocked = false;
        d.isOpen = false;
        d.openProgress = 0;
        d.activating = false;
        d.actProgress = 0;
      }
      // Persist cleanly without stale unlocks from another wreck
      try {
        window.localStorage.setItem("galleon-thermopile-doors-v1", "[]");
      } catch {
        // ignore
      }
    }

    if (mech && Array.isArray(mech.stations)) {
      for (const s of mech.stations) {
        s.target = 0;
        s.charge = 0;
        s.swingVel += (Math.random() - 0.5) * 1.4;
      }
    }

    if (obstacles && Array.isArray(obstacles.items)) {
      for (const it of obstacles.items) {
        it.vx = (Math.random() - 0.5) * 40 * lvl.obstacleSpeed;
      }
      obstacles.speedMult = lvl.obstacleSpeed;
    }

    if (progress && window.GalleonProgress) {
      window.GalleonProgress.resetRun(progress);
      progress.bannerText = `LEVEL ${lvl.numeral} · ${lvl.name.toUpperCase()}`;
      progress.bannerTimer = 2.6;
    }

    if (diver && window.GalleonPlayer) {
      window.GalleonPlayer.reset(diver, width * 0.28, height * 0.5);
    }

    return lvl;
  }

  function update(ls, dt) {
    if (ls.transitionAlpha > 0) {
      ls.transitionAlpha = Math.max(0, ls.transitionAlpha - dt * 1.8);
    }
  }

  /**
   * Renders the subtle level-specific abyssal color grade and smooth depth-dive
   * fade overlay when transitioning between shipwrecks.
   */
  function drawOverlay(ctx, ls, width, height) {
    ctx.save();
    if (ls.current && ls.current.tint) {
      ctx.fillStyle = ls.current.tint;
      ctx.fillRect(0, 0, width, height);
    }
    if (ls.transitionAlpha > 0.01) {
      ctx.fillStyle = `rgba(2, 8, 16, ${ls.transitionAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  return {
    LEVELS,
    createState,
    getLevel,
    markCompleted,
    applyLevel,
    update,
    drawOverlay,
  };
})();
