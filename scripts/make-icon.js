const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const sharp = require("sharp");

const root = path.join(__dirname, "..");
const assetsDir = path.join(root, "assets");
const iconsetDir = path.join(assetsDir, "icon.iconset");

// ReproKit 2.0 mark: registration target on press red, with crop marks and a
// colour bar. Exported from Figma "ReproKit 2.0 — Redesign" › App icon.
const svg = `
<svg width="1024" height="1024" viewBox="0 0 1024 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="shadow" x="72" y="86" width="880" height="880" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feFlood flood-opacity="0" result="BackgroundImageFix"/>
      <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
      <feOffset dy="14"/>
      <feGaussianBlur stdDeviation="14"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.3 0"/>
      <feBlend mode="normal" in2="BackgroundImageFix" result="dropShadow"/>
      <feBlend mode="normal" in="SourceGraphic" in2="dropShadow" result="shape"/>
    </filter>
  </defs>
  <g filter="url(#shadow)">
    <path d="M100 396C100 292.39 100 240.585 120.164 201.012C137.9 166.202 166.202 137.9 201.012 120.164C240.585 100 292.39 100 396 100H628C731.61 100 783.415 100 822.988 120.164C857.798 137.9 886.1 166.202 903.836 201.012C924 240.585 924 292.39 924 396V628C924 731.61 924 783.415 903.836 822.988C886.1 857.798 857.798 886.1 822.988 903.836C783.415 924 731.61 924 628 924H396C292.39 924 240.585 924 201.012 903.836C166.202 886.1 137.9 857.798 120.164 822.988C100 783.415 100 731.61 100 628V396Z" fill="#C24B3E"/>
  </g>
  <g opacity="0.5" stroke="#141413" stroke-width="12">
    <path d="M168 236H216M236 168V216"/>
    <path d="M856 236H808M788 168V216"/>
    <path d="M168 788H216M236 856V808"/>
    <path d="M856 788H808M788 856V808"/>
  </g>
  <path d="M512 490H340C340 444.383 358.121 400.634 390.378 368.378C422.634 336.121 466.383 318 512 318V490Z" fill="#E8D8B8"/>
  <path d="M512 490V318C557.617 318 601.366 336.121 633.622 368.378C665.879 400.634 684 444.383 684 490H512Z" fill="#141413"/>
  <path d="M512 490H684C684 535.617 665.879 579.366 633.622 611.622C601.366 643.879 557.617 662 512 662V490Z" fill="#E8D8B8"/>
  <path d="M512 490V662C466.383 662 422.634 643.879 390.378 611.622C358.121 579.366 340 535.617 340 490H512Z" fill="#141413"/>
  <circle cx="512" cy="490" r="210" stroke="#E8D8B8" stroke-width="20"/>
  <path d="M512 228V318M512 662V752M250 490H340M684 490H774" stroke="#E8D8B8" stroke-width="20"/>
  <rect x="384" y="820" width="64" height="28" fill="#E8D8B8"/>
  <rect x="448" y="820" width="64" height="28" fill="#D0A751"/>
  <rect x="512" y="820" width="64" height="28" fill="#36A9A1"/>
  <rect x="576" y="820" width="64" height="28" fill="#141413"/>
</svg>`;

const sizes = [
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
];

function execFilePromise(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr || error.message));
        return;
      }
      resolve(stdout);
    });
  });
}

async function main() {
  await fs.mkdir(iconsetDir, { recursive: true });
  await sharp(Buffer.from(svg)).png().resize(1024, 1024).toFile(path.join(assetsDir, "icon-1024.png"));
  await Promise.all(
    sizes.map(([fileName, size]) =>
      sharp(Buffer.from(svg))
        .png()
        .resize(size, size)
        .toFile(path.join(iconsetDir, fileName))
    )
  );
  await execFilePromise("iconutil", ["-c", "icns", iconsetDir, "-o", path.join(assetsDir, "icon.icns")]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
