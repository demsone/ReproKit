const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.join(__dirname, "..");
const releaseDir = path.join(root, "release");
const oldDir = path.join(releaseDir, "old");
const { version } = require(path.join(root, "package.json"));

const releaseFilePattern = /^ReproKit-(.+)\.(dmg|zip|blockmap)$/;
const versionedZipPattern = /^ReproKit-(.+)-arm64-mac\.zip(?:\.blockmap)?$/;

function isCurrentRelease(fileName) {
  return fileName.includes(`ReproKit-${version}.`) || fileName.includes(`ReproKit-${version}-arm64-mac.`);
}

function isVersionedRelease(fileName) {
  return releaseFilePattern.test(fileName) || versionedZipPattern.test(fileName);
}

async function main() {
  let entries = [];
  try {
    entries = await fs.readdir(releaseDir, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  const oldFiles = entries.filter((entry) => entry.isFile() && isVersionedRelease(entry.name) && !isCurrentRelease(entry.name));
  if (!oldFiles.length) return;

  await fs.mkdir(oldDir, { recursive: true });

  for (const entry of oldFiles) {
    const source = path.join(releaseDir, entry.name);
    const target = path.join(oldDir, entry.name);
    await fs.rename(source, target);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
