export function mergeLeadPages<T extends { id: string }>(
  current: readonly T[],
  incoming: readonly T[],
): T[] {
  const seen = new Set(current.map((row) => row.id));
  const next = [...current];
  for (const row of incoming) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    next.push(row);
  }
  return next;
}

export const PIPELINE_STAGES = [
  { status: "NEW_LEAD", label: "New Lead" },
  { status: "ATTEMPTED_CONTACT", label: "Attempted" },
  { status: "CONTACTED", label: "Contacted" },
  { status: "APPT_SET", label: "Appt Set" },
  { status: "APPT_MET", label: "Appt Met" },
  { status: "ACTIVE_CLIENT", label: "Active" },
  { status: "PENDING_CLIENT", label: "Pending" },
  { status: "PAST_CLIENT", label: "Past" },
  { status: "UNSUBSCRIBED", label: "Unsubscribed" },
] as const;

export function groupLeadsByStatus<T extends { status: string }>(
  rows: readonly T[],
): Array<{ status: string; label: string; leads: T[] }> {
  return PIPELINE_STAGES.map((stage) => ({
    status: stage.status,
    label: stage.label,
    leads: rows.filter((row) => row.status === stage.status),
  }));
}

export function escapePrintHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function leadListPrintHtml(
  rows: ReadonlyArray<{
    customer?: { name?: string | null; email?: string | null; phone?: string | null } | null;
    status: string;
    source?: string;
  }>,
): string {
  const body = rows
    .map((row, index) => {
      const name = escapePrintHtml(row.customer?.name?.trim() || row.customer?.email?.trim() || "Lead");
      const phone = escapePrintHtml(row.customer?.phone?.trim() || "");
      const status = escapePrintHtml(row.status.replaceAll("_", " "));
      return `<tr><td>${index + 1}</td><td>${name}</td><td>${status}</td><td>${phone}</td></tr>`;
    })
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>HouzzatPRO leads</title>
<style>body{font-family:sans-serif;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;text-align:left;font-size:12px}</style>
</head><body><h1>HouzzatPRO leads</h1><p>${rows.length} records in this view</p>
<table><thead><tr><th></th><th>Name</th><th>Status</th><th>Phone</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
}

export function leadListPrintText(
  rows: ReadonlyArray<{
    customer?: { name?: string | null; email?: string | null; phone?: string | null } | null;
    status: string;
    source?: string;
  }>,
): string {
  const lines = rows.map((row, index) => {
    const name = row.customer?.name?.trim() || row.customer?.email?.trim() || "Lead";
    const phone = row.customer?.phone?.trim() || "";
    return `${index + 1}. ${name} · ${row.status.replaceAll("_", " ")}${phone ? ` · ${phone}` : ""}`;
  });
  return ["HouzzatPRO leads", `${rows.length} records in this view`, "", ...lines].join("\n");
}
