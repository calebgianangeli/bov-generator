const { parseFolderId } = require("./lib/drive");
const {
  findCostarScreenshots,
  parseCostarScreenshots,
  parseCompScreenshots,
} = require("./lib/costar-parser");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const { driveFolderUrl, parseType } = JSON.parse(event.body);
    // parseType: "subject" | "comps"

    if (!driveFolderUrl) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Drive folder URL is required" }),
      };
    }

    const folderId = parseFolderId(driveFolderUrl);

    if (parseType === "comps") {
      // Parse multiple comp screenshots from subfolders
      console.log("Parsing comp CoStar screenshots...");
      const comps = await parseCompScreenshots(folderId);
      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comps }),
      };
    }

    // Default: parse subject property screenshots
    console.log("Looking for CoStar screenshots in Drive folder...");
    const screenshots = await findCostarScreenshots(folderId);

    if (screenshots.length === 0) {
      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: null,
          message: 'No CoStar screenshots found. Put screenshots in a "CoStar" subfolder or name them with "costar" in the filename.',
        }),
      };
    }

    console.log(`Found ${screenshots.length} CoStar screenshots, parsing...`);
    const data = await parseCostarScreenshots(screenshots, "subject");

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    };
  } catch (err) {
    console.error("Error parsing CoStar screenshots:", err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || "Failed to parse screenshots" }),
    };
  }
};
