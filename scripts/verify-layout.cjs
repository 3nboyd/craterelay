// Reproducible desktop walkthrough. Uses fictional metadata and isolated app data.
const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
let app;
(async () => {
  const base = path.resolve("work", `release-check-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const titles = [
    "First Light",
    "Side Streets",
    "Afterglow",
    "Neon Garden",
    "Open Water",
    "Night Signal",
    "High Tide",
    "Last Train",
  ];
  const xml =
    "<VirtualDJ_Database>" +
    titles
      .map(
        (title, i) =>
          `<Song FilePath="/fictional/Crate Relay/${i}.mp3"><Tags Title="${title}" Author="Demo Artist ${i + 1}" Genre="House"/><Infos SongLength="240"/><Scan Bpm="${60 / (120 + i)}" Key="${["C", "G", "D", "A", "E", "B", "F#", "Db"][i]}"/></Song>`,
      )
      .join("") +
    "</VirtualDJ_Database>";
  const source = path.join(base, "fictional-library.xml");
  await fs.writeFile(source, xml);
  const seed = spawnSync(
    process.execPath,
    [
      "scripts/python.cjs",
      "-c",
      'import sys,json; sys.path.insert(0,"backend"); from craterelay.catalog import Catalog; c=Catalog(sys.argv[1]); d=c.import_library(sys.argv[2]); ids=[t["id"] for t in d["tracks"]]; lists=[{"id":"release-dawn","name":"Dawn crate","group":"Fictional","trackIds":ids[:4],"kind":"playlist"},{"id":"release-late","name":"Late crate","group":"Fictional","trackIds":ids[4:],"kind":"playlist"}]; c.db.executemany("INSERT INTO collections VALUES(?,?)",[(x["id"],json.dumps(x)) for x in lists]); c.db.commit(); c.db.close()',
      path.join(base, "catalog.sqlite"),
      source,
    ],
    { encoding: "utf8" },
  );
  if (seed.status !== 0) throw new Error(seed.stderr || seed.stdout);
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

  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1440, 900),
  );
  await expect(
    page.getByRole("separator", { name: "Folder browser width" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Sideview", exact: true }),
  ).toBeVisible();
  if (
    await page.getByRole("heading", { name: "Sideview", exact: true }).count()
  )
    throw Error("visible Sideview heading");
  const folder = page.locator(".sidebar");
  const pane = page.locator(".library-panes");
  const fb = await folder.boundingBox(),
    pb = await pane.boundingBox();
  if (Math.abs(fb.y - pb.y) > 2) throw Error("sidebar not aligned");
  await page.getByRole("separator", { name: "Folder browser width" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("separator", { name: "Folder browser width" }),
  ).toHaveAttribute("aria-valuenow", "295");
  await page.getByRole("button", { name: "Collapse Sideview" }).click();
  await expect(
    page.getByRole("region", { name: "Sideview", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Expand Sideview" }).click();
  await expect(
    page.getByRole("region", { name: "Sideview", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Lists/ }).click();
  await page.locator(".source-item").filter({ hasText: "Dawn crate" }).click();
  await expect(
    page
      .locator(".library-pane")
      .first()
      .getByRole("heading", { name: "Dawn crate" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(4);
  await page
    .getByRole("button", { name: "Remove First Light from set", exact: true })
    .click();
  await expect(page.locator(".graph-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(4);
  const bounds = await page.locator(".graph-card").evaluateAll((cards) =>
    cards.map((card) => {
      const b = card.getBoundingClientRect();
      return { left: b.left, right: b.right };
    }),
  );
  for (let i = 1; i < bounds.length; i++)
    if (bounds[i].left < bounds[i - 1].right)
      throw Error("Set cards overlap after Undo");
  const divider = page.getByRole("separator", { name: "Folder browser width" });
  const db = await divider.boundingBox();
  await page.mouse.move(db.x + db.width / 2, db.y + 30);
  await page.mouse.down();
  await page.mouse.move(db.x + 40, db.y + 30);
  await page.mouse.up();
  const resized = Number(await divider.getAttribute("aria-valuenow"));
  if (resized <= 295) throw Error("Pointer divider did not resize");
  await page.screenshot({ path: path.join(base, "layout.png") });
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    JSON.stringify({
      base,
      checks:
        "layout alignment, keyboard resizing, Sideview collapse, nested list selection, generation, one-click removal and Undo",
    }),
  );
  await app.close();
})().catch(async (error) => {
  console.error(error);
  if (app) await app.close();
  process.exitCode = 1;
});
