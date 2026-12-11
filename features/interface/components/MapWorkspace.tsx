"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { openExternalUrl } from "@/features/desktop/links";
import { loadThoughts, saveThought, searchIndexedSources } from "@/features/knowledge/client";
import { matchesSourceQuery, sourceSearchTerms } from "@/features/knowledge/search";
import type { KnowledgeSourceHit, SavedThought } from "@/features/knowledge/types";

export function MapWorkspace({ visible, onMakeTask, conceptId, conceptDetails, onClearConcept }: {
  visible: boolean;
  onMakeTask(text: string, sourceUrl: string): void;
  conceptId: string;
  conceptDetails: ReactNode;
  onClearConcept(): void;
}) {
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [result, setResult] = useState<KnowledgeSourceHit[] | null>(null);
  const [pending, setPending] = useState(false);
  const [notes, setNotes] = useState<SavedThought[]>([]);
  const [compose, setCompose] = useState<{ text: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notesLoading, setNotesLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (conceptId && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [conceptId]);


  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    void loadThoughts(controller.signal).then(
      (thoughts) => { if (!controller.signal.aborted) { setNotes(thoughts); setNotesLoading(false); } },
      (cause: Error) => { if (!controller.signal.aborted) { setError(cause.message); setNotesLoading(false); } },
    );
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [visible]);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    const text = query.trim();
    if (text) onClearConcept();
    request.current?.abort();
    setResult(null);
    setError("");
    setSearched(text);
    setPending(Boolean(text));
    if (!text) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await searchIndexedSources(text, controller.signal);
      if (controller.signal.aborted) return;
      setResult(response);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Die Suche ist gerade nicht verfügbar.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!compose?.text.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      setNotes(await saveThought(compose));
      setCompose(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dein Gedanke konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  };

  const openSource = async (url: string) => setError(await openExternalUrl(url));
  const noteTerms = sourceSearchTerms(searched);
  const shownNotes = notes.filter((note) => matchesSourceQuery(note.text, noteTerms));
  const changeQuery = (text: string) => {
    setQuery(text);
    if (text.trim()) return;
    request.current?.abort();
    setSearched("");
    setResult(null);
    setError("");
  };

  return (
    <aside className="map-workspace" aria-labelledby="map-workspace-heading" hidden={!visible}>
      <h2 id="map-workspace-heading">Notizen und Quellen</h2>
      <form className="workspace-form map-search" onSubmit={(event) => void search(event)}>
        <input type="search" aria-label="Notizen und Quellen suchen" placeholder="Titel oder Begriff suchen …" value={query} maxLength={500} onChange={(event) => changeQuery(event.target.value)} />
        <button type="submit">Suchen</button>
      </form>
      <div className="map-workspace-body" ref={bodyRef}>
        {pending && <p role="status">Suche läuft …</p>}
        {error && <p role="alert">{error}</p>}
        {conceptDetails}
        {result && <h3 className="map-result-heading">Notion-Quellen</h3>}
        {result && !result.length && <p>Keine passenden Titel oder Textstellen in den synchronisierten Quellen.</p>}
        {result?.map((source) => (
          <article key={source.sourceId}>
            <strong>{source.title}</strong>
            {source.context && <p className="map-source-context">{source.context}</p>}
            {source.snippet && <p>{source.snippet}</p>}
            <div className="workspace-actions">
              {source.url && <button type="button" onClick={() => void openSource(source.url)}>Quelle öffnen</button>}
              <button type="button" onClick={() => setCompose({ text: "", url: source.url })}>Gedanke dazu</button>
              <button type="button" onClick={() => onMakeTask(`Prüfen: ${source.title}`, source.url)}>Aufgabe vorbereiten</button>
            </div>
          </article>
        ))}
        <div className="thoughts">
          <header>
            <div>
              <h3 className="map-result-heading">Deine Gedanken</h3>
              <small>Lokal auf diesem Mac</small>
            </div>
            <button type="button" onClick={() => setCompose({ text: "", url: "" })}>+ Gedanke festhalten</button>
          </header>
          {compose && (
            <form className="workspace-form thought-form" onSubmit={(event) => void save(event)}>
              <textarea aria-label="Dein Gedanke" placeholder="Was möchtest du festhalten?" autoFocus maxLength={1600} value={compose.text}
                onChange={(event) => setCompose({ ...compose, text: event.target.value })} />
              <button type="submit" disabled={!compose.text.trim() || saving || notesLoading}>Speichern</button>
              <button type="button" onClick={() => setCompose(null)}>Abbrechen</button>
            </form>
          )}
          {shownNotes.map((note) => (
            <article key={note.id}>
              <p>{note.text}</p>
              <div className="workspace-actions">
                {note.url && <button type="button" onClick={() => void openSource(note.url)}>Quelle öffnen</button>}
                <button type="button" onClick={() => onMakeTask(note.text, note.url)}>Aufgabe vorbereiten</button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </aside>
  );
}
