"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RowResult } from "@/lib/types";
import { streamNdjson } from "@/lib/api-client";
import type { Counts } from "@/store/import-store";

export interface StreamState {
  running: boolean;
  done: number;
  total: number;
  counts: Counts;
  results: RowResult[];
  runId?: string;
  fatal?: string;
  cancelled?: boolean;
  finished: boolean;
}

const zero: Counts = { created: 0, updated: 0, skipped: 0, error: 0 };
const initial: StreamState = { running: false, done: 0, total: 0, counts: zero, results: [], finished: false };

function tally(results: RowResult[]): Counts {
  const c = { ...zero };
  for (const r of results) c[r.status]++;
  return c;
}

export function useStream(url: string) {
  const [state, setState] = useState<StreamState>(initial);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const start = useCallback(
    async (body: unknown, total: number): Promise<StreamState> => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      let s: StreamState = { ...initial, running: true, total };
      setState(s);
      const update = (p: Partial<StreamState>) => {
        s = { ...s, ...p };
        setState(s);
      };
      try {
        await streamNdjson(
          url,
          body,
          (e) => {
            if (e.type === "progress") update({ done: e.done, total: e.total });
            else if (e.type === "rows") {
              const results = s.results.concat(e.results);
              update({ results, counts: tally(results) });
            } else if (e.type === "done") update({ counts: e.counts, runId: e.runId, finished: true });
            else if (e.type === "fatal") update({ fatal: e.message });
          },
          ctrl.signal,
        );
        if (!s.finished && !s.fatal && !ctrl.signal.aborted) update({ fatal: "The server closed the stream before finishing. Check the run history." });
      } catch (e) {
        if (ctrl.signal.aborted) update({ cancelled: true });
        else update({ fatal: (e as Error).message });
      }
      update({ running: false });
      return s;
    },
    [url],
  );

  const cancel = useCallback(() => abort.current?.abort(), []);
  const clear = useCallback(() => setState(initial), []);

  return { state, start, cancel, clear };
}
