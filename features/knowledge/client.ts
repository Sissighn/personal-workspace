/** Browser access to the local knowledge index. */
import type { KnowledgeRetrievalContext } from "./search";
import type { KnowledgeSearchResponse, KnowledgeSourceHit, SavedThought } from "./types";

export class KnowledgeIndexError extends Error {
  code: string;

  constructor(message: string, code = "index_error") {
    super(message);
    this.name = "KnowledgeIndexError";
    this.code = code;
  }
}

export async function searchIndexedKnowledge(
  query: string,
  context: KnowledgeRetrievalContext = {},
  signal?: AbortSignal,
): Promise<KnowledgeSearchResponse> {
  const response = await fetch("/api/knowledge/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal,
    body: JSON.stringify({
      query,
      previousQueries: context.previousQueries ?? [],
      preferredSourceIds: context.preferredSourceIds ?? [],
    }),
  });
  const payload = await response.json().catch(() => ({})) as KnowledgeSearchResponse & { error?: string; code?: string };
  if (!response.ok) {
    throw new KnowledgeIndexError(
      payload.error || "Der lokale Wissensindex hat nicht geantwortet.",
      payload.code || "index_error",
    );
  }
  return { chunks: payload.chunks ?? [], conceptIds: payload.conceptIds ?? [], graphVersion: payload.graphVersion ?? 0 };
}

export async function searchIndexedSources(query: string, signal?: AbortSignal): Promise<KnowledgeSourceHit[]> {
  const response = await fetch("/api/knowledge/sources/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal,
    body: JSON.stringify({ query }),
  });
  const payload = await response.json().catch(() => ({})) as { sources?: KnowledgeSourceHit[]; error?: string; code?: string };
  if (!response.ok) throw new KnowledgeIndexError(payload.error ?? "Die lokale Quellensuche ist gerade nicht verfügbar.", payload.code);
  return payload.sources ?? [];
}

async function requestThoughts(init: RequestInit) {
  const response = await fetch("/api/local/thoughts", { ...init, cache: "no-store" });
  const data = await response.json() as { thoughts?: SavedThought[]; error?: string };
  if (!response.ok) throw new Error(data.error ?? "Gedanken sind gerade nicht verfügbar.");
  return data.thoughts ?? [];
}

export function loadThoughts(signal?: AbortSignal) {
  return requestThoughts({ signal });
}

export function saveThought(thought: Omit<SavedThought, "id">) {
  return requestThoughts({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(thought),
  });
}
