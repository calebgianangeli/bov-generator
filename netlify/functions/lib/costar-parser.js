const { getDrive } = require("./google-auth");

const SCREENSHOT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * List screenshot files in a Drive folder (non-photo files, or files matching CoStar naming).
 * Looks for images in a "CoStar" subfolder, or files with "costar" in the name.
 */
async function findCostarScreenshots(folderId) {
  const drive = getDrive();

  // First, check for a "CoStar" subfolder
  const subfolderRes = await drive.files.list({
    q: `'${folderId}' in parents and mimeType='application/vnd.google-apps.folder' and name contains 'CoStar' and trashed = false`,
    fields: "files(id, name)",
  });

  let searchFolderId = folderId;
  if (subfolderRes.data.files?.length > 0) {
    searchFolderId = subfolderRes.data.files[0].id;
  }

  // List image files in the target folder
  const res = await drive.files.list({
    q: `'${searchFolderId}' in parents and trashed = false and (${SCREENSHOT_MIME_TYPES.map((m) => `mimeType='${m}'`).join(" or ")})`,
    fields: "files(id, name, mimeType)",
    orderBy: "name",
    pageSize: 20,
  });

  return res.data.files || [];
}

/**
 * Download a file from Drive as a base64 string.
 */
async function downloadAsBase64(fileId) {
  const drive = getDrive();
  const res = await drive.files.get(
    { fileId, alt: "media" },
    { responseType: "arraybuffer" }
  );
  return Buffer.from(res.data).toString("base64");
}

/**
 * Parse CoStar screenshots using Claude Vision API.
 * Extracts structured property data from the screenshots.
 *
 * @param {Object[]} screenshots - Array of { id, name, mimeType } from Drive
 * @param {"subject" | "comp"} propertyType - Whether this is for the subject property or a comp
 * @returns {Object} Extracted property data
 */
async function parseCostarScreenshots(screenshots, propertyType = "subject") {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY environment variable is required for CoStar parsing");
  }

  // Download screenshots and build image content blocks
  const imageBlocks = [];
  for (const screenshot of screenshots.slice(0, 5)) {
    const base64 = await downloadAsBase64(screenshot.id);
    const mediaType = screenshot.mimeType || "image/png";
    imageBlocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: mediaType,
        data: base64,
      },
    });
  }

  if (imageBlocks.length === 0) return null;

  const systemPrompt = `You are a commercial real estate data extraction assistant. You extract structured property data from CoStar screenshots. Return ONLY valid JSON, no markdown or explanation.`;

  const fieldsList =
    propertyType === "subject"
      ? `{
  "address": "Full street address",
  "city_state_zip": "City, State ZIP",
  "property_type": "Office | Retail | Industrial | Multifamily | Land | Mixed-Use | Other",
  "sqft": "Building square footage",
  "lot_size": "Lot size (acres or sqft)",
  "year_built": "Year built",
  "zoning": "Zoning designation",
  "price": "Asking price or last sale price",
  "highlights": "Key property features or highlights (brief bullet points)",
  "cap_rate": "Cap rate if available",
  "occupancy": "Occupancy rate if available",
  "parking": "Parking info if available"
}`
      : `{
  "address": "Full street address",
  "sale_price": "Sale price",
  "sale_date": "Sale date",
  "sqft": "Building square footage",
  "lot_size": "Lot size",
  "price_per_sqft": "Price per square foot",
  "cap_rate": "Cap rate",
  "year_built": "Year built",
  "property_type": "Property type",
  "buyer": "Buyer name if available",
  "seller": "Seller name if available"
}`;

  const userPrompt = `Extract the ${propertyType === "subject" ? "subject property" : "comparable property"} information from these CoStar screenshot(s). Return the data as JSON with these fields (omit any field not found in the screenshots):\n\n${fieldsList}`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: [...imageBlocks, { type: "text", text: userPrompt }],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Claude API error: ${response.status} ${errText}`);
  }

  const data = await response.json();
  const text = data.content?.[0]?.text || "{}";

  // Parse JSON from the response (handle possible markdown wrapping)
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return {};

  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    console.warn("Failed to parse Claude response as JSON:", text);
    return {};
  }
}

/**
 * Parse CoStar screenshots for multiple comps.
 * Expects each comp to have its own subfolder (named "Comp 1", "Comp 2", etc. or by address).
 */
async function parseCompScreenshots(folderId) {
  const drive = getDrive();

  // List subfolders in the CoStar folder
  const res = await drive.files.list({
    q: `'${folderId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed = false`,
    fields: "files(id, name)",
    orderBy: "name",
  });

  const compFolders = res.data.files || [];
  const results = [];

  for (const folder of compFolders) {
    const screenshots = await findCostarScreenshots(folder.id);
    if (screenshots.length > 0) {
      const data = await parseCostarScreenshots(screenshots, "comp");
      results.push({ folderName: folder.name, ...data });
    }
  }

  return results;
}

module.exports = {
  findCostarScreenshots,
  parseCostarScreenshots,
  parseCompScreenshots,
};
