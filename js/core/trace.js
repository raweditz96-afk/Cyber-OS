import { state, save } from "./state.js";
import { sfx } from "./audio.js";
import { print } from "../terminal/terminal.js";
import { triggerShake } from "../ui/hud.js";

let onContractFail = () => {};

// Hooks used by the Special Operations layer (no-ops unless an operation is active).
export const opsHooks = { onTrace: null, onOverload: null };

export function initTrace({ failActiveContract }) {
  onContractFail = failActiveContract;

  window.setInterval(() => {
    if (Date.now() < state.lockedUntil || !state.activeContract) return;
    const missionIndex = state.activeContract.isFreelance ? 3 : state.activeContract.index;
    if (missionIndex >= 2 && state.trace > 0 && state.trace < 100) {
      const step = state.upgrades.includes("ghost") ? 1 : 2;
      setTrace(state.trace + step);
      if (state.trace >= 80) sfx.warn();
    }
  }, 1500);
}

export function addPenalty(baseAmount) {
  const mult = state.upgrades.includes("ghost") ? 0.6 : 1;
  setTrace(state.trace + Math.round(baseAmount * mult));
}

export function setTrace(val) {
  state.trace = Math.max(0, Math.min(100, Math.round(val)));
  const traceText = document.getElementById("traceText");
  const traceFill = document.getElementById("traceFill");
  const tracePanel = document.getElementById("tracePanel");
  const sysStatus = document.getElementById("sysStatus");

  if (traceText) traceText.textContent = `${state.trace}%`;
  if (traceFill) traceFill.style.width = `${state.trace}%`;
  save();
  if (opsHooks.onTrace) opsHooks.onTrace(state.trace);

  const danger =
    state.trace >= 65 ||
    (state.activeContract && state.activeContract.mod === "ZERO-TRACE" && state.trace >= 20);
  if (tracePanel) tracePanel.classList.toggle("danger", danger);
  if (sysStatus) {
    sysStatus.classList.toggle("alert", danger);
    sysStatus.innerHTML = danger ? "<i></i> TRACE!" : "<i></i> ONLINE";
  }

  if (state.activeContract && state.activeContract.mod === "ZERO-TRACE" && state.trace > 30) {
    onContractFail("Zero-Trace threshold (30%) exceeded!");
    return;
  }

  if (state.trace >= 100) {
    if (state.activeContract) {
      onContractFail("Counter-trace reached 100%!");
      return;
    }
    if (opsHooks.onOverload && opsHooks.onOverload()) return;
    state.lockedUntil = Date.now() + 4000;
    triggerShake();
    sfx.err();
    print("COUNTER-TRACE 100%! CONNECTION LOCKED FOR 4 SECONDS.", "error-line", true);
    setTrace(20);
  }
}
