"use client";

import { useMemo, useState } from "react";
import { dayTitle, monthGrid, monthTitle, weekdayShort } from "@/features/todos/format";
import { dueDay, orderTodos, todoUrgency } from "@/features/todos/ordering";
import { nextWorkBlock, offsetDay, taskCalendarEntries, WORK_BLOCK_MINUTES } from "@/features/todos/planning";
import { shiftWallClock } from "@/features/todos/reminders";
import type { TodoController } from "../hooks/useTodos";
import { usePlannerEvents } from "../hooks/usePlannerEvents";

type TaskCalendarProps = {
  visible: boolean;
  todos: TodoController;
  selectedDay: string;
  onSelectDay(day: string): void;
  onOpenTask(id: string): void;
  googleConnected?: boolean;
  onOpenConnections(): void;
};

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const SHORT_DATE = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" });

function shortDate(day: string) {
  return SHORT_DATE.format(new Date(`${day}T12:00:00Z`));
}

export function TaskCalendar({ visible, todos, selectedDay, onSelectDay, onOpenTask, googleConnected, onOpenConnections }: TaskCalendarProps) {
  const { todos: tasks, now, busyId } = todos;
  const today = dueDay(now);
  const [mode, setMode] = useState<"week" | "month">("week");
  const [offset, setOffset] = useState(0);
  const [exporting, setExporting] = useState("");
  const [message, setMessage] = useState("");
  const [year, month] = today.split("-").map(Number);
  const monthDate = new Date(Date.UTC(year, month - 1 + offset, 1));
  const monthYear = monthDate.getUTCFullYear();
  const monthNumber = monthDate.getUTCMonth() + 1;
  const weekStart = offsetDay(today, offset * 7);
  const days = mode === "week"
    ? Array.from({ length: 7 }, (_, index) => offsetDay(weekStart, index))
    : monthGrid(monthYear, monthNumber);
  const from = days[0];
  const until = days[days.length - 1];
  const revision = String(googleConnected) + tasks.map((todo) => [todo.calendarEventId, todo.planCalendarEventId]).flat().filter(Boolean).join(",");
  const { events, connected, loading, failed } = usePlannerEvents(from, until, visible, revision);
  const entries = useMemo(() => [...taskCalendarEntries(tasks, now), ...events], [tasks, now, events]);
  const exported = new Set(tasks.map((todo) => todo.planCalendarEventId).filter(Boolean));
  const detailDay = days.includes(selectedDay) ? selectedDay : days.includes(today) ? today : from;
  const visibleEntries = entries.filter((entry) => entry.source !== "google" || !exported.has(entry.id));
  const detailEntries = visibleEntries.filter((entry) => entry.day === detailDay)
    .sort((left, right) => left.time.localeCompare(right.time));
  const candidates = orderTodos(tasks.filter((todo) => !todo.done && (!todo.plannedFor || todo.plannedFor === detailDay)), now);
  const proposed = !loading && !failed && mode === "week" ? nextWorkBlock(detailDay, now, entries) : "";
  const end = proposed ? shiftWallClock(proposed, WORK_BLOCK_MINUTES) : "";
  const fits = (todo: (typeof tasks)[number]) => !todo.due || todoUrgency(todo, now) === "overdue"
    || (todo.due.includes("T") ? end <= todo.due : dueDay(end) <= todo.due);
  const candidate = candidates.find((todo) => todo.plannedFor === detailDay && fits(todo)) ?? candidates.find(fits);

  const changePeriod = (step: number) => {
    setOffset((current) => current + step);
    onSelectDay("");
    setMessage("");
  };

  const exportBlock = async (id: string, plannedFor: string) => {
    const saved = await todos.toCalendar(id, plannedFor);
    setExporting("");
    if (saved) setMessage("Arbeitsblock im Google-Kalender eingetragen.");
  };

  return (
    <aside className={`task-calendar${visible ? " is-visible" : ""}`} aria-label="Kalender und Wochenplan" inert={!visible}>
      <header className="calendar-header">
        <h2>{mode === "week" ? "Wochenplan" : monthTitle(monthYear, monthNumber)}</h2>
        <div className="calendar-nav">
          <button type="button" aria-label="Vorheriger Zeitraum" onClick={() => changePeriod(-1)}>‹</button>
          <button type="button" className="calendar-today" onClick={() => { setOffset(0); onSelectDay(today); setMessage(""); }}>Heute</button>
          <button type="button" aria-label="Nächster Zeitraum" onClick={() => changePeriod(1)}>›</button>
        </div>
      </header>
      <div className="calendar-mode">
        <button type="button" aria-pressed={mode === "week"} onClick={() => { setMode("week"); setOffset(0); }}>Woche</button>
        <button type="button" aria-pressed={mode === "month"} onClick={() => { setMode("month"); setOffset(0); }}>Monat</button>
        {mode === "week" && <span>{shortDate(from)} – {shortDate(until)}</span>}
      </div>
      <button type="button" className="plain-action calendar-connection" aria-haspopup="dialog" onClick={onOpenConnections}>
        {failed ? "Google-Verbindung prüfen" : connected || googleConnected ? "Google-Kalender verwalten" : "Google-Kalender verbinden"}
      </button>
      {mode === "month" && <div className="calendar-weekdays" aria-hidden="true">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>}
      <div className="calendar-grid" aria-label={mode === "week" ? "Tage der Woche" : "Tage des Monats"}>
        {days.map((day) => {
          const dayEntries = visibleEntries.filter((entry) => entry.day === day);
          return (
            <button type="button" key={day} aria-label={`${dayTitle(day)}, ${dayEntries.length} Einträge`}
              aria-pressed={day === selectedDay}
              className={`calendar-day${day === today ? " is-today" : ""}${day === selectedDay ? " is-selected" : ""}${mode === "month" && Number(day.slice(5, 7)) !== monthNumber ? " is-outside" : ""}`}
              onClick={() => { onSelectDay(day === selectedDay ? "" : day); setMessage(""); }}>
              {mode === "week" && <small>{weekdayShort(day)}</small>}
              <span>{Number(day.slice(8))}</span>
              <span className="calendar-dots" aria-hidden="true">{dayEntries.slice(0, 3).map((entry) =>
                <i className={`calendar-dot is-${entry.source}${entry.overdue ? " is-overdue" : ""}`} key={`${entry.source}-${entry.id}`} />)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="calendar-detail">
        <h3>{dayTitle(detailDay)}{detailDay === today ? " · Heute" : ""}</h3>
        {detailEntries.length ? detailEntries.map((entry) => {
          const task = tasks.find((todo) => todo.id === entry.id);
          const plannedFor = task?.plannedFor;
          return (
            <div className={`calendar-entry is-${entry.source}${entry.overdue ? " is-overdue" : ""}`} key={`${entry.source}-${entry.id}`}>
              <b>{entry.time || (entry.source === "google" ? "Ganztägig" : "Tagsüber")}</b>
              <div>
                {entry.source === "google" ? <span>{entry.title}</span>
                  : <button className="plain-action" type="button" onClick={() => onOpenTask(entry.id)}>{entry.title}</button>}
                <small>{entry.source === "plan" ? task?.planCalendarEventId ? "Arbeitsplan · Google-Kalender" : "Arbeitsplan" : entry.source === "todo" ? "Frist" : "Google-Termin"}</small>
                {entry.source === "plan" && plannedFor?.includes("T") && connected && !task?.planCalendarEventId && (
                  exporting === entry.id ? (
                    <div className="workspace-actions">
                      <button type="button" disabled={Boolean(busyId)} onClick={() => void exportBlock(entry.id, plannedFor)}>Eintragen bestätigen</button>
                      <button type="button" disabled={Boolean(busyId)} onClick={() => setExporting("")}>Abbrechen</button>
                    </div>
                  ) : <button className="plain-action" type="button" onClick={() => setExporting(entry.id)}>In Google-Kalender</button>
                )}
              </div>
            </div>
          );
        }) : <p className="calendar-empty">Keine Einträge an diesem Tag.</p>}
        {proposed && candidate && (
          <section className="plan-suggestion" aria-label="Vorgeschlagener Arbeitsblock">
            <h4>Arbeitsblock · {proposed.slice(11)} Uhr · {WORK_BLOCK_MINUTES} Min.</h4>
            <p>{candidate.title}</p>
            <button type="button" disabled={Boolean(busyId)} onClick={() => void todos.update(candidate.id, { plannedFor: proposed })}>Einplanen</button>
          </section>
        )}
        {message && <p className="calendar-hint" role="status">{message}</p>}
        {todos.error && <p className="calendar-hint" role="alert">{todos.error}</p>}
        {(loading || failed || !connected) && (
          <p className="calendar-hint">
            {loading ? "Kalender wird geladen …" : failed ? "Google-Termine sind gerade nicht verfügbar." : "Es werden nur Aufgaben angezeigt."}
          </p>
        )}
      </div>
    </aside>
  );
}
