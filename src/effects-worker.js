/* Runs one Studio Toolbox effect off the main thread so the window stays responsive. */
const { parentPort, workerData } = require("node:worker_threads");
const { EFFECTS } = require("./effects");

(async () => {
  const { effect, filePath, outputPath, options } = workerData;
  try {
    const result = await EFFECTS[effect].run(filePath, outputPath, options);
    parentPort.postMessage({ ok: true, result });
  } catch (error) {
    parentPort.postMessage({ ok: false, error: error.message || String(error) });
  }
})();
