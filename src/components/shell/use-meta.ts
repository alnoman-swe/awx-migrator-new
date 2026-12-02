"use client";

import { useEffect, useState } from "react";
import { getMeta, type Meta } from "@/lib/api-client";

let cached: Promise<Meta> | null = null;

export function loadMeta(force = false) {
  if (!cached || force) {
    cached = getMeta().catch((e: unknown) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}

export function useMeta() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadMeta().then(
      (m) => live && setMeta(m),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  return { meta, error };
}

export const AI_OFF_HINT = "AI is off: add ANTHROPIC_API_KEY to .env and restart. See the Guide.";

export function useAiEnabled() {
  return useMeta().meta?.aiEnabled ?? false;
}
