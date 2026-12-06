const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const venv = path.join(
  __dirname,
  "..",
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const executable = fs.existsSync(venv)
  ? venv
  : process.platform === "win32"
    ? "python"
    : "python3";
const result = spawnSync(executable, process.argv.slice(2), {
  stdio: "inherit",
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
