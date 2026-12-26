// Application project files. Source DJ databases are never save targets.
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const digest = (content) => createHash("sha256").update(content).digest("hex");
function filename(name) {
  return (
    String(name)
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .trim()
      .slice(0, 90) || "Untitled set"
  );
}
class ProjectFiles {
  constructor(root, settings) {
    this.root = root;
    this.settings = settings;
    this.bindings = {};
    this.queue = Promise.resolve();
  }
  async init() {
    await Promise.all(
      ["Projects", "Exports", "Recovery"].map((dir) =>
        fs.mkdir(path.join(this.root, dir), { recursive: true }),
      ),
    );
    try {
      const saved = JSON.parse(await fs.readFile(this.settings, "utf8"));
      this.bindings =
        saved && typeof saved === "object" && !Array.isArray(saved)
          ? saved
          : {};
    } catch (error) {
      if (error.code !== "ENOENT") this.bindings = {};
    }
    return this;
  }
  run(task) {
    const result = this.queue.catch(() => {}).then(task);
    this.queue = result;
    return result;
  }
  async persistBindings() {
    await fs.mkdir(path.dirname(this.settings), { recursive: true });
    const temp = this.settings + "." + randomUUID() + ".tmp";
    await fs.writeFile(temp, JSON.stringify(this.bindings));
    await fs.rename(temp, this.settings);
  }
  async readProject(file) {
    const info = await fs.lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 4 * 1024 * 1024)
      throw Error("Choose a Crate Relay project file.");
    const content = await fs.readFile(file, "utf8");
    const data = JSON.parse(content);
    if (
      ![1, 2].includes(data.version) ||
      !Array.isArray(data.draft) ||
      typeof data.name !== "string"
    )
      throw Error("Choose a Crate Relay project file.");
    return { content, data };
  }
  async bind(id, file) {
    return this.run(async () => {
      const { content } = await this.readProject(file);
      this.bindings[id] = { path: file, hash: digest(content) };
      await this.persistBindings();
    });
  }
  async unbind(id) {
    return this.run(async () => {
      if (!id || !this.bindings[id]) return;
      const binding = this.bindings[id];
      delete this.bindings[id];
      try {
        await this.persistBindings();
      } catch (error) {
        this.bindings[id] = binding;
        throw error;
      }
    });
  }
  async save(
    id,
    workspace,
    {
      file,
      saveAs = false,
      automatic = false,
      createProject = false,
      onlyUnbound = false,
    } = {},
  ) {
    return this.run(async () => {
      if (automatic && !id) return { saved: false };
      if (!id) throw Error("Import a database before saving a project.");
      const content = JSON.stringify(workspace) + "\n";
      if (Buffer.byteLength(content) > 4 * 1024 * 1024)
        throw Error("Project exceeds 4 MB.");
      const binding = this.bindings[id];
      if (onlyUnbound && binding) return { saved: true, path: binding.path };
      if (automatic && !binding && !createProject) return { saved: false };
      if (!file && !saveAs && binding) file = binding.path;
      if (!file) {
        const stem = filename(workspace.name);
        for (let i = 0; i < 10000; i++) {
          const candidate = path.join(
            this.root,
            "Projects",
            stem + (i ? ` (${i + 1})` : "") + ".craterelay.json",
          );
          try {
            await fs.writeFile(candidate, content, { flag: "wx" });
            file = candidate;
            break;
          } catch (error) {
            if (error.code !== "EEXIST") throw error;
          }
        }
        if (!file) throw Error("Choose a new project name.");
      } else {
        let previous = null;
        try {
          previous = await this.readProject(file);
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
        if (previous) {
          if (
            !saveAs &&
            (!binding ||
              binding.path !== file ||
              binding.hash !== digest(previous.content))
          )
            throw Error(
              "Project changed outside Crate Relay. Use Save As to keep both versions.",
            );
          if (previous.content === content) {
            this.bindings[id] = { path: file, hash: digest(content) };
            await this.persistBindings();
            return { saved: true, path: file };
          }
          const backup = path.join(
            this.root,
            "Recovery",
            digest(file) + ".craterelay.json",
          );
          await fs.writeFile(backup, previous.content);
        }
        const temp = path.join(
          path.dirname(file),
          "." + path.basename(file) + "." + randomUUID() + ".tmp",
        );
        try {
          await fs.writeFile(temp, content, { flag: "wx" });
          await fs.rename(temp, file);
        } finally {
          await fs.rm(temp, { force: true });
        }
      }
      this.bindings[id] = { path: file, hash: digest(content) };
      await this.persistBindings();
      return { saved: true, path: file };
    });
  }
}
module.exports = { ProjectFiles, filename };
