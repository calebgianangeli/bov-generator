const { loadSettings } = require("./lib/settings-store");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const settings = await loadSettings();
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    };
  } catch (err) {
    console.error("Error loading settings:", err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Failed to load settings" }),
    };
  }
};
