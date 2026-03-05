const { getSheets } = require("./google-auth");

/**
 * Extract a Google Sheet ID from a URL or raw ID.
 */
function parseSheetId(input) {
  const match = input.match(/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : input.trim();
}

/**
 * Read all rows from a named sheet tab.
 * Returns an array of objects keyed by header row values.
 * Flexibly reads whatever columns exist.
 */
async function readComps(sheetId, sheetName) {
  const sheets = getSheets();

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `'${sheetName}'`,
    valueRenderOption: "FORMATTED_VALUE",
  });

  const rows = res.data.values;
  if (!rows || rows.length < 2) return [];

  const headers = rows[0];
  const data = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    // Skip empty rows
    if (!row || row.every((cell) => !cell || !cell.toString().trim())) continue;

    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j]?.toString().trim();
      if (key) {
        obj[key] = row[j]?.toString().trim() || "";
      }
    }
    data.push(obj);
  }

  return data;
}

/**
 * List all sheet tab names in a spreadsheet.
 */
async function listSheetTabs(sheetId) {
  const sheets = getSheets();
  const res = await sheets.spreadsheets.get({
    spreadsheetId: sheetId,
    fields: "sheets.properties.title",
  });

  return res.data.sheets.map((s) => s.properties.title);
}

module.exports = { parseSheetId, readComps, listSheetTabs };
