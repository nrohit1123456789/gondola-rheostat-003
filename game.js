"use strict";

const canvas = document.getElementById("game-canvas");
const context = canvas.getContext("2d");
const startButton = document.getElementById("start-button");
const instructionsButton = document.getElementById("instructions-button");
const instructionsDialog = document.getElementById("instructions-dialog");
const closeDialogButton = document.getElementById("close-dialog");
const dialogOkButton = document.getElementById("dialog-ok");
const aboutButton = document.getElementById("about-button");
const soundButton = document.getElementById("sound-button");
const statusHeading = document.getElementById("status-heading");
const statusCopy = document.getElementById("status-copy");
const canvasStatus = document.getElementById("canvas-status");
const pauseButton = document.getElementById("pause-button");
const restartButton = document.getElementById("restart-button");
const stateActions = document.getElementById("state-actions");
const stateMessage = document.getElementById("state-message");
const mainMenuButton = document.getElementById("main-menu-button");
const restartLevelButton = document.getElementById("restart-level-button");
const continueButton = document.getElementById("continue-button");

let gondolasRunning = false;
let isPaused = false;
let animationFrameId = null;
let previousFrameTime = 0;
let collisionWarningPairs = [];
let isGameOver = false;
let isLevelComplete = false;
const GameState = Object.freeze({
  START: "start",
  PLAYING: "playing",
  PAUSED: "paused",
  VICTORY: "victory",
  GAME_OVER: "game-over"
});
let gameState = GameState.START;
let elapsedSeconds = 0;
let safeObjectiveSeconds = 0;
let currentScore = 0;
let successfulAdjustments = 0;
let safeDistanceRewardAccumulator = 0;
let lastObjectiveFailurePenalty = 0;
let submergenceSignature = "";
let currentLevel = 1;
const levelObjectiveSeconds = { 1: 12, 2: 20, 3: 24, 4: 28, 5: 32 };
const levelProgress = {};
let completedLevels = loadCompletedLevels();

function loadCompletedLevels() {
  try {
    const saved = JSON.parse(localStorage.getItem("gondola-rheostat-completed") ?? "[]");
    return new Set(saved);
  } catch {
    return new Set();
  }
}

function completeLevel(level) {
  completedLevels.add(level);
  try {
    localStorage.setItem("gondola-rheostat-completed", JSON.stringify([...completedLevels]));
  } catch {
    // Progress remains available for this session if storage is unavailable.
  }
  updateLevelSelection();
}

function resetScoreState() {
  currentScore = 0;
  successfulAdjustments = 0;
  safeDistanceRewardAccumulator = 0;
  lastObjectiveFailurePenalty = 0;
  elapsedSeconds = 0;
  safeObjectiveSeconds = 0;
}

function awardPoints(points) {
  currentScore = Math.max(0, currentScore + points);
  updateHud();
}

function saveLevelState(level) {
  levelProgress[level] = activeNodes().map((node) => ({
    id: node.id,
    resistance: node.resistance
  }));
}

function restoreLevelState(level) {
  const saved = levelProgress[level];
  if (!saved) return;
  saved.forEach((state) => {
    const node = controlNodes.find((candidate) => candidate.id === state.id);
    if (node) node.resistance = clampResistance(state.resistance);
  });
}
const environmentState = {
  waterLevel: 18,
  waterLevelVisual: 18,
  windStrength: 12,
  windDirection: 1,
  cableSway: 0,
  cableSwayVelocity: 0
};

const collisionLimits = {
  safeSeparation: 72,
  warningSeparation: 115
};

const rheostatLimits = {
  resistanceMin: 0,
  resistanceMax: 100,
  speedMin: 0.08,
  speedMax: 0.32
};

const controlNodes = [
  {
    id: "node-alpha",
    name: "West Haul Node",
    cableId: "haul-cable",
    gondolaId: "gondola-alpha",
    level: [1, 2, 3, 4, 5],
    resistance: 50,
    elevation: "lower",
    submergeAt: 10,
    speedRange: { min: 0.09, max: 0.22 },
    movement: { scale: 1 }
  },
  {
    id: "node-beta",
    name: "East Haul Node",
    cableId: "haul-cable",
    gondolaId: "gondola-beta",
    level: [1, 2, 3, 4, 5],
    resistance: 55,
    elevation: "lower",
    submergeAt: 20,
    speedRange: { min: 0.08, max: 0.20 },
    movement: { scale: 1 }
  },
  {
    id: "node-gamma",
    name: "Ridge Return Node",
    cableId: "return-cable",
    gondolaId: "gondola-gamma",
    level: [2, 3, 4, 5],
    resistance: 35,
    elevation: "upper",
    submergeAt: null,
    speedRange: { min: 0.09, max: 0.27 },
    movement: { scale: 1 }
  },
  {
    id: "node-delta",
    name: "Mid Haul Node",
    cableId: "haul-cable",
    gondolaId: "gondola-delta",
    level: [2, 3, 4, 5],
    resistance: 42,
    elevation: "lower",
    submergeAt: 30,
    speedRange: { min: 0.10, max: 0.29 },
    movement: { scale: 1.08 }
  },
  {
    id: "node-epsilon",
    name: "Upper Return Node",
    cableId: "return-cable",
    gondolaId: "gondola-epsilon",
    level: [2, 3, 4, 5],
    resistance: 58,
    elevation: "upper",
    submergeAt: null,
    speedRange: { min: 0.10, max: 0.30 },
    movement: { scale: 1.1 }
  },
  {
    id: "node-zeta",
    name: "Traffic Haul Node",
    cableId: "haul-cable",
    gondolaId: "gondola-zeta",
    level: [3, 4, 5],
    resistance: 48,
    elevation: "lower",
    submergeAt: 20,
    speedRange: { min: 0.11, max: 0.31 },
    movement: { scale: 1.12 }
  },
  {
    id: "node-eta",
    name: "Storm Return Node",
    cableId: "return-cable",
    gondolaId: "gondola-eta",
    level: [4, 5],
    resistance: 52,
    elevation: "upper",
    submergeAt: null,
    speedRange: { min: 0.11, max: 0.31 },
    movement: { scale: 1.15 }
  }
];

const levelConfigurations = {
  1: {
    name: "Calm Tramway",
    objectiveSeconds: 12,
    initialWater: 18,
    waterRiseRate: 2.7,
    windBase: 12,
    resistances: { "node-alpha": 50, "node-beta": 55 },
    gondolaPositions: { "gondola-alpha": 0.20, "gondola-beta": 0.68 }
  },
  2: {
    name: "Rising Alpine Current",
    objectiveSeconds: 20,
    initialWater: 12,
    waterRiseRate: 3.1,
    windBase: 18,
    resistances: {
      "node-alpha": 45,
      "node-beta": 60,
      "node-gamma": 35,
      "node-delta": 42,
      "node-epsilon": 58
    },
    gondolaPositions: {
      "gondola-alpha": 0.16,
      "gondola-beta": 0.62,
      "gondola-gamma": 0.82,
      "gondola-delta": 0.44,
      "gondola-epsilon": 0.38
    }
  },
  3: {
    name: "High Traffic",
    objectiveSeconds: 24,
    initialWater: 18,
    waterRiseRate: 3.3,
    windBase: 20,
    resistances: {
      "node-alpha": 48, "node-beta": 52, "node-gamma": 40,
      "node-delta": 46, "node-epsilon": 54, "node-zeta": 50
    },
    gondolaPositions: {
      "gondola-alpha": 0.12, "gondola-beta": 0.58, "gondola-gamma": 0.78,
      "gondola-delta": 0.38, "gondola-epsilon": 0.30, "gondola-zeta": 0.72
    }
  },
  4: {
    name: "Storm Current",
    objectiveSeconds: 28,
    initialWater: 10,
    waterRiseRate: 2.8,
    windBase: 25,
    resistances: {
      "node-alpha": 44, "node-beta": 58, "node-gamma": 38,
      "node-delta": 50, "node-epsilon": 52, "node-zeta": 46, "node-eta": 56
    },
    gondolaPositions: {
      "gondola-alpha": 0.10, "gondola-beta": 0.55, "gondola-gamma": 0.76,
      "gondola-delta": 0.34, "gondola-epsilon": 0.25, "gondola-zeta": 0.68, "gondola-eta": 0.48
    }
  },
  5: {
    name: "Master Tramway",
    objectiveSeconds: 32,
    initialWater: 8,
    waterRiseRate: 2.6,
    windBase: 28,
    resistances: {
      "node-alpha": 40, "node-beta": 62, "node-gamma": 34,
      "node-delta": 48, "node-epsilon": 55, "node-zeta": 44, "node-eta": 60
    },
    gondolaPositions: {
      "gondola-alpha": 0.08, "gondola-beta": 0.52, "gondola-gamma": 0.72,
      "gondola-delta": 0.30, "gondola-epsilon": 0.20, "gondola-zeta": 0.64, "gondola-eta": 0.44
    }
  }
};

let selectedNodeId = controlNodes[0].id;

function activeNodes() {
  return controlNodes.filter((node) =>
    Array.isArray(node.level) ? node.level.includes(currentLevel) : node.level === currentLevel
  );
}

function activeGondolas() {
  const activeIds = new Set(activeNodes().map((node) => node.gondolaId));
  return gondolaObjects.filter((gondola) => activeIds.has(gondola.id));
}

function getSelectedNode() {
  const selected = activeNodes().find((node) => node.id === selectedNodeId);
  return selected ?? activeNodes()[0];
}

function resistanceToSpeed(resistance, node) {
  const safeResistance = clampResistance(resistance);
  const resistanceRatio =
    (safeResistance - rheostatLimits.resistanceMin) /
    (rheostatLimits.resistanceMax - rheostatLimits.resistanceMin);
  const speedRange = node?.speedRange ?? rheostatLimits;
  const maxSpeed = speedRange.max ?? rheostatLimits.speedMax;
  const minSpeed = speedRange.min ?? rheostatLimits.speedMin;
  const calculatedSpeed = maxSpeed - resistanceRatio * (maxSpeed - minSpeed);

  return Math.max(rheostatLimits.speedMin, Math.min(rheostatLimits.speedMax, calculatedSpeed));
}

function clampResistance(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return 50;
  return Math.max(
    rheostatLimits.resistanceMin,
    Math.min(rheostatLimits.resistanceMax, numericValue)
  );
}

const cableSystem = {
  supports: [
    { id: "lower-station", x: 82, type: "station" },
    { id: "tower-west", x: 330, type: "tower" },
    { id: "tower-east", x: 610, type: "tower" },
    { id: "upper-station", x: 879, type: "station" }
  ],
  cables: [
    {
      id: "haul-cable",
      type: "haul",
      startX: 82,
      endX: 879,
      baseY: 194,
      color: "#263956",
      width: 3,
      sag: 3,
      sway: 0
    },
    {
      id: "return-cable",
      type: "return",
      startX: 82,
      endX: 879,
      baseY: 202,
      color: "#52657a",
      width: 2,
      sag: 2,
      sway: 0
    }
  ]
};

class Gondola {
  constructor({ id, cableId, progress, direction = 1, speed = 0.018, size = { width: 56, height: 34 } }) {
    this.id = id;
    this.cableId = cableId;
    this.progress = progress;
    this.direction = direction;
    this.speed = speed;
    this.size = { ...size };
    this.position = { x: 0, y: 0 };
    this.swayOffset = 0;
  }

  alignToCable(cable) {
    const cablePosition = getCablePosition(cable, this.progress);
    this.position.x = cablePosition.x;
    this.position.y = cablePosition.y;
  }

  update(deltaSeconds, cableSpeed) {
    const safeSpeed = Math.max(rheostatLimits.speedMin, Math.min(rheostatLimits.speedMax, cableSpeed));
    let nextProgress = this.progress + this.direction * safeSpeed * deltaSeconds;

    while (nextProgress > 1 || nextProgress < 0) {
      if (nextProgress > 1) {
        nextProgress = 2 - nextProgress;
        this.direction *= -1;
      } else if (nextProgress < 0) {
        nextProgress = -nextProgress;
        this.direction *= -1;
      }
    }

    this.progress = Math.max(0, Math.min(1, nextProgress));
  }
}

const gondolaObjects = [
  new Gondola({ id: "gondola-alpha", cableId: "haul-cable", progress: 0.20, direction: 1, speed: 0.022 }),
  new Gondola({ id: "gondola-beta", cableId: "haul-cable", progress: 0.68, direction: 1, speed: 0.016, size: { width: 50, height: 32 } }),
  new Gondola({ id: "gondola-gamma", cableId: "return-cable", progress: 0.82, direction: -1, speed: 0.019 }),
  new Gondola({ id: "gondola-delta", cableId: "haul-cable", progress: 0.44, direction: 1, speed: 0.020 }),
  new Gondola({ id: "gondola-epsilon", cableId: "return-cable", progress: 0.38, direction: -1, speed: 0.021 }),
  new Gondola({ id: "gondola-zeta", cableId: "haul-cable", progress: 0.54, direction: 1, speed: 0.023 }),
  new Gondola({ id: "gondola-eta", cableId: "return-cable", progress: 0.12, direction: -1, speed: 0.024 })
];

const gondolaStartingState = gondolaObjects.map((gondola) => ({
  id: gondola.id,
  progress: gondola.progress,
  direction: gondola.direction
}));

function drawSky(width, height) {
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#65afd1");
  sky.addColorStop(0.64, "#c8e3e8");
  sky.addColorStop(1, "#edf1df");
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);

  const sunGlow = context.createRadialGradient(820, 78, 8, 820, 78, 70);
  sunGlow.addColorStop(0, "rgba(255, 249, 190, 0.95)");
  sunGlow.addColorStop(0.45, "rgba(255, 248, 194, 0.32)");
  sunGlow.addColorStop(1, "rgba(255, 248, 194, 0)");
  context.fillStyle = sunGlow;
  context.beginPath();
  context.arc(820, 78, 70, 0, Math.PI * 2);
  context.fill();
}

function drawCloud(x, y, scale = 1) {
  const drift = (elapsedSeconds * 5.5) % (canvas.width + 180);
  x = (x + drift - 90) % (canvas.width + 180) - 90;
  y += Math.sin(elapsedSeconds * 0.35 + x * 0.01) * 2;
  context.fillStyle = "rgba(255, 255, 255, 0.72)";
  context.shadowColor = "rgba(38, 57, 86, 0.12)";
  context.shadowBlur = 8;
  context.beginPath();
  context.arc(x, y, 18 * scale, 0, Math.PI * 2);
  context.arc(x + 24 * scale, y - 8 * scale, 25 * scale, 0, Math.PI * 2);
  context.arc(x + 53 * scale, y, 19 * scale, 0, Math.PI * 2);
  context.fill();
  context.fillRect(x - 2 * scale, y, 57 * scale, 18 * scale);
  context.shadowBlur = 0;
}

function drawMountain(x, baseY, width, height, fill, snow = true) {
  const peakX = x + width / 2;
  const peakY = baseY - height;
  context.fillStyle = fill;
  context.beginPath();
  context.moveTo(x, baseY);
  context.lineTo(peakX, peakY);
  context.lineTo(x + width, baseY);
  context.closePath();
  context.fill();

  if (snow) {
    context.fillStyle = "#edf4f2";
    context.beginPath();
    context.moveTo(peakX, peakY);
    context.lineTo(peakX - width * 0.16, peakY + height * 0.34);
    context.lineTo(peakX - width * 0.055, peakY + height * 0.27);
    context.lineTo(peakX + width * 0.045, peakY + height * 0.36);
    context.lineTo(peakX + width * 0.18, peakY + height * 0.34);
    context.closePath();
    context.fill();
  }
}

function drawBackground(width, height) {
  drawMountain(-95, 405, 430, 250, "#7896a0");
  drawMountain(140, 405, 490, 330, "#668994");
  drawMountain(470, 405, 520, 285, "#789aa1");
  drawMountain(735, 405, 330, 220, "#5f8491", false);

  context.fillStyle = "#587a68";
  context.beginPath();
  context.moveTo(0, 385);
  context.quadraticCurveTo(160, 335, 330, 390);
  context.quadraticCurveTo(520, 318, 690, 382);
  context.quadraticCurveTo(820, 340, 960, 370);
  context.lineTo(960, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();

  context.fillStyle = "#3f6659";
  context.beginPath();
  context.moveTo(0, 430);
  context.quadraticCurveTo(180, 390, 360, 425);
  context.quadraticCurveTo(610, 368, 960, 420);
  context.lineTo(960, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();

  context.fillStyle = "#31584e";
  context.fillRect(0, 463, width, height - 463);
}

function drawCableTower(x, groundY, height) {
  const topY = groundY - height;
  context.strokeStyle = "#263956";
  context.fillStyle = "#263956";
  context.lineWidth = 6;
  context.beginPath();
  context.moveTo(x - 18, groundY);
  context.lineTo(x, topY);
  context.lineTo(x + 18, groundY);
  context.stroke();
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(x - 13, groundY - height * 0.48);
  context.lineTo(x + 13, groundY - height * 0.48);
  context.moveTo(x - 9, groundY - height * 0.48);
  context.lineTo(x + 14, groundY);
  context.moveTo(x + 9, groundY - height * 0.48);
  context.lineTo(x - 14, groundY);
  context.stroke();
  context.fillRect(x - 25, topY - 3, 50, 6);
  context.fillRect(x - 19, topY + 5, 38, 5);
}

function getCableY(cable, x) {
  const supportXs = cableSystem.supports
    .map((support) => support.x)
    .filter((supportX) => supportX >= cable.startX && supportX <= cable.endX);

  if (supportXs.some((supportX) => Math.abs(supportX - x) < 0.5)) {
    return cable.baseY + cableSwayOffset(cable, x);
  }

  let left = supportXs[0];
  let right = supportXs[supportXs.length - 1];
  for (let index = 0; index < supportXs.length - 1; index += 1) {
    if (x >= supportXs[index] && x <= supportXs[index + 1]) {
      left = supportXs[index];
      right = supportXs[index + 1];
      break;
    }
  }

  const progress = right === left ? 0 : (x - left) / (right - left);
  const sag = cable.sag * Math.sin(progress * Math.PI);
  const sway = cableSwayOffset(cable, x) * Math.sin(progress * Math.PI);
  return cable.baseY + sag + sway;
}

function cableSwayOffset(cable, x) {
  const normalizedPosition = (x - cable.startX) / (cable.endX - cable.startX);
  const crosswindPhase = normalizedPosition * Math.PI;
  const windInfluence =
    environmentState.cableSway *
    (0.45 + 0.55 * Math.sin(crosswindPhase));
  const cablePhase = cable.type === "return" ? -0.35 : 0.35;
  return windInfluence + cablePhase * Math.sin(elapsedSeconds * 1.1 + normalizedPosition * 2.4);
}

function drawCable(cable) {
  context.strokeStyle = cable.color;
  context.lineWidth = cable.width;
  context.beginPath();

  for (let x = cable.startX; x <= cable.endX; x += 8) {
    const y = getCableY(cable, x);
    if (x === cable.startX) context.moveTo(x, y);
    else context.lineTo(x, y);
  }

  context.lineTo(cable.endX, getCableY(cable, cable.endX));
  context.stroke();
}

function drawSheave(x, y, cable) {
  context.fillStyle = "#dce5e7";
  context.strokeStyle = "#263956";
  context.lineWidth = 3;
  context.beginPath();
  context.arc(x, y, 8, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.fillStyle = cable.color;
  context.beginPath();
  context.arc(x, y, 2.5, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = "#263956";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x - 11, y - 11);
  context.lineTo(x + 11, y - 11);
  context.stroke();
}

function drawCableSheaves(cables, supports) {
  supports.forEach((support) => {
    cables.forEach((cable) => {
      if (support.x >= cable.startX && support.x <= cable.endX) {
        drawSheave(support.x, cable.baseY, cable);
      }
    });
  });
}

function getCablePosition(cable, progress) {
  const x = cable.startX + (cable.endX - cable.startX) * progress;
  return { x, y: getCableY(cable, x) };
}

function drawStation(x, groundY, facingRight) {
  const buildingWidth = 92;
  const buildingHeight = 78;
  const buildingY = groundY - buildingHeight;
  const terminalX = x + buildingWidth / 2;

  context.strokeStyle = "#263956";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(terminalX, 194);
  context.lineTo(terminalX, buildingY + 18);
  context.stroke();
  context.beginPath();
  context.moveTo(terminalX, 202);
  context.lineTo(terminalX, buildingY + 18);
  context.stroke();
  context.fillStyle = "#263956";
  context.fillRect(terminalX - 17, 191, 34, 6);
  context.fillRect(terminalX - 17, 199, 34, 6);

  context.fillStyle = "#263956";
  context.beginPath();
  context.moveTo(x - 12, buildingY + 18);
  context.lineTo(x + buildingWidth / 2, buildingY - 8);
  context.lineTo(x + buildingWidth + 12, buildingY + 18);
  context.closePath();
  context.fill();

  context.fillStyle = "#f3eee1";
  context.fillRect(x, buildingY + 18, buildingWidth, buildingHeight - 18);
  context.fillStyle = "#ed7d31";
  context.fillRect(x - 5, buildingY + 13, buildingWidth + 10, 9);

  context.fillStyle = "#89bdcf";
  context.fillRect(x + 12, buildingY + 34, 28, 25);
  context.fillRect(x + 52, buildingY + 34, 28, 25);
  context.fillStyle = "#263956";
  context.fillRect(facingRight ? x + 8 : x + buildingWidth - 24, buildingY + 60, 16, buildingHeight - 60);

  context.fillStyle = "#263956";
  context.fillRect(x - 8, groundY - 5, buildingWidth + 16, 8);
}

function drawGondola(gondola) {
  const { x, y: cableY } = gondola.position;
  const width = gondola.size.width;
  const height = gondola.size.height;
  const cabinY = cableY + 30 + gondola.swayOffset;

  context.strokeStyle = "#263956";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(x, cableY);
  context.lineTo(x, cableY + 12);
  context.stroke();

  context.fillStyle = "#263956";
  context.beginPath();
  context.arc(x - 7, cableY + 12, 3.5, 0, Math.PI * 2);
  context.arc(x + 7, cableY + 12, 3.5, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = "#263956";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x - 15, cableY + 15);
  context.lineTo(x - 8, cabinY - 3);
  context.moveTo(x + 15, cableY + 15);
  context.lineTo(x + 8, cabinY - 3);
  context.stroke();

  context.fillStyle = "#263956";
  context.fillRect(x - 15, cabinY - 6, 30, 5);

  context.fillStyle = "#d96827";
  context.beginPath();
  context.roundRect(x - width / 2, cabinY, width, height, 5);
  context.fill();

  context.fillStyle = "#263956";
  context.beginPath();
  context.moveTo(x - width / 2 - 3, cabinY);
  context.lineTo(x - width / 2 + 8, cabinY - 7);
  context.lineTo(x + width / 2 - 8, cabinY - 7);
  context.lineTo(x + width / 2 + 3, cabinY);
  context.closePath();
  context.fill();

  context.fillStyle = "#bce1e5";
  const windowY = cabinY + 8;
  const windowWidth = (width - 24) / 3;
  for (let index = 0; index < 3; index += 1) {
    context.fillRect(x - width / 2 + 8 + index * (windowWidth + 2), windowY, windowWidth, height - 16);
  }

  context.fillStyle = "rgba(255, 255, 255, 0.45)";
  context.fillRect(x - width / 2 + 10, windowY + 2, 5, height - 20);

  context.fillStyle = "#263956";
  context.fillRect(x - 2, windowY, 4, height - 16);
  context.fillRect(x - width / 2 - 2, cabinY + height - 5, width + 4, 5);
}

function drawGondolaCabinShadow(gondola) {
  const cable = cableSystem.cables.find((candidate) => candidate.id === gondola.cableId);
  if (!cable) return;
  gondola.alignToCable(cable);
  context.save();
  context.globalAlpha = 0.12;
  context.fillStyle = "#17233b";
  context.beginPath();
  context.ellipse(
    gondola.position.x,
    gondola.position.y + 96,
    gondola.size.width * 0.58,
    6,
    0,
    0,
    Math.PI * 2
  );
  context.fill();
  context.restore();
}

function drawWindVectors(width) {
  const direction = environmentState.windDirection;
  const intensity = Math.min(1, environmentState.windStrength / 32);
  context.save();
  context.strokeStyle = `rgba(255,255,255,${0.25 + intensity * 0.35})`;
  context.lineWidth = 2;
  for (let y = 120; y < 360; y += 72) {
    const startX = direction > 0 ? 30 + (elapsedSeconds * 38 + y) % 120 : width - 150 - (elapsedSeconds * 38 + y) % 120;
    context.beginPath();
    context.moveTo(startX, y);
    context.lineTo(startX + direction * (24 + intensity * 28), y);
    context.moveTo(startX + direction * (24 + intensity * 28), y);
    context.lineTo(startX + direction * (17 + intensity * 22), y - 5);
    context.moveTo(startX + direction * (24 + intensity * 28), y);
    context.lineTo(startX + direction * (17 + intensity * 22), y + 5);
    context.stroke();
  }
  context.restore();
}

function drawForeground(width, height) {
  context.fillStyle = "#264d45";
  context.beginPath();
  context.moveTo(0, 498);
  context.quadraticCurveTo(150, 460, 290, 510);
  context.quadraticCurveTo(470, 472, 650, 514);
  context.quadraticCurveTo(800, 480, 960, 510);
  context.lineTo(960, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();

  context.fillStyle = "#1d4039";
  for (let x = 18; x < width; x += 68) {
    const top = 480 + (x % 3) * 8;
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x - 10, 520);
    context.lineTo(x + 10, 520);
    context.closePath();
    context.fill();
  }
}

function drawLowerControlLevers() {
  const levers = [
    { node: controlNodes[0], x: 170, y: 470 },
    { node: controlNodes[1], x: 790, y: 470 }
  ];

  levers.forEach(({ node, x, y }) => {
    const submerged = isNodeSubmerged(node);
    context.save();
    context.globalAlpha = submerged ? 0.2 : 1;
    context.fillStyle = "#263956";
    context.fillRect(x - 24, y + 18, 48, 8);
    context.strokeStyle = "#263956";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x, y + 18);
    context.lineTo(x + (submerged ? 16 : 5), y - 18);
    context.stroke();
    context.fillStyle = submerged ? "#78939d" : "#ed7d31";
    context.beginPath();
    context.arc(x + (submerged ? 16 : 5), y - 18, 8, 0, Math.PI * 2);
    context.fill();
    context.restore();
  });
}

function drawRisingWater(width, height) {
  const surfaceY = height - (environmentState.waterLevelVisual / 100) * (height - 330);
  const waveOffset = Math.sin(elapsedSeconds * 2.2) * 3;
  const waterGradient = context.createLinearGradient(0, surfaceY - 8, 0, height);
  waterGradient.addColorStop(0, "rgba(179, 227, 232, 0.62)");
  waterGradient.addColorStop(0.12, "rgba(65, 142, 170, 0.68)");
  waterGradient.addColorStop(1, "rgba(31, 92, 126, 0.82)");

  context.fillStyle = waterGradient;
  context.beginPath();
  context.moveTo(0, surfaceY + waveOffset);
  for (let x = 0; x <= width; x += 24) {
    context.lineTo(x, surfaceY + Math.sin(x * 0.035 + elapsedSeconds * 2.2) * 4);
  }
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();

  context.strokeStyle = "rgba(231, 250, 250, 0.82)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(0, surfaceY + waveOffset);
  for (let x = 0; x <= width; x += 24) {
    context.lineTo(x, surfaceY + Math.sin(x * 0.035 + elapsedSeconds * 2.2) * 4);
  }
  context.stroke();

  context.fillStyle = "rgba(255, 255, 255, 0.38)";
  for (let x = 18; x < width; x += 52) {
    const bubbleY = height - ((elapsedSeconds * 18 + x * 0.71) % Math.max(35, height - surfaceY));
    if (bubbleY > surfaceY + 8) {
      context.beginPath();
      context.arc(x + Math.sin(elapsedSeconds + x) * 5, bubbleY, 2 + (x % 3), 0, Math.PI * 2);
      context.fill();
    }
  }

  const submergedCount = activeNodes().filter(isNodeSubmerged).length;
  if (submergedCount > 0) {
    context.fillStyle = "rgba(169, 31, 50, 0.88)";
    context.fillRect(12, 48, 250, 28);
    context.fillStyle = "#ffffff";
    context.font = "700 13px DM Sans, Arial";
    context.fillText(`${submergedCount} lower control${submergedCount === 1 ? "" : "s"} submerged`, 22, 67);
  }

  const upcoming = activeNodes()
    .filter((node) => node.submergeAt !== null && !isNodeSubmerged(node))
    .map((node) => ({ node, remaining: node.submergeAt - elapsedSeconds }))
    .filter((item) => item.remaining <= 3)
    .sort((a, b) => a.remaining - b.remaining)[0];

  if (upcoming) {
    context.fillStyle = "rgba(245, 185, 66, 0.94)";
    context.fillRect(width - 262, 14, 250, 32);
    context.fillStyle = "#17233b";
    context.font = "700 13px DM Sans, Arial";
    context.fillText(`${upcoming.node.name} submerged in ${Math.max(0, Math.ceil(upcoming.remaining))}s`, width - 252, 35);
  }
}

function drawMountainScene() {
  if (!context) return;

  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  drawSky(width, height);
  drawCloud(120, 105, 0.9);
  drawCloud(640, 125, 0.65);
  drawWindVectors(width);
  drawBackground(width, height);

  cableSystem.cables.forEach(drawCable);

  drawCableTower(330, 432, 238);
  drawCableTower(610, 430, 236);

  drawStation(35, 432, true);
  drawStation(833, 430, false);
  drawCableSheaves(cableSystem.cables, cableSystem.supports);

  activeGondolas().forEach(drawGondolaCabinShadow);
  activeGondolas().forEach((gondola) => {
    const cable = cableSystem.cables.find((candidate) => candidate.id === gondola.cableId);
    if (!cable) return;
    gondola.alignToCable(cable);
    drawGondola(gondola);
  });

  collisionWarningPairs.forEach((pair) => {
    pair.gondolas.forEach((gondola) => {
      const pulse = 0.72 + Math.sin(elapsedSeconds * 8) * 0.28;
      context.save();
      context.globalAlpha = pulse;
      context.strokeStyle = isGameOver ? "#a91f32" : "#f5b942";
      context.lineWidth = isGameOver ? 6 : 4;
      context.beginPath();
      context.arc(gondola.position.x, gondola.position.y + 30, gondola.size.width / 2 + 10 + pulse * 5, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    });
  });

  drawForeground(width, height);
  drawLowerControlLevers();
  drawRisingWater(width, height);

  if (isGameOver) {
    context.fillStyle = "rgba(23, 35, 59, 0.78)";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#ffffff";
    context.font = "800 42px Montserrat, Arial";
    context.textAlign = "center";
    context.fillText("GAME OVER", width / 2, height / 2 - 8);
    context.font = "600 18px DM Sans, Arial";
    context.fillText("Safe gondola separation violated", width / 2, height / 2 + 28);
    context.textAlign = "left";
  }

  if (isLevelComplete) {
    context.fillStyle = "rgba(23, 35, 59, 0.78)";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#ffffff";
    context.font = "800 42px Montserrat, Arial";
    context.textAlign = "center";
    context.fillText(`LEVEL ${currentLevel} COMPLETE`, width / 2, height / 2 - 8);
    context.font = "600 18px DM Sans, Arial";
    context.fillText("Safe tramway operation achieved!", width / 2, height / 2 + 28);
    context.textAlign = "left";
  }
}

function openInstructions() {
  if (typeof instructionsDialog.showModal === "function") {
    instructionsDialog.showModal();
  } else {
    instructionsDialog.setAttribute("open", "");
  }
}

function closeInstructions() {
  if (typeof instructionsDialog.close === "function") {
    instructionsDialog.close();
  } else {
    instructionsDialog.removeAttribute("open");
  }
}

function stopAnimationLoop() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}

function startAnimationLoop() {
  stopAnimationLoop();
  previousFrameTime = performance.now();
  animationFrameId = requestAnimationFrame(animateGondolas);
}

function updateStateActions(message = "") {
  if (!stateActions || !stateMessage || !mainMenuButton || !restartLevelButton || !continueButton) return;
  if (gameState === GameState.PLAYING) {
    stateActions.hidden = true;
    stateMessage.textContent = "";
    return;
  }

  if (gameState === GameState.START) {
    stateActions.hidden = true;
    stateMessage.textContent = "";
    continueButton.hidden = true;
    return;
  }

  stateActions.hidden = false;
  stateMessage.textContent = message;

  if (gameState === GameState.PAUSED) {
    continueButton.hidden = false;
    continueButton.textContent = "Resume";
    restartLevelButton.textContent = "Restart Level";
  } else if (gameState === GameState.VICTORY) {
    const hasNextLevel = currentLevel < 5;
    continueButton.hidden = !hasNextLevel;
    continueButton.textContent = hasNextLevel ? `Next Level (${currentLevel + 1})` : "Next Level";
    restartLevelButton.textContent = "Replay Level";
  } else if (gameState === GameState.GAME_OVER) {
    continueButton.hidden = true;
    restartLevelButton.textContent = "Instant Restart";
  }
}

function setGameState(nextState, message = "") {
  gameState = nextState;
  gondolasRunning = nextState === GameState.PLAYING;
  isPaused = nextState === GameState.PAUSED;
  isLevelComplete = nextState === GameState.VICTORY;
  isGameOver = nextState === GameState.GAME_OVER;

  if (nextState === GameState.PLAYING) {
    pauseButton.disabled = false;
    pauseButton.textContent = "Pause";
    pauseButton.setAttribute("aria-pressed", "false");
    startButton.textContent = "Restart Game";
    updateStateActions();
    startAnimationLoop();
  } else if (nextState === GameState.PAUSED) {
    pauseButton.disabled = false;
    pauseButton.textContent = "Resume";
    pauseButton.setAttribute("aria-pressed", "true");
    stopAnimationLoop();
    updateStateActions(message || `Level ${currentLevel} paused. Resume when you are ready.`);
    drawMountainScene();
  } else if (nextState === GameState.VICTORY) {
    pauseButton.disabled = true;
    pauseButton.textContent = "Pause";
    pauseButton.setAttribute("aria-pressed", "false");
    startButton.textContent = "Play Again";
    stopAnimationLoop();
    updateStateActions(
      message ||
      (currentLevel < 5
        ? `Objective complete! Level ${currentLevel} cleared. Continue to Level ${currentLevel + 1}.`
        : `Congratulations! You completed all 5 levels!`)
    );
    drawMountainScene();
  } else if (nextState === GameState.GAME_OVER) {
    pauseButton.disabled = true;
    pauseButton.textContent = "Pause";
    pauseButton.setAttribute("aria-pressed", "false");
    startButton.textContent = "Retry Level";
    stopAnimationLoop();
    updateStateActions(message || "Game over. Restart the level to try again.");
    drawMountainScene();
  } else {
    pauseButton.disabled = true;
    pauseButton.textContent = "Pause";
    pauseButton.setAttribute("aria-pressed", "false");
    startButton.textContent = "Start Game";
    stopAnimationLoop();
    updateStateActions();
    drawMountainScene();
  }
}

function startLevelRun() {
  resetGondolas();
  resetScoreState();
  const levelConfiguration = levelConfigurations[currentLevel];
  environmentState.waterLevel = levelConfiguration.initialWater;
  environmentState.waterLevelVisual = levelConfiguration.initialWater;
  environmentState.windStrength = levelConfiguration.windBase;
  environmentState.windDirection = 1;
  environmentState.cableSway = 0;
  environmentState.cableSwayVelocity = 0;
  submergenceSignature = "";
  statusHeading.textContent = "On the line";
  statusCopy.textContent = `Level ${currentLevel}: ${levelConfiguration.name}. Keep gondolas safely separated.`;
  canvasStatus.textContent = "Gondola line active";
  collisionWarningPairs = [];
  renderControlNodes();
  renderSelectedNode();
  updateHud();
  setGameState(GameState.PLAYING);
  window.dispatchEvent(new CustomEvent("gondola:run-start"));
  canvas.focus();
}

function returnToMainMenu() {
  resetGondolas();
  resetScoreState();
  statusHeading.textContent = "Standby";
  statusCopy.textContent = "The mountain line is ready. Start when you are prepared.";
  canvasStatus.textContent = "Ready at base station";
  renderControlNodes();
  renderSelectedNode();
  updateHud();
  setGameState(GameState.START);
  window.dispatchEvent(new CustomEvent("gondola:restart"));
}

startButton.addEventListener("click", startLevelRun);

function setPaused(paused) {
  if (paused && gameState !== GameState.PLAYING) return;
  if (!paused && gameState !== GameState.PAUSED) return;
  statusHeading.textContent = paused ? "Paused" : "On the line";
  canvasStatus.textContent = paused ? "Run paused" : "Gondola line active";
  setGameState(paused ? GameState.PAUSED : GameState.PLAYING);
  window.dispatchEvent(new CustomEvent(paused ? "gondola:paused" : "gondola:resumed"));
}

pauseButton.addEventListener("click", () => setPaused(!isPaused));

restartButton.addEventListener("click", () => {
  if (gameState === GameState.START) {
    returnToMainMenu();
  } else {
    startLevelRun();
  }
});

mainMenuButton?.addEventListener("click", returnToMainMenu);

restartLevelButton?.addEventListener("click", startLevelRun);

continueButton?.addEventListener("click", () => {
  if (gameState === GameState.PAUSED) {
    setPaused(false);
  } else if (gameState === GameState.VICTORY && currentLevel < 5) {
    switchLevel(currentLevel + 1);
    startLevelRun();
  }
});

instructionsButton.addEventListener("click", openInstructions);
closeDialogButton.addEventListener("click", closeInstructions);
dialogOkButton.addEventListener("click", closeInstructions);

instructionsDialog.addEventListener("click", (event) => {
  if (event.target === instructionsDialog) closeInstructions();
});

aboutButton.addEventListener("click", () => {
  statusHeading.textContent = "North Ridge";
  statusCopy.textContent = "Gondola Rheostat is an alpine route control experience in development.";
  canvasStatus.textContent = "Mountain route overview";
});

soundButton.addEventListener("click", () => {
});

function updateGondolas(timestamp) {
  const deltaSeconds = Math.min((timestamp - previousFrameTime) / 1000, 0.05);
  previousFrameTime = timestamp;

  if (gondolasRunning && !isPaused) {
    elapsedSeconds += deltaSeconds;
    const levelConfiguration = levelConfigurations[currentLevel];
    environmentState.waterLevel = Math.min(
      100,
      levelConfiguration.initialWater + elapsedSeconds * levelConfiguration.waterRiseRate
    );
    const smoothing = 1 - Math.exp(-deltaSeconds * 4);
    environmentState.waterLevelVisual +=
      (environmentState.waterLevel - environmentState.waterLevelVisual) * smoothing;
    const gust =
      12 +
      Math.sin(elapsedSeconds * 0.19) * 5 +
      Math.sin(elapsedSeconds * 0.47 + 1.3) * 3 +
      Math.max(0, Math.sin(elapsedSeconds * 0.09 - 0.8) * 4);
    const windDifficulty = 1 + Math.max(0, currentLevel - 1) * 0.14;
    environmentState.windStrength = Math.max(
      4,
      Math.min(32, levelConfiguration.windBase + (gust - 12) * windDifficulty)
    );
    const directionPhase = Math.sin(elapsedSeconds * 0.11);
    if (directionPhase > 0.82) environmentState.windDirection = 1;
    if (directionPhase < -0.82) environmentState.windDirection = -1;

    const targetSway =
      environmentState.windDirection *
      (2 + environmentState.windStrength * 0.34) *
      (0.72 + 0.28 * Math.sin(elapsedSeconds * 0.73));
    environmentState.cableSwayVelocity +=
      (targetSway - environmentState.cableSway) * deltaSeconds * 1.8;
    environmentState.cableSwayVelocity *= Math.exp(-deltaSeconds * 2.1);
    environmentState.cableSway += environmentState.cableSwayVelocity * deltaSeconds;
    updateSubmergedControls();
    activeGondolas().forEach((gondola) => {
      const node = controlNodes.find((candidate) =>
        candidate.gondolaId === gondola.id
      );
      if (!node) return;
      const nodeSpeed = resistanceToSpeed(node.resistance, node) * node.movement.scale;
      gondola.update(deltaSeconds, nodeSpeed);
    });
    activeGondolas().forEach((gondola) => {
      const cable = cableSystem.cables.find((candidate) => candidate.id === gondola.cableId);
      if (cable) gondola.alignToCable(cable);
    });
    checkGondolaCollisions();
    updateLevelObjective(deltaSeconds);
    awardSafeDistancePoints(deltaSeconds);
    if (environmentState.waterLevel >= 100 && !isLevelComplete && !isGameOver) {
      triggerObjectiveFailure("Water level reached the limit before completion.");
    }
  }
  updateHud();
}

function triggerObjectiveFailure(message) {
  if (isGameOver || isLevelComplete) return;
  awardPoints(-300);
  lastObjectiveFailurePenalty = 300;
  safeObjectiveSeconds = 0;
  statusHeading.textContent = "Objective failed";
  statusCopy.textContent = message;
  canvasStatus.textContent = "Objective failed";
  window.dispatchEvent(new CustomEvent("gondola:collision"));
  const hud = document.getElementById("collision-hud");
  if (hud) {
    hud.textContent = "Objective failed";
    hud.className = "hud-danger";
  }
  updateHud();
  setGameState(GameState.GAME_OVER, `Objective failed: ${message}`);
}

function awardSafeDistancePoints(deltaSeconds) {
  if (isGameOver || isLevelComplete || collisionWarningPairs.length > 0) return;
  safeDistanceRewardAccumulator += deltaSeconds;
  if (safeDistanceRewardAccumulator >= 1) {
    const intervals = Math.floor(safeDistanceRewardAccumulator);
    safeDistanceRewardAccumulator -= intervals;
    awardPoints(intervals * (10 + currentLevel * 2));
  }
}

function isNodeSubmerged(node) {
  return node.submergeAt !== null && elapsedSeconds >= node.submergeAt;
}

function updateSubmergedControls() {
  const signature = activeNodes()
    .map((node) => `${node.id}:${isNodeSubmerged(node) ? "1" : "0"}`)
    .join("|");
  if (signature === submergenceSignature) return;

  submergenceSignature = signature;
  const selected = getSelectedNode();
  if (isNodeSubmerged(selected)) {
    selectedNodeId = activeNodes().find((node) => !isNodeSubmerged(node))?.id ?? selected.id;
  }
  renderControlNodes();
  renderSelectedNode();
}

function updateLevelObjective(deltaSeconds) {
  if (isGameOver || isLevelComplete) return;
  const objectiveSeconds = levelObjectiveSeconds[currentLevel];

  if (collisionWarningPairs.length === 0) {
    safeObjectiveSeconds = Math.min(objectiveSeconds, safeObjectiveSeconds + deltaSeconds);
  } else {
    safeObjectiveSeconds = Math.max(0, safeObjectiveSeconds - deltaSeconds * 0.5);
  }

  if (safeObjectiveSeconds >= objectiveSeconds) {
    completeLevel(currentLevel);
    awardPoints(500 + currentLevel * 100 + Math.max(0, 120 - Math.floor(elapsedSeconds)));
    window.dispatchEvent(new CustomEvent("gondola:level-complete", { detail: { level: currentLevel } }));
    statusHeading.textContent = `Level ${currentLevel} complete`;
    statusCopy.textContent = "You maintained safe gondola separation.";
    canvasStatus.textContent = `Level ${currentLevel} objective complete!`;
    updateHud();
    setGameState(
      GameState.VICTORY,
      currentLevel < 5
        ? `Objective complete! Level ${currentLevel} cleared with score ${Math.round(currentScore)}. Continue to Level ${currentLevel + 1}.`
        : `All 5 levels complete! Final score: ${Math.round(currentScore)}.`
    );
  }
}

function getNodeForGondola(gondola) {
  return activeNodes().find((node) => node.gondolaId === gondola.id);
}

function getGondolaVelocity(gondola) {
  const node = getNodeForGondola(gondola);
  const cable = cableSystem.cables.find((candidate) => candidate.id === gondola.cableId);
  if (!node || !cable) return 0;

  const speed = resistanceToSpeed(node.resistance, node) * node.movement.scale;
  return gondola.direction * speed * (cable.endX - cable.startX);
}

function checkGondolaCollisions() {
  const warningPairs = [];

  const active = activeGondolas();
  for (let firstIndex = 0; firstIndex < active.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < active.length; secondIndex += 1) {
      const first = active[firstIndex];
      const second = active[secondIndex];
      if (first.cableId !== second.cableId) continue;

      const deltaX = first.position.x - second.position.x;
      const deltaY = first.position.y - second.position.y;
      const distance = Math.hypot(deltaX, deltaY);
      const relativeVelocity = getGondolaVelocity(first) - getGondolaVelocity(second);
      const approaching = deltaX * relativeVelocity < 0;

      if (distance < collisionLimits.safeSeparation) {
        triggerGameOver(first, second);
        return;
      }

      if (distance < collisionLimits.warningSeparation && approaching) {
        warningPairs.push({ gondolas: [first, second], distance });
      }
    }
  }

  if (warningPairs.length > 0 && collisionWarningPairs.length === 0) {
    window.dispatchEvent(new CustomEvent("gondola:warning"));
  } else if (warningPairs.length === 0 && collisionWarningPairs.length > 0) {
    window.dispatchEvent(new CustomEvent("gondola:warning-clear"));
  }
  collisionWarningPairs = warningPairs;
  const hud = document.getElementById("collision-hud");
  if (hud) {
    hud.textContent = warningPairs.length > 0
      ? `Warning · ${warningPairs.length} close pair`
      : "Safe separation";
    hud.className = warningPairs.length > 0 ? "hud-warning" : "hud-safe";
  }
  if (canvasStatus) {
    canvasStatus.textContent = warningPairs.length > 0
      ? "Collision warning: increase separation"
      : "Gondola line clear";
  }
}

function triggerGameOver(first, second) {
  if (isGameOver) return;
  awardPoints(-250);
  lastObjectiveFailurePenalty = 250;
  window.dispatchEvent(new CustomEvent("gondola:collision"));
  safeObjectiveSeconds = 0;
  collisionWarningPairs = [{ gondolas: [first, second], distance: 0 }];
  statusHeading.textContent = "Line stopped";
  statusCopy.textContent = `${first.id} and ${second.id} collided on the cable.`;
  const hud = document.getElementById("collision-hud");
  if (hud) hud.textContent = "Collision · Game over";
  if (hud) hud.className = "hud-danger";
  canvasStatus.textContent = "Game over: gondola collision detected";
  updateHud();
  setGameState(GameState.GAME_OVER, `Collision! ${first.id} and ${second.id} violated safe separation.`);
}

function resetGondolas() {
  gondolaStartingState.forEach((startingState) => {
    const gondola = gondolaObjects.find((candidate) => candidate.id === startingState.id);
    if (!gondola) return;
    gondola.progress = startingState.progress;
    gondola.direction = startingState.direction;
  });
  collisionWarningPairs = [];
  isGameOver = false;
  isLevelComplete = false;
  safeObjectiveSeconds = 0;
  const levelConfiguration = levelConfigurations[currentLevel];
  environmentState.waterLevel = levelConfiguration.initialWater;
  environmentState.waterLevelVisual = levelConfiguration.initialWater;
  environmentState.windStrength = levelConfiguration.windBase;
  environmentState.windDirection = 1;
  environmentState.cableSway = 0;
  environmentState.cableSwayVelocity = 0;
  submergenceSignature = "";
  const hud = document.getElementById("collision-hud");
  if (hud) hud.textContent = "Safe separation";
  if (hud) hud.className = "hud-safe";
}

function formatElapsedTime(seconds) {
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function updateHud() {
  const levelElement = document.getElementById("hud-level");
  const timeElement = document.getElementById("hud-time");
  const selectedElement = document.getElementById("hud-selected-node");
  const node = getSelectedNode();
  if (levelElement) levelElement.textContent = String(currentLevel);
  if (timeElement) timeElement.textContent = formatElapsedTime(elapsedSeconds);
  if (selectedElement) selectedElement.textContent = node.name;

  const readouts = document.getElementById("hud-gondola-readouts");
  if (readouts) {
    readouts.innerHTML = activeNodes().map((controlNode) => {
      const gondola = gondolaObjects.find((candidate) => candidate.id === controlNode.gondolaId);
      const speed = resistanceToSpeed(controlNode.resistance, controlNode) * controlNode.movement.scale;
      const direction = gondola ? (gondola.direction >= 0 ? "Forward" : "Reverse") : "Idle";
      return `
        <div class="hud-gondola-row">
          <strong>${gondola?.id ?? controlNode.gondolaId}</strong>
          <strong>${speed.toFixed(3)} route/s</strong>
          <span>${controlNode.resistance} Ω · ${direction}</span>
        </div>
      `;
    }).join("");
  }

  const water = document.getElementById("hud-water");
  const wind = document.getElementById("hud-wind");
  const waterMeter = document.getElementById("water-meter");
  const windMeter = document.getElementById("wind-meter");
  const nextSubmergence = activeNodes()
    .filter((node) => node.submergeAt !== null && !isNodeSubmerged(node))
    .map((node) => node.submergeAt)
    .sort((a, b) => a - b)[0];
  const waterWarning = nextSubmergence !== undefined
    ? ` · next submerge ${Math.max(0, nextSubmergence - elapsedSeconds).toFixed(0)}s`
    : " · lower controls submerged";
  if (water) water.textContent = `${Math.round(environmentState.waterLevel)}%${waterWarning}`;
  if (wind) {
    const directionLabel = environmentState.windDirection > 0 ? "→ East" : "← West";
    wind.textContent = `${directionLabel} · ${Math.round(environmentState.windStrength)} km/h`;
  }
  if (waterMeter) waterMeter.style.width = `${environmentState.waterLevel}%`;
  if (windMeter) windMeter.style.width = `${Math.min(100, environmentState.windStrength / 32 * 100)}%`;
  const objectiveStatus = document.getElementById("objective-status");
  const objectiveMeter = document.getElementById("objective-meter");
  const scoreElement = document.getElementById("hud-score");
  const adjustmentsElement = document.getElementById("hud-adjustments");
  if (scoreElement) scoreElement.textContent = String(Math.round(currentScore)).padStart(4, "0");
  if (adjustmentsElement) adjustmentsElement.textContent = String(successfulAdjustments);
  if (objectiveStatus) {
    objectiveStatus.textContent = `Level ${currentLevel}: ${Math.floor(safeObjectiveSeconds)} / ${levelObjectiveSeconds[currentLevel]} sec safe`;
  }
  if (objectiveMeter) {
    objectiveMeter.style.width = `${Math.min(100, safeObjectiveSeconds / levelObjectiveSeconds[currentLevel] * 100)}%`;
  }
}

function animateGondolas(timestamp) {
  if (gameState !== GameState.PLAYING) {
    animationFrameId = null;
    return;
  }
  updateGondolas(timestamp);
  drawMountainScene();
  if (gameState === GameState.PLAYING) {
    animationFrameId = requestAnimationFrame(animateGondolas);
  } else {
    animationFrameId = null;
  }
}

function updateNodeHud(node) {
  const speed = resistanceToSpeed(node.resistance, node);
  const hud = document.getElementById(node.cableId === "haul-cable" ? "haul-hud" : "return-hud");
  if (hud) hud.textContent = `${node.name}: ${node.resistance} Ω · ${speed.toFixed(3)} route/s`;
}

function setNodeResistance(nodeId, value) {
  const node = controlNodes.find((candidate) => candidate.id === nodeId);
  if (!node) return;
  if (gameState === GameState.PAUSED) {
    canvasStatus.textContent = "Controls unavailable while paused";
    return;
  }
  if (gameState === GameState.VICTORY || gameState === GameState.GAME_OVER) {
    canvasStatus.textContent = "Run ended — restart or continue to adjust controls";
    return;
  }
  if (isNodeSubmerged(node)) {
    canvasStatus.textContent = `${node.name} submerged and unavailable`;
    return;
  }
  const previousResistance = node.resistance;
  node.resistance = clampResistance(value);
  if (node.resistance === previousResistance) return;
  successfulAdjustments += 1;
  awardPoints(15);
  window.dispatchEvent(new CustomEvent("gondola:rheostat-adjust"));
  updateNodeHud(node);
  renderSelectedNode();
  const activeControl = document.querySelector(".selected-node-control");
  if (activeControl) {
    activeControl.classList.add("activated");
    setTimeout(() => activeControl.classList.remove("activated"), 180);
  }
  canvasStatus.textContent = `${node.name}: ${node.resistance} Ω`;
}

function selectNode(nodeId) {
  selectedNodeId = nodeId;
  renderControlNodes();
  renderSelectedNode();
}

function renderControlNodes() {
  const list = document.getElementById("control-node-list");
  list.innerHTML = activeNodes().map((node) => {
    const submerged = isNodeSubmerged(node);
    return `
    <button class="control-node ${node.id === selectedNodeId ? "selected" : ""}" type="button" data-node-id="${node.id}" aria-pressed="${node.id === selectedNodeId}" ${submerged ? "disabled" : ""}>
      <strong>${node.name}</strong>
      <span>${submerged ? "SUBMERGED · unavailable" : `Level ${currentLevel} · ${node.resistance} Ω · ${node.gondolaId}`}</span>
    </button>
  `;
  }).join("");

  list.querySelectorAll(".control-node").forEach((button) => {
    button.addEventListener("click", () => selectNode(button.dataset.nodeId));
  });
}

function renderSelectedNode() {
  const node = getSelectedNode();
  const speed = resistanceToSpeed(node.resistance, node);
  const submerged = isNodeSubmerged(node);
  const panel = document.getElementById("selected-node-panel");
  panel.innerHTML = `
    <div class="selected-node-info">
      <h3>${node.name}</h3>
      <p>${currentLevel === 1 ? "Beginner" : "Advanced"} level ${currentLevel}</p>
      <p>Cable: ${node.cableId}</p>
      <p>Gondola: ${node.gondolaId}</p>
      <p>Calculated speed: ${speed.toFixed(3)} route/s</p>
      ${submerged ? '<p><strong>SUBMERGED — control unavailable</strong></p>' : ""}
    </div>
    <div class="selected-node-control">
      <div class="rheostat-title-row">
        <strong>Coil resistance</strong>
        <output id="selected-resistance-value">${node.resistance} Ω</output>
      </div>
      <div class="rheostat-input-row">
        <button class="resistance-button" type="button" data-change="-5" aria-label="Decrease selected node resistance" ${submerged ? "disabled" : ""}>−</button>
        <input id="selected-resistance" type="range" min="0" max="100" step="1" value="${node.resistance}" aria-label="${node.name} coil resistance" ${submerged ? "disabled" : ""}>
        <button class="resistance-button" type="button" data-change="5" aria-label="Increase selected node resistance" ${submerged ? "disabled" : ""}>+</button>
      </div>
      <div class="range-labels"><span>0 Ω</span><span>100 Ω</span></div>
    </div>
  `;

  const input = panel.querySelector("#selected-resistance");
  input.addEventListener("input", () => setNodeResistance(node.id, input.value));
  panel.querySelectorAll(".resistance-button").forEach((button) => {
    button.addEventListener("click", () => setNodeResistance(node.id, node.resistance + Number(button.dataset.change)));
  });
  updateNodeHud(node);
}

document.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    if (gameState === GameState.PLAYING || gameState === GameState.PAUSED) setPaused(!isPaused);
    return;
  }
  if (event.key.toLowerCase() === "r") {
    event.preventDefault();
    if (gameState !== GameState.START) startLevelRun();
    else returnToMainMenu();
    return;
  }
  if (event.target instanceof HTMLInputElement) return;
  const nodeIndex = Number(event.key) - 1;
  if (nodeIndex >= 0 && nodeIndex < activeNodes().length) {
    const node = activeNodes()[nodeIndex];
    if (!isNodeSubmerged(node) && !isPaused) {
      event.preventDefault();
      selectNode(node.id);
    }
    return;
  }
  if (isPaused) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
    event.preventDefault();
    const node = getSelectedNode();
    if (!isNodeSubmerged(node)) setNodeResistance(node.id, node.resistance - 5);
  } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
    event.preventDefault();
    const node = getSelectedNode();
    if (!isNodeSubmerged(node)) setNodeResistance(node.id, node.resistance + 5);
  }
});

function applyLevelConfiguration(level) {
  const configuration = levelConfigurations[level];
  activeNodes().forEach((node) => {
    if (configuration.resistances[node.id] !== undefined) {
      node.resistance = configuration.resistances[node.id];
    }
  });
  restoreLevelState(level);
  Object.entries(configuration.gondolaPositions).forEach(([gondolaId, progress]) => {
    const gondola = gondolaObjects.find((candidate) => candidate.id === gondolaId);
    if (gondola) {
      gondola.progress = progress;
      gondolaStartingState.find((state) => state.id === gondolaId).progress = progress;
    }
  });
  environmentState.waterLevel = configuration.initialWater;
  environmentState.waterLevelVisual = configuration.initialWater;
  environmentState.windStrength = configuration.windBase;
  environmentState.windDirection = 1;
  environmentState.cableSway = 0;
  environmentState.cableSwayVelocity = 0;
}

function switchLevel(level) {
  const unlocked = level === 1 || completedLevels.has(level - 1);
  if (!unlocked) return;
  saveLevelState(currentLevel);
  currentLevel = level;
  applyLevelConfiguration(level);
  resetScoreState();
  resetGondolas();
  selectedNodeId = activeNodes()[0].id;
  document.querySelectorAll(".level-button").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.level) === level);
  });
  statusHeading.textContent = `Level ${level}`;
  statusCopy.textContent = level === 1
    ? "Keep the beginner tramway gondolas safely separated."
    : `Manage ${activeNodes().length} nodes under rising water and strong crosswind.`;
  canvasStatus.textContent = "Ready at base station";
  renderControlNodes();
  renderSelectedNode();
  updateHud();
  setGameState(GameState.START);
}

document.querySelectorAll(".level-button").forEach((button) => {
  button.addEventListener("click", () => switchLevel(Number(button.dataset.level)));
});

const levelsButton = document.getElementById("levels-button");
const levelSelectionScreen = document.getElementById("level-selection-screen");
const closeLevelsButton = document.getElementById("close-levels");

function updateLevelSelection() {
  [1, 2, 3, 4, 5].forEach((level) => {
    const card = document.querySelector(`[data-level-card="${level}"]`);
    const statusNames = {
      1: "level-one-status",
      2: "level-two-status",
      3: "level-three-status",
      4: "level-four-status",
      5: "level-five-status"
    };
    const status = document.getElementById(statusNames[level]);
    const unlocked = level === 1 || completedLevels.has(level - 1);
    if (card) {
      card.disabled = !unlocked;
      card.classList.toggle("locked", !unlocked);
    }
    if (status) {
      status.textContent = completedLevels.has(level)
        ? "Completed"
        : unlocked ? "Available" : "Complete previous level to unlock";
    }
    const selectorButton = document.querySelector(`.level-button[data-level="${level}"]`);
    if (selectorButton) {
      selectorButton.disabled = !unlocked;
      selectorButton.title = unlocked ? `Play Level ${level}` : "Complete the previous level to unlock";
    }
  });
}

function openLevelSelection() {
  updateLevelSelection();
  if (typeof levelSelectionScreen.showModal === "function") levelSelectionScreen.showModal();
  else levelSelectionScreen.setAttribute("open", "");
}

levelsButton?.addEventListener("click", openLevelSelection);
closeLevelsButton?.addEventListener("click", () => levelSelectionScreen.close());
document.querySelectorAll("[data-level-card]").forEach((card) => {
  card.addEventListener("click", () => {
    const level = Number(card.dataset.levelCard);
    switchLevel(level);
    levelSelectionScreen.close();
  });
});

updateLevelSelection();
applyLevelConfiguration(currentLevel);
renderControlNodes();
renderSelectedNode();
updateHud();
drawMountainScene();
