const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
const { spawnSync } = require("node:child_process");
let app;
(async () => {
  const base = path.resolve("work", `generation-check-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const seeded = spawnSync(".venv/bin/python", [
    "-c",
    "import sqlite3,sys; a=sqlite3.connect(sys.argv[1]); b=sqlite3.connect(sys.argv[2]); a.backup(b); b.execute(\"DELETE FROM settings WHERE key='workspace'\"); b.commit(); b.close(); a.close();",
    "/Users/nbz/Library/Application Support/Crate Relay/catalog.sqlite",
    path.join(base, "catalog.sqlite"),
  ]);
  if (seeded.status) throw new Error(seeded.stderr.toString());
  const env = { ...process.env, CRATE_USER_DATA: base };
  delete env.ELECTRON_RUN_AS_NODE;
  async function launch() {
    app = await electron.launch({
      executablePath: process.env.CRATE_TEST_APP
        ? path.join(process.env.CRATE_TEST_APP, "Contents/MacOS/Crate Relay")
        : undefined,
      args: process.env.CRATE_TEST_APP ? [] : ["."],
      env,
    });
    const page = await app.firstWindow();
    await expect(
      page.getByText("Saved locally", { exact: true }),
    ).toBeVisible();
    return page;
  }
  let page = await launch();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(page.getByLabel("Target", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Plan by", exact: true })).toHaveCount(0);
  await expect(page.getByText("More rules", { exact: true })).toHaveCount(0);
  await page.locator(".source-item").filter({ hasText: "Smart Crate 1" }).click();
  for (let i = 0; i < 3; i++)
    await page.locator(".track-row input[type=checkbox]").nth(i).check();
  const title = await page.locator(".track-info strong").first().innerText();
  await page.locator(".track-row").first()
    .getByRole("button", { name: `Add anchor for ${title}`, exact: true }).click();
  await page.screenshot({ path: path.join(base, "library-and-opener.png") });
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(3, { timeout: 20000 });
  await expect(page.locator(".graph-name strong").first()).toHaveText(title);
  await page.getByText("Why this order", { exact: true }).click();
  await expect(page.locator(".plan-details")).toContainText("not a proven optimum");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Select all (44)", exact: true }).click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(44, { timeout: 20000 });
  const before = await page.locator(".graph-name strong").allTextContents();
  if (new Set(before).size !== 44) throw new Error("Repeated songs in the route");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await page.getByRole("button", { name: /^All tracks / }).click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("up to 100");
  await expect(page.locator(".graph-card")).toHaveCount(44);
  if (JSON.stringify(before) !== JSON.stringify(await page.locator(".graph-name strong").allTextContents()))
    throw new Error("Failed generation changed the set");
  await page.getByRole("button", { name: "Workspace guide", exact: true }).click();
  await page.getByRole("button", { name: "Explore fictional demo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Back to my library", exact: true })).toBeVisible();
  await expect(page.locator(".graph-card")).toHaveCount(5);
  await page.getByRole("button", { name: "Back to my library", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(44, { timeout: 20000 });
  await expect(page.getByRole("button", { name: "Back to my library", exact: true })).toHaveCount(0);
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(base, "generated.png") });
  await app.close();
  page = await launch();
  await expect(page.locator(".graph-card")).toHaveCount(44);
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(JSON.stringify({passed:true, checks:[
    "settings bar removed", "all selected songs arranged", "fixed opener",
    "transition explanations", "undo", "large-pool error preserves route",
    "demo exit restores real library and saved route", "save/restart persistence"
  ], artifacts:base}, null, 2));
  await app.close();
})().catch(async (error) => {
  console.error(error);
  if (app) {
    try {
      const page = await app.firstWindow();
      await page.screenshot({ path: "work/generation-failure.png" });
      console.error((await page.locator("body").innerText()).slice(-2200));
      await app.close();
    } catch {}
  }
  process.exitCode = 1;
});
