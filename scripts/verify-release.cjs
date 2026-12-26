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
  const mainLibrary = () => page.locator(".library-pane").first();
  await expect(page.getByRole("tree", { name: "Music folders" })).toBeVisible();
  await page.getByRole("button", { name: "Expand fictional", exact: true }).click();
  await page.getByRole("button", { name: "Add shortcut for Crate Relay", exact: true }).click();
  await page.getByRole("button", { name: "Collapse fictional", exact: true }).click();
  const folderShortcuts = () => page.getByRole("region", { name: "Folder shortcuts" });
  await folderShortcuts().getByRole("button", { name: /^Crate Relay/ }).click();
  await expect(mainLibrary()).toHaveAttribute("aria-label", "Crate Relay");
  await expect(page.getByRole("button", { name: "Expand fictional", exact: true })).toBeVisible();
  await page.screenshot({
    path: path.join(base, "folder-shortcuts.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: /^Lists/ }).click();
  const sideLibrary = () => page.locator(".library-pane").nth(1);
  const savedIds = async () =>
    (await page.evaluate(() => window.crate.load())).workspace.draft.map(
      (entry) => entry.trackId,
    );
  async function sourceDrop(target, scope) {
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      return data;
    });
    const name = scope === "list:release-dawn" ? "Dawn crate" : "Late crate";
    const sourceButton = page.locator(".source-item").filter({ hasText: name });
    await expect(sourceButton).toHaveAttribute("draggable", "true");
    await sourceButton.dispatchEvent("dragstart", { dataTransfer: transfer });
    if (
      (await transfer.evaluate((data) =>
        data.getData("application/x-crate-source"),
      )) !== scope
    )
      throw new Error("Sidebar list drag did not expose its source scope");
    await target.dispatchEvent("dragover", { dataTransfer: transfer });
    await target.dispatchEvent("drop", { dataTransfer: transfer });
    await sourceButton.dispatchEvent("dragend", { dataTransfer: transfer });
    await transfer.dispose();
  }
  async function iconChoice(pane, kind, choice) {
    const title = await pane.getAttribute("aria-label");
    await pane
      .getByRole("button", { name: `${kind} ${title}`, exact: true })
      .click();
    await page
      .getByRole("menuitemradio", { name: choice, exact: true })
      .click();
  }
  // Whole-list drags route independently to each library or the set.
  await expect(page.locator(".library-pane")).toHaveCount(2);
  await expect(sideLibrary()).toHaveAttribute("aria-label", "Sideview");
  await expect(sideLibrary().getByRole("textbox")).toHaveCount(0);
  await expect(page.locator(".library-pane select")).toHaveCount(0);
  await sourceDrop(mainLibrary(), "list:release-dawn");
  await expect(mainLibrary()).toHaveAttribute("aria-label", "Dawn crate");
  await expect(mainLibrary().locator(".library-track")).toHaveCount(4);
  await sourceDrop(sideLibrary(), "list:release-late");
  await expect(sideLibrary()).toHaveAttribute("aria-label", "Sideview");
  await expect(sideLibrary().locator(".library-track")).toHaveCount(4);
  await expect(
    page.getByRole("tab", { name: "Late crate", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("tab", { name: "Late crate", exact: true })
    .click({ button: "right" });
  await page
    .getByRole("menu", { name: "Side list tab", exact: true })
    .getByRole("menuitem", { name: "Remove from side list", exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: "Late crate", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open a side list", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "Open a side list", exact: true })
    .getByRole("menuitem", { name: "Late crate", exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: "Late crate", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Running order", exact: true }).click();
  await sourceDrop(page.locator(".graph-scroll"), "list:release-dawn");
  await expect(page.locator(".graph-card")).toHaveCount(4);
  await expect.poll(async () => (await savedIds()).length).toBe(4);
  const dawnOrder = await savedIds();
  await sourceDrop(page.locator(".graph-scroll"), "list:release-late");
  const listConfirmation = page.getByRole("dialog").filter({
    has: page.getByRole("heading", {
      name: "Add full list to set?",
      exact: true,
    }),
  });
  await expect(listConfirmation).toBeVisible();
  await listConfirmation
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect.poll(savedIds).toEqual(dawnOrder);
  await sourceDrop(page.locator(".graph-scroll"), "list:release-late");
  await listConfirmation
    .getByRole("button", { name: "Add full list", exact: true })
    .click();
  await expect(page.locator(".graph-card")).toHaveCount(8);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(4);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(0);
  await page
    .locator(".sidebar")
    .getByRole("button", { name: /^All tracks/ })
    .click();
  await expect(mainLibrary()).toHaveAttribute("aria-label", "All tracks");
  async function options(title) {
    await page
      .getByRole("button", { name: `More options for ${title}`, exact: true })
      .click();
    const menu = page.getByRole("menu", {
      name: `Options for ${title}`,
      exact: true,
    });
    await expect(menu).toBeVisible();
    return menu;
  }
  async function choose(title, name, role = "menuitem") {
    const menu = await options(title);
    await menu.getByRole(role, { name, exact: true }).click();
  }
  async function anchor(title, name) {
    const menu = await options(title);
    await menu.getByRole("menuitem", { name: /^Anchors/ }).click();
    await menu.getByRole("menuitem", { name, exact: true }).click();
  }
  await page
    .getByRole("textbox", { name: "Set name" })
    .fill("After Hours · Demo Set");
  await page
    .getByRole("button", { name: "Select all All tracks (8)", exact: true })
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
  await expect(sideLibrary()).toHaveAttribute("aria-label", "Sideview");
  await expect(sideLibrary().locator(".library-track")).toHaveCount(8);
  const sideOrderIds = async () =>
    sideLibrary()
      .locator(".library-track")
      .evaluateAll((rows) => rows.map((row) => row.dataset.trackId));
  await expect.poll(sideOrderIds).toEqual(await savedIds());
  await expect(page.locator(".set-outline")).toHaveCount(0);
  if (
    (await page
      .locator(".graph-scroll")
      .evaluate((el) => getComputedStyle(el).overflowY)) !== "hidden"
  )
    throw new Error("Set graph allows vertical scrolling");

  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1800, 950),
  );
  // Tutorial clicks must reach the actual browser, and demo must be reversible.
  await page.getByRole("button", { name: "Tutorial", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Quick tutorial" }),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(base, "tutorial.png"),
    animations: "disabled",
  });
  await expect(page.getByText(/click.*to try/i)).toHaveCount(0);
  await page.getByRole("treeitem").first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("dialog", { name: "Quick tutorial" }),
  ).toContainText("Pick your songs");
  await page.keyboard.press("ArrowLeft");
  await expect(
    page.getByRole("dialog", { name: "Quick tutorial" }),
  ).toContainText("Choose a list");
  await page.locator(".source-item").first().click();
  await expect(
    page.getByRole("dialog", { name: "Quick tutorial" }),
  ).toContainText("Pick your songs");
  await mainLibrary().locator(".library-track").first().click();
  await expect(
    page.getByRole("dialog", { name: "Quick tutorial" }),
  ).toContainText("Shape the set");
  await expect(
    mainLibrary().locator('.library-track[aria-selected="true"]'),
  ).toHaveCount(1);
  await page
    .getByRole("button", { name: "Close tutorial", exact: true })
    .click();
  await page.getByRole("button", { name: /^All tracks 8$/ }).click();
  await page
    .getByRole("button", { name: "Select all All tracks (8)", exact: true })
    .click();
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  const beforeDemo = (await page.evaluate(() => window.crate.load())).workspace;
  await page.getByRole("button", { name: "Tutorial", exact: true }).click();
  await page.getByRole("button", { name: "Try demo", exact: true }).click();
  await expect(page.locator(".demo-return")).toBeVisible();
  if (
    JSON.stringify(
      (await page.evaluate(() => window.crate.load())).workspace,
    ) !== JSON.stringify(beforeDemo)
  )
    throw new Error("Demo changed saved workspace");
  await page
    .getByRole("button", { name: "Return to my database", exact: true })
    .click();
  await expect(page.locator(".demo-return")).toHaveCount(0);
  await expect(mainLibrary().locator(".library-track")).toHaveCount(8);
  await expect
    .poll(async () =>
      JSON.stringify(
        (await page.evaluate(() => window.crate.load())).workspace,
      ),
    )
    .toEqual(JSON.stringify(beforeDemo));
  // Real native drag: local preview must not write the catalog; one drop is one undo.
  const initialOrder = (
    await page.evaluate(() => window.crate.load())
  ).workspace.draft.map((e) => e.trackId);
  const card = (index) =>
    page.locator(`.graph-card[data-track-id="${initialOrder[index]}"]`);
  await card(1).click({ position: { x: 11, y: 11 } });
  await card(2).click({
    position: { x: 11, y: 11 },
    modifiers: [process.platform === "darwin" ? "Meta" : "Control"],
  });
  await expect(page.locator('.graph-card[data-selected="true"]')).toHaveCount(
    2,
  );
  const beforeDrag = (await page.evaluate(() => window.crate.load())).workspace;
  async function beginGroupDrag() {
    const sourceBox = await card(1).boundingBox(),
      targetBox = await card(3).boundingBox();
    await page.mouse.move(sourceBox.x + 11, sourceBox.y + 12);
    await page.mouse.down();
    await page.mouse.move(sourceBox.x + 20, sourceBox.y + 16, { steps: 3 });
    await page.mouse.move(
      targetBox.x + targetBox.width * 0.8,
      targetBox.y + 20,
      { steps: 12 },
    );
    await expect(card(1)).toHaveAttribute("data-preview-index", "2");
    const hovered = (await page.evaluate(() => window.crate.load())).workspace;
    if (JSON.stringify(hovered) !== JSON.stringify(beforeDrag))
      throw new Error("Drag hover wrote workspace");
  }
  await beginGroupDrag();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(card(1)).toHaveAttribute("data-preview-index", "1");
  if (
    JSON.stringify(
      (await page.evaluate(() => window.crate.load())).workspace,
    ) !== JSON.stringify(beforeDrag)
  )
    throw new Error("Cancelled drag changed workspace");
  await beginGroupDrag();

  await page.mouse.up();
  await expect
    .poll(async () =>
      (await page.evaluate(() => window.crate.load())).workspace.draft.map(
        (e) => e.trackId,
      ),
    )
    .toEqual([
      initialOrder[0],
      initialOrder[3],
      initialOrder[1],
      initialOrder[2],
      ...initialOrder.slice(4),
    ]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () =>
      (await page.evaluate(() => window.crate.load())).workspace.draft.map(
        (e) => e.trackId,
      ),
    )
    .toEqual(initialOrder);
  // A second commit would leave a duplicate reordered state at the top of Undo.
  await expect(page.locator(".graph-name strong").nth(1)).toHaveText(titles[1]);
  await card(1).click({ button: "right", position: { x: 11, y: 11 } });
  const bulkMenu = page.getByRole("menu", {
    name: "Options for 2 selected tracks",
    exact: true,
  });
  await bulkMenu.getByRole("menuitem", { name: "End", exact: true }).click();
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(2);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(0);
  await expect.poll(sideOrderIds).toEqual(await savedIds());
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1500, 950),
  );
  for (const [label, view] of [
    ["Squares", "tiles"],
    ["Rows", "rows"],
    ["Double", "double"],
  ]) {
    await iconChoice(mainLibrary(), "View", label);
    await expect(mainLibrary()).toHaveClass(new RegExp(`library-pane-${view}`));
  }
  await iconChoice(mainLibrary(), "Sort", "Title");
  await expect(mainLibrary().locator(".track-info strong").first()).toHaveText(
    "Afterglow",
  );
  await iconChoice(mainLibrary(), "Sort", "Source order");
  await iconChoice(mainLibrary(), "Filter", "Missing BPM / key");
  await expect(mainLibrary().locator(".library-track")).toHaveCount(0);
  await iconChoice(mainLibrary(), "Filter", "All tracks");
  await page
    .getByRole("textbox", { name: "Search All tracks", exact: true })
    .fill(titles[0]);
  await expect(mainLibrary().locator(".library-track")).toHaveCount(1);
  await expect(sideLibrary().locator(".library-track")).toHaveCount(8);
  await page
    .getByRole("textbox", { name: "Search All tracks", exact: true })
    .fill("");
  const graphKey = card(0).locator(".key-badge"),
    originalKey = await graphKey.innerText();
  const keyColor = await graphKey.evaluate((el) => getComputedStyle(el).color);
  await graphKey.click();
  await expect(graphKey).not.toHaveText(originalKey);
  const toggledKey = await graphKey.innerText();
  await expect(
    mainLibrary().locator(".library-track").first().locator(".key-badge"),
  ).toHaveText(toggledKey);
  await expect(
    page
      .locator(".library-pane")
      .nth(1)
      .locator(".library-track")
      .first()
      .locator(".key-badge"),
  ).toHaveText(toggledKey);
  if (
    (await graphKey.evaluate((el) => getComputedStyle(el).color)) !== keyColor
  )
    throw new Error("Notation changed key color");
  await page
    .locator(".library-pane")
    .nth(1)
    .locator(".library-track")
    .first()
    .locator(".key-badge")
    .click();
  await expect(graphKey).toHaveText(originalKey);
  await expect(page.locator('.graph-card[data-selected="true"]')).toHaveCount(
    2,
  );
  await page.screenshot({
    path: path.join(base, "side-libraries.png"),
    animations: "disabled",
  });
  await iconChoice(mainLibrary(), "View", "Double");
  const generateBox = await page
    .getByRole("button", { name: "Generate", exact: true })
    .boundingBox();
  const setBox = await page.locator(".set-panel").boundingBox();
  if (
    generateBox.x + generateBox.width < setBox.x + setBox.width - 40 ||
    generateBox.y + generateBox.height < setBox.y + setBox.height - 25
  )
    throw new Error("Generate is not bottom right");
  await anchor(titles[0], "First song");
  const replacementTitle = await page
    .locator(".graph-name strong")
    .nth(1)
    .innerText();
  await anchor(replacementTitle, "First song");
  await expect(
    page.locator(".graph-card").first().locator(".anchor-badge"),
  ).toHaveCount(0);
  await anchor(titles[0], "First song");
  await expect(
    page.locator(".graph-card").nth(1).locator(".anchor-badge"),
  ).toHaveCount(0);
  const lastTitle = await page.locator(".graph-name strong").last().innerText();
  await anchor(lastTitle, "Last song");
  // Intentional trash removal is allowed even for an anchored/locked song.
  await page
    .getByRole("button", { name: `Remove ${titles[0]} from set`, exact: true })
    .click();
  await expect(page.locator(".graph-card")).toHaveCount(7);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(8);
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
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  await expect(page.locator(".set-summary")).toContainText("16:00");
  await expect(page.locator(".set-summary")).toContainText("32:00");
  await mainLibrary()
    .getByRole("button", { name: "Deselect shown", exact: true })
    .click();
  await mainLibrary()
    .getByRole("checkbox", { name: "Select Night Signal", exact: true })
    .check();
  await mainLibrary()
    .getByRole("checkbox", { name: "Select High Tide", exact: true })
    .check();
  await mainLibrary()
    .locator(".library-track")
    .filter({
      has: page.locator(".track-info strong", { hasText: "Night Signal" }),
    })
    .click({ button: "right" });
  await page
    .getByRole("menu", { name: "2 selected tracks", exact: true })
    .getByRole("menuitem", { name: "Put towards end", exact: true })
    .click();
  await mainLibrary()
    .getByRole("button", { name: "Deselect shown", exact: true })
    .click();
  const sectionTitle = await page
    .locator(".graph-name strong")
    .nth(1)
    .innerText();
  await choose(sectionTitle, "End", "menuitemcheckbox");
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(3);
  await anchor(sectionTitle, "Choose position or time…");
  await page
    .getByRole("group", { name: "Anchor type", exact: true })
    .getByRole("button", { name: "Elapsed time", exact: true })
    .click();
  await page.getByLabel("Anchor value", { exact: true }).fill("02:00");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await choose(titles[0], "Lock position", "menuitemcheckbox");
  await choose(titles[0], "Lock next pair", "menuitemcheckbox");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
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
  await expect(page.getByRole("status")).toContainText("Generated");
  await expect(page.locator(".plan-details")).toHaveCount(0);
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  const dismiss = page.getByRole("button", {
    name: "Dismiss message",
    exact: true,
  });
  if (await dismiss.isVisible()) await dismiss.click();
  const thirdTitle = await page
    .locator(".graph-name strong")
    .nth(2)
    .innerText();
  await choose(thirdTitle, "Move right");
  await expect(page.locator(".graph-name strong").nth(3)).toHaveText(
    thirdTitle,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".graph-name strong").nth(2)).toHaveText(
    thirdTitle,
  );
  await choose(titles[0], "Add act break after song");
  await expect(page.getByRole("status")).toContainText("Unlock the next pair");
  await page.keyboard.press("Escape");
  await expect(page.locator(".act-divider")).toHaveCount(0);
  const beforeActs = (await page.evaluate(() => window.crate.load())).workspace
    .draft;
  const closerTitle = await page
    .locator(".graph-name strong")
    .nth(3)
    .innerText();
  await choose(closerTitle, "Add act break after song");
  await expect(page.locator(".act-divider")).toHaveCount(1);
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".act-divider")).toHaveCount(1);
  await expect(page.getByText(/^Auto saved at /)).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Generated");
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.crate.load())).workspace.draft[4]
          ?.transitionInfo?.actIndex,
    )
    .toBe(1);
  const afterActs = (await page.evaluate(() => window.crate.load())).workspace
    .draft;
  const sameIds = (a, b) =>
    JSON.stringify(a.map((e) => e.trackId).sort()) ===
    JSON.stringify(b.map((e) => e.trackId).sort());
  if (
    !sameIds(beforeActs.slice(0, 4), afterActs.slice(0, 4)) ||
    !sameIds(beforeActs.slice(4), afterActs.slice(4))
  )
    throw new Error("Tracks crossed an act break");
  if (
    afterActs[3].trackId !== beforeActs[3].trackId ||
    !afterActs[3].breakAfter
  )
    throw new Error("Act closer moved");
  const actStart = afterActs[4].transitionInfo;
  if (
    actStart.tempoCost ||
    actStart.keyCost ||
    actStart.shiftCost ||
    actStart.actIndex !== 1
  )
    throw new Error("Musical transition scored across break");
  await expect(page.locator(".graph-lines path")).toHaveCount(6);
  const menu = await options(titles[0]);
  await menu.getByRole("menuitem", { name: /^Anchors/ }).click();
  const menuBounds = await menu.boundingBox();
  const viewport = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
  }));
  if (menuBounds.y < 0 || menuBounds.y + menuBounds.height > viewport.height)
    throw new Error("Menu clipped");
  await page.screenshot({
    path: path.join(base, "song-options.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(
    page.locator(".graph-card").first().getByRole("button"),
  ).toHaveCount(6);
  await page.locator(".graph-scroll").evaluate((el) => {
    el.scrollLeft = 0;
  });
  const clearNotice = page.getByRole("button", {
    name: "Dismiss message",
    exact: true,
  });
  if (await clearNotice.isVisible()) await clearNotice.click();
  await page.screenshot({
    path: path.join(base, "set-builder.png"),
    animations: "disabled",
  });
  await expect(page.getByText("Why this order", { exact: true })).toHaveCount(
    0,
  );
  await app.evaluate(({ dialog }, base) => {
    dialog.showSaveDialog = async (_window, options) => ({
      canceled: false,
      filePath: pathJoin(base, options.defaultPath),
    });
    function pathJoin(a, b) {
      return a + "/" + b.split(/[\\/]/).pop();
    }
  }, base);
  await sourceDrop(mainLibrary(), "list:release-dawn");
  await page.getByRole("button", { name: "Export set", exact: true }).click();
  const exportDialog = page.getByRole("dialog", { name: "Export playlist" });
  await expect(exportDialog.getByRole("radio", { name: /Current set/ })).toBeChecked();
  await expect(exportDialog.getByRole("radio", { name: /Dawn crate/ })).toBeVisible();
  await expect(exportDialog.getByText("Late crate", { exact: true })).toHaveCount(0);
  await page.getByRole("radio", { name: /Rekordbox \/ CDJ handoff/ }).check();
  await page.screenshot({
    path: path.join(base, "playlist-export.png"),
    animations: "disabled",
  });
  await page.getByRole("radio", { name: /Numbered text list/ }).check();
  await page.getByRole("button", { name: "Export text", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Exported");
  const exported = (await fs.readdir(base)).find((f) => f.endsWith(".txt"));
  const text = await fs.readFile(path.join(base, exported), "utf8");
  if (
    !text.includes("1. Demo Artist 1 — First Light") ||
    !text.includes("8. ") ||
    !text.includes("Act 2") ||
    !text.includes("stop / echo out")
  )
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
        !project.draft[3].breakAfter ||
        project.brief.playFraction !== 0.5
      )
        throw new Error("Project export mismatch");
    } else if (!content.includes("/fictional/Crate Relay/0.mp3"))
      throw new Error("Playlist path missing");
  }
  await page.getByRole("button", { name: "Export set", exact: true }).click();
  await exportDialog.getByRole("radio", { name: /Dawn crate/ }).check();
  await exportDialog.getByRole("radio", { name: /CSV track list/ }).check();
  await exportDialog.getByRole("button", { name: "Export playlist", exact: true }).click();
  const savedList = await fs.readFile(path.join(base, "Dawn crate.csv"), "utf8");
  if (!savedList.includes("First Light") || savedList.includes("Open Water"))
    throw new Error("Export should contain only tracks in the open playlist");
  await page.getByRole("button", { name: /^All tracks/ }).click();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1100, 720),
  );
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  const compactNotice = page.getByRole("button", {
    name: "Dismiss message",
    exact: true,
  });
  if (await compactNotice.isVisible()) await compactNotice.click();
  await page.screenshot({
    path: path.join(base, "compact.png"),
    animations: "disabled",
  });
  await app.close();
  page = await launch();
  await expect(folderShortcuts().getByRole("button", { name: /^Crate Relay/ })).toBeVisible();
  await folderShortcuts()
    .getByRole("button", { name: "Remove shortcut to Crate Relay", exact: true })
    .click();
  await expect(folderShortcuts()).toHaveCount(0);
  await expect(page.locator(".graph-card")).toHaveCount(8);
  await expect(page.locator(".graph-name strong").first()).toHaveText(
    titles[0],
  );
  await expect(page.locator('.graph-card[data-section="end"]')).toHaveCount(3);
  await expect(page.locator(".act-divider")).toHaveCount(1);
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
  await page.getByRole("button", { name: /Choose database file/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Import database", exact: true })
    .click();
  await expect(mainLibrary().locator(".track-row")).toHaveCount(1);
  await expect(mainLibrary().locator(".track-info strong")).toHaveText(
    "CSV Demo",
  );
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(1);
  if ((await fs.readFile(csvPath, "utf8")) !== csvContent)
    throw new Error("CSV source changed");
  const denseCsv =
    "Title,Artist,Length,BPM,Key,File Path\n" +
    Array.from(
      { length: 32 },
      (_, i) =>
        `Demo ${String(i + 1).padStart(2, "0")},Demo Artist ${i + 1},04:00,120,C,/fictional/dense-${i}.mp3`,
    ).join("\n") +
    "\n";
  await fs.writeFile(csvPath, denseCsv);
  await page
    .getByRole("button", { name: "Import library", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Choose database file/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Import database", exact: true })
    .click();
  await expect(mainLibrary().locator(".track-row")).toHaveCount(32);
  await page
    .getByRole("button", { name: "Select all All tracks (32)", exact: true })
    .click();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".graph-card")).toHaveCount(32, { timeout: 25000 });
  const layout = async () =>
    page.evaluate(() => {
      const set = document.querySelector(".set-panel").getBoundingClientRect();
      const library = document
        .querySelector(".library-pane")
        .getBoundingClientRect();
      const scroller = document
        .querySelector(".library-pane-scroll")
        .getBoundingClientRect();
      const graph = document
        .querySelector(".graph-scroll")
        .getBoundingClientRect();
      const rects = [
        ...document
          .querySelector(".library-pane")
          .querySelectorAll(".track-row"),
      ].map((el) => el.getBoundingClientRect());
      const visible = rects.filter(
        (r) =>
          r.top >= scroller.top - 1 &&
          r.bottom <= Math.min(scroller.bottom, innerHeight) + 1,
      ).length;
      const cards = [...document.querySelectorAll(".graph-card")]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.left >= graph.left && r.right <= graph.right);
      return {
        visible,
        tileColumns: getComputedStyle(
          document.querySelector(".library-pane .library-pane-tracks"),
        ).gridTemplateColumns.split(" ").length,
        graphOverflowY: getComputedStyle(
          document.querySelector(".graph-scroll"),
        ).overflowY,
        setAboveLibrary: set.bottom <= library.top + 1,
        fullCards: cards.every(
          (r) => r.top >= graph.top - 1 && r.bottom <= graph.bottom + 1,
        ),
      };
    });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1440, 900),
  );
  await iconChoice(mainLibrary(), "View", "Squares");
  await expect
    .poll(async () => (await layout()).tileColumns)
    .toBeGreaterThanOrEqual(4);
  await expect
    .poll(async () => (await layout()).visible)
    .toBeGreaterThanOrEqual(12);
  if (
    !(await layout()).setAboveLibrary ||
    !(await layout()).fullCards ||
    (await layout()).graphOverflowY !== "hidden"
  )
    throw new Error(
      "Wide stacked layout/card clipping or vertical graph scrolling",
    );
  const densityNotice = page.getByRole("button", {
    name: "Dismiss message",
    exact: true,
  });
  if (await densityNotice.isVisible()) await densityNotice.click();
  await page.screenshot({
    path: path.join(base, "library-density.png"),
    animations: "disabled",
  });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1100, 720),
  );
  await iconChoice(mainLibrary(), "View", "Double");
  await expect
    .poll(async () => (await layout()).visible)
    .toBeGreaterThanOrEqual(8);
  if (!(await layout()).fullCards)
    throw new Error("Minimum window clips compact cards");
  const harmonySource = path.join(base, "harmony.xml");
  await fs.writeFile(harmonySource, `<VirtualDJ_Database>${[
    ["Warmup", "C"], ["Main", "C"], ["Outro", "C"], ["Curveball", "F#"],
  ].map(([title, key], i) =>
    `<Song FilePath="/fictional/harmony/${i}.mp3"><Tags Title="${title}" Author="Artist ${i}"/><Infos SongLength="240"/><Scan Bpm="0.5" Key="${key}"/></Song>`,
  ).join("")}</VirtualDJ_Database>`);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, harmonySource);
  await page.evaluate(async () => {
    const filePath = await window.crate.selectDatabase();
    await window.crate.importLibrary({ filePath, pathMappings: [] });
  });
  await app.close();
  page = await launch();
  const generate = page.getByRole("button", { name: "Generate", exact: true });
  const suggestions = page.getByRole("complementary", { name: "Suggested cuts" });
  await generate.click();
  await expect(suggestions).toContainText("Curveball");
  await page.screenshot({ path: path.join(base, "harmony-suggestions.png"), animations: "disabled" });
  await expect(page.locator(".graph-fit")).toHaveCount(4);
  await expect(page.locator(".graph-fit").filter({ hasText: "100 fit" }).first()).toBeVisible();
  await suggestions.getByRole("button", { name: "Why these tracks are suggested" }).hover();
  await expect(suggestions.getByRole("tooltip")).toBeVisible();
  await suggestions.getByRole("button", { name: "Keep Curveball as a priority track" }).click();
  await expect(suggestions).toHaveCount(0);
  await generate.click();
  await expect(page.getByRole("status")).toContainText("Generated 4 tracks");
  await expect(suggestions).toHaveCount(0);
  await page.locator(".graph-card").filter({ hasText: "Curveball" }).click({ button: "right" });
  await page.getByRole("menuitemcheckbox", { name: "Remove priority" }).click();
  await generate.click();
  await expect(suggestions).toContainText("Curveball");
  await suggestions.getByRole("button", { name: "Remove Curveball from the set" }).click();
  await expect(page.locator(".graph-card")).toHaveCount(3);
  await expect(generate).not.toHaveClass(/up-to-date/);
  await generate.click();
  await expect(page.getByRole("status")).toContainText("Generated 3 tracks");
  await expect(suggestions).toHaveCount(0);
  await expect(page.locator(".graph-fit").filter({ hasText: "100 fit" })).toHaveCount(3);
  if (errors.length) throw new Error(errors.join("\n"));
  await app.close();
  app = undefined;
  console.log(
    JSON.stringify(
      {
        passed: true,
        artifacts: base,
        checks: [
          "Folders opens first; folder shortcuts open directly, persist and can be removed",
          "synthetic import",
          "tutorial clicks operate real controls; demo returns to saved database",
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
          "independent acts and fixed closing tracks",
          "zero musical boundary cost",
          "first/last anchor menu shortcuts",
          "menu keyboard and viewport",
          "stacked full-width set",
          "12+ visible library tracks at1440x900 and8+ at1100x720",
          "native multi-song drag preview without hover save",
          "Escape cancels drag; drop commits once",
          "multi-selected set context actions",
          "three library views and independent side list without duplicate search",
          "global standard/Camelot toggle with stable key color",
          "Generate at bottom right",
          "side running order matches saved set",
          "whole-list drops into main/side libraries and empty/nonempty set",
          "whole-list confirmation cancel preserves set; confirm adds tracks",
          "bottom side tabs and recent-list menu",
          "icon view/sort/filter menus",
          "graph has no vertical scrollbar",
          "complete card bounds",
          "Harmony Fit scores, priority Keep, right-click priority removal, and cut then regenerate",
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
