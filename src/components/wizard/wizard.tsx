"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import type { EntityKey } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useImport } from "@/store/import-store";
import { DbTargetContext, useMeta } from "./derive";
import { Stepper } from "./stepper";
import { UploadStep } from "./upload-step";
import { MappingStep } from "./mapping-step";
import { ReviewStep } from "./review-step";
import { DryRunStep } from "./dry-run-step";
import { CommitStep } from "./commit-step";

export function ImportWizard({ entity, dbTarget }: { entity: EntityKey; dbTarget?: { node: React.ReactNode; local: boolean } }) {
  const [ready, setReady] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const load = useImport((s) => s.load);
  const reset = useImport((s) => s.reset);
  const step = useImport((s) => s.step);
  const fileName = useImport((s) => s.fileName);
  const loaded = useImport((s) => s.entity) === entity;

  useEffect(() => {
    load(entity);
    setReady(true);
  }, [entity, load]);

  if (!ready || !loaded) return <div className="h-40" aria-busy />;
  return <DbTargetContext.Provider value={dbTarget ?? { node: null, local: false }}><Body step={step} fileName={fileName} onReset={() => setConfirmReset(true)}>
    <Dialog
      open={confirmReset}
      onClose={() => setConfirmReset(false)}
      title="Start this import over?"
      footer={
        <>
          <Button variant="ghost" onClick={() => setConfirmReset(false)}>Keep working</Button>
          <Button variant="danger" onClick={() => { reset(); setConfirmReset(false); }}>Discard and start over</Button>
        </>
      }
    >
      The uploaded file, mapping and every cell edit for this entity will be cleared from this browser tab.
      Nothing in the database changes.
    </Dialog>
  </Body></DbTargetContext.Provider>;
}

function Body({ step, fileName, onReset, children }: { step: number; fileName: string | null; onReset: () => void; children: React.ReactNode }) {
  const meta = useMeta();
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-3 px-4 pb-3 pt-5">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight">Import {meta.label.toLowerCase()}</h1>
            <p className="mt-0.5 max-w-2xl text-xs text-muted">{meta.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {meta.dependsOn.length > 0 && (
                <>
                  Import first:
                  {meta.dependsOn.map((d) => <Badge key={d}>{d}</Badge>)}
                </>
              )}
              <span className="text-faint">Duplicates: {meta.matchHint}</span>
            </div>
          </div>
          {fileName && (
            <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={onReset}>
              Start over
            </Button>
          )}
        </div>
      </header>
      <Stepper />
      <div className="flex min-h-0 flex-1 flex-col">
        {step === 0 && <UploadStep />}
        {step === 1 && <MappingStep />}
        {step === 2 && <ReviewStep />}
        {step === 3 && <DryRunStep />}
        {step === 4 && <CommitStep />}
      </div>
      {children}
    </div>
  );
}
