"use client";

import { useCallback, useEffect, useState } from "react";
import { listRuns, type RunSummary } from "@/lib/api-client";

export function useRuns() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listRuns();
      setRuns([...list].sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { runs, error, loading, reload };
}
