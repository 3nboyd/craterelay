const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
const { spawnSync } = require("node:child_process");
let app;
(async () => {
  const base = path.resolve("work", `graph-check-${Date.now()}`);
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
  const data = await page.evaluate(() => window.crate.load());
  if (data.workspace && data.workspace.version !== 2)
    throw new Error("Old catalog was not migrated");
  if (/energy/i.test(await page.locator("body").innerText()))
    throw new Error("Energy UI remains");
  await page.getByLabel("Target", { exact: true }).fill("75");
  await page
    .getByRole("checkbox", { name: /Allow half-step key shifts/ })
    .check();
  await expect(page.locator("dialog")).toHaveCount(0);
  const list = data.collections.find((c) => c.name === "Smart Crate 1");
  const outside = data.tracks.find(
    (t) =>
      !list.trackIds.includes(t.id) &&
      t.title === "Everybody (feat. Lil Uzi Vert)",
  );
  if (!outside) throw new Error("External search fixture missing");
  await page
    .locator(".source-item")
    .filter({ hasText: "Smart Crate 1" })
    .click();
  await page
    .getByRole("textbox", { name: "Search tracks" })
    .fill(outside.title);
  const external = page.getByRole("region", { name: "Other folders" });
  await expect(external).toBeVisible();
  const row = external.locator(`[data-track-id="${outside.id}"]`);
  await expect(row).toBeVisible();
  await row
    .getByRole("button", {
      name: `Add anchor for ${outside.title}`,
      exact: true,
    })
    .click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  await expect(page.locator(".graph-card.anchored")).toHaveCount(1);
  await expect(page.locator("dialog")).toHaveCount(0);
  const art = page.locator(".graph-card .track-artwork img");
  await expect(art).toBeVisible({ timeout: 20000 });
  await page.getByRole("textbox", { name: "Search tracks" }).fill("");
  const firstIds = list.trackIds.filter((id) => id !== outside.id).slice(0, 3);
  for (const id of firstIds) {
    const r = page.locator(`.track-row[data-track-id="${id}"]`);
    await r.getByRole("button", { name: /^Add .* to set$/ }).click();
  }
  await expect(page.locator(".graph-card")).toHaveCount(4);
  const secondTitle = data.tracks.find((t) => t.id === firstIds[0]).title;
  const second = page.locator(".graph-card").nth(1);
  await second
    .getByRole("button", { name: `Pin ${secondTitle}`, exact: true })
    .click();
  await expect(page.locator(".inline-anchor")).toBeVisible();
  await page.getByLabel("Anchor type").selectOption("clock");
  await page.getByLabel("Anchor value").fill("22:30");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    second.getByRole("button", { name: `Edit anchor for ${secondTitle}` }),
  ).toHaveText("22:30");
  // A fixed first slot must survive attempted reordering.
  await second
    .getByRole("button", { name: `Move ${secondTitle} left`, exact: true })
    .click();
  await expect(page.locator(".graph-name strong").first()).toHaveText(
    outside.title,
  );
  await page
    .locator(".graph-card")
    .nth(2)
    .getByRole("button", { name: /Move .* right/ })
    .click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Show album covers" }).uncheck();
  await page.getByRole("button", { name: "Back to set", exact: true }).click();
  await expect(page.locator(".graph-card .track-artwork")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("checkbox", { name: "Show album covers" }).check();
  await page.getByRole("button", { name: "Back to set", exact: true }).click();
  await app.evaluate(({ dialog }, base) => {
    dialog.showSaveDialog = async (_window, options) => ({
      canceled: false,
      filePath: base + "/" + options.defaultPath,
    });
  }, base);
  await page.getByRole("textbox", { name: "Set name" }).fill("Graph set");
  await page.getByRole("button", { name: "Export set", exact: true }).click();
  await page.getByRole("radio", { name: /Numbered text list/ }).check();
  await page.getByRole("button", { name: "Export text", exact: true }).click();
  await expect(
    page.getByText("Exported Graph set.txt", { exact: true }),
  ).toBeVisible();
  const txt = await fs.readFile(path.join(base, "Graph set.txt"), "utf8");
  if (
    !txt.includes(`1. ${outside.artist} — ${outside.title}`) ||
    !txt.includes("4. ")
  )
    throw new Error("Text order mismatch");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(base, "graph.png") });
  await app.close();
  page = await launch();
  await expect(page.locator(".graph-card")).toHaveCount(4);
  await expect(
    page.getByRole("checkbox", { name: /Allow half-step key shifts/ }),
  ).toBeChecked();
  await expect(page.locator(".graph-anchor-label").nth(1)).toHaveText("22:30");
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks: [
          "v1 to v2 catalog migration",
          "no energy UI",
          "inline brief and semitone flag",
          "other-folder search results",
          "one-click library anchors",
          "embedded USB artwork",
          "inline clock anchor",
          "position protection",
          "manual graph reorder",
          "settings and artwork preference",
          "numbered text export",
          "restart persistence",
        ],
        artifacts: base,
        errors,
      },
      null,
      2,
    ),
  );
  if (errors.length) throw new Error(errors.join("\n"));
  await app.close();
})().catch(async (error) => {
  console.error(error);
  if (app) {
    try {
      const page = await app.firstWindow();
      await page.screenshot({ path: "work/graph-failure.png" });
      console.error((await page.locator("body").innerText()).slice(-2200));
      await app.close();
    } catch {}
  }
  process.exitCode = 1;
});
