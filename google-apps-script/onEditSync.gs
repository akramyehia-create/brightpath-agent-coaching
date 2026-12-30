/**
 * Installable onEdit trigger for the HexClad Weekly KPI Tracker Google Sheet.
 *
 * Setup:
 * 1. Open Extensions -> Apps Script in the Google Sheet.
 * 2. Paste this code and set PORTAL_SYNC_URL and SHEET_WEBHOOK_SECRET in Script Properties.
 * 3. Add an Installable Trigger: onSheetEdit -> From spreadsheet -> On edit.
 */
function onSheetEdit(e) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty("PORTAL_SYNC_URL");
  const secret = props.getProperty("SHEET_WEBHOOK_SECRET");
  if (!url || !secret) return;

  // Debounce bursts of edits so only one sync runs per ~2 seconds.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(500)) return;
  try {
    Utilities.sleep(1500);
    UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + secret },
      payload: JSON.stringify({
        sheet: e && e.range ? e.range.getSheet().getName() : null,
        editedAt: new Date().toISOString(),
      }),
      muteHttpExceptions: true,
    });
  } finally {
    lock.releaseLock();
  }
}
