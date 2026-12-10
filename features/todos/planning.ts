import { dueDay, orderTodos, todoUrgency } from "./ordering";
import { shiftWallClock } from "./reminders";
import type { CalendarEntry, TodoItem } from "./types";

export const WORK_BLOCK_MINUTES = 30;

export function offsetDay(day: string, days: number) {
  return shiftWallClock(day, days * 1440).slice(0, 10);
}

export function parseCapture(text: string) {
  const captureText = text.trim();
  const [first, ...lines] = captureText.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  const [title, preparation] = (first ?? "").split(/,\s*(?:davor|vorher)\s+/iu, 2);
  return {
    title: title.trim().slice(0, 160),
    steps: [preparation, ...lines].filter((step): step is string => Boolean(step)),
    captureText,
  };
}

export function todaySuggestions(todos: TodoItem[], now: string) {
  const today = dueDay(now);
  const open = orderTodos(todos.filter((todo) => !todo.done), now);
  const planned = open.filter((todo) => dueDay(todo.plannedFor ?? "") === today);
  const deadlines = open.filter((todo) => Boolean(todo.due) && dueDay(todo.due) <= today);
  const next = open.filter((todo) => !todo.plannedFor || dueDay(todo.plannedFor) < today);
  return [...new Map([...planned, ...deadlines, ...next].map((todo) => [todo.id, todo])).values()].slice(0, 3);
}

export function taskCalendarEntries(todos: TodoItem[], now: string): CalendarEntry[] {
  return todos.filter((todo) => !todo.done).flatMap((todo) => {
    const entries: CalendarEntry[] = [];
    if (todo.due) entries.push({
      id: todo.id, title: todo.title, day: dueDay(todo.due), time: todo.due.slice(11),
      source: "todo", overdue: todoUrgency(todo, now) === "overdue", link: "",
    });
    if (todo.plannedFor) entries.push({
      id: todo.id, title: todo.title, day: dueDay(todo.plannedFor), time: todo.plannedFor.slice(11),
      source: "plan", overdue: false, link: "",
      end: todo.plannedFor.includes("T") ? shiftWallClock(todo.plannedFor, WORK_BLOCK_MINUTES) : undefined,
    });
    return entries;
  });
}

export function nextWorkBlock(day: string, now: string, entries: CalendarEntry[], deadline = "") {
  const workingHours = { start: 9, end: 18 };
  const occupied = entries.flatMap((entry) => {
    if (entry.source === "todo" || entry.busy === false) return [];
    if (!entry.time && entry.source === "plan") return [];
    const start = entry.time ? `${entry.day}T${entry.time}` : `${entry.day}T00:00`;
    const end = entry.time
      ? entry.end ?? shiftWallClock(start, 60)
      : `${entry.end ?? offsetDay(entry.day, 1)}T00:00`;
    return [{ start, end }];
  });
  const latest = deadline.length > 10 ? deadline : deadline ? `${offsetDay(deadline, 1)}T00:00` : "";
  for (let minute = workingHours.start * 60; minute < workingHours.end * 60; minute += WORK_BLOCK_MINUTES) {
    const start = shiftWallClock(day, minute);
    const end = shiftWallClock(start, WORK_BLOCK_MINUTES);
    if (start < now || (latest && end > latest)) continue;
    if (occupied.every((event) => end <= event.start || start >= event.end)) return start;
  }
  return "";
}

export function nextCalendarEvent(events: CalendarEntry[], now: string) {
  const today = dueDay(now);
  return events.find((event) =>
    event.day >= today && (event.day > today || !event.time || `${event.day}T${event.time}` >= now));
}
