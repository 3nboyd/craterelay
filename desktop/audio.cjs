const fs = require("node:fs");
const { Readable } = require("node:stream");
const path = require("node:path");
const mime = {
  ".mp3": "audio/mpeg",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".wav": "audio/wav",
  ".aif": "audio/aiff",
  ".aiff": "audio/aiff",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".aac": "audio/aac",
};
function byteRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2])) return false;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1]
    ? m[2]
      ? Math.min(Number(m[2]), size - 1)
      : size - 1
    : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= size ||
    end < start
  )
    return false;
  return { start, end };
}
async function audioResponse(request, file) {
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, { status: 405 });
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) return new Response(null, { status: 404 });
    const range = byteRange(request.headers.get("range"), stat.size);
    if (range === false)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${stat.size}` },
      });
    const start = range ? range.start : 0,
      end = range ? range.end : stat.size - 1;
    const headers = {
      "Content-Type":
        mime[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    };
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
    const body =
      request.method === "HEAD" || stat.size === 0
        ? null
        : Readable.toWeb(fs.createReadStream(file, { start, end }));
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}
async function resolveMedia(media) {
  try {
    if ((await fs.promises.stat(media.path)).isFile()) return media.path;
  } catch {}
  // Match the full relative tree under explicitly configured roots, never titles.
  const windows = /^[a-z]:[\\/](.*)$/i.exec(media.path);
  if (!windows) return media.path;
  const found = new Set();
  for (const mapping of media.rootMappings || []) {
    if (!path.isAbsolute(mapping.to)) continue;
    const root = path.resolve(mapping.to),
      candidate = path.resolve(root, windows[1].replace(/\\/g, "/"));
    const relative = path.relative(root, candidate);
    if (relative.startsWith("..") || path.isAbsolute(relative)) continue;
    try {
      if ((await fs.promises.stat(candidate)).isFile()) found.add(candidate);
    } catch {}
  }
  return found.size === 1 ? [...found][0] : media.path;
}
module.exports = { audioResponse, byteRange, resolveMedia };
