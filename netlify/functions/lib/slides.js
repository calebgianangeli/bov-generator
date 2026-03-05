const { getSlides, getDrive } = require("./google-auth");

/**
 * Duplicate a Google Slides template. Returns the new presentation ID.
 */
async function duplicateTemplate(templateId, title) {
  const drive = getDrive();
  const res = await drive.files.copy({
    fileId: templateId,
    requestBody: { name: title },
  });
  return res.data.id;
}

/**
 * Move a file to a specific Drive folder.
 */
async function moveToFolder(fileId, folderId) {
  const drive = getDrive();
  const file = await drive.files.get({ fileId, fields: "parents" });
  const previousParents = (file.data.parents || []).join(",");
  await drive.files.update({
    fileId,
    addParents: folderId,
    removeParents: previousParents,
    fields: "id, parents",
  });
}

/**
 * Replace text placeholders in a presentation.
 * @param {string} presentationId
 * @param {Object} replacements - e.g. { "{{ADDRESS}}": "123 Main St" }
 */
async function replaceText(presentationId, replacements) {
  const slides = getSlides();
  const requests = Object.entries(replacements).map(([tag, value]) => ({
    replaceAllText: {
      containsText: { text: tag, matchCase: true },
      replaceText: value || "",
    },
  }));

  if (requests.length === 0) return;

  await slides.presentations.batchUpdate({
    presentationId,
    requestBody: { requests },
  });
}

/**
 * Get full presentation data.
 */
async function getPresentation(presentationId) {
  const slides = getSlides();
  const res = await slides.presentations.get({ presentationId });
  return res.data;
}

/**
 * Find a page element by its alt text (title or description).
 */
function findElementByAltText(presentation, altText) {
  for (const slide of presentation.slides) {
    for (const element of slide.pageElements || []) {
      const title = element.title || "";
      const desc = element.description || "";
      if (title === altText || desc === altText) {
        return { slideId: slide.objectId, element };
      }
    }
  }
  return null;
}

/**
 * Find a slide that contains an element with the given alt text.
 */
function findSlideByElementAltText(presentation, altText) {
  for (const slide of presentation.slides) {
    for (const element of slide.pageElements || []) {
      const title = element.title || "";
      const desc = element.description || "";
      if (title === altText || desc === altText) {
        return slide;
      }
    }
  }
  return null;
}

/**
 * Insert photos by replacing placeholder shapes matched by alt text.
 * Photos array: [{ url, name }]
 * Placeholders: ["PHOTO_1", "PHOTO_2", ...]
 */
async function insertPhotos(presentationId, photos, placeholders) {
  const slides = getSlides();
  const presentation = await getPresentation(presentationId);
  const requests = [];

  for (let i = 0; i < placeholders.length && i < photos.length; i++) {
    const altText = placeholders[i];
    const photo = photos[i];
    const found = findElementByAltText(presentation, altText);

    if (found) {
      requests.push({
        replaceAllShapesWithImage: {
          imageUrl: photo.url,
          imageReplaceMethod: "CENTER_INSIDE",
          containsText: { text: altText, matchCase: true },
        },
      });
    }
  }

  if (requests.length === 0) return;

  await slides.presentations.batchUpdate({
    presentationId,
    requestBody: { requests },
  });
}

/**
 * Build a comp table on a slide.
 * Finds the table element on the slide identified by `tableAltText`,
 * then fills it with comp data.
 */
async function buildCompTable(presentationId, tableAltText, comps) {
  if (!comps || comps.length === 0) return;

  const slides = getSlides();
  const presentation = await getPresentation(presentationId);
  const found = findElementByAltText(presentation, tableAltText);

  if (!found || !found.element.table) {
    console.warn(`Table with alt text "${tableAltText}" not found`);
    return;
  }

  const table = found.element.table;
  const tableId = found.element.objectId;
  const numRows = table.rows;
  const numCols = table.columns;

  // Get column headers from the comp data
  const headers = Object.keys(comps[0]);
  const requests = [];

  // Fill header row (row 0) — only up to the number of columns in the table
  for (let col = 0; col < Math.min(headers.length, numCols); col++) {
    requests.push({
      insertText: {
        objectId: tableId,
        cellLocation: { rowIndex: 0, columnIndex: col },
        text: headers[col],
        insertionIndex: 0,
      },
    });
  }

  // Fill data rows
  for (let row = 0; row < Math.min(comps.length, numRows - 1); row++) {
    const comp = comps[row];
    for (let col = 0; col < Math.min(headers.length, numCols); col++) {
      const value = comp[headers[col]] || "";
      requests.push({
        insertText: {
          objectId: tableId,
          cellLocation: { rowIndex: row + 1, columnIndex: col },
          text: value,
          insertionIndex: 0,
        },
      });
    }
  }

  if (requests.length === 0) return;

  await slides.presentations.batchUpdate({
    presentationId,
    requestBody: { requests },
  });
}

/**
 * Insert a map image by replacing the COMP_MAP placeholder shape.
 */
async function insertMapImage(presentationId, mapImageUrl) {
  const slides = getSlides();
  await slides.presentations.batchUpdate({
    presentationId,
    requestBody: {
      requests: [
        {
          replaceAllShapesWithImage: {
            imageUrl: mapImageUrl,
            imageReplaceMethod: "CENTER_INSIDE",
            containsText: { text: "COMP_MAP", matchCase: true },
          },
        },
      ],
    },
  });
}

/**
 * Build individual comp breakdown slides.
 *
 * Finds the template slide tagged with `templateTag` (via alt text),
 * duplicates it once per comp, fills in comp-specific text and photos,
 * then deletes the original template slide.
 *
 * @param {string} presentationId
 * @param {string} templateTag - Alt text identifying the template slide (e.g. "COMP_BREAKDOWN_TEMPLATE")
 * @param {Object[]} comps - Array of comp objects from the Sheet (each key becomes {{COMP_KEY}})
 * @param {Object[]} compPhotoSets - Array of photo arrays, one per comp. Each is [{ url }] (up to 3).
 */
async function buildCompBreakdownSlides(presentationId, templateTag, comps, compPhotoSets) {
  if (!comps || comps.length === 0) return;

  const slidesApi = getSlides();
  let presentation = await getPresentation(presentationId);
  const templateSlide = findSlideByElementAltText(presentation, templateTag);

  if (!templateSlide) {
    console.warn(`Comp breakdown template slide "${templateTag}" not found`);
    return;
  }

  const templateSlideId = templateSlide.objectId;

  // Find the index of the template slide so duplicates are inserted after it
  const slideIds = presentation.slides.map((s) => s.objectId);
  const templateIndex = slideIds.indexOf(templateSlideId);

  // Duplicate the template slide for each comp (in reverse so they end up in order)
  const duplicatedSlideIds = [];
  for (let i = comps.length - 1; i >= 0; i--) {
    const dupRes = await slidesApi.presentations.batchUpdate({
      presentationId,
      requestBody: {
        requests: [
          {
            duplicateObject: {
              objectId: templateSlideId,
            },
          },
        ],
      },
    });

    // The response contains the mapping of old IDs to new IDs
    const reply = dupRes.data.replies[0].duplicateObject;
    const newSlideId = reply.objectId;
    duplicatedSlideIds.unshift(newSlideId); // prepend so index 0 = comp 0

    // Move the duplicated slide to right after the template
    await slidesApi.presentations.batchUpdate({
      presentationId,
      requestBody: {
        requests: [
          {
            updateSlidesPosition: {
              slideObjectIds: [newSlideId],
              insertionIndex: templateIndex + 1,
            },
          },
        ],
      },
    });
  }

  // Now fill each duplicated slide with comp-specific data
  for (let i = 0; i < comps.length; i++) {
    const comp = comps[i];
    const compPhotos = compPhotoSets[i] || [];

    // Build text replacements scoped to this slide
    // We use per-slide replaceAllText which replaces across the whole presentation,
    // so instead we use per-element text replacement on the specific slide.
    // However, Slides API replaceAllText is presentation-wide. To work around this,
    // we use unique per-comp placeholders that were set during duplication.

    // Actually, since each slide is a duplicate with the SAME placeholder text,
    // we need a different approach: replace text directly in page elements.
    const slidePresentation = await getPresentation(presentationId);
    const slide = slidePresentation.slides.find((s) => s.objectId === duplicatedSlideIds[i]);
    if (!slide) continue;

    const requests = [];

    // For each text element on the slide, find and replace comp placeholders
    for (const element of slide.pageElements || []) {
      if (!element.shape?.text?.textElements) continue;

      // Build the full text content of this element
      let fullText = "";
      for (const te of element.shape.text.textElements) {
        if (te.textRun?.content) fullText += te.textRun.content;
      }

      // Replace each {{COMP_KEY}} with the comp's value for that key
      let newText = fullText;
      for (const [key, value] of Object.entries(comp)) {
        const tag = `{{COMP_${key.toUpperCase().replace(/[^A-Z0-9]/g, "_")}}}`;
        newText = newText.split(tag).join(value || "");
      }
      // Also replace {{COMP_NUMBER}} with the 1-based index
      newText = newText.split("{{COMP_NUMBER}}").join(String(i + 1));

      if (newText !== fullText) {
        // Delete all existing text then insert new text
        requests.push({
          deleteText: {
            objectId: element.objectId,
            textRange: { type: "ALL" },
          },
        });
        requests.push({
          insertText: {
            objectId: element.objectId,
            text: newText,
            insertionIndex: 0,
          },
        });
      }
    }

    // Replace comp photo placeholders (COMP_PHOTO_1, COMP_PHOTO_2, COMP_PHOTO_3)
    for (let p = 0; p < 3 && p < compPhotos.length; p++) {
      const altText = `COMP_PHOTO_${p + 1}`;
      // Find the element with this alt text on this specific slide
      for (const element of slide.pageElements || []) {
        const title = element.title || "";
        const desc = element.description || "";
        if (title === altText || desc === altText) {
          requests.push({
            replaceImage: {
              imageObjectId: element.objectId,
              imageReplaceMethod: "CENTER_INSIDE",
              url: compPhotos[p].url,
            },
          });
          break;
        }
      }
    }

    if (requests.length > 0) {
      await slidesApi.presentations.batchUpdate({
        presentationId,
        requestBody: { requests },
      });
    }
  }

  // Delete the original template slide
  await slidesApi.presentations.batchUpdate({
    presentationId,
    requestBody: {
      requests: [{ deleteObject: { objectId: templateSlideId } }],
    },
  });
}

/**
 * Delete slides that match given alt text tags.
 * Used to remove optional sections the user didn't select.
 */
async function deleteSlides(presentationId, slideTags) {
  if (!slideTags || slideTags.length === 0) return;

  const slides = getSlides();
  const presentation = await getPresentation(presentationId);
  const requests = [];

  for (const tag of slideTags) {
    const slide = findSlideByElementAltText(presentation, tag);
    if (slide) {
      requests.push({ deleteObject: { objectId: slide.objectId } });
    }
  }

  if (requests.length === 0) return;

  await slides.presentations.batchUpdate({
    presentationId,
    requestBody: { requests },
  });
}

module.exports = {
  duplicateTemplate,
  moveToFolder,
  replaceText,
  getPresentation,
  insertPhotos,
  buildCompTable,
  buildCompBreakdownSlides,
  insertMapImage,
  deleteSlides,
};
