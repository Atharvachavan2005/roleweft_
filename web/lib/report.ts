import type { skillGaps } from "./gaps";

function csvCell(value: string | number) {
  const text = String(value);
  // Untrusted job titles must stay text when opened in a spreadsheet.
  const safe = /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function downloadReport(gaps: ReturnType<typeof skillGaps>, date: string) {
  const rows = [
    ["Edition", "Missing tag", "Roles in group", "Employers in group", "Company", "Role", "Location", "Matched tags", "Source", "Posting"],
    ...gaps.ranked.flatMap(({skill, roles, employers}) => roles.map(j => [
      date, skill, roles.length, employers, j.company, j.title, j.city ?? j.mode,
      j.skills.filter(s => s !== skill).join(", "), j.source, j.url,
    ])),
  ];
  const csv = rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.download = "roleweft-gaps-" + date + ".csv";
  a.href = URL.createObjectURL(new Blob(["\ufeff", csv], {type: "text/csv;charset=utf-8"}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
