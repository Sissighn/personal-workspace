import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SavedThought } from "../../features/knowledge/types";
import { databaseDirectory } from "../indexer/config";
import { LocalActionError } from "./macos";
import { safeSourceUrl } from "./text";

function thoughtFile() {
  return resolve(databaseDirectory(), "thoughts.json");
}

export function readThoughts(): SavedThought[] {
  try {
    const notes: unknown = JSON.parse(readFileSync(thoughtFile(), "utf8"));
    if (!Array.isArray(notes)) throw new Error("Ungültiges Format");
    return notes;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new LocalActionError("Deine gespeicherten Gedanken konnten nicht geladen werden.", 500);
  }
}

export function addThought(text: unknown, url: unknown) {
  const clean = typeof text === "string" ? text.trim().slice(0, 1600) : "";
  if (!clean) throw new LocalActionError("Für den Gedanken fehlt noch ein Text.", 400);
  const thoughts = [{ id: randomUUID(), text: clean, url: safeSourceUrl(url) }, ...readThoughts()];
  mkdirSync(databaseDirectory(), { recursive: true });
  const path = thoughtFile();
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(thoughts, null, 2), { mode: 0o600 });
  renameSync(temp, path);
  return thoughts;
}
