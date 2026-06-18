#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { PNG } = require("pngjs");

const ROOT = path.resolve(__dirname, "..");
const SOURCE = path.join(ROOT, "desktop", "src", "icon.png");
const APP_ICON_TARGET = path.join(ROOT, "desktop", "src", "icon.ico");
const ASSETS_DIR = path.join(ROOT, "desktop", "src", "assets");
const APP_ICON_SIZES = [256, 128, 64, 48, 32, 24, 16];
const TRAY_ICON_SIZES = [64, 48, 32, 24, 16];
const TRAY_TEMPLATE_SIZES = [
  ["tray-template.png", 16, false],
  ["tray-template@2x.png", 32, false],
  ["tray-dev-template.png", 16, true],
  ["tray-dev-template@2x.png", 32, true],
];
const CORNER_RADIUS_RATIO = 0.225;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function alphaForRoundedRect(x, y, size, radius) {
  const px = x + 0.5;
  const py = y + 0.5;
  const half = size / 2;
  const qx = Math.abs(px - half) - (half - radius);
  const qy = Math.abs(py - half) - (half - radius);
  const outsideX = Math.max(qx, 0);
  const outsideY = Math.max(qy, 0);
  const outside = Math.hypot(outsideX, outsideY);
  const inside = Math.min(Math.max(qx, qy), 0);
  const signedDistance = outside + inside - radius;
  return clamp(0.5 - signedDistance, 0, 1);
}

function sampleArea(source, left, top, right, bottom) {
  const x0 = Math.floor(left);
  const x1 = Math.ceil(right);
  const y0 = Math.floor(top);
  const y1 = Math.ceil(bottom);
  let total = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;

  for (let sy = y0; sy < y1; sy++) {
    if (sy < 0 || sy >= source.height) continue;
    const oy = Math.max(0, Math.min(bottom, sy + 1) - Math.max(top, sy));
    if (oy <= 0) continue;

    for (let sx = x0; sx < x1; sx++) {
      if (sx < 0 || sx >= source.width) continue;
      const ox = Math.max(0, Math.min(right, sx + 1) - Math.max(left, sx));
      if (ox <= 0) continue;

      const weight = ox * oy;
      const index = (sy * source.width + sx) * 4;
      const alpha = source.data[index + 3] / 255;
      const weightedAlpha = alpha * weight;
      r += source.data[index] * weightedAlpha;
      g += source.data[index + 1] * weightedAlpha;
      b += source.data[index + 2] * weightedAlpha;
      a += weightedAlpha;
      total += weight;
    }
  }

  if (total === 0 || a === 0) return [0, 0, 0, 0];

  return [
    Math.round(r / a),
    Math.round(g / a),
    Math.round(b / a),
    Math.round((a / total) * 255),
  ];
}

function circleCoverage(x, y, size, radiusRatio = 0.48) {
  const center = size / 2;
  const radius = size * radiusRatio;
  const distance = Math.hypot(x + 0.5 - center, y + 0.5 - center);
  return clamp(radius + 0.5 - distance, 0, 1);
}

function renderLayer(source, size, { mask = "rounded", template = false, devBadge = false } = {}) {
  const png = new PNG({ width: size, height: size, colorType: 6 });
  const sourceSize = Math.min(source.width, source.height);
  const sourceX = (source.width - sourceSize) / 2;
  const sourceY = (source.height - sourceSize) / 2;
  const radius = size * CORNER_RADIUS_RATIO;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const left = sourceX + (x / size) * sourceSize;
      const top = sourceY + (y / size) * sourceSize;
      const right = sourceX + ((x + 1) / size) * sourceSize;
      const bottom = sourceY + ((y + 1) / size) * sourceSize;
      const [r, g, b, a] = sampleArea(source, left, top, right, bottom);
      const coverage = mask === "circle"
        ? circleCoverage(x, y, size)
        : mask === "none"
          ? 1
          : alphaForRoundedRect(x, y, size, radius);
      const index = (y * size + x) * 4;
      const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

      png.data[index] = template ? 0 : r;
      png.data[index + 1] = template ? 0 : g;
      png.data[index + 2] = template ? 0 : b;
      png.data[index + 3] = template
        ? Math.round(a * coverage * clamp((luminance - 0.03) / 0.45, 0, 1))
        : Math.round(a * coverage);
    }
  }

  if (devBadge) paintDevBadge(png, { template });

  return PNG.sync.write(png, { colorType: 6 });
}

function paintDevBadge(png, { template = false } = {}) {
  const size = png.width;
  const radius = Math.max(2.2, size * 0.17);
  const borderRadius = radius + Math.max(1.2, size * 0.045);
  const cx = size - radius - Math.max(1, size * 0.06);
  const cy = size - radius - Math.max(1, size * 0.06);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const borderCoverage = clamp(borderRadius + 0.5 - distance, 0, 1);
      const fillCoverage = clamp(radius + 0.5 - distance, 0, 1);
      const index = (y * size + x) * 4;

      if (borderCoverage > 0) {
        const alpha = Math.round(255 * borderCoverage);
        png.data[index] = template ? 0 : 255;
        png.data[index + 1] = template ? 0 : 255;
        png.data[index + 2] = template ? 0 : 255;
        png.data[index + 3] = Math.max(png.data[index + 3], alpha);
      }

      if (fillCoverage > 0) {
        const alpha = Math.round(255 * fillCoverage);
        png.data[index] = template ? 0 : 245;
        png.data[index + 1] = template ? 0 : 166;
        png.data[index + 2] = template ? 0 : 35;
        png.data[index + 3] = Math.max(png.data[index + 3], alpha);
      }
    }
  }
}

function createIco(layers) {
  const headerSize = 6;
  const entrySize = 16;
  const directorySize = headerSize + layers.length * entrySize;
  const imageSize = layers.reduce((sum, layer) => sum + layer.data.length, 0);
  const out = Buffer.alloc(directorySize + imageSize);

  out.writeUInt16LE(0, 0);
  out.writeUInt16LE(1, 2);
  out.writeUInt16LE(layers.length, 4);

  let imageOffset = directorySize;
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const entryOffset = headerSize + i * entrySize;
    out[entryOffset] = layer.size === 256 ? 0 : layer.size;
    out[entryOffset + 1] = layer.size === 256 ? 0 : layer.size;
    out[entryOffset + 2] = 0;
    out[entryOffset + 3] = 0;
    out.writeUInt16LE(1, entryOffset + 4);
    out.writeUInt16LE(32, entryOffset + 6);
    out.writeUInt32LE(layer.data.length, entryOffset + 8);
    out.writeUInt32LE(imageOffset, entryOffset + 12);
    layer.data.copy(out, imageOffset);
    imageOffset += layer.data.length;
  }

  return out;
}

function main() {
  const source = PNG.sync.read(fs.readFileSync(SOURCE));
  const appLayers = APP_ICON_SIZES.map((size) => ({ size, data: renderLayer(source, size) }));
  fs.writeFileSync(APP_ICON_TARGET, createIco(appLayers));
  console.log(`Generated ${path.relative(ROOT, APP_ICON_TARGET)} (${APP_ICON_SIZES.join(", ")} px)`);

  for (const [fileName, devBadge] of [
    ["tray.ico", false],
    ["tray-dev.ico", true],
  ]) {
    const target = path.join(ASSETS_DIR, fileName);
    const layers = TRAY_ICON_SIZES.map((size) => ({
      size,
      data: renderLayer(source, size, { mask: "circle", devBadge }),
    }));
    fs.writeFileSync(target, createIco(layers));
    console.log(`Generated ${path.relative(ROOT, target)} (${TRAY_ICON_SIZES.join(", ")} px)`);
  }

  for (const [fileName, size, devBadge] of TRAY_TEMPLATE_SIZES) {
    const target = path.join(ASSETS_DIR, fileName);
    fs.writeFileSync(target, renderLayer(source, size, { mask: "none", template: true, devBadge }));
    console.log(`Generated ${path.relative(ROOT, target)} (${size} px)`);
  }
}

main();
