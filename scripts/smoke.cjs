const { _electron: electron } = require("@playwright/test");
const path = require("node:path");
(async () => {
  const env = {
    ...process.env,
    CRATE_USER_DATA: path.resolve("work/smoke-user"),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: ["."], env });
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
  page.on("pageerror", (e) => console.error("PAGEERROR", e.message));
  await page.waitForSelector(".app-shell");
  await page.screenshot({ path: "work/initial.png" });
  console.log(await page.locator("body").innerText());
  await app.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
