"use strict";

const canvas = document.getElementById("game-canvas");
const context = canvas.getContext("2d");

if (context) {
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
}
