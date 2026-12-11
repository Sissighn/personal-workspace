import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { prepareDesktopDataMigration } from "./desktop-data-migration.mjs";

const applications = "/Applications";
const library = join(homedir(), "Library");
const { productName, identifier: bundleId } = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const bundleName = productName + ".app";
const installedApp = join(applications, bundleName);
const builtApp = resolve("src-tauri/target.noindex/release/bundle/macos", bundleName);

function readBundleField(app, field) {
  return execFileSync("/usr/libexec/PlistBuddy", [
    "-c", "Print :" + field, join(app, "Contents/Info.plist"),
  ], { encoding: "utf8" }).trim();
}

function isRunning(executable) {
  const commands = execFileSync("/bin/ps", ["-axo", "command="], { encoding: "utf8" });
  return commands.split("\n").some((command) =>
    command === executable || command.startsWith(executable + " "));
}

async function quitInstalledApp(identifier) {
  const executable = join(installedApp, "Contents/MacOS", readBundleField(installedApp, "CFBundleExecutable"));
  const binaries = join(installedApp, "Contents/MacOS");
  const executables = [executable, ...readdirSync(binaries)
    .filter((name) => name.endsWith("-server"))
    .map((name) => join(binaries, name))];
  if (isRunning(executable)) {
    execFileSync("/usr/bin/osascript", ["-e", `tell application id "${identifier}" to quit`]);
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!executables.some(isRunning)) return;
    await setTimeout(250);
  }
  throw new Error(productName + " is still running. Quit it from the menu bar and retry the update.");
}

const alreadyInstalled = existsSync(installedApp);
const previousId = alreadyInstalled ? readBundleField(installedApp, "CFBundleIdentifier") : bundleId;
if (readBundleField(builtApp, "CFBundleIdentifier") !== bundleId) {
  throw new Error(`Unexpected bundle identifier in ${builtApp}`);
}
const bundleNamespace = bundleId.slice(0, bundleId.lastIndexOf(".") + 1);
if (alreadyInstalled && (readBundleField(installedApp, "CFBundleName") !== productName
  || !previousId.startsWith(bundleNamespace) || !/^[a-z0-9.-]+$/.test(previousId))) {
  throw new Error(`Unexpected bundle identifier or name in ${installedApp}`);
}

const staging = mkdtempSync(join(applications, ".personal-workspace-update-"));
const stagingDirectories = [staging];
const stagedApp = join(staging, bundleName);
const undo = [];
let preserveBackups = false;

function move(from, to) {
  renameSync(from, to);
  undo.push(() => renameSync(to, from));
}

try {
  execFileSync("/usr/bin/ditto", [builtApp, stagedApp]);
  execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", stagedApp]);
  if (alreadyInstalled) await quitInstalledApp(previousId);

  for (const { previous, destination, incoming, backup } of prepareDesktopDataMigration(library, previousId, bundleId, stagingDirectories)) {
    move(previous, backup);
    if (incoming) move(incoming, destination);
  }

  if (alreadyInstalled) move(installedApp, join(staging, "Previous.app"));
  move(stagedApp, installedApp);

  const voice = join(library, "Application Support", bundleId, "voice");
  if (existsSync(voice)) {
    const stagedScript = join(voice, ".voice-server.update.py");
    copyFileSync("scripts/voice-server.py", stagedScript);
    renameSync(stagedScript, join(voice, "voice-server.py"));
  }
} catch (error) {
  const restoreErrors = [];
  for (const restore of undo.reverse()) {
    try {
      restore();
    } catch (restoreError) {
      restoreErrors.push(restoreError);
    }
  }
  if (restoreErrors.length) {
    preserveBackups = true;
    throw new AggregateError([error, ...restoreErrors], `Update backups: ${stagingDirectories.join(", ")}`);
  }
  throw error;
} finally {
  if (!preserveBackups) {
    for (const directory of stagingDirectories) rmSync(directory, { recursive: true, force: true });
  }
}

execFileSync("/usr/bin/open", [installedApp]);
console.log(`Updated and opened ${installedApp}`);
