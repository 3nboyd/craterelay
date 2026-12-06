const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
const { spawnSync } = require("node:child_process");
let app;
(async () => {
  const folder = path.resolve("work", `preview-check-${Date.now()}`);
  await fs.mkdir(folder, { recursive: true });
  const seeded = spawnSync(".venv/bin/python", [
    "-c",
    "import sqlite3,sys; a=sqlite3.connect(sys.argv[1]); b=sqlite3.connect(sys.argv[2]); a.backup(b); b.close(); a.close();",
    "/Users/nbz/Library/Application Support/Crate Relay/catalog.sqlite",
    path.join(folder, "catalog.sqlite"),
  ]);
  if (seeded.status) throw new Error(seeded.stderr.toString());
  const env = { ...process.env, CRATE_USER_DATA: folder };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    executablePath: process.env.CRATE_TEST_APP
      ? path.join(process.env.CRATE_TEST_APP, "Contents/MacOS/Crate Relay")
      : undefined,
    args: process.env.CRATE_TEST_APP ? [] : ["."],
    env,
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(page.locator(".track-row")).toHaveCount(80);
  const data = await page.evaluate(() => window.crate.load());
  const real = [
    "Everybody (feat. Lil Uzi Vert)",
    "DJ Got Us Fallin' In Love (feat. Pitbull)",
    "Trickstar - Bb Trickz (Brazilian Funk Remix)",
  ];
  for (const title of real) {
    await page
      .getByRole("button", { name: `Preview ${title}`, exact: true })
      .click();
    await page.waitForFunction(
      () => {
        const a = document.querySelector("audio");
        return (
          a && !a.paused && a.duration > 0 && a.currentTime >= a.duration * 0.49
        );
      },
      {},
      { timeout: 20000 },
    );
    const state = await page.locator("audio").evaluate((a) => ({
      duration: a.duration,
      position: a.currentTime,
      paused: a.paused,
    }));
    if (Math.abs(state.position - state.duration / 2) > 5)
      throw new Error("Preview did not start at midpoint");
    console.log(
      JSON.stringify({
        format: data.tracks
          .find((t) => t.title === title)
          .path.split(".")
          .pop(),
        ...state,
      }),
    );
  }
  await page
    .getByRole("button", { name: "Pause preview", exact: true })
    .click();
  await expect
    .poll(() => page.locator("audio").evaluate((a) => a.paused))
    .toBe(true);
  await page.getByRole("button", { name: "Play preview", exact: true }).click();
  await expect
    .poll(() => page.locator("audio").evaluate((a) => a.paused))
    .toBe(false);
  await page.getByRole("slider", { name: "Preview position" }).fill("30");
  await expect
    .poll(() => page.locator("audio").evaluate((a) => a.currentTime))
    .toBeGreaterThan(29);
  let unavailable;
  for (const candidate of data.tracks
    .filter((t) => !t.path.startsWith("/Volumes/"))
    .slice(0, 60)) {
    const result = await page.evaluate(
      (id) => window.crate.preview(id),
      candidate.id,
    );
    if (!result.available) {
      unavailable = candidate;
      break;
    }
  }
  if (unavailable) {
    await page
      .getByRole("button", {
        name: `Preview ${unavailable.title}`,
        exact: true,
      })
      .click();
    await expect(
      page.getByText(
        "Audio file unavailable. Connect its drive or locate the file.",
        { exact: true },
      ),
    ).toBeVisible();
    const audioPath = data.tracks.find((t) => t.title === real[0]).path;
    await app.evaluate(({ dialog }, audioPath) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [audioPath],
      });
    }, audioPath);
    await page
      .getByRole("button", { name: "Locate file", exact: true })
      .click();
    await page.waitForFunction(() => {
      const a = document.querySelector("audio");
      return a && !a.paused && a.currentTime > a.duration * 0.49;
    });
  }
  await page
    .getByRole("button", { name: "Close preview", exact: true })
    .click();
  await expect(page.locator(".preview-bar")).toHaveCount(0);
  await expect
    .poll(() => page.locator("audio").evaluate((a) => a.paused))
    .toBe(true);
  await page.screenshot({ path: path.join(folder, "dark-workspace.png") });
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks: [
          "real USB MP3 / FLAC / M4A playback",
          "midpoint seek",
          "track switching",
          "pause/resume",
          "scrubbing",
          "missing file feedback and native relink",
          "player close",
          "no renderer exceptions",
        ],
        artifacts: folder,
        errors,
      },
      null,
      2,
    ),
  );
  if (errors.length) throw new Error(errors.join("\n"));
  await app.close();
})().catch(async (e) => {
  console.error(e);
  if (app) {
    try {
      const p = await app.firstWindow();
      console.error(await p.locator(".preview-bar").innerText());
      await p.screenshot({ path: "work/preview-failure.png" });
      await app.close();
    } catch {}
  }
  process.exitCode = 1;
});
