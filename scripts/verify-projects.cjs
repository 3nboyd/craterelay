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
    await expect(
      page.getByRole("heading", { name: "Open a set" }),
    ).toBeVisible();
    await app.evaluate(({ dialog }) => {
      global.__projectTest = { response: 2, prompts: [] };
      dialog.showMessageBox = async (_window, options) => {
        global.__projectTest.prompts.push(options);
        return { response: global.__projectTest.response };
      };
    });
    return page;
  }
  async function chooseClose(response, quit) {
    await app.evaluate(
      ({ app, BrowserWindow }, { response, quit }) => {
        global.__projectTest.response = response;
        setImmediate(() => {
          if (quit) app.quit();
          else BrowserWindow.getAllWindows()[0].close();
        });
      },
      { response, quit },
    );
  }
  async function command(id) {
    await app.evaluate(({ Menu }, id) => {
      const item = Menu.getApplicationMenu().getMenuItemById(id);
      if (!item) throw Error("Missing native menu " + id);
      item.click();
    }, id);
  }
  let page = await launch();
  await page.getByRole("button", { name: "New set", exact: true }).click();
  const assertMenu = await app.evaluate(({ Menu }) => {
    const menu = Menu.getApplicationMenu();
    return [
      "new-project",
      "open-project",
      "save-project",
      "save-project-as",
    ].map((id) => menu.getMenuItemById(id).accelerator);
  });
  if (
    JSON.stringify(assertMenu) !==
    JSON.stringify([
      "CmdOrCtrl+N",
      "CmdOrCtrl+O",
      "CmdOrCtrl+S",
      "CmdOrCtrl+Shift+S",
    ])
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
  await chooseClose(2, false);
  await expect
    .poll(() => app.evaluate(() => global.__projectTest.prompts.length))
    .toBe(1);
  await expect(name).toHaveValue("Opened edit");
  const prompt = await app.evaluate(() => global.__projectTest.prompts[0]);
  if (prompt.buttons.join("|") !== "Save|Don’t Save|Cancel")
    throw Error("Close prompt choices are missing");
  const closed = app.waitForEvent("close");
  await chooseClose(0, true);
  await closed;
  app = null;
  page = await launch();
  await page
    .getByRole("button", { name: "Resume autosaved set", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Set name", exact: true }),
  ).toHaveValue("Opened edit");
  await page
    .getByRole("textbox", { name: "Set name", exact: true })
    .fill("Restart edit");
  await expect
    .poll(async () => JSON.parse(await fs.readFile(original)).name)
    .toBe("Restart edit");
  await command("new-project");
  await expect(
    page.getByRole("textbox", { name: "Set name", exact: true }),
  ).toHaveValue("Untitled set");
  await page
    .getByRole("textbox", { name: "Set name", exact: true })
    .fill("Another set");
  await expect
    .poll(async () => {
      const directory = path.join(base, "Files/Projects");
      const documents = await Promise.all(
        (await fs.readdir(directory)).map(async (file) =>
          JSON.parse(await fs.readFile(path.join(directory, file), "utf8")),
        ),
      );
      return documents.some((document) => document.name === "Another set");
    })
    .toBe(true);
  if (JSON.parse(await fs.readFile(original)).name !== "Restart edit")
    throw Error("New Set modified the previous project");
  // Simulate the prior version's catalog-only autosave, then open a different set.
  await page.evaluate(async () => {
    const { workspace } = await window.crate.load();
    await window.crate.newProject();
    await window.crate.save({ ...workspace, name: "Legacy draft" });
  });
  const legacyClosed = app.waitForEvent("close");
  await chooseClose(1, true);
  await legacyClosed;
  app = null;
  page = await launch();
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, original);
  await page.getByRole("button", { name: "Open existing set" }).click();
  await expect(page.getByRole("textbox", { name: "Set name", exact: true }))
    .toHaveValue("Restart edit");
  const legacyFile = path.join(base, "Files/Projects", "Legacy draft.craterelay.json");
  if (JSON.parse(await fs.readFile(legacyFile, "utf8")).name !== "Legacy draft")
    throw Error("Opening another set lost the legacy catalog-only autosave");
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
        "New Set uses a separate autosave file",
        "native close Cancel and Save",
        "opening a project preserves a legacy catalog-only autosave",
      ],
    }),
  );
  const discarded = app.waitForEvent("close");
  await chooseClose(1, true);
  await discarded;
  app = null;
})().catch(async (error) => {
  console.error(error);
  if (app) {
    await app
      .evaluate(({ dialog }) => {
        dialog.showMessageBox = async () => ({ response: 1 });
      })
      .catch(() => {});
    await app.close().catch(() => {});
  }
  process.exitCode = 1;
});
