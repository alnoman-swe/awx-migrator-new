"use client";

import { BookmarkPlus, FolderOpen, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ColumnMapping, EntityKey, MappingTemplate } from "@/lib/types";
import { deleteTemplate, listTemplates, saveTemplate } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export function TemplatesMenu({
  entity,
  mappings,
  headers,
  onLoad,
}: {
  entity: EntityKey;
  mappings: ColumnMapping[];
  headers: string[];
  onLoad: (t: MappingTemplate) => void;
}) {
  const { toast } = useToast();
  const [mode, setMode] = useState<"save" | "load" | null>(null);
  const [name, setName] = useState("");
  const [list, setList] = useState<MappingTemplate[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function openLoad() {
    setMode("load");
    setList(null);
    try {
      setList(await listTemplates(entity));
    } catch (e) {
      toast({ title: "Could not load templates", description: (e as Error).message, tone: "danger" });
      setMode(null);
    }
  }

  async function save() {
    setBusy(true);
    try {
      await saveTemplate({ entity, name: name.trim(), mappings });
      toast({ title: `Saved template "${name.trim()}"`, tone: "success" });
      setMode(null);
    } catch (e) {
      toast({ title: "Could not save template", description: (e as Error).message, tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  async function remove(t: MappingTemplate) {
    try {
      await deleteTemplate(entity, t.name);
      setList((xs) => xs?.filter((x) => x.name !== t.name) ?? null);
    } catch (e) {
      toast({ title: "Could not delete template", description: (e as Error).message, tone: "danger" });
    }
  }

  const missing = (t: MappingTemplate) =>
    t.mappings.flatMap((m) => [m.source, ...(m.sources ?? [])]).filter((s): s is string => !!s && !headers.includes(s));

  return (
    <>
      <Button size="sm" variant="ghost" icon={<FolderOpen />} onClick={openLoad}>Load template</Button>
      <Button size="sm" variant="ghost" icon={<BookmarkPlus />} onClick={() => setMode("save")}>Save as template</Button>

      <Dialog
        open={mode === "save"}
        onClose={() => setMode(null)}
        title="Save mapping as template"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMode(null)}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={save}>Save template</Button>
          </>
        }
      >
        <p className="mb-3 text-muted">Reuse this mapping the next time you import a file from the same system.</p>
        <Input autoFocus value={name} placeholder="e.g. Shopmonkey export" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && void save()} />
      </Dialog>

      <Dialog open={mode === "load"} onClose={() => setMode(null)} title="Load a saved mapping">
        {!list ? (
          <p className="text-muted">Loading…</p>
        ) : !list.length ? (
          <p className="text-muted">No templates saved for this entity yet. Map a file and choose Save as template.</p>
        ) : (
          <ul className="-mx-2 divide-y divide-line">
            {list.map((t) => {
              const miss = missing(t);
              return (
                <li key={t.name} className="flex items-center gap-2 px-2 py-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 rounded text-left focus-ring"
                    onClick={() => {
                      onLoad(t);
                      setMode(null);
                    }}
                  >
                    <span className="block truncate font-medium">{t.name}</span>
                    <span className="block text-xs text-muted">
                      Updated {new Date(t.updatedAt).toLocaleDateString()}
                      {miss.length > 0 && <span className="text-warning">, {miss.length} column(s) not in this file: {miss.slice(0, 3).join(", ")}</span>}
                    </span>
                  </button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${t.name}`} icon={<Trash2 />} onClick={() => void remove(t)} />
                </li>
              );
            })}
          </ul>
        )}
      </Dialog>
    </>
  );
}
