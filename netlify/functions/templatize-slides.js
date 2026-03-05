const { getDrive } = require("./lib/google-auth");
const {
  readPresentationStructure,
  analyzeWithClaude,
  applyTemplatization,
  extractPlaceholders,
  extractPhotoPlaceholders,
  extractSections,
} = require("./lib/templatizer");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const { slidesUrl, applyChanges } = JSON.parse(event.body);

    if (!slidesUrl) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Google Slides URL is required" }),
      };
    }

    // Extract presentation ID from URL
    const match = slidesUrl.match(/presentation\/d\/([a-zA-Z0-9_-]+)/);
    const presentationId = match ? match[1] : slidesUrl.trim();

    // Step 1: Read the presentation structure
    console.log("Reading presentation structure...");
    const structure = await readPresentationStructure(presentationId);
    console.log(`Read ${structure.slideCount} slides`);

    // Step 2: Analyze with Claude
    console.log("Analyzing with Claude...");
    const analysis = await analyzeWithClaude(structure);
    console.log(
      `Found: ${analysis.textReplacements?.length || 0} text replacements, ` +
      `${analysis.imageAltTexts?.length || 0} image placeholders, ` +
      `${analysis.slideTags?.length || 0} slide tags`
    );

    // Step 3: If applyChanges is true, modify the presentation
    if (applyChanges) {
      // First, make a copy so we don't destroy the original
      const drive = getDrive();
      const copyRes = await drive.files.copy({
        fileId: presentationId,
        requestBody: { name: `${structure.title} (Template)` },
      });
      const templateId = copyRes.data.id;
      const templateUrl = `https://docs.google.com/presentation/d/${templateId}/edit`;

      console.log(`Created template copy: ${templateUrl}`);
      console.log("Applying templatization...");
      await applyTemplatization(templateId, analysis);

      // Extract config for settings
      const placeholders = extractPlaceholders(analysis);
      const photoPlaceholders = extractPhotoPlaceholders(analysis);
      const { sections, slideTags } = extractSections(analysis);

      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateUrl,
          templateId,
          placeholders,
          photoPlaceholders,
          sections,
          slideTags,
          analysis,
        }),
      };
    }

    // Preview mode: just return the analysis without applying
    const placeholders = extractPlaceholders(analysis);
    const photoPlaceholders = extractPhotoPlaceholders(analysis);
    const { sections, slideTags } = extractSections(analysis);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preview: true,
        placeholders,
        photoPlaceholders,
        sections,
        slideTags,
        analysis,
      }),
    };
  } catch (err) {
    console.error("Error templatizing slides:", err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || "Failed to templatize presentation" }),
    };
  }
};
