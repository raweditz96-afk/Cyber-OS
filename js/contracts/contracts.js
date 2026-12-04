
import { dom, state, save, generateScenario, clearActiveMinigame } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { print } from "../terminal/terminal.js";
import { setTrace } from "../core/trace.js";
import { unlockBadge } from "../rewards/rewards.js";
import { campaignContracts, buildFreelanceOffer } from "../missions/missions.js";
import { startRadarGame, stopRadarGame, triggerRadarBanner } from "../radar/radar.js";
import { switchTab, triggerShake, renderCommsBox, updateUI } from "../ui/hud.js";
import { isOpActive } from "../ops/engine.js";

export function isRadarContract(contract) {
  if (!contract) return false;
  return (
    (!contract.isFreelance && contract.index === 5) ||
    (contract.isFreelance && contract.kind === "RADAR")
  );
}

export function startBlitzTimer() {
  if (state.contractTimer) {
    clearInterval(state.contractTimer);
    state.contractTimer = null;
  }
  if (!state.activeContract || state.activeContract.mod !== "20S BLITZ") return;
  if (!Number.isFinite(state.activeContract.timeLeft)) {
    state.activeContract.timeLeft = 20;
  }
  state.contractTimer = setInterval(() => {
    if (!state.activeContract) return;
    state.activeContract.timeLeft--;
    save();
    if (state.activeContract.timeLeft <= 0) {
      failActiveContract("20-Second Blitz timer expired!");
    } else {
      renderCommsBox();
    }
  }, 1000);
}

export function queueNextOffer(wasDeclined = false) {
  if (state.contractTimer) {
    clearInterval(state.contractTimer);
    state.contractTimer = null;
  }
  clearActiveMinigame();
  stopRadarGame(false);
  state.activeContract = null;
  generateScenario();

  if (state.completed.length < campaignContracts.length) {
    const idx = state.completed.length;
    const base = campaignContracts[idx];
    state.pendingOffer = {
      ...base,
      index: idx,
      isFreelance: false,
      mod: "STANDARD",
      pitch: wasDeclined
        ? `There are no other priority leads right now, ${state.agentAlias}. Take this job when you're ready: ${base.pitch}`
        : base.pitch
    };
  } else {
    state.pendingOffer = buildFreelanceOffer();
  }

  renderCommsBox();
  updateUI();
  save();
  if (wasDeclined) {
    sfx.msg();
    print("[THE_BROKER]: New encrypted offer transmitted to COMMS.", "broker-line");
  }
}

export function acceptOffer() {
  if (isOpActive()) {
    print("A Special Operation is live. Finish it or run 'op abort' before accepting a Broker contract.", "warn-line");
    return;
  }
  if (!state.pendingOffer) {
    print("No pending contract offer. Complete your active job or type 'decline' to reroll.", "warn-line");
    return;
  }
  state.activeContract = state.pendingOffer;
  state.pendingOffer = null;
  setTrace(state.activeContract.mod === "ZERO-TRACE" ? 10 : 0);

  sfx.ok();
  print(`[THE_BROKER]: Contract accepted — ${state.activeContract.name}.`, "broker-line");
  print(
    `OBJECTIVE: ${state.activeContract.desc} | PAYOUT: +${state.activeContract.xpReward} XP & +${state.activeContract.creditReward} ₵`,
    "success-line"
  );
  print(`Run '${state.activeContract.startCmd}' (or tap TUTOR for guidance).`);

  if (isRadarContract(state.activeContract)) {
    startRadarGame(() => finishActiveContract());
  } else {
    switchTab("terminal");
  }

  if (state.activeContract.mod === "20S BLITZ") {
    state.activeContract.timeLeft = 20;
    startBlitzTimer();
  }

  renderCommsBox();
  updateUI();
  save();
}

export function declineOffer() {
  if (isOpActive()) {
    print("Cannot reroll Broker offers during a Special Operation.", "warn-line");
    return;
  }
  if (state.activeContract) {
    print("Cannot decline an active operation in progress. Finish it or 'reset'.", "error-line");
    return;
  }
  print(`[${state.agentAlias}]: Declined contract.`, "user-line", true);
  queueNextOffer(true);
}

export function failActiveContract(reason) {
  if (!state.activeContract) return;
  if (state.contractTimer) {
    clearInterval(state.contractTimer);
    state.contractTimer = null;
  }
  clearActiveMinigame();
  stopRadarGame(false);
  triggerShake();
  sfx.err();
  print(`CONTRACT FAILED: ${reason}`, "error-line", true);
  print("[THE_BROKER]: You got burned! Lay low—I'm pulling the contract.", "broker-line");
  const failed = state.activeContract;
  state.activeContract = null;
  state.pendingOffer = failed;
  state.scenario.scanned = false;
  state.scenario.psChecked = false;
  state.scenario.sniffed = false;
  state.scenario.radarTracked = false;
  state.scenario.omegaStage = 0;
  setTrace(15);
  renderCommsBox();
  updateUI();
}

export function finishActiveContract() {
  if (!state.activeContract) return;
  if (state.contractTimer) {
    clearInterval(state.contractTimer);
    state.contractTimer = null;
  }
  const wasRadarMission = isRadarContract(state.activeContract);
  stopRadarGame(wasRadarMission);

  const ghostBonus = state.trace === 0 ? 50 : 0;
  const totalCredits = state.activeContract.creditReward + ghostBonus;

  state.xp += state.activeContract.xpReward;
  state.credits += totalCredits;
  unlockBadge("first_blood");
  if (state.trace === 0) unlockBadge("phantom_run");

  if (!state.activeContract.isFreelance) {
    if (!state.completed.includes(state.activeContract.index)) {
      state.completed.push(state.activeContract.index);
    }
    state.completed.sort((a, b) => a - b);
  } else {
    state.bountyCount++;
    if (state.bountyCount >= 3) unlockBadge("bounty_hunter");
  }

  sfx.ok();
  print(`CONTRACT COMPLETE: ${state.activeContract.name}!`, "success-line");
  print(
    `REWARD WIRED: +${state.activeContract.xpReward} XP | +${state.activeContract.creditReward} ₵${ghostBonus ? ` (+${ghostBonus} ₵ GHOST BONUS!)` : ""}`,
    "warn-line"
  );
  print(`[THE_BROKER]: Clean work, ${state.agentAlias}. New job queued in COMMS.`, "broker-line");

  setTrace(0);
  queueNextOffer(false);
  if (wasRadarMission) {
    state.radarGame.completedFlashUntil = performance.now() + 2600;
    triggerRadarBanner("OBJECTIVE CLEARED // VECTOR SECURED", 2600);
  }
}

export function initContractControls() {
  if (dom.btnAccept) dom.btnAccept.addEventListener("click", acceptOffer);
  if (dom.btnDecline) dom.btnDecline.addEventListener("click", declineOffer);
}
