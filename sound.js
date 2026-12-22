"use strict";

(() => {
  let context = null;
  let masterGain = null;
  let enabled = false;
  let movementOscillator = null;
  let movementGain = null;
  let musicTimer = null;
  let warningTimer = null;

  const button = document.getElementById("sound-button");

  function ensureContext() {
    if (!context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
      masterGain = context.createGain();
      masterGain.gain.value = 0.24;
      masterGain.connect(context.destination);
    }
    if (context.state === "suspended") context.resume();
    return context;
  }

  function tone({ frequency = 440, duration = 0.12, type = "sine", gain = 0.18, endFrequency = null }) {
    if (!enabled || !ensureContext()) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope);
    envelope.connect(masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  function setMovement(active) {
    if (!enabled || !ensureContext()) return;
    if (active && !movementOscillator) {
      movementOscillator = context.createOscillator();
      movementGain = context.createGain();
      movementOscillator.type = "sawtooth";
      movementOscillator.frequency.value = 46;
      movementGain.gain.value = 0.018;
      movementOscillator.connect(movementGain);
      movementGain.connect(masterGain);
      movementOscillator.start();
    } else if (!active && movementOscillator) {
      movementGain.gain.setTargetAtTime(0.0001, context.currentTime, 0.08);
      movementOscillator.stop(context.currentTime + 0.3);
      movementOscillator = null;
      movementGain = null;
    }
  }

  function startMusic() {
    if (!enabled || musicTimer) return;
    const notes = [220, 277.18, 329.63, 277.18, 196, 246.94, 293.66, 246.94];
    let index = 0;
    const playNote = () => {
      if (!enabled || !context) return;
      tone({ frequency: notes[index % notes.length], duration: 0.55, type: "triangle", gain: 0.025 });
      index += 1;
    };
    playNote();
    musicTimer = window.setInterval(playNote, 900);
  }

  function stopMusic() {
    if (musicTimer) window.clearInterval(musicTimer);
    musicTimer = null;
  }

  function startWarnings() {
    if (warningTimer) return;
    warningTimer = window.setInterval(() => {
      tone({ frequency: 740, duration: 0.1, type: "square", gain: 0.08 });
    }, 650);
  }

  function stopWarnings() {
    if (warningTimer) window.clearInterval(warningTimer);
    warningTimer = null;
  }

  function setEnabled(nextEnabled) {
    enabled = nextEnabled;
    if (button) {
      button.setAttribute("aria-pressed", String(enabled));
      button.textContent = `Sound: ${enabled ? "On" : "Off"}`;
    }
    if (enabled) {
      ensureContext();
      startMusic();
    } else {
      stopMusic();
      stopWarnings();
      setMovement(false);
      if (context && context.state === "running") context.suspend();
    }
  }

  button?.addEventListener("click", () => setEnabled(!enabled));

  window.addEventListener("gondola:run-start", () => {
    if (enabled) {
      ensureContext();
      setMovement(true);
      startMusic();
      tone({ frequency: 180, duration: 0.18, type: "triangle", gain: 0.12, endFrequency: 240 });
    }
  });
  window.addEventListener("gondola:paused", () => setMovement(false));
  window.addEventListener("gondola:resumed", () => setMovement(true));
  window.addEventListener("gondola:restart", () => {
    setMovement(false);
    stopWarnings();
  });
  window.addEventListener("gondola:rheostat-adjust", () => {
    tone({ frequency: 320, duration: 0.07, type: "square", gain: 0.07, endFrequency: 460 });
  });
  window.addEventListener("gondola:warning", () => startWarnings());
  window.addEventListener("gondola:warning-clear", stopWarnings);
  window.addEventListener("gondola:collision", () => {
    stopWarnings();
    setMovement(false);
    tone({ frequency: 130, duration: 0.38, type: "sawtooth", gain: 0.22, endFrequency: 55 });
  });
  window.addEventListener("gondola:level-complete", () => {
    stopWarnings();
    setMovement(false);
    [440, 554.37, 659.25].forEach((frequency, index) => {
      window.setTimeout(() => tone({
        frequency,
        duration: 0.32,
        type: "triangle",
        gain: 0.12
      }), index * 180);
    });
  });

  setEnabled(false);
})();
