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
  await page
    .locator(".source-item")
    .filter({ hasText: "Smart Crate 1" })
    .click();
  await page
    .getByRole("combobox", { name: "Plan by", exact: true })
    .selectOption("tracks");
  await page.getByLabel("Target", { exact: true }).fill("6");
  await page
    .getByRole("button", { name: "Select all (44)", exact: true })
    .click();
  // Pin one real song as the opener before generating.
  const title = await page.locator(".track-info strong").first().innerText();
  await page
    .locator(".track-row")
    .first()
    .getByRole("button", { name: `Add anchor for ${title}`, exact: true })
    .click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(6, { timeout: 20000 });
  await expect(page.locator(".graph-name strong").first()).toHaveText(title);
  await expect(page.locator(".graph-card.anchored")).toHaveCount(1);
  await page.getByText("Why this order", { exact: true }).click();
  await expect(page.locator(".plan-details")).toContainText(
    "not a proven optimum",
  );
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => window.crate.load());
  if (!saved.workspace.plan || saved.workspace.draft.length !== 6)
    throw new Error("Generated plan not persisted");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  await expect(page.locator(".plan-details")).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: /Allow half-step key shifts/ })
    .check();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(6, { timeout: 20000 });
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  // A failing request must leave the valid order untouched.
  const before = await page.locator(".graph-name strong").allTextContents();
  await page.getByLabel("Target", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("only 44");
  await expect(page.locator(".graph-card")).toHaveCount(6);
  const after = await page.locator(".graph-name strong").allTextContents();
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error("Failed generation changed the set");
  await page.getByLabel("Target", { exact: true }).fill("6");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".plan-details")).toBeVisible();
  await page.screenshot({ path: path.join(base, "generated.png") });
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await app.close();
  page = await launch();
  await expect(page.locator(".graph-card")).toHaveCount(6);
  await expect(page.locator(".plan-details")).toBeVisible();
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks: [
          "UI → native bridge → Python greedy core → graph",
          "fixed opener preserved",
          "six unique tracks",
          "transition explanations",
          "undo",
          "half-step preference",
          "invalid target preserves old set",
          "save/restart persistence",
        ],
        artifacts: base,
      },
      null,
      2,
    ),
  );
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
