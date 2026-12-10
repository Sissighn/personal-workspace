import { dayTitle } from "@/features/todos/format";
import { dueDay } from "@/features/todos/ordering";
import { nextCalendarEvent, todaySuggestions } from "@/features/todos/planning";
import type { CalendarEntry, TodoItem } from "@/features/todos/types";

export function TodayPanel({ todos, events, now, loading, onOpen, onPlan }: {
  todos: TodoItem[];
  events: CalendarEntry[];
  now: string;
  loading: boolean;
  onOpen(id: string): void;
  onPlan(): void;
}) {
  const today = dueDay(now);
  const nextEvent = nextCalendarEvent(events, now);
  const nextDeadline = todos.filter((todo) => !todo.done && todo.due && dueDay(todo.due) >= today)
    .sort((left, right) => left.due.localeCompare(right.due))[0];
  const suggestions = todaySuggestions(todos, now);

  return (
    <aside className="daily-panel" aria-label="Heute">
      <header><h2>Heute</h2><button type="button" onClick={onPlan}>Planen</button></header>
      {nextEvent && <p><strong>Nächster Termin</strong> {nextEvent.day !== today ? dayTitle(nextEvent.day) : ""} {nextEvent.time} · {nextEvent.title}</p>}
      {nextDeadline && (
        <p><strong>Nächste Frist</strong> <button className="plain-action" type="button" onClick={() => onOpen(nextDeadline.id)}>
          {nextDeadline.title} · {dueDay(nextDeadline.due) === today ? "heute" : dayTitle(dueDay(nextDeadline.due))}
        </button></p>
      )}
      {suggestions.length ? (
        <ul>
          {suggestions.map((todo) => (
            <li key={todo.id}>
              <button type="button" onClick={() => onOpen(todo.id)}>
                <span>{todo.title}</span>
                <small>{todo.plannedFor?.startsWith(today) ? todo.plannedFor.slice(11) || "Heute geplant"
                  : todo.due && dueDay(todo.due) < today ? "Überfällig"
                    : todo.due && dueDay(todo.due) === today ? "Heute fällig" : "Vorschlag"}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : <p>{loading ? "Aufgaben werden geladen …" : "Keine offenen Aufgaben."}</p>}
    </aside>
  );
}
