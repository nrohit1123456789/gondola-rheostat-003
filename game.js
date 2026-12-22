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

function drawMountainScene() {
  if (!context) return;

  const { width, height } = canvas;
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#8bbbd1");
  sky.addColorStop(1, "#d9e8ea");
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);

  context.fillStyle = "rgba(255, 255, 255, 0.75)";
  context.beginPath();
  context.arc(790, 95, 52, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#738e9a";
  context.beginPath();
  context.moveTo(0, 390);
  context.lineTo(230, 155);
  context.lineTo(430, 390);
  context.closePath();
  context.fill();

  context.fillStyle = "#557885";
  context.beginPath();
  context.moveTo(250, 390);
  context.lineTo(560, 85);
  context.lineTo(820, 390);
  context.closePath();
  context.fill();

  context.fillStyle = "#edf2ef";
  context.beginPath();
  context.moveTo(560, 85);
  context.lineTo(490, 185);
  context.lineTo(545, 168);
  context.lineTo(590, 205);
  context.lineTo(630, 155);
  context.closePath();
  context.fill();

  context.fillStyle = "#4d7468";
  context.beginPath();
  context.moveTo(0, 390);
  context.quadraticCurveTo(240, 320, 480, 390);
  context.quadraticCurveTo(730, 310, 960, 390);
  context.lineTo(960, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();

  context.fillStyle = "#2f594f";
  context.fillRect(0, 430, width, 110);

  context.strokeStyle = "#263956";
  context.lineWidth = 7;
  context.beginPath();
  context.moveTo(70, 405);
  context.lineTo(700, 405);
  context.stroke();

  context.fillStyle = "#ed7d31";
  context.fillRect(86, 355, 75, 50);
  context.fillStyle = "#263956";
  context.fillRect(105, 377, 36, 28);

  context.fillStyle = "#a9d8cb";
  context.fillRect(620, 365, 54, 40);
  context.fillStyle = "#263956";
  context.fillRect(635, 375, 24, 30);

  context.strokeStyle = "#263956";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(647, 365);
  context.lineTo(647, 340);
  context.stroke();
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

startButton.addEventListener("click", () => {
  statusHeading.textContent = "On the line";
  statusCopy.textContent = "The gondola run is ready. Gameplay systems can be connected here.";
  canvasStatus.textContent = "Gondola line ready";
  startButton.textContent = "Restart Game";
  canvas.focus();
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
  const enabled = soundButton.getAttribute("aria-pressed") !== "true";
  soundButton.setAttribute("aria-pressed", String(enabled));
  soundButton.textContent = `Sound: ${enabled ? "On" : "Off"}`;
});

drawMountainScene();
