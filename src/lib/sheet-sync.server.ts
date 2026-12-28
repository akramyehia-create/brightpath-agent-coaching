import type { Cell } from "./sheet-parse";

// The team's "Weekly KPI Tracker" Google Sheet.
const SPREADSHEET_ID = "1h8xQG7MKDXmgddBREUd1m_opnQRbky5O7943QnPVb4o";
const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_sheets/v4";
const ROSTER_TAB = "Targets & Roster";
const LOG_TAB = "Weekly KPI Log";

async function gateway(path: string): Promise<unknown> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const sheetsKey = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lovableKey || !sheetsKey) throw new Error("The Google Sheets connection is not set up.");
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": sheetsKey },
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Google Sheets request failed [${response.status}]: ${body}`);
    throw new Error(`Couldn't read the spreadsheet (error ${response.status}).`);
  }
  return response.json();
}

/** Reads the roster/targets tab plus every KPI tab ("Weekly KPI Log" and "Week N"). */
export async function readKpiSheet(): Promise<{ roster: Cell[][]; kpiTabs: Cell[][][] }> {
  const meta = (await gateway(`/spreadsheets/${SPREADSHEET_ID}?fields=sheets.properties.title`)) as {
    sheets?: { properties?: { title?: string } }[];
  };
  const titles = (meta.sheets ?? []).map((s) => s.properties?.title ?? "");
  const kpiTitles = titles.filter((t) => t === LOG_TAB || /^Week \d+$/i.test(t));
  const ranges = [ROSTER_TAB, ...kpiTitles].map((t) => `'${t}'!A1:T1000`);
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const data = (await gateway(
    `/spreadsheets/${SPREADSHEET_ID}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
  )) as { valueRanges?: { values?: Cell[][] }[] };
  const values = (data.valueRanges ?? []).map((v) => v.values ?? []);
  return { roster: values[0] ?? [], kpiTabs: values.slice(1) };
}
