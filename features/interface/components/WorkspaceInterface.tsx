"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { generateKnowledgeAnswer } from "@/features/ai/client/generate-answer";
import { rememberConversationTurn, retrievalContextFromHistory } from "@/features/ai/client/conversation";
import type { ConversationTurn } from "@/features/ai/types";
import { answerFromChunks, type KnowledgeAnswer } from "@/features/knowledge/answer";
import { searchIndexedKnowledge } from "@/features/knowledge/client";
import { parseCapture, offsetDay } from "@/features/todos/planning";
import { MapWorkspace } from "./MapWorkspace";
import { TodayPanel } from "./TodayPanel";
import { usePlannerEvents } from "../hooks/usePlannerEvents";
import { NeuralCanvas } from "./NeuralCanvas";
import { ConnectionsDialog } from "./ConnectionsDialog";
import { AppHeader } from "./AppHeader";
import { CommandCenter } from "./CommandCenter";
import { ConceptDetails, KnowledgeIndex } from "./KnowledgePanels";
import { MorningBriefing } from "./MorningBriefing";
import { NotionSetupDialog } from "./NotionSetupDialog";
import { TaskCalendar } from "./TaskCalendar";
import { TechVocabularyCarousel } from "./TechVocabularyCarousel";
import { TodoBoard } from "./TodoBoard";
import { VoiceAssistant } from "./VoiceAssistant";
import { useWorkspaceData } from "../hooks/useWorkspaceData";
import { useKnowledgeIndex } from "../hooks/useKnowledgeIndex";
import { useTodos } from "../hooks/useTodos";
import { useVoiceAssistant } from "../hooks/useVoiceAssistant";
import type { ConceptDetail, ConceptNode, CoreState, NotionStatus, ViewMode } from "../types";

const DISCONNECTED_NOTION: NotionStatus = { configured: false, connected: false };
const NUMBER_FORMAT = new Intl.NumberFormat("de-DE");
const EMPTY_SYSTEM_NODE: ConceptNode = {
  id: "personal-workspace-knowledge-root",
  label: "WISSEN",
  description: "Wähle im Setup deine Notion-Datenbanken aus.",
  category: "System",
  aliases: [],
  importance: 1,
  sourceCount: 0,
  occurrenceCount: 0,
  lastSeenAt: "",
  kind: "system",
  group: "System",
  x: 0,
  y: 0,
  size: 7,
};

export function WorkspaceInterface() {
  const [queryState, setQueryState] = useState<"idle" | "thinking">("idle");
  const [mode, setMode] = useState<ViewMode>("core");
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<KnowledgeAnswer | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState("");
  const [taskFocus, setTaskFocus] = useState({ id: "", sequence: 0 });
  const [capture, setCapture] = useState<{ text: string; sourceUrl: string } | null>(null);
  const [captureStatus, setCaptureStatus] = useState("");
  const [mobileCalendar, setMobileCalendar] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [loadedDetail, setLoadedDetail] = useState<{ conceptId: string; detail: ConceptDetail | null }>({
    conceptId: "",
    detail: null,
  });
  const requestIdRef = useRef(0);
  const answerControllerRef = useRef<AbortController | null>(null);
  const conversationRef = useRef<ConversationTurn[]>([]);

  const {
    briefing,
    briefingLoading,
    briefingError,
    visibleBriefingItems,
    savedBriefingIds,
    savedVocabularyIds,
    savingVocabularyId,
    vocabularySaveError,
    loadBriefing,
    hideBriefingItem,
    toggleSavedBriefingItem,
    saveVocabularyTerm,
    weather,
    weatherLoading,
    weatherError,
    loadWeather,
    modelStatus,
    footerDate,
  } = useWorkspaceData();

  const knowledge = useKnowledgeIndex();
  const { nodes, edges, coverage, status: indexStatus, loadConceptDetail } = knowledge;
  const notionStatus = indexStatus?.notion ?? DISCONNECTED_NOTION;

  useEffect(() => () => answerControllerRef.current?.abort(), []);

  // Live updates keep the selection as long as the chosen concept still exists.
  const selectedNode = useMemo(() => {
    const selected = nodes.find((node) => node.id === selectedNodeId);
    return selected ?? nodes.find((node) => node.kind === "system") ?? EMPTY_SYSTEM_NODE;
  }, [nodes, selectedNodeId]);

  const conceptId = mode === "map" && selectedNode.kind === "concept" ? selectedNode.id : "";
  useEffect(() => {
    if (!conceptId) return;
    let active = true;
    void loadConceptDetail(conceptId).then((detail) => {
      if (active) setLoadedDetail({ conceptId, detail });
    });
    return () => { active = false; };
  }, [conceptId, loadConceptDetail]);

  const conceptDetail = loadedDetail.conceptId === conceptId ? loadedDetail.detail : null;
  const detailLoading = Boolean(conceptId) && loadedDetail.conceptId !== conceptId;

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of nodes) {
      if (node.kind !== "concept") continue;
      counts.set(node.group, (counts.get(node.group) ?? 0) + 1);
    }
    return [...counts.entries()].sort((left, right) => right[1] - left[1]).slice(0, 5);
  }, [nodes]);

  const highlightedNodeIds = useMemo(() => answer?.highlightedConceptIds ?? [], [answer]);

  const selectNode = useCallback((node: ConceptNode) => setSelectedNodeId(node.id), []);

  const executeQuery = useCallback(async (rawQuery: string) => {
    const cleanQuery = rawQuery.trim();
    if (!cleanQuery) return;
    answerControllerRef.current?.abort();
    const controller = new AbortController();
    answerControllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    setQuery("");
    setAnswer(null);
    setQueryState("thinking");

    const conversation = conversationRef.current;
    try {
      const retrieval = await searchIndexedKnowledge(
        cleanQuery,
        retrievalContextFromHistory(conversation),
        controller.signal,
      );
      if (controller.signal.aborted || requestId !== requestIdRef.current) return;
      const baseAnswer = answerFromChunks(cleanQuery, retrieval.chunks, retrieval.conceptIds);
      if (retrieval.conceptIds.length) {
        setSelectedNodeId(retrieval.conceptIds[0]);
        setMode("map");
      }

      setAnswer(baseAnswer);
      if (!baseAnswer.sources.length) {
        conversationRef.current = rememberConversationTurn(conversation, baseAnswer);
        return;
      }

      const generatedAnswer = await generateKnowledgeAnswer(
        baseAnswer,
        retrieval.chunks,
        conversation,
        controller.signal,
      );
      if (requestId === requestIdRef.current) {
        setAnswer(generatedAnswer);
        conversationRef.current = rememberConversationTurn(conversation, generatedAnswer);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error instanceof Error ? error.message : "Der lokale Index ist nicht erreichbar.";
      if (requestId === requestIdRef.current) {
        setAnswer({
          query: cleanQuery,
          status: "not_found",
          title: "Antwort nicht möglich",
          summary: reason,
          confidence: 0,
          confidenceLabel: "NIEDRIG",
          evidence: [],
          sources: [],
          highlightedConceptIds: [],
          caveat: "Prüfe den lokalen Index und das Modell im Setup-Dialog.",
        });
      }
    } finally {
      if (requestId === requestIdRef.current) {
        answerControllerRef.current = null;
        setQueryState("idle");
      }
    }
  }, []);

  const assistant = useVoiceAssistant();
  const todos = useTodos();
  const today = todos.now.slice(0, 10);
  const googleStatus = assistant.localStatus?.google;
  const googleConnected = googleStatus && googleStatus.connected && !googleStatus.needsReauthentication;
  const calendarRevision = String(googleConnected) + todos.todos.map((todo) => `${todo.calendarEventId}/${todo.planCalendarEventId ?? ""}`).filter((link) => link !== "/").join(",");
  const dailyCalendar = usePlannerEvents(today, offsetDay(today, 6), mode === "core", calendarRevision);
  // The microphone drives the spoken assistant, the text field stays on Notion knowledge.
  const state: CoreState = assistant.phase === "idle" ? queryState : assistant.phase;

  // A spoken "hak das ab" writes into the same list the panel shows, so it reads itself back.
  const refreshTodos = todos.refresh;
  const todoStepCount = assistant.steps.filter((step) => step.name.startsWith("todo_")).length;
  useEffect(() => {
    if (todoStepCount) refreshTodos();
  }, [todoStepCount, refreshTodos]);

  const selectCategory = (category: string) => {
    const node = nodes.find((candidate) => candidate.group === category && candidate.kind === "concept");
    if (node) setSelectedNodeId(node.id);
    setMode("map");
  };

  const runQuery = (event: FormEvent) => {
    event.preventDefault();
    if (state === "listening" || state === "transcribing" || state === "thinking") return;
    assistant.stopSpeaking();
    void executeQuery(query);
  };

  const openTask = (id: string, keepDay = false) => {
    if (!keepDay) setSelectedDay("");
    setTaskFocus(({ sequence }) => ({ id, sequence: sequence + 1 }));
    setMobileCalendar(false);
    setMode("tasks");
  };

  const openCapture = (text = "", sourceUrl = "") => {
    setCaptureStatus("");
    setCapture({ text, sourceUrl });
  };

  const saveCapture = async (event: FormEvent) => {
    event.preventDefault();
    if (!capture || todos.busyId) return;
    const draft = parseCapture(capture.text);
    if (!draft.title) return;
    setCaptureStatus("");
    const saved = await todos.add({ ...draft, sourceUrl: capture.sourceUrl });
    if (!saved) {
      setCaptureStatus("Aufgabe konnte nicht gespeichert werden. Dein Text ist noch da.");
      return;
    }
    setCapture((current) => current === capture ? { text: "", sourceUrl: "" } : current);
    setCaptureStatus("Aufgabe gespeichert.");
  };

  const statusText = state === "listening"
    ? "ICH HÖRE ZU"
    : state === "transcribing"
      ? "SPRACHE WIRD TRANSKRIBIERT"
      : state === "speaking" ? "ICH ANTWORTE DIR" : state === "thinking" ? "ICH VERBINDE WISSEN" : "SYSTEM BEREIT";
  const canvasMode = mode === "map" ? "map" : "core";
  const tasksCopy = todos.counts.overdue
    ? `${todos.counts.overdue} ÜBERFÄLLIG · ${todos.counts.open} OFFEN`
    : todos.counts.open
      ? `${todos.counts.open} OFFEN · ${todos.counts.today} HEUTE`
      : "KEINE OFFENEN AUFGABEN";
  // Closing keeps the canvas mounted so the graph layout, zoom and trails survive.
  const clearConcept = () => setSelectedNodeId(null);
  const closeSetup = useCallback(() => setSetupOpen(false), []);

  return (
    <main className={`personal-workspace-shell view-${mode}${mobileCalendar ? " show-task-calendar" : ""}`}>
      <div className="grid-noise" aria-hidden="true" />
      <AppHeader
        weather={weather}
        weatherLoading={weatherLoading}
        weatherError={weatherError}
        modelStatus={modelStatus}
        onRetryWeather={() => void loadWeather(true)}
        onOpenConnections={() => setConnectionsOpen(true)}
      />

      {mode === "core" && (
        <KnowledgeIndex
          connected={notionStatus.connected}
          categories={categoryCounts}
          coverage={coverage}
          sync={indexStatus?.sync ?? null}
          onSelectCategory={selectCategory}
        />
      )}

      <section className="visual-stage" aria-label={mode === "map" ? "Notion-Wissenskarte" : undefined}>
        <NeuralCanvas
          key={canvasMode}
          state={state}
          speechActivity={assistant.speechActivity}
          mode={canvasMode}
          nodes={nodes}
          edges={edges}
          selectedNodeId={selectedNode.id}
          highlightedNodeIds={highlightedNodeIds}
          onSelect={selectNode}
          onClearSelection={clearConcept}
        />
        {mode !== "map" && (
          <div className={`core-status state-${state}`}>
            <span>{statusText}</span>
            <i />
          </div>
        )}
        {(mode === "tasks" || (mode === "core" && state !== "idle")) && (
          <div className="core-copy">
            <span>{state === "listening"
              ? "SPRICH EINFACH LOS · STOPP WENN DU FERTIG BIST"
              : state === "transcribing"
                ? "WHISPER WANDELT DEINE AUFNAHME IN TEXT UM"
                : state === "speaking"
                  ? "TIPPE AUF DAS MIKROFON, UM MICH ZU UNTERBRECHEN"
                  : state === "thinking" ? "MUSTER WERDEN ANALYSIERT" : tasksCopy}</span>
          </div>
        )}
      </section>

      <MapWorkspace
        visible={mode === "map"}
        onMakeTask={openCapture}
        conceptId={conceptId}
        onClearConcept={clearConcept}
        conceptDetails={conceptId ? (
          <ConceptDetails
            selectedNode={selectedNode}
            detail={conceptDetail}
            detailLoading={detailLoading}
            onClear={clearConcept}
          />
        ) : null}
      />

      {mode === "core" && <div className="daily-stack">
        <TodayPanel todos={todos.todos} now={todos.now} events={dailyCalendar.events} loading={todos.loading}
          onOpen={openTask} onPlan={() => { setSelectedDay(""); setMobileCalendar(true); setMode("tasks"); }} />
        <details className="daily-brief">
          <summary>Tech-Briefing</summary>
          <MorningBriefing
            mode={mode}
            briefing={briefing}
            loading={briefingLoading}
            error={briefingError}
            visibleItems={visibleBriefingItems}
            savedIds={savedBriefingIds}
            onReload={() => void loadBriefing(true)}
            onHide={hideBriefingItem}
            onToggleSaved={toggleSavedBriefingItem}
          />
        </details>
        <details className="daily-brief">
          <summary>Tech Vocabulary</summary>
          <TechVocabularyCarousel
            key={briefing?.vocabulary?.date ?? "vocabulary-loading"}
            vocabulary={briefing?.vocabulary}
            notionConnected={notionStatus.connected}
            savedTermIds={savedVocabularyIds}
            savingTermId={savingVocabularyId}
            saveError={vocabularySaveError}
            onSave={(termId) => void saveVocabularyTerm(termId)}
          />
        </details>
      </div>}

      {mode === "tasks" && <div className="tasks-mobile-switch" aria-label="Aufgabenansicht">
        <button type="button" aria-pressed={!mobileCalendar} onClick={() => setMobileCalendar(false)}>Aufgaben</button>
        <button type="button" aria-pressed={mobileCalendar} onClick={() => setMobileCalendar(true)}>Kalender</button>
      </div>}

      <TodoBoard
        key={taskFocus.sequence}
        initialOpenId={taskFocus.id}
        visible={mode === "tasks"}
        todos={todos}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
      />

      <TaskCalendar
        visible={mode === "tasks"}
        todos={todos}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        onOpenTask={(id) => openTask(id, true)}
        googleConnected={googleConnected}
        onOpenConnections={() => setConnectionsOpen(true)}
      />

      <nav className="mode-switcher" aria-label="Ansicht wechseln">
        <button className={mode === "core" ? "active" : ""} onClick={() => setMode("core")}><i /> CORE</button>
        <button className={mode === "map" ? "active" : ""} onClick={() => setMode("map")}><i /> MAP</button>
        <button className={mode === "tasks" ? "active" : ""} onClick={() => setMode("tasks")}>
          <i /> TASKS{todos.counts.overdue ? ` · ${todos.counts.overdue}` : ""}
        </button>
      </nav>

      <CommandCenter
        query={query}
        state={state}
        connected={notionStatus.connected}
        speechSupported={assistant.micSupported}
        speechError={assistant.active ? null : assistant.error}
        answer={answer}
        voicePanel={assistant.active ? (
          <VoiceAssistant
            phase={assistant.phase}
            transcript={assistant.transcript}
            reply={assistant.reply}
            steps={assistant.steps}
            pending={assistant.pending}
            error={assistant.error}
            settings={assistant.settings}
            voices={assistant.curatedVoices}
            voiceOutputSupported={assistant.voiceOutputSupported}
            activeVoice={assistant.activeVoice}
            captureMode={assistant.captureMode}
            localStatus={assistant.localStatus}
            onConfirm={assistant.answerConfirmation}
            onStopSpeaking={assistant.stopSpeaking}
            onSettingsChange={assistant.updateSettings}
            onOpenConnections={() => setConnectionsOpen(true)}
            onClearError={assistant.clearError}
            onClose={assistant.reset}
          />
        ) : null}
        onQueryChange={setQuery}
        onSubmit={runQuery}
        onToggleListening={assistant.toggleListening}
        onClearSpeechError={assistant.clearError}
        onCloseAnswer={() => setAnswer(null)}
        capture={capture}
        captureStatus={captureStatus}
        captureBusy={Boolean(todos.busyId)}
        onToggleCapture={() => { if (capture) setCapture(null); else openCapture(); }}
        onCaptureChange={(text) => { setCaptureStatus(""); setCapture((current) => current ? { ...current, text } : null); }}
        onCaptureSubmit={(event) => void saveCapture(event)}
      />

      <footer className="footer-line">
        <span>NOTION <i /> {notionStatus.connected
          ? `${NUMBER_FORMAT.format(coverage.foundSources)} QUELLEN · ${NUMBER_FORMAT.format(coverage.chunks)} ABSCHNITTE · ${NUMBER_FORMAT.format(coverage.concepts)} KONZEPTE`
          : "NICHT VERBUNDEN"}</span>
        <div className="footer-date">
          {knowledge.syncedAt && <span>SYNC {new Date(knowledge.syncedAt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>}
          <span>{footerDate}</span>
        </div>
      </footer>

      {connectionsOpen && (
        <ConnectionsDialog localStatus={assistant.localStatus} notionStatus={notionStatus}
          connectingGoogle={assistant.connectingGoogle} connectingSpotify={assistant.connectingSpotify}
          error={assistant.connectionError} refresh={assistant.refreshLocalStatus}
          onConnectGoogle={() => void assistant.startGoogleConnect()} onDisconnectGoogle={() => void assistant.stopGoogleConnection()}
          onConnectSpotify={() => void assistant.startSpotifyConnect()} onDisconnectSpotify={() => void assistant.stopSpotifyConnection()}
          onOpenNotionSetup={() => { setConnectionsOpen(false); setSetupOpen(true); }} onClose={() => setConnectionsOpen(false)} />
      )}

      {setupOpen ? (
        <NotionSetupDialog
          notionStatus={notionStatus}
          status={indexStatus}
          coverage={coverage}
          databases={knowledge.databases}
          databasesLoading={knowledge.databasesLoading}
          savingSelection={knowledge.savingSelection}
          selectionSavedAt={knowledge.selectionSavedAt}
          indexAvailable={knowledge.indexAvailable}
          error={knowledge.error}
          onClose={closeSetup}
          onLoadDatabases={knowledge.loadDatabases}
          onSaveDatabases={(databaseIds) => void knowledge.saveDatabases(databaseIds)}
          onSync={(syncMode) => void knowledge.startSync(syncMode)}
          onCancelSync={() => void knowledge.cancelSync()}
          onInstallEmbeddingModel={() => void knowledge.installEmbeddingModel()}
          onResetIndex={() => void knowledge.resetIndex()}
        />
      ) : null}
    </main>
  );
}
