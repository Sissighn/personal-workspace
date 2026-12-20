import { useRef, type FormEvent, type ReactNode } from "react";
import { parseCapture } from "@/features/todos/planning";
import type { KnowledgeAnswer } from "@/features/knowledge/answer";
import type { CoreState } from "../types";
import { KnowledgeAnswerPanel } from "./KnowledgeAnswerPanel";

type CommandCenterProps = {
  query: string;
  state: CoreState;
  connected: boolean;
  speechSupported: boolean;
  speechError: string | null;
  answer: KnowledgeAnswer | null;
  voicePanel: ReactNode;
  onQueryChange(query: string): void;
  onSubmit(event: FormEvent): void;
  onToggleListening(): void;
  onClearSpeechError(): void;
  onCloseAnswer(): void;
  capture: { text: string; sourceUrl: string } | null;
  captureStatus: string;
  captureBusy: boolean;
  onToggleCapture(): void;
  onCaptureChange(text: string): void;
  onCaptureSubmit(event: FormEvent): void;
};

export function CommandCenter({
  query,
  state,
  connected,
  speechSupported,
  speechError,
  answer,
  voicePanel,
  onQueryChange,
  onSubmit,
  onToggleListening,
  onClearSpeechError,
  onCloseAnswer,
  capture, captureStatus, captureBusy, onToggleCapture, onCaptureChange, onCaptureSubmit,
}: CommandCenterProps) {
  const captureForm = useRef<HTMLFormElement>(null);
  const draft = capture ? parseCapture(capture.text) : null;
  return (
    <section className="command-area">
      {voicePanel}
      {answer && (
        <KnowledgeAnswerPanel answer={answer} connected={connected} onClose={onCloseAnswer} />
      )}
      {speechError && <div className="speech-error" role="status">{speechError}<button onClick={onClearSpeechError} aria-label="Hinweis schließen">×</button></div>}
      {(state === "thinking" || state === "transcribing") && (
        <div className="model-progress" role="status" aria-live="polite">
          <span className="model-spinner" aria-hidden="true"><i /><i /><i /></span>
          <span>{state === "transcribing" ? "WHISPER TRANSKRIBIERT DEINE AUFNAHME" : "LOKALES MODELL VERARBEITET DEINE FRAGE"}</span>
          <b>{state === "transcribing" ? "LOCAL STT" : "QWEN 3.5"}</b>
        </div>
      )}
      {capture && (
        <form className="quick-capture" ref={captureForm} onSubmit={onCaptureSubmit}>
          <label htmlFor="capture-task">Aufgabe erfassen</label>
          <textarea id="capture-task" autoFocus value={capture.text} maxLength={1600} placeholder="Was musst du erledigen?"
            onChange={(event) => onCaptureChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onToggleCapture();
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (draft?.title && !captureBusy) captureForm.current?.requestSubmit();
              }
            }} />
          {draft?.steps.length ? <p>{draft.steps.length} {draft.steps.length === 1 ? "Unterpunkt erkannt" : "Unterpunkte erkannt"}</p> : null}
          {capture.sourceUrl && <p>Quelle wird mitgespeichert.</p>}
          <div className="workspace-actions"><button type="submit" disabled={!draft?.title || captureBusy}>Speichern</button>
            <button type="button" onClick={onToggleCapture}>Schließen</button></div>
          {captureStatus && <p role="status">{captureStatus}</p>}
        </form>
      )}
      <form className={`command-bar state-${state}`} onSubmit={onSubmit} aria-busy={state === "thinking" || state === "transcribing"}>
        <button type="button" className="capture-button" aria-label="Aufgabe erfassen" title="Aufgabe erfassen"
          aria-expanded={Boolean(capture)} onClick={onToggleCapture}>+</button>
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={state === "listening" ? "recording — press stop when finished" : state === "transcribing" ? "transcribing your recording …" : "ask a question"}
          aria-label="Frage zu deinen Notizen"
          readOnly={state === "listening" || state === "transcribing"}
        />
        <button
          type="submit"
          className="send-button"
          disabled={!query.trim() || state === "listening" || state === "transcribing" || state === "thinking"}
          aria-label="Frage senden"
          title="Frage an dein Notion-Wissen senden"
        >
          <span className="send-icon" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`mic-button ${state === "listening" ? "active" : ""} ${!speechSupported ? "unsupported" : ""}`}
          onClick={onToggleListening}
          disabled={state === "transcribing"}
          aria-label={state === "listening" ? "Aufnahme beenden" : "Sprachassistent starten"}
          title={speechSupported
            ? state === "listening"
              ? "Aufnahme stoppen und transkribieren"
              : state === "speaking" ? "Antwort unterbrechen und sprechen" : "Mit dem Sprachassistenten sprechen"
            : "Diese Ansicht kann nicht auf das Mikrofon zugreifen"}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {state === "listening" ? <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" /> : <>
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6" />
            </>}
          </svg>
        </button>
      </form>
    </section>
  );
}
