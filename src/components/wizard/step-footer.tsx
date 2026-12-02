"use client";

import { AlertTriangle, ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function StepFooter({
  onBack,
  onNext,
  nextLabel,
  blocked,
  children,
}: {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  blocked?: string | null;
  children?: ReactNode;
}) {
  return (
    <div className="sticky bottom-0 z-10 border-t border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-4 py-2.5">
        {onBack && (
          <Button variant="ghost" icon={<ArrowLeft />} onClick={onBack}>
            Back
          </Button>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
        {blocked && (
          <p className="flex items-center gap-1.5 text-xs text-warning">
            <AlertTriangle className="size-3.5 shrink-0" />
            {blocked}
          </p>
        )}
        {onNext && (
          <Button variant="primary" disabled={!!blocked} onClick={onNext}>
            {nextLabel ?? "Continue"}
          </Button>
        )}
      </div>
    </div>
  );
}
