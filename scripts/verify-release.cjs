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
      'import sys; sys.path.insert(0,"backend"); from craterelay.catalog import Catalog; c=Catalog(sys.argv[1]); c.import_library(sys.argv[2]); c.db.close()',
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
    page.on("pageerror", (e) => errors.push(e.message));
    await expect(
      page.getByText("Saved locally", { exact: true }),
    ).toBeVisible();
    return page;
  }
  let page = await launch();
  await page
    .getByRole("textbox", { name: "Set name" })
    .fill("After Hours · Demo Set");
  await page
    .getByRole("button", { name: "Select all (8)", exact: true })
    .click();
  await page
    .locator(".track-row")
    .first()
    .getByRole("button", { name: `Add anchor for ${titles[0]}`, exact: true })
    .click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(8, { timeout: 25000 });
  await expect(page.locator(".graph-name strong").first()).toHaveText(
    titles[0],
  );
  const data = await page.evaluate(() => window.crate.load());
  if (new Set(data.workspace.draft.map((e) => e.trackId)).size !== 8)
    throw new Error("Duplicate result");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".settings-page select")).toHaveCount(0);
  await page.getByRole("button", { name: "50%", exact: true }).click();
  const balance = page.getByRole("slider", {
    name: "Tempo versus harmony",
    exact: true,
  });
  await balance.focus();
  await balance.press("Home");
  for (let i = 0; i < 15; i++) await balance.press("ArrowRight");
  await expect(balance).toHaveValue("75");
  await page.getByRole("button", { name: "Beginning", exact: true }).click();
  await page
    .getByRole("button", { name: "Middle of song", exact: true })
    .click();
  const exportChoices = page.getByRole("group", {
    name: "Default export format",
    exact: true,
  });
  await exportChoices
    .getByRole("button", { name: "Project", exact: true })
    .click();
  await expect(
    exportChoices.getByRole("button", { name: "Project", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await exportChoices
    .getByRole("button", { name: "Text list", exact: true })
    .click();
  const message = page.getByRole("button", {
    name: "Dismiss message",
    exact: true,
  });
  if (await message.isVisible()) await message.click();
  await page.screenshot({
    path: path.join(base, "settings.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Back to set", exact: true }).click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await expect(page.locator(".set-summary")).toContainText("16:00");
  await expect(page.locator(".set-summary")).toContainText("32:00");
  await page
    .getByRole("button", { name: "Deselect shown", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Select Night Signal", exact: true })
    .check();
  await page
    .getByRole("checkbox", { name: "Select High Tide", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Place selected in end", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Deselect shown", exact: true })
    .click();
  const sectionTitle = await page
    .locator(".graph-name strong")
    .nth(1)
    .innerText();
  const sectionControl = page.getByRole("group", {
    name: `Section for ${sectionTitle}`,
    exact: true,
  });
  await sectionControl
    .getByRole("button", { name: "End", exact: true })
    .click();
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(3);
  await page
    .getByRole("button", { name: `Pin ${sectionTitle}`, exact: true })
    .click();
  await page.getByLabel("Anchor type", { exact: true }).selectOption("elapsed");
  await page.getByLabel("Anchor value", { exact: true }).fill("02:00");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  const firstCard = page.locator(".graph-card").first();
  await firstCard.getByRole("button", { name: /Lock position/ }).click();
  const pairButton = firstCard.getByRole("button", { name: /Lock pair after/ });
  await pairButton.click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(3);
  await expect(page.locator(".graph-name strong").nth(1)).toHaveText(
    sectionTitle,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(8);
  await expect(page.locator(".inline-brief")).toHaveCount(0);
  await expect(page.getByLabel("Start time", { exact: true })).toHaveCount(0);
  await expect(
    page.getByLabel("Transition style", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Target", { exact: true })).toHaveCount(0);
  await page.locator(".graph-name").first().click();
  await page
    .getByRole("button", { name: "Exclude from planning", exact: true })
    .click();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("excluded");
  await expect(page.locator(".graph-card")).toHaveCount(8);
  await page.locator(".graph-name").first().click();
  await page.getByRole("button", { name: "Excluded", exact: true }).click();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".plan-details")).toBeVisible();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  const dismiss = page.getByRole("button", {
    name: "Dismiss message",
    exact: true,
  });
  if (await dismiss.isVisible()) await dismiss.click();
  const thirdTitle = await page
    .locator(".graph-name strong")
    .nth(2)
    .innerText();
  await page
    .getByRole("button", { name: `Move ${thirdTitle} right`, exact: true })
    .click();
  await expect(page.locator(".graph-name strong").nth(3)).toHaveText(
    thirdTitle,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-name strong").nth(2)).toHaveText(
    thirdTitle,
  );
  await page.locator(".graph-scroll").evaluate((el) => {
    el.scrollLeft = 0;
  });
  await page.screenshot({
    path: path.join(base, "set-builder.png"),
    animations: "disabled",
  });
  await page.getByText("Why this order", { exact: true }).click();
  await expect(page.locator(".plan-details")).toContainText(
    "Weighted costs: tempo",
  );
  await expect(page.locator(".plan-details")).toContainText(
    "not a proven global optimum",
  );
  await page.getByText("Why this order", { exact: true }).click();
  await app.evaluate(({ dialog }, base) => {
    dialog.showSaveDialog = async (_window, options) => ({
      canceled: false,
      filePath: pathJoin(base, options.defaultPath),
    });
    function pathJoin(a, b) {
      return a + "/" + b;
    }
  }, base);
  await page.getByRole("button", { name: "Export set", exact: true }).click();
  await page.getByRole("radio", { name: /Numbered text list/ }).check();
  await page.getByRole("button", { name: "Export text", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Exported");
  const exported = (await fs.readdir(base)).find((f) => f.endsWith(".txt"));
  const text = await fs.readFile(path.join(base, exported), "utf8");
  if (!text.includes("1. Demo Artist 1 — First Light") || !text.includes("8. "))
    throw new Error("Export order mismatch");
  for (const [format, label] of [
    ["m3u8", "Universal playlist"],
    ["vdjfolder", "VirtualDJ list"],
    ["json", "Crate Relay project"],
  ]) {
    await page.getByRole("button", { name: "Export set", exact: true }).click();
    await page.getByRole("radio", { name: new RegExp(label) }).check();
    await page
      .getByRole("button", {
        name: format === "json" ? "Save project" : "Export playlist",
        exact: true,
      })
      .click();
    await expect(page.getByRole("status")).toContainText("Exported");
    await expect
      .poll(async () =>
        (await fs.readdir(base)).some((f) => f.endsWith("." + format)),
      )
      .toBe(true);
    const filename = (await fs.readdir(base)).find((f) =>
      f.endsWith("." + format),
    );
    const content = await fs.readFile(path.join(base, filename), "utf8");
    if (format === "json") {
      const project = JSON.parse(content);
      if (
        project.draft.length !== 8 ||
        project.draft[1].section !== "end" ||
        project.brief.playFraction !== 0.5
      )
        throw new Error("Project export mismatch");
    } else if (!content.includes("/fictional/Crate Relay/0.mp3"))
      throw new Error("Playlist path missing");
  }
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1100, 720),
  );
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.screenshot({
    path: path.join(base, "compact.png"),
    animations: "disabled",
  });
  await app.close();
  page = await launch();
  await expect(page.locator(".graph-card")).toHaveCount(8);
  await expect(page.locator(".graph-name strong").first()).toHaveText(
    titles[0],
  );
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(3);
  const reopened = await page.evaluate(() => window.crate.load());
  if (
    reopened.preferences.playFraction !== 0.5 ||
    reopened.workspace.brief.playFraction !== 0.5 ||
    reopened.workspace.brief.scoring.keyWeight !== 1.5
  )
    throw new Error("Preferences did not persist");
  if ((await fs.readFile(source, "utf8")) !== xml)
    throw new Error("Source library modified");
  const csvPath = path.join(base, "browser-export.csv");
  const csvContent =
    "Title,Artist,Length,BPM,Key,File Path\nCSV Demo,Demo Artist,04:00,124,C,/fictional/csv-demo.mp3\n";
  await fs.writeFile(csvPath, csvContent);
  await app.evaluate(({ dialog }, csvPath) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [csvPath],
    });
  }, csvPath);
  await page
    .getByRole("button", { name: "Import library", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Choose library export/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Import library", exact: true })
    .click();
  await expect(page.locator(".track-row")).toHaveCount(1);
  await expect(page.locator(".track-info strong")).toHaveText("CSV Demo");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  if ((await fs.readFile(csvPath, "utf8")) !== csvContent)
    throw new Error("CSV source changed");
  if (errors.length) throw new Error(errors.join("\n"));
  await app.close();
  app = undefined;
  console.log(
    JSON.stringify(
      {
        passed: true,
        artifacts: base,
        checks: [
          "synthetic import",
          "all-pool planning",
          "unique tracks",
          "fixed opener",
          "settings",
          "text, M3U8, VirtualDJ and project export",
          "timed anchor overrides flexible section",
          "manual reorder and undo",
          "minimum window width",
          "restart persistence",
          "source immutability",
          "bulk and individual section preferences persist",
          "locked opener and pair",
          "undo",
          "failed generation preserves draft",
          "pace estimates",
          "scoring preferences persist",
          "native CSV import and planning",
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
      const page = await app.firstWindow();
      await page.screenshot({ path: "work/release-failure.png" });
      console.error((await page.locator("body").innerText()).slice(-5000));
      await app.close();
    } catch {}
  }
  process.exitCode = 1;
});
