"use strict";

/**
 * GalleonScreens — Pause, Restart Confirmation, Victory, and Failure Modal Screens.
 *
 * Manages game loop screen state:
 *   "playing" | "paused" | "restart" | "victory" | "failure"
 *
 * Provides crisp dark-glass modals styled to match the abyssal underwater
 * aesthetic with live run telemetry, keyboard shortcuts (Esc to pause/resume,
 * Enter/R quick actions), and seamless callbacks into script.js.
 */
window.GalleonScreens = (() => {
  function createState() {
    return {
      mode: "playing", // playing | paused | restart | victory | failure
      victoryDismissed: false, // allows "Keep Exploring" after hitting 100%
      failureTriggered: false,
    };
  }

  function isFrozen(ss) {
    return ss.mode !== "playing";
  }

  function initDOM(ss, callbacks) {
    const overlay = document.getElementById("screen-overlay");
    const kickerEl = document.getElementById("scr-kicker");
    const titleEl = document.getElementById("scr-title");
    const descEl = document.getElementById("scr-desc");
    const statsEl = document.getElementById("scr-stats");
    const actionsEl = document.getElementById("scr-actions");
    const levelsRow = document.getElementById("scr-levels");

    function renderStats(items) {
      if (!statsEl) return;
      statsEl.innerHTML = items
        .map(
          (it) =>
            `<div class="scr-stat"><span class="scr-stat-label">${it.label}</span><span class="scr-stat-val${
              it.accent ? ` is-${it.accent}` : ""
            }">${it.value}</span></div>`
        )
        .join("");
    }

    function renderActions(btns) {
      if (!actionsEl) return;
      actionsEl.innerHTML = "";
      for (const b of btns) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = `scr-btn${b.primary ? " is-primary" : ""}${b.danger ? " is-danger" : ""}`;
        el.textContent = b.label;
        el.addEventListener("click", b.onClick);
        actionsEl.appendChild(el);
      }
    }

    function renderLevelButtons(levelsState) {
      if (!levelsRow || !levelsState) return;
      levelsRow.innerHTML = "";
      for (const lvl of levelsState.levels) {
        const el = document.createElement("button");
        el.type = "button";
        const cleared = Boolean(levelsState.completed[lvl.id]);
        el.className = `lvl-btn${lvl.index === levelsState.currentIndex ? " active" : ""}${
          cleared ? " is-cleared" : ""
        }`;
        el.textContent = `${lvl.numeral} · ${lvl.name}`;
        el.addEventListener("click", () => {
          hide();
          callbacks.onSelectLevel(lvl.index);
        });
        levelsRow.appendChild(el);
      }
    }

    function show(mode, snap) {
      ss.mode = mode;
      if (!overlay) return;
      overlay.classList.remove("hidden");
      overlay.dataset.mode = mode;

      const lvl = snap.level;
      const fmt = window.GalleonProgress.formatTime;
      const timeStr = fmt(snap.progress.elapsedSec);
      const bestStr = fmt(snap.progress.bestSec);
      const floodPct = `${Math.round(snap.water.level * 100)}%`;
      const recPct = `${snap.progress.overallPct}%`;

      if (levelsRow) levelsRow.classList.toggle("hidden", mode === "restart");

      if (mode === "paused") {
        kickerEl.textContent = `${lvl.subtitle} · ${lvl.baseDepth} M`;
        titleEl.textContent = "Dive Paused";
        descEl.textContent = `Aboard ${lvl.name}. Simulation and flood surge timer are suspended.`;
        renderStats([
          { label: "Time", value: timeStr },
          { label: "Flood", value: floodPct, accent: snap.water.level >= 0.82 ? "danger" : "cyan" },
          { label: "Recovery", value: recPct, accent: "amber" },
          { label: "Surges", value: String(snap.progress.surgesSurvived) },
        ]);
        renderLevelButtons(snap.levels);
        renderActions([
          { label: "Resume Dive", primary: true, onClick: () => hide() },
          { label: "Restart", onClick: () => show("restart", snap) },
          {
            label: snap.audioEnabled ? "Mute Audio" : "Enable Audio",
            onClick: () => {
              callbacks.onToggleAudio();
              show("paused", { ...snap, audioEnabled: !snap.audioEnabled });
            },
          },
        ]);
      } else if (mode === "restart") {
        kickerEl.textContent = `LEVEL ${lvl.numeral} · ${lvl.name.toUpperCase()}`;
        titleEl.textContent = "Restart Dive?";
        descEl.textContent =
          "Resets flood level, doors, ballast valves, capacitor banks, and survival timer for this wreck. Your best time and cleared badges are kept.";
        renderStats([
          { label: "Elapsed", value: timeStr },
          { label: "Progress", value: recPct, accent: "amber" },
          { label: "Flood", value: floodPct, accent: "cyan" },
          { label: "Best Time", value: bestStr },
        ]);
        renderActions([
          {
            label: "Restart Wreck",
            primary: true,
            danger: true,
            onClick: () => {
              hide();
              callbacks.onRestart();
            },
          },
          { label: "Cancel", onClick: () => hide() },
        ]);
      } else if (mode === "victory") {
        const rank =
          snap.progress.elapsedSec < 95
            ? "MASTER SALVAGER"
            : snap.progress.elapsedSec < 180
            ? "THERMAL ENGINEER"
            : "ABYSSAL SURVIVOR";
        kickerEl.textContent = `WRECK STABILIZED · ${rank}`;
        titleEl.textContent = `${lvl.name} Saved`;
        descEl.textContent =
          "All decks charted, rigging ballast balanced, auxiliary bulkheads unsealed, and capacitor banks charged to full reserve.";
        renderStats([
          { label: "Clear Time", value: timeStr, accent: "amber" },
          { label: "Best Time", value: bestStr, accent: "cyan" },
          { label: "Surges", value: String(snap.progress.surgesSurvived) },
          { label: "Peak Flood", value: floodPct },
        ]);
        renderLevelButtons(snap.levels);
        const actions = [];
        if (snap.levels.currentIndex < snap.levels.levels.length - 1) {
          actions.push({
            label: "Next Wreck →",
            primary: true,
            onClick: () => {
              hide();
              callbacks.onNextLevel();
            },
          });
        }
        actions.push({
          label: "Keep Exploring",
          primary: snap.levels.currentIndex >= snap.levels.levels.length - 1,
          onClick: () => {
            ss.victoryDismissed = true;
            hide();
          },
        });
        actions.push({
          label: "Replay Wreck",
          onClick: () => {
            hide();
            callbacks.onRestart();
          },
        });
        renderActions(actions);
      } else if (mode === "failure") {
        kickerEl.textContent = `HULL LOST · ${lvl.name.toUpperCase()}`;
        titleEl.textContent = "Catastrophic Flood";
        descEl.textContent = `Rising abyssal water overwhelmed every compartment after ${snap.progress.surgesSurvived} flood surges. Salvage dive aborted.`;
        renderStats([
          { label: "Survived", value: timeStr, accent: "danger" },
          { label: "Recovery", value: recPct, accent: "amber" },
          { label: "Decks", value: `${snap.progress.decksDone}/5` },
          { label: "Doors", value: `${snap.progress.doorsDone}/3` },
        ]);
        renderLevelButtons(snap.levels);
        renderActions([
          {
            label: "Retry Wreck",
            primary: true,
            onClick: () => {
              hide();
              callbacks.onRestart();
            },
          },
          {
            label: "Previous Calm",
            onClick: () => {
              hide();
              callbacks.onSelectLevel(Math.max(0, snap.levels.currentIndex - 1));
            },
          },
        ]);
      }
    }

    function hide() {
      ss.mode = "playing";
      if (overlay) {
        overlay.classList.add("hidden");
        delete overlay.dataset.mode;
      }
    }

    function resetFlags() {
      ss.victoryDismissed = false;
      ss.failureTriggered = false;
    }

    return { show, hide, resetFlags };
  }

  return {
    createState,
    isFrozen,
    initDOM,
  };
})();
