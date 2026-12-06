// launch the recording app with its own copied catalog and saved set.
const { spawnSync, spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '..');
const prepared = spawnSync(process.execPath, [
  path.join(__dirname, 'python.cjs'),
  path.join(__dirname, 'prepare_video_demo.py'),
], { cwd: root, stdio: 'inherit' });
if (prepared.status !== 0) process.exit(prepared.status || 1);
const env = { ...process.env, CRATE_USER_DATA: path.join(root, 'work', 'oral-exam-profile') };
delete env.ELECTRON_RUN_AS_NODE;
const packaged = path.join(root, 'release/mac-arm64/Crate Relay.app/Contents/MacOS/Crate Relay');
let executable = require('electron');
let args = [root];
if (fs.existsSync(packaged)) {
  executable = packaged;
  args = [];
}
const app = spawn(executable, args, { cwd: root, env, stdio: 'inherit' });
app.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
app.on('exit', (code) => { process.exitCode = code || 0; });
