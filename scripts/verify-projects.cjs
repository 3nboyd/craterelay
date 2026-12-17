// Native File menu and persistent project workflow, fictional app data only.
const { _electron: electron, expect } = require("@playwright/test");
const fs = require("node:fs/promises");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
let app;
(async () => {
  const base = path.resolve("work", `projects-check-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const source = path.join(base, "fictional.xml");
  await fs.writeFile(
    source,
    '<VirtualDJ_Database><Song FilePath="/fictional/song.mp3"><Tags Title="Fictional song" Author="Test artist"/><Infos SongLength="240"/><Scan Bpm="0.5" Key="C"/></Song></VirtualDJ_Database>',
  );
  const seed = spawnSync(
    process.execPath,
    [
      "scripts/python.cjs",
      "-c",
      'import sys;sys.path.insert(0,"backend");from craterelay.catalog import Catalog;c=Catalog(sys.argv[1]);c.import_library(sys.argv[2]);c.db.close()',
      path.join(base, "catalog.sqlite"),
      source,
    ],
    { encoding: "utf8" },
  );
  if (seed.status) throw Error(seed.stderr);
  const env = {
    ...process.env,
    CRATE_USER_DATA: base,
    CRATE_PYTHON: path.resolve(".venv/bin/python"),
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
    page.on("pageerror", (e) => errors.push(e.message));
    await expect(page.getByText(/^Auto saved at /)).toBeVisible();
    return page;
  }
  async function command(id) {
    await app.evaluate(({ Menu }, id) => {
      const item = Menu.getApplicationMenu().getMenuItemById(id);
      if (!item) throw Error("Missing native menu " + id);
      item.click();
    }, id);
  }
  let page = await launch();
  const assertMenu = await app.evaluate(({ Menu }) => {
    const menu = Menu.getApplicationMenu();
    return ["open-project", "save-project", "save-project-as"].map(
      (id) => menu.getMenuItemById(id).accelerator,
    );
  });
  if (
    JSON.stringify(assertMenu) !==
    JSON.stringify(["CmdOrCtrl+O", "CmdOrCtrl+S", "CmdOrCtrl+Shift+S"])
  )
    throw Error("Wrong File shortcuts");
  await command("save-project");
  await expect(page.getByRole("status")).toContainText("Saved");
  let files = await fs.readdir(path.join(base, "Files/Projects"));
  if (files.length !== 1) throw Error("Save did not create project");
  const original = path.join(base, "Files/Projects", files[0]);
  const name = page.getByRole("textbox", { name: "Set name", exact: true });
  await name.fill("Updated project");
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  await expect
    .poll(async () => JSON.parse(await fs.readFile(original)).name)
    .toBe("Updated project");
  if (!(await fs.readdir(path.join(base, "Files/Recovery"))).length)
    throw Error("No recovery copy");
  const copy = path.join(base, "Files/Projects", "Copy.craterelay.json");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, copy);
  await command("save-project-as");
  await expect
    .poll(async () => {
      try {
        return JSON.parse(await fs.readFile(copy)).name;
      } catch {
        return null;
      }
    })
    .toBe("Updated project");
  await name.fill("After save as");
  await expect
    .poll(async () => JSON.parse(await fs.readFile(copy)).name)
    .toBe("After save as");
  if (JSON.parse(await fs.readFile(original)).name !== "Updated project")
    throw Error("Save As kept writing original");
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, original);
  await command("open-project");
  await expect(name).toHaveValue("Updated project");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
  await name.fill("Opened edit");
  await expect
    .poll(async () => JSON.parse(await fs.readFile(original)).name)
    .toBe("Opened edit");
  await app.close();
  app = null;
  page = await launch();
  await expect(
    page.getByRole("textbox", { name: "Set name", exact: true }),
  ).toHaveValue("Opened edit");
  await page
    .getByRole("textbox", { name: "Set name", exact: true })
    .fill("Restart edit");
  await expect
    .poll(async () => JSON.parse(await fs.readFile(original)).name)
    .toBe("Restart edit");
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    JSON.stringify({
      ok: true,
      base,
      checks: [
        "native File accelerators",
        "Save default folder",
        "autosave and recovery",
        "Save As switches target",
        "Open binds project",
        "restart retains binding",
      ],
    }),
  );
  await app.close();
  app = null;
})().catch(async (error) => {
  console.error(error);
  if (app) await app.close().catch(() => {});
  process.exitCode = 1;
});
