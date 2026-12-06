import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shell/page-header";
import { aiEnabled } from "@/lib/ai/client";

export const metadata: Metadata = { title: "Guide" };
export const dynamic = "force-dynamic";

const steps = [
  ["Upload", "Pick a data type in the sidebar (top to bottom) and drop the file from the old software. Or use Bulk import for a whole workbook."],
  ["Match columns", "Most columns match automatically. Fix any that didn't, or try Map with Claude for odd headers. Save it as a template to reuse."],
  ["Review", "Red cells will fail, yellow is just a warning. Click a cell to edit it, or skip the bad rows."],
  ["Test run", "We try the import against the real database and undo it, so you see real problems without saving anything. This starts on its own."],
  ["Import", "Saves the rows. Choose what happens with records that already exist and with rows that fail."],
  ["Undo if needed", "History → open the run → Roll back. Undo the newest imports first (payments before invoices before clients)."],
];

const aiDoes = [
  ["Map with Claude", "Match columns step", "Reads your column headers and up to 8 sample rows, then suggests which column feeds each field and which clean-up to apply. Best when headers are cryptic (\"CUST_NM1\", \"Tel#2\") or one column holds several values. Changed fields are highlighted, and Claude adds notes explaining its choices."],
  ["Fix with Claude", "Review step", "Sends the rows that have errors (50 at a time, up to 500) with their error messages. Claude proposes corrected values: reformatting dates, fixing typo'd emails, splitting \"2015 Honda Civic\", normalising payment types. You see old → new with a reason for each and tick which to apply."],
];

const aiNever = [
  "It never writes to the database. Only the normal import does, after you confirm.",
  "It cannot run code. It can only pick from a fixed list of fields, clean-ups and cell values, and every answer is validated.",
  "It sees data only when you click one of the two buttons: headers plus 8 rows, or the erroring rows. Nothing else leaves this machine.",
  "It cannot invent missing data. If a row has no customer name at all, you still have to supply it or exclude the row.",
];

export default function GuidePage() {
  const ai = aiEnabled();
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-8">
      <PageHeader
        title="Guide"
        description="How to move a shop's data into Autoworx, safely."
      />

      <Card>
        <CardHeader title="The steps" description="Repeat for each data type, top to bottom. Later ones (vehicles, invoices) link to earlier ones (clients)." />
        <CardBody>
          <ol className="space-y-3">
            {steps.map(([t, b], i) => (
              <li key={t} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-accent/40 bg-accent/10 text-[11px] font-semibold text-accent">{i + 1}</span>
                <div>
                  <p className="text-[13px] font-medium">{t}</p>
                  <p className="mt-0.5 text-xs leading-5 text-muted">{b}</p>
                </div>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="The AI assistant (Claude)"
          description="Optional. Everything works without it; it saves time on messy files."
          actions={ai ? <Badge tone="success">Enabled</Badge> : <Badge tone="warning">Off</Badge>}
        />
        <CardBody className="space-y-5">
          {!ai && (
            <div className="rounded-md border border-warning/30 bg-warning/5 p-3 text-xs leading-5">
              <p className="font-medium text-fg">To turn it on</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-muted">
                <li>Get an API key at console.anthropic.com → API keys.</li>
                <li>Add <code className="font-mono text-fg">ANTHROPIC_API_KEY=sk-ant-…</code> to <code className="font-mono text-fg">.env</code>.</li>
                <li>Restart <code className="font-mono text-fg">npm run dev</code>. The buttons lose their “(off)” label.</li>
              </ol>
            </div>
          )}
          <div className="space-y-4">
            <p className="text-xs font-medium uppercase tracking-wide text-faint">What it helps with</p>
            {aiDoes.map(([t, where, b]) => (
              <div key={t}>
                <p className="text-[13px] font-medium">{t} <span className="font-normal text-faint">· {where}</span></p>
                <p className="mt-0.5 text-xs leading-5 text-muted">{b}</p>
              </div>
            ))}
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-faint">What it never does</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-muted">
              {aiNever.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
          <p className="text-xs leading-5 text-muted">
            <span className="font-medium text-fg">Tip:</span> run Auto-map first, then Map with Claude only if fields are still wrong or
            missing. On the review step, filter to <em>Errors</em>, click Fix with Claude, then reject any proposal that guesses.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Before you commit" />
        <CardBody>
          <ul className="list-disc space-y-1 pl-4 text-xs leading-5 text-muted">
            <li>Check the database badge top-right: green <em>Local</em> is the test DB, red <em>PRODUCTION?</em> means real data.</li>
            <li>Check the company selector top-left. Every row is written to that company only.</li>
            <li>The test run should show 0 failed rows, or only rows you are happy to skip.</li>
            <li>Not sure? Commit, check the platform, and <Link href="/runs" className="text-accent hover:underline">roll back</Link> if it looks wrong.</li>
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}
