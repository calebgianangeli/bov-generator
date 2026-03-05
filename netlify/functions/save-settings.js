const { saveSettings } = require("./lib/settings-store");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const settings = JSON.parse(event.body);

    // Basic validation
    if (!settings.templates || !Array.isArray(settings.templates)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Invalid settings: templates array required" }),
      };
    }

    for (const t of settings.templates) {
      if (!t.id || !t.name) {
        return {
          statusCode: 400,
          body: JSON.stringify({ error: "Each template must have an id and name" }),
        };
      }
    }

    await saveSettings(settings);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ success: true }),
    };
  } catch (err) {
    console.error("Error saving settings:", err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Failed to save settings" }),
    };
  }
};
