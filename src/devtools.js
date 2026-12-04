/* Studio Toolbox Dev tools: Icon maker and SVG cleaner. */

const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const { optimize } = require("svgo");

// ------------------------------------------------------------ Icon maker

const ICON_SETS = {
  web: [
    ["favicon-16x16.png", 16],
    ["favicon-32x32.png", 32],
    ["favicon-48x48.png", 48],
    ["apple-touch-icon.png", 180],
    ["android-chrome-192x192.png", 192],
    ["android-chrome-512x512.png", 512]
  ],
  ios: [["ios/AppIcon-1024.png", 1024]],
  android: [
    ["android/mipmap-mdpi/ic_launcher.png", 48],
    ["android/mipmap-hdpi/ic_launcher.png", 72],
    ["android/mipmap-xhdpi/ic_launcher.png", 96],
    ["android/mipmap-xxhdpi/ic_launcher.png", 144],
    ["android/mipmap-xxxhdpi/ic_launcher.png", 192],
    ["android/play-store-512.png", 512]
  ],
  macos: [
    ["icon_16x16.png", 16],
    ["icon_16x16@2x.png", 32],
    ["icon_32x32.png", 32],
    ["icon_32x32@2x.png", 64],
    ["icon_128x128.png", 128],
    ["icon_128x128@2x.png", 256],
    ["icon_256x256.png", 256],
    ["icon_256x256@2x.png", 512],
    ["icon_512x512.png", 512],
    ["icon_512x512@2x.png", 1024]
  ]
};

// ICNS entry types that hold PNG data, by pixel size.
const ICNS_TYPES = [["icp4", 16], ["icp5", 32], ["icp6", 64], ["ic07", 128], ["ic08", 256], ["ic09", 512], ["ic10", 1024]];

function roundedMask(size, radiusPct) {
  const r = Math.round((size * radiusPct) / 100);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}" fill="#fff"/></svg>`);
}

// One square master at 1024 px: artwork centred with padding, optional background and rounded corners.
async function iconMaster(filePath, options = {}) {
  const size = 1024;
  const padding = Math.max(0, Math.min(40, Number(options.padding) || 0));
  const inner = Math.round(size * (1 - (2 * padding) / 100));
  const isSvg = /\.svg$/i.test(filePath);
  let density;
  if (isSvg) {
    // render vectors at (at least) the master size so nothing is upscaled
    const meta = await sharp(filePath).metadata();
    density = Math.min(2400, Math.max(72, Math.ceil((72 * size) / Math.max(meta.width || size, meta.height || size))));
  }
  const art = await sharp(filePath, { unlimited: true, limitInputPixels: false, ...(density ? { density } : {}) })
    .rotate()
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const background = options.background && options.background !== "transparent" ? options.background : { r: 0, g: 0, b: 0, alpha: 0 };
  let master = await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: art, gravity: "centre" }])
    .png()
    .toBuffer();
  const radius = Math.max(0, Math.min(50, Number(options.radius) || 0));
  if (radius > 0) master = await sharp(master).composite([{ input: roundedMask(size, radius), blend: "dest-in" }]).png().toBuffer();
  return master;
}

function pngAt(master, size) {
  return sharp(master).resize(size, size, { kernel: size <= 64 ? "lanczos3" : "lanczos3" }).png({ compressionLevel: 9 }).toBuffer();
}

function buildIco(images) {
  // images: [{ size, data }] — PNG-compressed ICO entries (Windows Vista and later, every browser)
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const at = 6 + index * 16;
    header.writeUInt8(image.size >= 256 ? 0 : image.size, at);
    header.writeUInt8(image.size >= 256 ? 0 : image.size, at + 1);
    header.writeUInt8(0, at + 2);
    header.writeUInt8(0, at + 3);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(image.data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += image.data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

function buildIcns(entries) {
  const chunks = entries.map(({ type, data }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, "ascii");
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write("icns", 0, "ascii");
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

async function writeFile(target, data) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
  return target;
}

async function makeIcons(filePath, folder, options = {}) {
  const platforms = (options.platforms || ["web", "ios", "android", "macos"]).filter((name) => ICON_SETS[name]);
  const master = await iconMaster(filePath, options);
  const cache = new Map();
  const at = async (size) => {
    if (!cache.has(size)) cache.set(size, await pngAt(master, size));
    return cache.get(size);
  };
  const written = [];
  if (platforms.includes("web")) {
    for (const [name, size] of ICON_SETS.web) written.push(await writeFile(path.join(folder, "web", name), await at(size)));
    written.push(await writeFile(path.join(folder, "web", "favicon.ico"), buildIco(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await at(size) }))))));
    const name = options.appName || path.parse(filePath).name;
    const manifest = {
      name,
      short_name: name,
      icons: [
        { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
        { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" }
      ],
      theme_color: options.background && options.background !== "transparent" ? options.background : "#ffffff",
      background_color: "#ffffff",
      display: "standalone"
    };
    written.push(await writeFile(path.join(folder, "web", "site.webmanifest"), JSON.stringify(manifest, null, 2)));
    const snippet = [
      '<link rel="icon" href="/favicon.ico" sizes="any">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<link rel="manifest" href="/site.webmanifest">'
    ].join("\n");
    written.push(await writeFile(path.join(folder, "web", "head-snippet.html"), `${snippet}\n`));
  }
  if (platforms.includes("ios")) {
    // iOS wants a square, opaque 1024 px icon; the system rounds the corners itself.
    const flat = await sharp(await iconMaster(filePath, { ...options, radius: 0 }))
      .flatten({ background: options.background && options.background !== "transparent" ? options.background : "#ffffff" })
      .png()
      .toBuffer();
    written.push(await writeFile(path.join(folder, "ios", "AppIcon-1024.png"), flat));
  }
  if (platforms.includes("android")) {
    for (const [name, size] of ICON_SETS.android) written.push(await writeFile(path.join(folder, name), await at(size)));
  }
  if (platforms.includes("macos")) {
    for (const [name, size] of ICON_SETS.macos) written.push(await writeFile(path.join(folder, "macos", "AppIcon.iconset", name), await at(size)));
    const icns = buildIcns(await Promise.all(ICNS_TYPES.map(async ([type, size]) => ({ type, data: await at(size) }))));
    written.push(await writeFile(path.join(folder, "macos", "AppIcon.icns"), icns));
  }
  return { outputPath: folder, outputs: written, preview: await at(256) };
}

// ------------------------------------------------------------ SVG cleaner

async function cleanSvg(filePath, outputPath, options = {}) {
  const source = await fs.readFile(filePath, "utf8");
  const precision = Math.max(0, Math.min(6, Number(options.precision ?? 2)));
  const overrides = { convertPathData: { floatPrecision: precision }, cleanupNumericValues: { floatPrecision: precision } };
  if (options.keepIds) overrides.cleanupIds = false;
  if (options.keepViewBox !== false) overrides.removeViewBox = false;
  const plugins = [{ name: "preset-default", params: { overrides } }];
  if (options.removeDimensions) plugins.push("removeDimensions");
  if (options.removeColours) plugins.push({ name: "convertColors", params: { currentColor: true } });
  const result = optimize(source, { path: filePath, multipass: options.multipass !== false, plugins, js2svg: { pretty: Boolean(options.pretty), indent: 2 } });
  await fs.writeFile(outputPath, result.data);
  return { outputPath, before: Buffer.byteLength(source), after: Buffer.byteLength(result.data), svg: result.data };
}

module.exports = { makeIcons, cleanSvg };
