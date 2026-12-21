"use strict";

/**
 * GalleonProgress — Survival Timer, Best Record & Wreck Recovery Progress Tracker.
 *
 * Tracks live survival elapsed time (MM:SS), flood surges survived, and
 * 4 interconnected player progress milestones (0–100% overall recovery):
 *   1. Decks Explored     (0 / 5) — stern, waist, forecastle, gundeck, hold
 *   2. Ballast Balanced   (0 / 3) — aft, main, fore valves engaged
 *   3. Bulkheads Unsealed (0 / 3) — doors activated with stored energy
 *   4. Reserve Stored     (0 / 300 Wh) — shipboard capacitor banks filled
 *
 * Persists best survival time & milestone bests in localStorage.
 */
window.GalleonProgress = (() => {
  const STORAGE_KEY = "galleon-thermopile-progress-v1";

  function loadBest() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { bestSec: 0, bestPct: 0 };
      const p = JSON.parse(raw);
      return {
        bestSec: typeof p.bestSec === "number" && Number.isFinite(p.bestSec) ? p.bestSec : 0,
        bestPct: typeof p.bestPct === "number" && Number.isFinite(p.bestPct) ? p.bestPct : 0,
      };
    } catch {
      return { bestSec: 0, bestPct: 0 };
    }
  }

  function saveBest(ps) {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          bestSec: Math.round(ps.bestSec),
          bestPct: Math.round(ps.bestPct),
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function createState() {
    const best = loadBest();
    return {
      elapsedSec: 0,
      bestSec: best.bestSec,
      bestPct: best.bestPct,
      surgesSurvived: 0,
      visitedDecks: new Set(),
      decksDone: 0,
      valvesDone: 0,
      doorsDone: 0,
      bankPct: 0,
      overallPct: 0,
      completedFlags: {
        decks: false,
        valves: false,
        doors: false,
        banks: false,
        all: false,
      },
      bannerText: "",
      bannerTimer: 0,
      saveTimer: 0,
    };
  }

  function notify(ps, text, onMilestone) {
    ps.bannerText = text;
    ps.bannerTimer = 3.2;
    if (typeof onMilestone === "function") onMilestone(text);
  }

  function recordSurge(ps) {
    ps.surgesSurvived += 1;
  }

  function resetRun(ps) {
    ps.elapsedSec = 0;
    ps.surgesSurvived = 0;
    ps.visitedDecks = new Set();
    ps.completedFlags = {
      decks: false,
      valves: false,
      doors: false,
      banks: false,
      all: false,
    };
    ps.bannerText = "RUN RESET";
    ps.bannerTimer = 1.6;
  }

  function update(ps, dt, env) {
    const { activeDeckId, mech, doors, storage, water, onMilestone } = env;

    // Tick survival timer while flood isn't paused
    if (!water || !water.paused) {
      ps.elapsedSec += dt;
    }

    if (ps.elapsedSec > ps.bestSec) {
      ps.bestSec = ps.elapsedSec;
    }

    // 1. Explored deck sections (0..5)
    if (activeDeckId && !ps.visitedDecks.has(activeDeckId)) {
      ps.visitedDecks.add(activeDeckId);
    }
    ps.decksDone = ps.visitedDecks.size;

    // 2. Rigging-ballast valves engaged (0..3)
    ps.valvesDone = mech ? mech.activeCount : 0;

    // 3. Auxiliary bulkhead doors unlocked (0..3)
    if (doors && Array.isArray(doors.doors)) {
      ps.doorsDone = doors.doors.filter((d) => d.unlocked).length;
    }

    // 4. Shipboard capacitor reserve % (0..1)
    ps.bankPct = storage && storage.totalCapacity > 0
      ? Math.min(1, storage.totalStored / storage.totalCapacity)
      : 0;

    // Overall weighted wreck recovery score (0..100%)
    const score =
      (ps.decksDone / 5) * 25 +
      (ps.valvesDone / 3) * 25 +
      (ps.doorsDone / 3) * 25 +
      ps.bankPct * 25;
    ps.overallPct = Math.round(score);
    if (ps.overallPct > ps.bestPct) ps.bestPct = ps.overallPct;

    // One-time milestone toast banners
    if (ps.decksDone >= 5 && !ps.completedFlags.decks) {
      ps.completedFlags.decks = true;
      notify(ps, "ALL 5 DECKS CHARTED", onMilestone);
    }
    if (ps.valvesDone >= 3 && !ps.completedFlags.valves) {
      ps.completedFlags.valves = true;
      notify(ps, "THERMOPILE EQUILIBRIUM", onMilestone);
    }
    if (ps.doorsDone >= 3 && !ps.completedFlags.doors) {
      ps.completedFlags.doors = true;
      notify(ps, "ALL BULKHEADS UNSEALED", onMilestone);
    }
    if (ps.bankPct >= 0.995 && !ps.completedFlags.banks) {
      ps.completedFlags.banks = true;
      notify(ps, "CAPACITOR RESERVE FULL", onMilestone);
    }
    if (ps.overallPct >= 100 && !ps.completedFlags.all) {
      ps.completedFlags.all = true;
      notify(ps, "GALLEON STABILIZED · 100%", onMilestone);
    }

    if (ps.bannerTimer > 0) {
      ps.bannerTimer = Math.max(0, ps.bannerTimer - dt);
    }

    ps.saveTimer += dt;
    if (ps.saveTimer >= 3.0) {
      ps.saveTimer = 0;
      saveBest(ps);
    }
  }

  return {
    createState,
    formatTime,
    recordSurge,
    resetRun,
    saveBest,
    update,
  };
})();
