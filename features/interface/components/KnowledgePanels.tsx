import { openExternalUrl } from "@/features/desktop/links";
import type { ConceptDetail, ConceptNode, KnowledgeCoverage, SyncProgress } from "../types";

const NUMBER_FORMAT = new Intl.NumberFormat("de-DE");

const SYNC_LABELS: Record<string, string> = {
  queued: "Sync vorbereitet",
  discovering: "Datenbanken werden gesucht",
  fetching: "Notion-Inhalte werden gelesen",
  indexing: "Konzepte werden aktualisiert",
  embedding: "Semantische Suche wird ergänzt",
  partial: "Teilweise aktualisiert",
  error: "Sync unterbrochen",
  cancelled: "Sync abgebrochen",
  interrupted: "Sync wird fortgesetzt",
};

function groupOccurrences(detail: ConceptDetail | null) {
  const groups = new Map<string, ConceptDetail["occurrences"]>();
  for (const occurrence of detail?.occurrences ?? []) {
    const entries = groups.get(occurrence.rootTitle) ?? [];
    entries.push(occurrence);
    groups.set(occurrence.rootTitle, entries);
  }
  return [...groups.entries()];
}

export function KnowledgeIndex({ connected, categories, coverage, sync, onSelectCategory }: {
  connected: boolean;
  categories: Array<[string, number]>;
  coverage: KnowledgeCoverage;
  sync: SyncProgress | null;
  onSelectCategory(category: string): void;
}) {
  const syncLabel = sync && !["idle", "ready"].includes(sync.phase) ? SYNC_LABELS[sync.phase] : null;
  return (
    <aside className="index-panel" aria-label="Wissensübersicht">
      <span className="eyebrow">CONCEPT INDEX</span>
      <strong>{NUMBER_FORMAT.format(coverage.concepts)}</strong>
      <span className="index-caption">{connected ? "KONZEPTE" : "NICHT VERBUNDEN"}</span>
      <p className="index-coverage">
        {NUMBER_FORMAT.format(coverage.foundSources)} Quellen · {NUMBER_FORMAT.format(coverage.chunks)} Abschnitte
        {" · "}{NUMBER_FORMAT.format(coverage.relations)} Beziehungen
      </p>
      {syncLabel ? (
        <p className="index-sync" aria-live="polite">
          {syncLabel}
          {sync?.totalSources ? ` · Quelle ${sync.processedSources} von ${sync.totalSources}` : ""}
          {sync?.totalDatabases ? ` · Datenbank ${Math.min(sync.processedDatabases + 1, sync.totalDatabases)} von ${sync.totalDatabases}` : ""}
          {sync?.currentSource ? <><br />{sync.currentSource}</> : null}
        </p>
      ) : null}
      <div className="index-list">
        {categories.map(([category, count]) => (
          <button key={category} onClick={() => onSelectCategory(category)}><i /> {category} <b>{count}</b></button>
        ))}
      </div>
    </aside>
  );
}

export function ConceptDetails({ selectedNode, detail, detailLoading, onClear }: {
  selectedNode: ConceptNode;
  detail: ConceptDetail | null;
  detailLoading: boolean;
  onClear(): void;
}) {
  const aliases = detail?.concept.aliases ?? selectedNode.aliases;
  const occurrenceGroups = groupOccurrences(detail);
  const relations = detail?.relations.slice(0, 6) ?? [];
  return (
    <section className="map-concept-panel" aria-label="Ausgewähltes Konzept">
      <header>
        <h3>{selectedNode.label}</h3>
        <button type="button" onClick={onClear}>Auswahl lösen</button>
      </header>
      <p>{detail?.concept.description || selectedNode.description || "Für diesen Begriff liegt noch keine Kurzdefinition vor."}</p>

      {aliases.length > 0 && (
        <div className="keyword-list" aria-label="Aliase">
          {aliases.slice(0, 6).map((alias) => <span key={alias}>{alias}</span>)}
        </div>
      )}

      <div className="context-stats">
        <span><b>{selectedNode.category}</b> Kategorie</span>
        <span><b>{detail?.concept.sourceCount ?? selectedNode.sourceCount}</b> Quellen</span>
        <span><b>{detail?.concept.occurrenceCount ?? selectedNode.occurrenceCount}</b> Fundstellen</span>
      </div>

      {relations.length ? (
        <section className="concept-relations" aria-label="Wichtigste Beziehungen">
          <span className="eyebrow">BEZIEHUNGEN</span>
          <ul>
            {relations.map((relation) => (
              <li key={`${relation.source}-${relation.target}-${relation.type}`}>
                <strong>{relation.label}</strong>
                <small>{relation.reason}{relation.evidenceCount ? ` · ${relation.evidenceCount} Belege` : ""}</small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {detailLoading && !detail ? <p className="concept-loading">Fundstellen werden geladen …</p> : null}

      {occurrenceGroups.length ? (
        <section className="concept-occurrences" aria-label="Fundstellen">
          <span className="eyebrow">FUNDSTELLEN</span>
          {occurrenceGroups.map(([rootTitle, occurrences]) => (
            <article key={rootTitle}>
              <h3>{rootTitle} <b>{occurrences.length}</b></h3>
              <ul>
                {occurrences.slice(0, 8).map((occurrence) => (
                  <li key={`${occurrence.sourceId}-${occurrence.headingPath}-${occurrence.snippet.slice(0, 24)}`}>
                    <strong>{occurrence.sourceTitle}</strong>
                    {occurrence.headingPath ? <small>{occurrence.headingPath}</small> : null}
                    <p>{occurrence.snippet}</p>
                    {occurrence.notionUrl ? (
                      <a
                        href={occurrence.notionUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => {
                          event.preventDefault();
                          void openExternalUrl(occurrence.notionUrl);
                        }}
                      >
                        {occurrence.blockId ? "ZUM BLOCK ↗" : "IN NOTION ÖFFNEN ↗"}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      ) : null}

      {!occurrenceGroups.length && !detailLoading && selectedNode.notionUrl ? (
        <button
          className="text-action"
          onClick={() => void openExternalUrl(selectedNode.notionUrl)}
        >
          IN NOTION ÖFFNEN <span>↗</span>
        </button>
      ) : null}
    </section>
  );
}
