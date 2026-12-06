const { _electron: electron, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs/promises");
let app;
(async () => {
  const dirs = (await fs.readdir("work"))
    .filter((d) => d.startsWith("desktop-check-"))
    .sort();
  const dir = path.resolve("work", dirs.at(-1));
  const env = { ...process.env, CRATE_USER_DATA: path.join(dir, "user") };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    executablePath: path.resolve(
      "release/mac-arm64/Crate Relay.app/Contents/MacOS/Crate Relay",
    ),
    args: [],
    env,
  });
  const page = await app.firstWindow();
  await expect(page.locator(".set-entry")).toHaveCount(3);
  await page.getByRole("button", { name: "Folders", exact: true }).click();
  await expect(page.locator(".source-item").first()).toBeVisible();
  await page
    .locator(".source-item")
    .filter({ hasText: "Getting Paid" })
    .first()
    .click();
  await expect(page.locator(".track-row").first()).toBeVisible();
  const folderFirst = await page
    .locator(".track-info strong")
    .first()
    .innerText();
  await page.getByRole("textbox", { name: "Search tracks" }).fill(folderFirst);
  await expect(page.locator(".track-info strong").first()).toHaveText(
    folderFirst,
  );
  await page
    .getByRole("combobox", { name: "Metadata filter" })
    .selectOption("cues");
  await expect(page.locator(".track-row").first()).toBeVisible();
  await page.getByRole("textbox", { name: "Search tracks" }).fill("");
  await page
    .getByRole("combobox", { name: "Metadata filter" })
    .selectOption("all");
  const first = await page.locator(".entry-name strong").first().innerText();
  await page
    .locator(".set-entry")
    .nth(1)
    .dragTo(page.locator(".set-entry").nth(0));
  await expect(page.locator(".entry-name strong").nth(1)).toHaveText(first);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".entry-name strong").first()).toHaveText(first);
  await page.locator(".entry-meta button").nth(1).click();
  await page.getByLabel("Anchor at").selectOption("clock");
  await page.getByLabel("Anchor value").fill("22:30");
  await page.getByRole("button", { name: "Pin moment", exact: true }).click();
  await expect(page.locator(".anchor-badge").nth(1)).toContainText(
    "clock · 22:30",
  );
  await page.locator(".entry-meta button").nth(2).click();
  await page.getByLabel("Anchor at").selectOption("progress");
  await page.getByLabel("Anchor value").fill("100");
  await page.getByRole("button", { name: "Pin moment", exact: true }).click();
  await expect(page.locator(".anchor-badge").nth(2)).toContainText(
    "progress · 100",
  );
  const point = page.getByRole("slider", { name: "Energy point 3" });
  const box = await point.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 15, {
    steps: 3,
  });
  await page.mouse.up();
  await expect(point).not.toHaveAttribute("aria-valuenow", "7");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1100, 720),
  );
  await page.screenshot({ path: path.join(dir, "compact.png") });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  if (overflow) throw new Error("Horizontal overflow at minimum window size");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks: [
          "folder grouping",
          "search",
          "cue filter",
          "HTML drag reorder",
          "undo",
          "clock and progress anchors",
          "pointer curve editing",
          "1100x720 layout",
        ],
      },
      null,
      2,
    ),
  );
  await app.close();
})().catch(async (e) => {
  console.error(e);
  if (app) {
    try {
      await (
        await app.firstWindow()
      ).screenshot({ path: "work/editor-failure.png" });
      await app.close();
    } catch {}
  }
  process.exitCode = 1;
});
