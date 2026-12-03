import { Database } from "lucide-react";
import { Badge } from "@/components/ui/badge";

function target() {
  try {
    const u = new URL(process.env.DATABASE_URL ?? "");
    return { host: u.hostname, port: u.port, db: u.pathname.replace(/^\//, "") };
  } catch {
    return null;
  }
}

export function isLocalDb() {
  const t = target();
  return !!t && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(t.host);
}

export function DbTarget() {
  const t = target();
  if (!t) return <Badge tone="danger">DATABASE_URL not set</Badge>;
  const local = isLocalDb();
  return (
    <div className="flex items-center gap-2" title="Target database (from DATABASE_URL)">
      <Database className="size-3.5 text-muted" aria-hidden />
      <span className="font-mono text-xs text-muted">
        {t.host}
        {t.port && `:${t.port}`}
        {t.db && <span className="text-faint">/{t.db}</span>}
      </span>
      {local ? <Badge tone="success">Local</Badge> : <Badge tone="danger">PRODUCTION?</Badge>}
    </div>
  );
}
