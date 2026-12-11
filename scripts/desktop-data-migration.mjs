import { execFileSync } from "node:child_process";
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function renameWorkspaceEnvironment(file, previousSlug, nextSlug, previousDirectory, nextDirectory) {
  if (!existsSync(file)) return;
  const prefix = (slug) => slug.replaceAll("-", "_").toUpperCase();
  const oldKeys = new RegExp(`^([ \\t]*(?:export[ \\t]+)?)${prefix(previousSlug)}_`, "gm");
  const content = readFileSync(file, "utf8");
  const updated = content.replace(oldKeys, "$1" + prefix(nextSlug) + "_").replaceAll(previousDirectory, nextDirectory);
  if (updated !== content) writeFileSync(file, updated);
}

function relocateVoiceEnvironment(directory, from, to) {
  const virtualenv = join(directory, "voice", "venv");
  const bin = join(virtualenv, "bin");
  if (!existsSync(bin)) return;

  const files = readdirSync(bin, { withFileTypes: true })
    .filter((entry) => entry.isFile()).map(({ name }) => join(bin, name));
  const configuration = join(virtualenv, "pyvenv.cfg");
  if (existsSync(configuration)) files.push(configuration);

  for (const file of files) {
    const bytes = readFileSync(file);
    if (bytes.includes(0)) continue;
    const content = bytes.toString("utf8");
    const updated = content.replaceAll(from, to);
    if (updated !== content) writeFileSync(file, updated);
  }
}

function renameWebStorage(directory, previousSlug, nextSlug) {
  const previousPrefix = previousSlug + "-";
  for (const file of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || file.name !== "localstorage.sqlite3") continue;
    const connection = new DatabaseSync(join(file.parentPath, file.name));
    try {
      const reading = connection.prepare("SELECT key FROM ItemTable");
      const rename = connection.prepare("UPDATE OR IGNORE ItemTable SET key = ? WHERE key = ?");
      const remove = connection.prepare("DELETE FROM ItemTable WHERE key = ?");
      connection.exec("BEGIN");
      for (const { key } of reading.all()) {
        if (typeof key !== "string" || !key.startsWith(previousPrefix)) continue;
        rename.run(nextSlug + "-" + key.slice(previousPrefix.length), key);
        remove.run(key);
      }
      connection.exec("COMMIT");
    } finally {
      connection.close();
    }
  }
}

function renameOldLog(directory, previousSlug) {
  for (const name of readdirSync(directory)) {
    if (name.toLowerCase() !== previousSlug.toLowerCase() + ".log") continue;
    renameSync(join(directory, name), join(directory, "Previous Workspace.log"));
  }
}

export function prepareDesktopDataMigration(library, previousId, nextId, stagingDirectories) {
  if (previousId === nextId) return [];
  const previousSlug = previousId.split(".").at(-1);
  const nextSlug = nextId.split(".").at(-1);
  const applicationSupport = join(library, "Application Support");
  const from = join(applicationSupport, previousId);
  const to = join(applicationSupport, nextId);
  const replacements = [
    ["Application Support", (incoming) => {
      renameWorkspaceEnvironment(join(incoming, ".env.local"), previousSlug, nextSlug, from, to);
      relocateVoiceEnvironment(incoming, from, to);
    }],
    ["WebKit", (incoming) => renameWebStorage(incoming, previousSlug, nextSlug)],
    ["Logs", (incoming) => renameOldLog(incoming, previousSlug)],
    ["Caches", null], // The new identifier starts with a fresh cache.
  ];

  const entries = replacements.map(([folder, prepare]) => ({
    previous: join(library, folder, previousId),
    destination: join(library, folder, nextId),
    prepare,
  })).filter((entry) => existsSync(entry.previous));

  for (const { destination, prepare } of entries) {
    if (prepare && existsSync(destination)) throw new Error(`Both app data directories exist in ${dirname(destination)}.`);
  }

  return entries.map(({ previous, destination, prepare }) => {
    const staging = mkdtempSync(join(dirname(previous), ".personal-workspace-data-"));
    stagingDirectories.push(staging);
    const incoming = prepare ? join(staging, "Incoming") : null;
    if (incoming) {
      // APFS clones let us prepare the data while keeping the original available for rollback.
      execFileSync("/bin/cp", ["-cRp", previous, incoming]);
      prepare(incoming);
    }
    return { previous, destination, incoming, backup: join(staging, "Previous") };
  });
}
