const { getSlides } = require("./google-auth");

/**
 * Read the full structure of a presentation in a format suitable for AI analysis.
 * Returns a simplified description of each slide's content.
 */
async function readPresentationStructure(presentationId) {
  const slidesApi = getSlides();
  const res = await slidesApi.presentations.get({ presentationId });
  const presentation = res.data;

  const slides = [];

  for (let i = 0; i < presentation.slides.length; i++) {
    const slide = presentation.slides[i];
    const slideInfo = {
      index: i,
      objectId: slide.objectId,
      elements: [],
    };

    for (const el of slide.pageElements || []) {
      const elInfo = {
        objectId: el.objectId,
        type: "unknown",
        altText: el.title || el.description || "",
      };

      // Text/shape elements
      if (el.shape?.text?.textElements) {
        let text = "";
        for (const te of el.shape.text.textElements) {
          if (te.textRun?.content) text += te.textRun.content;
        }
        text = text.trim();
        if (text) {
          elInfo.type = "text";
          elInfo.content = text;
        }
      }

      // Image elements
      if (el.image) {
        elInfo.type = "image";
        elInfo.sourceUrl = el.image.sourceUrl || "";
      }

      // Table elements
      if (el.table) {
        elInfo.type = "table";
        elInfo.rows = el.table.rows;
        elInfo.columns = el.table.columns;
        // Read cell content
        const cells = [];
        for (let r = 0; r < (el.table.tableRows?.length || 0); r++) {
          const row = el.table.tableRows[r];
          const rowCells = [];
          for (let c = 0; c < (row.tableCells?.length || 0); c++) {
            let cellText = "";
            for (const te of row.tableCells[c].text?.textElements || []) {
              if (te.textRun?.content) cellText += te.textRun.content;
            }
            rowCells.push(cellText.trim());
          }
          cells.push(rowCells);
        }
        elInfo.cells = cells;
      }

      if (elInfo.type !== "unknown") {
        slideInfo.elements.push(elInfo);
      }
    }

    slides.push(slideInfo);
  }

  return { title: presentation.title, slideCount: slides.length, slides };
}

/**
 * Call Claude to analyze the presentation structure and determine
 * where to place template placeholders.
 */
async function analyzeWithClaude(structure) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY environment variable is required");
  }

  const systemPrompt = `You are a commercial real estate presentation template expert. You analyze existing Broker Opinion of Value (BOV) presentations and determine where template placeholders should be inserted.

Your job: Given the text and structure of each slide, identify which pieces of text contain actual property data that should be replaced with {{PLACEHOLDER}} tags, which images should become photo placeholders, and which slides represent optional sections.

Return ONLY valid JSON, no markdown or explanation.`;

  const userPrompt = `Analyze this Google Slides presentation and determine how to templatize it for reuse as a BOV template.

Presentation: "${structure.title}"
${structure.slideCount} slides

${structure.slides.map((s, i) => {
    let desc = `\n--- SLIDE ${i + 1} (id: ${s.objectId}) ---\n`;
    for (const el of s.elements) {
      if (el.type === "text") {
        desc += `  [TEXT id:${el.objectId}] "${el.content}"\n`;
      } else if (el.type === "image") {
        desc += `  [IMAGE id:${el.objectId}] alt="${el.altText}"\n`;
      } else if (el.type === "table") {
        desc += `  [TABLE id:${el.objectId}] ${el.rows}x${el.columns}\n`;
        if (el.cells) {
          for (const row of el.cells.slice(0, 3)) {
            desc += `    | ${row.join(" | ")} |\n`;
          }
          if (el.cells.length > 3) desc += `    ... (${el.cells.length} rows total)\n`;
        }
      }
    }
    return desc;
  }).join("")}

Return a JSON object with this structure:
{
  "textReplacements": [
    {
      "elementId": "the objectId of the text element",
      "slideIndex": 0,
      "originalText": "the current text content",
      "newText": "the text with {{PLACEHOLDERS}} inserted where property-specific data was",
      "placeholdersUsed": [
        { "tag": "{{ADDRESS}}", "label": "Property Address", "type": "text" }
      ]
    }
  ],
  "imageAltTexts": [
    {
      "elementId": "the objectId of the image",
      "slideIndex": 0,
      "altText": "PHOTO_1",
      "purpose": "Subject property exterior photo"
    }
  ],
  "tableAltTexts": [
    {
      "elementId": "the objectId of the table",
      "slideIndex": 0,
      "altText": "SALES_COMPS_TABLE",
      "purpose": "Sales comparables data table"
    }
  ],
  "slideTags": [
    {
      "slideIndex": 0,
      "tag": "SALES_COMPS_SLIDE",
      "sectionKey": "salesComps",
      "label": "Sales Comps"
    }
  ],
  "compBreakdownSlide": null or {
    "slideIndex": 3,
    "tag": "COMP_BREAKDOWN_TEMPLATE"
  }
}

Rules:
- Use standard BOV placeholder tags: {{ADDRESS}}, {{CITY_STATE_ZIP}}, {{PRICE}}, {{PROPERTY_TYPE}}, {{SQFT}}, {{LOT_SIZE}}, {{YEAR_BUILT}}, {{ZONING}}, {{HIGHLIGHTS}}, {{BROKER_NOTES}}, {{DATE}}, {{RECOMMENDED_PRICE}}, {{RECOMMENDATION_RATIONALE}}
- For any other property-specific text, create an appropriate {{TAG}} in UPPER_SNAKE_CASE
- Number property photos as PHOTO_1, PHOTO_2, etc.
- Number comp photos as COMP_PHOTO_1, COMP_PHOTO_2, COMP_PHOTO_3
- Identify slides that look like sales comps, lease comps, maps, recommendations, or comp breakdowns
- If a slide looks like it could be a per-comp breakdown template, mark it as compBreakdownSlide
- Only replace actual data values, not labels/headings. E.g. if text says "Address: 123 Main St", replace only "123 Main St" with {{ADDRESS}}, keeping the "Address: " label
- For text elements with mixed labels and values, rewrite the full text with placeholders in place of values
- Use type "textarea" for longer text fields (highlights, notes, descriptions), "text" for short fields`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Claude API error: ${response.status} ${errText}`);
  }

  const data = await response.json();
  const text = data.content?.[0]?.text || "{}";

  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("Failed to parse Claude analysis response");

  return JSON.parse(jsonMatch[0]);
}

/**
 * Apply the templatization changes to the presentation.
 */
async function applyTemplatization(presentationId, analysis) {
  const slidesApi = getSlides();
  const requests = [];

  // 1. Replace text content with placeholder versions
  for (const replacement of analysis.textReplacements || []) {
    // Delete existing text, insert new text with placeholders
    requests.push({
      deleteText: {
        objectId: replacement.elementId,
        textRange: { type: "ALL" },
      },
    });
    requests.push({
      insertText: {
        objectId: replacement.elementId,
        text: replacement.newText,
        insertionIndex: 0,
      },
    });
  }

  if (requests.length > 0) {
    await slidesApi.presentations.batchUpdate({
      presentationId,
      requestBody: { requests },
    });
  }

  // 2. Set alt text on images (separate batch because element IDs may conflict)
  const altTextRequests = [];

  for (const img of analysis.imageAltTexts || []) {
    altTextRequests.push({
      updatePageElementAltText: {
        objectId: img.elementId,
        altText: {
          title: img.altText,
          description: img.purpose || "",
        },
      },
    });
  }

  for (const tbl of analysis.tableAltTexts || []) {
    altTextRequests.push({
      updatePageElementAltText: {
        objectId: tbl.elementId,
        altText: {
          title: tbl.altText,
          description: tbl.purpose || "",
        },
      },
    });
  }

  if (altTextRequests.length > 0) {
    await slidesApi.presentations.batchUpdate({
      presentationId,
      requestBody: { requests: altTextRequests },
    });
  }

  // 3. Add slide tag text boxes for optional sections
  // We need to add a small text box on each tagged slide
  const presentation = await slidesApi.presentations.get({ presentationId });
  const slideTagRequests = [];

  for (const slideTag of analysis.slideTags || []) {
    const slide = presentation.data.slides[slideTag.slideIndex];
    if (!slide) continue;

    const tagElementId = `tag_${slideTag.sectionKey}_${Date.now()}`;
    slideTagRequests.push({
      createShape: {
        objectId: tagElementId,
        shapeType: "TEXT_BOX",
        elementProperties: {
          pageObjectId: slide.objectId,
          size: {
            width: { magnitude: 200, unit: "EMU" },
            height: { magnitude: 200, unit: "EMU" },
          },
          transform: {
            scaleX: 1,
            scaleY: 1,
            translateX: 0,
            translateY: 0,
            unit: "EMU",
          },
        },
      },
    });
    slideTagRequests.push({
      insertText: {
        objectId: tagElementId,
        text: slideTag.tag,
        insertionIndex: 0,
      },
    });
    // Make it tiny and nearly invisible
    slideTagRequests.push({
      updateTextStyle: {
        objectId: tagElementId,
        style: { fontSize: { magnitude: 1, unit: "PT" } },
        textRange: { type: "ALL" },
        fields: "fontSize",
      },
    });
  }

  // Add comp breakdown template tag if identified
  if (analysis.compBreakdownSlide) {
    const slide = presentation.data.slides[analysis.compBreakdownSlide.slideIndex];
    if (slide) {
      const tagId = `tag_compBreakdown_${Date.now()}`;
      slideTagRequests.push({
        createShape: {
          objectId: tagId,
          shapeType: "TEXT_BOX",
          elementProperties: {
            pageObjectId: slide.objectId,
            size: {
              width: { magnitude: 200, unit: "EMU" },
              height: { magnitude: 200, unit: "EMU" },
            },
            transform: {
              scaleX: 1, scaleY: 1,
              translateX: 0, translateY: 0,
              unit: "EMU",
            },
          },
        },
      });
      slideTagRequests.push({
        insertText: {
          objectId: tagId,
          text: analysis.compBreakdownSlide.tag,
          insertionIndex: 0,
        },
      });
      slideTagRequests.push({
        updateTextStyle: {
          objectId: tagId,
          style: { fontSize: { magnitude: 1, unit: "PT" } },
          textRange: { type: "ALL" },
          fields: "fontSize",
        },
      });
    }
  }

  if (slideTagRequests.length > 0) {
    await slidesApi.presentations.batchUpdate({
      presentationId,
      requestBody: { requests: slideTagRequests },
    });
  }
}

/**
 * Extract the unique set of placeholders from the analysis for settings config.
 */
function extractPlaceholders(analysis) {
  const seen = new Set();
  const placeholders = [];

  for (const replacement of analysis.textReplacements || []) {
    for (const ph of replacement.placeholdersUsed || []) {
      if (!seen.has(ph.tag)) {
        seen.add(ph.tag);
        placeholders.push({
          tag: ph.tag,
          label: ph.label || ph.tag.replace(/[{}]/g, "").replace(/_/g, " "),
          type: ph.type || "text",
          required: false,
        });
      }
    }
  }

  return placeholders;
}

/**
 * Extract photo placeholder alt text tags from the analysis.
 */
function extractPhotoPlaceholders(analysis) {
  return (analysis.imageAltTexts || [])
    .filter((img) => img.altText.startsWith("PHOTO_"))
    .map((img) => img.altText);
}

/**
 * Extract optional sections and slide tags from the analysis.
 */
function extractSections(analysis) {
  const sections = [];
  const slideTags = {};

  for (const st of analysis.slideTags || []) {
    sections.push({
      key: st.sectionKey,
      label: st.label,
      defaultOn: true,
    });
    slideTags[st.sectionKey] = st.tag;
  }

  if (analysis.compBreakdownSlide) {
    sections.push({
      key: "compBreakdown",
      label: "Individual Comp Breakdown Slides",
      defaultOn: false,
    });
    slideTags.compBreakdown = analysis.compBreakdownSlide.tag;
  }

  return { sections, slideTags };
}

module.exports = {
  readPresentationStructure,
  analyzeWithClaude,
  applyTemplatization,
  extractPlaceholders,
  extractPhotoPlaceholders,
  extractSections,
};
