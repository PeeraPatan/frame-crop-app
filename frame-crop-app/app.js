const canvas = document.querySelector("#editorCanvas");
const ctx = canvas.getContext("2d");
const stageWrap = document.querySelector(".stage-wrap");
const fileInput = document.querySelector("#fileInput");
const dropZone = document.querySelector("#dropZone");
const zoomInput = document.querySelector("#zoomInput");
const rotateInput = document.querySelector("#rotateInput");
const downloadButton = document.querySelector("#downloadButton");
const fitButton = document.querySelector("#fitButton");
const centerButton = document.querySelector("#centerButton");
const resetButton = document.querySelector("#resetButton");

function loadAsset(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

let frame;
let mask;

const state = {
  image: null,
  x: canvas.width / 2,
  y: canvas.height / 2,
  scale: 1,
  rotation: 0,
  dragging: false,
  lastX: 0,
  lastY: 0,
  pointers: new Map(),
  pinchDistance: 0,
  pinchScale: 1,
};

function drawChecker() {
  const size = 24;
  ctx.save();
  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e6e1d8";
  for (let y = 0; y < canvas.height; y += size) {
    for (let x = 0; x < canvas.width; x += size) {
      if ((x / size + y / size) % 2 === 0) ctx.fillRect(x, y, size, size);
    }
  }
  ctx.restore();
}

function drawPhoto(targetCtx) {
  if (!state.image) return;
  targetCtx.save();
  targetCtx.translate(state.x, state.y);
  targetCtx.rotate((state.rotation * Math.PI) / 180);
  targetCtx.scale(state.scale, state.scale);
  targetCtx.drawImage(state.image, -state.image.width / 2, -state.image.height / 2);
  targetCtx.restore();
}

function render({ transparent = false } = {}) {
  if (!frame || !mask) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!transparent) drawChecker();

  const photoLayer = document.createElement("canvas");
  photoLayer.width = canvas.width;
  photoLayer.height = canvas.height;
  const photoCtx = photoLayer.getContext("2d");
  drawPhoto(photoCtx);
  photoCtx.globalCompositeOperation = "destination-in";
  photoCtx.drawImage(mask, 0, 0);

  ctx.drawImage(photoLayer, 0, 0);
  ctx.drawImage(frame, 0, 0);
}

function getMaskBounds() {
  const off = document.createElement("canvas");
  off.width = canvas.width;
  off.height = canvas.height;
  const offCtx = off.getContext("2d");
  offCtx.drawImage(mask, 0, 0);
  const pixels = offCtx.getImageData(0, 0, off.width, off.height).data;
  let minX = off.width;
  let minY = off.height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < off.height; y += 1) {
    for (let x = 0; x < off.width; x += 1) {
      if (pixels[(y * off.width + x) * 4 + 3] > 0) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function fitImage() {
  if (!state.image) return;
  const bounds = getMaskBounds();
  const scaleX = bounds.width / state.image.width;
  const scaleY = bounds.height / state.image.height;
  state.scale = Math.max(scaleX, scaleY) * 1.03;
  state.x = bounds.minX + bounds.width / 2;
  state.y = bounds.minY + bounds.height / 2;
  state.rotation = 0;
  zoomInput.value = state.scale;
  rotateInput.value = state.rotation;
  render();
}

function loadFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      state.image = img;
      dropZone.classList.add("is-hidden");
      fitImage();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const touch = event.touches?.[0] || event.changedTouches?.[0] || event;
  return {
    x: ((touch.clientX - rect.left) / rect.width) * canvas.width,
    y: ((touch.clientY - rect.top) / rect.height) * canvas.height,
  };
}

function pointerDistance() {
  const points = [...state.pointers.values()];
  if (points.length < 2) return 0;
  return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
}

fileInput.addEventListener("change", (event) => loadFile(event.target.files[0]));

function handleDragOver(event) {
  event.preventDefault();
  dropZone.classList.add("is-active");
}

function handleDragLeave() {
  dropZone.classList.remove("is-active");
}

function handleDrop(event) {
  event.preventDefault();
  dropZone.classList.remove("is-active");
  loadFile(event.dataTransfer.files[0]);
}

dropZone.addEventListener("dragover", handleDragOver);
dropZone.addEventListener("dragleave", handleDragLeave);
dropZone.addEventListener("drop", handleDrop);
stageWrap.addEventListener("dragover", handleDragOver);
stageWrap.addEventListener("dragleave", handleDragLeave);
stageWrap.addEventListener("drop", handleDrop);

canvas.addEventListener("pointerdown", (event) => {
  if (!state.image) return;
  canvas.setPointerCapture(event.pointerId);
  const point = canvasPoint(event);
  state.pointers.set(event.pointerId, point);
  if (state.pointers.size === 2) {
    state.pinchDistance = pointerDistance();
    state.pinchScale = state.scale;
    state.dragging = false;
    return;
  }
  state.dragging = true;
  state.lastX = point.x;
  state.lastY = point.y;
});

canvas.addEventListener("pointermove", (event) => {
  if (state.pointers.has(event.pointerId)) {
    state.pointers.set(event.pointerId, canvasPoint(event));
  }
  if (state.pointers.size === 2 && state.pinchDistance > 0) {
    state.scale = Math.min(4, Math.max(0.2, state.pinchScale * (pointerDistance() / state.pinchDistance)));
    zoomInput.value = state.scale;
    render();
    return;
  }
  if (!state.dragging) return;
  const point = canvasPoint(event);
  state.x += point.x - state.lastX;
  state.y += point.y - state.lastY;
  state.lastX = point.x;
  state.lastY = point.y;
  render();
});

function endPointer(event) {
  state.pointers.delete(event.pointerId);
  state.dragging = false;
}

canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);

canvas.addEventListener("wheel", (event) => {
  if (!state.image) return;
  event.preventDefault();
  const factor = event.deltaY < 0 ? 1.05 : 0.95;
  state.scale = Math.min(4, Math.max(0.2, state.scale * factor));
  zoomInput.value = state.scale;
  render();
}, { passive: false });

zoomInput.addEventListener("input", () => {
  state.scale = Number(zoomInput.value);
  render();
});

rotateInput.addEventListener("input", () => {
  state.rotation = Number(rotateInput.value);
  render();
});

document.querySelectorAll("[data-nudge]").forEach((button) => {
  button.addEventListener("click", () => {
    const amount = 12;
    const direction = button.dataset.nudge;
    if (direction === "up") state.y -= amount;
    if (direction === "down") state.y += amount;
    if (direction === "left") state.x -= amount;
    if (direction === "right") state.x += amount;
    render();
  });
});

fitButton.addEventListener("click", fitImage);

centerButton.addEventListener("click", () => {
  const bounds = getMaskBounds();
  state.x = bounds.minX + bounds.width / 2;
  state.y = bounds.minY + bounds.height / 2;
  render();
});

resetButton.addEventListener("click", () => {
  state.image = null;
  state.scale = 1;
  state.rotation = 0;
  state.x = canvas.width / 2;
  state.y = canvas.height / 2;
  zoomInput.value = 1;
  rotateInput.value = 0;
  fileInput.value = "";
  dropZone.classList.remove("is-hidden");
  render();
});

downloadButton.addEventListener("click", () => {
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  const exportCtx = exportCanvas.getContext("2d");

  const maskedPhoto = document.createElement("canvas");
  maskedPhoto.width = canvas.width;
  maskedPhoto.height = canvas.height;
  const maskedCtx = maskedPhoto.getContext("2d");
  drawPhoto(maskedCtx);
  maskedCtx.globalCompositeOperation = "destination-in";
  maskedCtx.drawImage(mask, 0, 0);

  exportCtx.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
  exportCtx.drawImage(maskedPhoto, 0, 0);
  exportCtx.drawImage(frame, 0, 0);

  const link = document.createElement("a");
  link.download = "framed-crop.png";
  link.href = exportCanvas.toDataURL("image/png");
  link.click();
});

Promise.all([
  loadAsset("./assets/frame-overlay.png?v=4"),
  loadAsset("./assets/inner-mask.png?v=4"),
]).then(([frameImage, maskImage]) => {
  frame = frameImage;
  mask = maskImage;
  render();
});
