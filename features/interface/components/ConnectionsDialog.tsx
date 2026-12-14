"use client";

import { useEffect, useRef } from "react";
import type { LocalActionStatus } from "@/features/assistant/types";
import type { NotionStatus } from "../types";

type ConnectionStatus = LocalActionStatus["google"] | LocalActionStatus["spotify"];

type ServiceProps = {
  title: string;
  description: string;
  status?: ConnectionStatus;
  account?: string;
  busy: boolean;
  needsReauthentication?: boolean;
  onConnect(): void;
  onDisconnect(): void;
};

function ServiceConnection({ title, description, status, account, busy, needsReauthentication, onConnect, onDisconnect }: ServiceProps) {
  const authorizing = busy || status?.authorizing;
  const state = status?.authorizing || (!status?.connected && busy) ? "Anmeldung läuft"
    : needsReauthentication ? "Anmeldung abgelaufen" : status?.connected ? "Verbunden" : status?.configured ? "Nicht verbunden"
    : status ? "Einrichtung fehlt" : "Status nicht verfügbar";

  return (
    <section className="integration-row">
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
        <p className="integration-status" role="status">{state}{status?.connected && account ? ` · ${account}` : ""}</p>
        {status?.error && <p className="integration-error" role="alert">{status.error}</p>}
      </div>
      {status?.connected && !needsReauthentication ? (
        <button type="button" className="secondary-action" onClick={onDisconnect} disabled={busy}>Trennen</button>
      ) : status?.configured ? (
        <button type="button" className="primary-action" onClick={onConnect} disabled={authorizing}>
          {authorizing ? "Anmeldung läuft …" : needsReauthentication ? "Erneut anmelden" : "Verbinden"}
        </button>
      ) : null}
    </section>
  );
}

export function ConnectionsDialog({ localStatus, notionStatus, connectingGoogle, connectingSpotify, error,
  refresh, onConnectGoogle, onDisconnectGoogle, onConnectSpotify, onDisconnectSpotify, onOpenNotionSetup, onClose,
}: {
  localStatus: LocalActionStatus | null;
  notionStatus: NotionStatus;
  connectingGoogle: boolean;
  connectingSpotify: boolean;
  error: string | null;
  refresh(): Promise<LocalActionStatus | null>;
  onConnectGoogle(): void;
  onDisconnectGoogle(): void;
  onConnectSpotify(): void;
  onDisconnectSpotify(): void;
  onOpenNotionSetup(): void;
  onClose(): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    void refresh();
    return () => dialog?.close();
  }, [refresh]);

  const google = localStatus?.google;
  const spotify = localStatus?.spotify;
  const missingSetup = localStatus && (!google?.configured || !spotify?.configured);

  return (
    <dialog
      ref={dialogRef}
      className="setup-panel integrations-dialog"
      aria-labelledby="integrations-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="setup-head">
        <h2 id="integrations-title">Verbindungen</h2>
        <button type="button" className="setup-close" onClick={onClose} aria-label="Verbindungen schließen">×</button>
      </header>
      <ServiceConnection title="Google" description="Google-Kalender und Gmail" status={google} account={google?.accountEmail}
        busy={connectingGoogle} needsReauthentication={google?.needsReauthentication} onConnect={onConnectGoogle} onDisconnect={onDisconnectGoogle} />
      <ServiceConnection title="Spotify" description="Musikwiedergabe" status={spotify} account={spotify?.accountName}
        busy={connectingSpotify} onConnect={onConnectSpotify} onDisconnect={onDisconnectSpotify} />
      <section className="integration-row">
        <div>
          <h3>Notion</h3>
          <p>Notizen und Wissenskarte</p>
          <p className="integration-status">{notionStatus.connected ? "Verbunden" : "Nicht verbunden"}</p>
        </div>
        <button type="button" className="secondary-action" onClick={onOpenNotionSetup}>Einrichten</button>
      </section>
      {missingSetup && (
        <details className="integrations-help">
          <summary>Fehlende Verbindung einrichten</summary>
          <p>Ergänze die Zugangsdaten in der lokalen App-Konfiguration unter <code>~/Library/Application Support/com.sissighn.personal-workspace/.env.local</code>. Starte die App danach neu.</p>
          {!google?.configured && <p>Für Google brauchst du <code>GOOGLE_CLIENT_ID</code> und <code>GOOGLE_CLIENT_SECRET</code> eines OAuth-Clients vom Typ Desktop-App.</p>}
          {!spotify?.configured && <p>Für Spotify brauchst du <code>SPOTIFY_CLIENT_ID</code>.</p>}
        </details>
      )}
      {!localStatus && <p>Der Status für Google und Spotify lässt sich in der Mac-App abrufen.</p>}
      {error && <p className="integration-error" role="alert">{error}</p>}
      <footer className="setup-actions">
        <button type="button" className="secondary-action" onClick={() => void refresh()}>Status aktualisieren</button>
      </footer>
    </dialog>
  );
}
