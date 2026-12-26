const { _electron: electron } = require("@playwright/test");
const fs = require("node:fs/promises");
(async () => {
  const env = {
    ...process.env,
    CRATE_USER_DATA: require("node:path").resolve("work/icon-user"),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    args: ["."],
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
  await page.setViewportSize({ width: 1024, height: 1024 });
  await page.setContent(
    `<html><body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#46523d"/><stop offset="1" stop-color="#202b22"/></linearGradient></defs><rect x="32" y="32" width="960" height="960" rx="222" fill="url(#bg)"/><path d="M240 570 512 718 784 570 M240 666 512 814 784 666" fill="none" stroke="#c4ec96" stroke-width="55" stroke-linecap="round" stroke-linejoin="round"/><path d="M240 425 512 277 784 425 512 573Z" fill="none" stroke="#c4ec96" stroke-width="55" stroke-linecap="round" stroke-linejoin="round"/><circle cx="785" cy="219" r="38" fill="#c4ec96"/></svg></body></html>`,
  );
  await fs.mkdir("desktop/assets/CrateRelay.iconset", { recursive: true });
  await page.screenshot({ path: "desktop/assets/icon.png" });
  await app.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
