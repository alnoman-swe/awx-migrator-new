import clsx from "clsx";

type Value = string | number | boolean | null | undefined;

export function RawPreview({
  headers,
  rows,
  labels,
  highlight,
}: {
  headers: string[];
  rows: Record<string, Value>[];
  labels?: Record<string, string>;
  highlight?: Set<string>;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-surface-2/60 text-left">
            {headers.map((h) => (
              <th
                key={h}
                className={clsx(
                  "whitespace-nowrap border-b border-line px-3 py-1.5 font-medium",
                  highlight?.has(h) ? "text-accent" : "text-muted",
                )}
              >
                {labels?.[h] ?? h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {headers.map((h) => {
                const v = r[h];
                const empty = v === null || v === undefined || v === "";
                return (
                  <td key={h} className="max-w-[220px] truncate whitespace-nowrap px-3 py-1.5 tnum" title={empty ? undefined : String(v)}>
                    {empty ? <span className="text-faint">empty</span> : String(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
