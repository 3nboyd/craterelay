// Native database workflow, using generated fictional files only.
const { _electron: electron, expect } = require("@playwright/test");
const fs = require("node:fs/promises");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const { existsSync } = require("node:fs");
let app;
(async () => {
  const base = path.resolve("work", `database-check-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const drive = path.join(base, "Fictional USB");
  const seed = spawnSync(
    process.execPath,
    [
      "scripts/python.cjs",
      "-c",
      "import sys;from pathlib import Path;sys.path.insert(0,'backend/tests');from test_native_import import make_serato,make_engine,make_pdb;r=Path(sys.argv[1]);make_serato(r);make_engine(r);make_pdb(r)",
      drive,
    ],
    { encoding: "utf8" },
  );
  if (seed.status) throw Error(seed.stderr || seed.stdout);
  const sources = [
    path.join(drive, "_Serato_", "database V2"),
    path.join(drive, "Engine Library", "Database2", "m.db"),
    path.join(drive, "PIONEER", "rekordbox", "export.pdb"),
  ];
  const hashes = await Promise.all(
    sources.map(async (p) =>
      crypto
        .createHash("sha256")
        .update(await fs.readFile(p))
        .digest("hex"),
    ),
  );
  const env = {
    ...process.env,
    CRATE_USER_DATA: base,
    CRATE_PYTHON:
      process.env.CRATE_PYTHON ||
      (existsSync(
        path.resolve(
          ".venv",
          process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
        ),
      )
        ? path.resolve(
            ".venv",
            process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
          )
        : process.platform === "win32"
          ? "python"
          : "python3"),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const errors = [];
  async function launch() {
    app = await electron.launch({
      executablePath: process.env.CRATE_TEST_APP
        ? path.join(process.env.CRATE_TEST_APP, "Contents/MacOS/Crate Relay")
        : undefined,
      args: process.env.CRATE_TEST_APP ? [] : ["."],
      env,
    });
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
    page.on("pageerror", (e) => errors.push(e.message));
    await expect(page.getByText(/^Auto saved at /)).toBeVisible();
    return page;
  }
  let page = await launch();
  const main = () => page.locator(".library-pane").first();
  async function importSoftware(name) {
    await app.evaluate(({ dialog }, drive) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [drive],
      });
    }, drive);
    await page
      .getByRole("button", { name: "Import library", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", {
        name: "Find on drive or folder",
        exact: true,
      })
      .click();
    await expect(
      dialog
        .getByRole("group", { name: "Databases found" })
        .getByRole("button"),
    ).toHaveCount(3);
    await dialog
      .getByRole("group", { name: "Databases found" })
      .getByRole("button", { name, exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Import database", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  }
  async function switchTo(prefix) {
    await page
      .getByRole("button", { name: "Switch database", exact: true })
      .click();
    await page
      .getByRole("menu", { name: "Databases", exact: true })
      .getByRole("menuitem", { name: new RegExp(`^${prefix} ·`) })
      .click();
    await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  }
  await importSoftware("Serato");
  await expect(main().locator(".library-track")).toHaveCount(2);
  await expect(main().locator(".bpm").first()).toHaveText("121");
  await page
    .getByRole("textbox", { name: "Set name", exact: true })
    .fill("Serato saved set");
  await page
    .getByRole("button", { name: "Select all All tracks (2)", exact: true })
    .click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(2);
  await importSoftware("Engine DJ");
  await expect(main().locator(".library-track")).toHaveCount(2);
  await expect(main().locator(".bpm").first()).toHaveText("121.5");
  await expect(main().locator(".key-badge").first()).toHaveText("Am");
  await expect(page.locator(".graph-card")).toHaveCount(0);
  await switchTo("Serato");
  await expect(page.locator(".graph-card")).toHaveCount(2);
  await expect(
    page.getByRole("textbox", { name: "Set name", exact: true }),
  ).toHaveValue("Serato saved set");
  await switchTo("Engine DJ");
  await expect(page.locator(".graph-card")).toHaveCount(0);
  await importSoftware("Rekordbox USB");
  await expect(main().locator(".library-track")).toHaveCount(1);
  await expect(main().locator(".bpm")).toHaveText("126.5");
  await expect(main().locator(".key-badge")).toHaveText("Dm");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  const exported = path.join(base, "CDJ handoff.xml");
  await app.evaluate(({ dialog }, exported) => {
    dialog.showSaveDialog = async () => ({
      canceled: false,
      filePath: exported,
    });
  }, exported);
  await page.getByRole("button", { name: "Export set", exact: true }).click();
  await page.getByText("Rekordbox / CDJ handoff", { exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Export playlist", exact: true })
    .click();
  await expect
    .poll(async () => {
      try {
        return await fs.readFile(exported, "utf8");
      } catch {
        return "";
      }
    })
    .toContain("DJ_PLAYLISTS");
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.crate.load())).libraries.length,
    )
    .toBe(3);
  await page
    .getByRole("button", { name: "Switch database", exact: true })
    .click();
  await page.screenshot({
    path: path.join(base, "database-switcher.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await app.close();
  app = undefined;
  page = await launch();
  await switchTo("Serato");
  await expect(page.locator(".graph-card")).toHaveCount(2);
  const switcher = page.getByRole("button", { name: "Switch database", exact: true });
  await switcher.click();
  await page.getByRole("menuitem", { name: /^Options for Serato/ }).click();
  await page.screenshot({
    path: path.join(base, "database-hide.png"),
    animations: "disabled",
  });
  await page.getByRole("menuitem", { name: "Hide database", exact: true }).click();
  await expect(switcher).not.toContainText("Serato");
  await app.close();
  app = undefined;
  page = await launch();
  await page.getByRole("button", { name: "Switch database", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /^Serato/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Hidden databases (1)", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Restore Serato/ }).click();
  await switchTo("Serato");
  await expect(page.locator(".graph-card")).toHaveCount(2);
  for (let i = 0; i < sources.length; i++) {
    if (
      crypto
        .createHash("sha256")
        .update(await fs.readFile(sources[i]))
        .digest("hex") !== hashes[i]
    )
      throw Error("Synthetic vendor source was modified");
  }
  if (errors.length) throw Error(errors.join("\n"));
  await app.close();
  app = undefined;
  console.log(
    JSON.stringify(
      {
        passed: true,
        artifacts: base,
        checks: [
          "synthetic Serato/Engine/Rekordbox USB discovery and native import",
          "tempo and key through native IPC",
          "database switching retains independent sets",
          "cold restart preserves profiles",
          "hide and restore preserves database and set across restart",
          "Rekordbox XML handoff export",
          "source hashes unchanged",
          "no renderer errors",
        ],
      },
      null,
      2,
    ),
  );
})().catch(async (error) => {
  console.error(error);
  if (app) {
    try {
      const p = await app.firstWindow();
      await p.screenshot({ path: "work/database-failure.png" });
      console.error((await p.locator("body").innerText()).slice(-3000));
    } catch {}
    await app.close();
  }
  process.exitCode = 1;
});
