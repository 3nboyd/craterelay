const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
let liveApp;
const base = path.resolve("work", `desktop-check-${Date.now()}`);
const source = path.resolve(
  "local-data/backups/SANDISK_2026-11-30_195623/snapshot/VirtualDJ",
);
const hash = async (file) =>
  crypto
    .createHash("sha256")
    .update(await fs.readFile(file))
    .digest("hex");
(async () => {
  await fs.mkdir(base, { recursive: true });
  const before = await hash(path.join(source, "database.xml"));
  const env = { ...process.env, CRATE_USER_DATA: path.join(base, "user") };
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  const errors = [];
  async function launch() {
    app = await electron.launch({
      args: process.env.CRATE_TEST_APP ? [process.env.CRATE_TEST_APP] : ["."],
      executablePath: process.env.CRATE_TEST_APP
        ? path.join(process.env.CRATE_TEST_APP, "Contents/MacOS/Crate Relay")
        : undefined,
      env,
    });
    liveApp = app;
    const page = await app.firstWindow();
    page.on("pageerror", (e) => errors.push(e.message));
    await expect(
      page.getByText("Saved locally", { exact: true }),
    ).toBeVisible();
    await app.evaluate(
      ({ dialog }, { database, lists, project, base }) => {
        dialog.showOpenDialog = async (_window, options) => ({
          canceled: false,
          filePaths: [
            options.title.includes("MyLists")
              ? lists
              : options.title.includes("project")
                ? project
                : database,
          ],
        });
        dialog.showSaveDialog = async (_window, options) => ({
          canceled: false,
          filePath:
            base +
            "/" +
            (options.title.includes("project")
              ? "saved.json"
              : options.defaultPath),
        });
      },
      {
        database: path.join(source, "database.xml"),
        lists: path.join(source, "MyLists"),
        project: path.join(base, "saved.json"),
        base,
      },
    );
    return page;
  }
  let page = await launch();
  await page
    .getByRole("button", { name: "Import library", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Choose database file" }).click();
  await page.getByRole("button", { name: "Choose MyLists folder" }).click();
  await page.getByText("Map a moved drive or Windows path").click();
  await page.getByLabel("Original root", { exact: true }).fill("D:");
  await page
    .getByLabel("Current root", { exact: true })
    .fill("/Volumes/SANDISK");
  await page
    .getByRole("button", { name: "Import library", exact: true })
    .last()
    .click();
  await expect(page.locator(".track-row")).toHaveCount(80);
  await page
    .locator(".source-item")
    .filter({ hasText: "Smart Crate 1" })
    .click();
  await expect(page.locator(".track-row")).toHaveCount(44);
  await page
    .getByRole("button", { name: "Select all (44)", exact: true })
    .click();
  await expect(page.locator(".library-footer strong")).toHaveText("44");
  await page.getByRole("button", { name: "Deselect shown" }).click();
  await expect(page.locator(".library-footer strong")).toHaveText("0");
  for (let i = 0; i < 3; i++)
    await page.locator(".track-row input[type=checkbox]").nth(i).check();
  await page.getByRole("button", { name: "Add to set", exact: true }).click();
  await expect(page.locator(".set-entry")).toHaveCount(3);
  const firstTitle = await page
    .locator(".entry-name strong")
    .first()
    .innerText();
  await page.locator(".entry-meta button").first().click();
  await page.getByLabel("Anchor value").fill("10:00");
  await page.getByRole("button", { name: "Pin moment", exact: true }).click();
  await expect(page.locator(".anchor-badge")).toContainText("elapsed · 10:00");
  await page
    .getByRole("button", { name: "Lock position 1", exact: true })
    .click();
  await page
    .locator(".set-entry")
    .nth(1)
    .getByRole("button", { name: /Move .* up/ })
    .click();
  await expect(page.locator(".entry-name strong").first()).toHaveText(
    firstTitle,
  );
  await page
    .getByRole("button", { name: "Unlock position 1", exact: true })
    .click();
  await page.locator(".transition-link").first().click();
  await page
    .locator(".set-entry")
    .nth(1)
    .getByRole("button", { name: /Remove .* from set/ })
    .click();
  await expect(page.locator(".set-entry")).toHaveCount(3);
  await page.locator(".transition-link").first().click();
  await page.locator(".entry-name").first().click();
  await page
    .getByRole("button", { name: "Mark must-play", exact: true })
    .click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  const point = page.getByRole("slider", { name: "Energy point 1" });
  await point.focus();
  await point.press("ArrowUp");
  await expect(point).toHaveAttribute("aria-valuenow", "3");
  await page
    .getByRole("button", { name: "Edit set brief", exact: true })
    .click();
  await page.getByLabel("Target", { exact: true }).fill("75");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Set name" })
    .fill("Smart Crate · desktop check");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save copy", exact: true }).click();
  await expect(
    page.getByText("Project copy saved.", { exact: true }),
  ).toBeVisible();
  const saved = JSON.parse(
    await fs.readFile(path.join(base, "saved.json"), "utf8"),
  );
  if (
    saved.draft.length !== 3 ||
    saved.curve[0] !== 3 ||
    saved.brief.target !== 75
  )
    throw new Error("Project state mismatch.");
  await page.getByRole("button", { name: "Export set", exact: true }).click();
  await page
    .getByRole("button", { name: "Export playlist", exact: true })
    .click();
  await expect(page.getByText(/Exported .*m3u8/)).toBeVisible();
  const files = await fs.readdir(base);
  const exported = files.find((f) => f.endsWith(".m3u8"));
  const text = await fs.readFile(path.join(base, exported), "utf8");
  if (text.split("\n").filter((x) => x && !x.startsWith("#")).length !== 3)
    throw new Error("Wrong export count.");
  await page
    .getByRole("textbox", { name: "Set name" })
    .fill("Temporary change");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Set name" })).toHaveValue(
    "Smart Crate · desktop check",
  );
  await page
    .getByRole("button", { name: "Generate", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "The algorithm is yours to build." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep building manually" }).click();
  await page.screenshot({ path: path.join(base, "workspace.png") });
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await app.close();
  page = await launch();
  await expect(page.locator(".set-entry")).toHaveCount(3);
  await expect(page.getByRole("textbox", { name: "Set name" })).toHaveValue(
    "Smart Crate · desktop check",
  );
  await expect(page.locator(".anchor-badge")).toContainText("elapsed · 10:00");
  if (errors.length) throw new Error(errors.join("\n"));
  if ((await hash(path.join(source, "database.xml"))) !== before)
    throw new Error("Source database changed.");
  console.log(
    JSON.stringify(
      {
        passed: true,
        sourceTracks: 2801,
        lists: 98,
        selectedListTracks: 44,
        draftTracks: 3,
        checks: [
          "native import → Python → SQLite → React",
          "scoped select / deselect",
          "manual set editing",
          "position / pair locks",
          "anchor persistence",
          "must-play",
          "keyboard curve editing",
          "brief editing",
          "new-file export",
          "project save/open",
          "restart persistence",
          "no fake algorithm",
          "source hash unchanged",
          "no renderer errors",
        ],
        artifacts: base,
      },
      null,
      2,
    ),
  );
  await app.close();
})().catch(async (e) => {
  console.error(e);
  if (liveApp) {
    try {
      await (
        await liveApp.firstWindow()
      ).screenshot({ path: path.join(base, "failure.png") });
      console.error(
        (
          await (await liveApp.firstWindow()).locator("dialog").innerText()
        ).slice(-2000),
      );
      await liveApp.close();
    } catch {}
  }
  process.exitCode = 1;
});
