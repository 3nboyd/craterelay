// Exercise real playback without private music or a personal application catalog.
const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
const { existsSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
let app;
(async () => {
  const base = path.resolve("work", `preview-check-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const wav = path.join(base, "demo.wav");
  const source = path.join(base, "demo.xml");
  const seeded = spawnSync(
    process.execPath,
    [
      "scripts/python.cjs",
      "-c",
      'import sys,wave,struct,math; from pathlib import Path; sys.path.insert(0,"backend"); from craterelay.catalog import Catalog; audio=wave.open(sys.argv[1],"wb"); audio.setparams((1,2,8000,0,"NONE","not compressed")); audio.writeframes(b"".join(struct.pack("<h",int(1500*math.sin(i*2*math.pi*220/8000))) for i in range(8000*12))); audio.close(); import xml.etree.ElementTree as E; root=E.Element("VirtualDJ_Database"); song=E.SubElement(root,"Song",FilePath=sys.argv[1]); E.SubElement(song,"Tags",Title="Synthetic Preview",Author="Crate Relay"); E.SubElement(song,"Infos",SongLength="12"); E.ElementTree(root).write(sys.argv[2]); c=Catalog(sys.argv[3]); c.import_library(sys.argv[2]); c.db.close()',
      wav,
      source,
      path.join(base, "catalog.sqlite"),
    ],
    { encoding: "utf8" },
  );
  if (seeded.status !== 0) throw new Error(seeded.stderr || seeded.stdout);
  const venv = path.resolve(
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const env = {
    ...process.env,
    CRATE_USER_DATA: base,
    CRATE_PYTHON:
      process.env.CRATE_PYTHON ||
      (existsSync(venv)
        ? venv
        : process.platform === "win32"
          ? "python"
          : "python3"),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ args: ["."], env });
  const page = await app.firstWindow();
    await page.getByRole("dialog", { name: "Open a set" })
      .getByRole("button", { name: "Close dialog" }).click();
    await app.evaluate(({ dialog }) => {
      const showMessageBox = dialog.showMessageBox.bind(dialog);
      dialog.showMessageBox = (window, options) =>
        options?.message === "Save this set before closing?"
          ? Promise.resolve({ response: 1 })
          : showMessageBox(window, options);
    });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  await page
    .getByRole("button", { name: "Preview Synthetic Preview", exact: true })
    .click();
  await expect
    .poll(() =>
      page.locator("audio").evaluate((a) => !a.paused && a.currentTime >= 6),
    )
    .toBe(true);
  const audio = page.locator("audio");
  const state = await audio.evaluate((a) => ({
    duration: a.duration,
    position: a.currentTime,
  }));
  if (state.duration !== 12 || state.position > 10)
    throw new Error("Midpoint playback mismatch");
  await page
    .getByRole("button", { name: "Pause preview", exact: true })
    .click();
  await expect.poll(() => audio.evaluate((a) => a.paused)).toBe(true);
  await page.getByRole("button", { name: "Play preview", exact: true }).click();
  await expect.poll(() => audio.evaluate((a) => a.paused)).toBe(false);
  if (errors.length) throw new Error(errors.join("\n"));
  await app.close();
  app = undefined;
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks: [
          "synthetic WAV import",
          "native audio streaming",
          "midpoint start",
          "pause",
          "resume",
          "no renderer errors",
        ],
        artifacts: base,
      },
      null,
      2,
    ),
  );
})().catch(async (error) => {
  console.error(error);
  if (app) await app.close();
  process.exitCode = 1;
});
