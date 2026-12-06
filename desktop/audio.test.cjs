const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { byteRange, audioResponse } = require("./audio.cjs");
test("byte ranges support start/end and suffix, reject invalid requests", () => {
  assert.deepEqual(byteRange("bytes=2-5", 10), { start: 2, end: 5 });
  assert.deepEqual(byteRange("bytes=7-", 10), { start: 7, end: 9 });
  assert.deepEqual(byteRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.equal(byteRange("bytes=20-", 10), false);
  assert.equal(byteRange("bytes=1-2,5-6", 10), false);
  assert.equal(byteRange("bytes=-0", 10), false);
});
test("audio responses provide seekable ranges and reject missing files", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "crate-audio-test-"));
  try {
    const file = path.join(dir, "sample.wav");
    await fs.writeFile(file, Buffer.from("0123456789"));
    const req = new Request("https://test/audio", {
      headers: { range: "bytes=2-5" },
    });
    const response = await audioResponse(req, file);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(response.headers.get("content-length"), "4");
    assert.equal(await response.text(), "2345");
    assert.equal(
      (
        await audioResponse(
          new Request("https://test/audio", {
            headers: { range: "bytes=100-" },
          }),
          file,
        )
      ).status,
      416,
    );
    assert.equal(
      (
        await audioResponse(
          new Request("https://test/audio"),
          path.join(dir, "missing.wav"),
        )
      ).status,
      404,
    );
  } finally {
    await fs.rm(dir, { recursive: true });
  }
});
