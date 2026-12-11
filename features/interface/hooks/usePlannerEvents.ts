"use client";

import { useEffect, useState } from "react";
import { loadCalendarRange } from "@/features/todos/client";

export function usePlannerEvents(from: string, until: string, enabled: boolean, revision = "") {
  const key = `${from}/${until}/${revision}`;
  const [result, setResult] = useState<{ key: string; data?: Awaited<ReturnType<typeof loadCalendarRange>> }>({ key: "" });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void loadCalendarRange(from, until, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ key, data }); },
      () => { if (!controller.signal.aborted) setResult({ key }); },
    );
    return () => controller.abort();
  }, [enabled, from, until, key]);

  const data = result.key === key ? result.data : undefined;
  return {
    events: data?.events ?? [],
    connected: data?.connected ?? false,
    loading: enabled && result.key !== key,
    failed: enabled && result.key === key && !data,
  };
}
