const { loadSettings } = require("./lib/settings-store");
const { parseFolderId, getPhotoUrls, cleanupPhotoPermissions } = require("./lib/drive");
const { parseSheetId, readComps, listSheetTabs } = require("./lib/sheets");
const {
  duplicateTemplate,
  replaceText,
  insertPhotos,
  buildCompTable,
  buildCompBreakdownSlides,
  insertMapImage,
  deleteSlides,
  moveToFolder,
} = require("./lib/slides");
const { generateCompMap } = require("./lib/maps");
const { removePublic } = require("./lib/drive");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  let photos = [];
  let compPhotos = []; // array of photo arrays, one per comp (for breakdown slides)
  let mapResult = null;

  try {
    const body = JSON.parse(event.body);
    const {
      templateId: selectedTemplateId,
      driveFolderUrl,
      sheetUrl,
      propertyData,
      sections,
    } = body;

    // 1. Load template config
    const settings = await loadSettings();
    const template = settings.templates.find((t) => t.id === selectedTemplateId);
    if (!template) {
      return { statusCode: 400, body: JSON.stringify({ error: "Template not found" }) };
    }
    if (!template.slideId) {
      return { statusCode: 400, body: JSON.stringify({ error: "Template has no Google Slides ID configured" }) };
    }

    // 2. Parse inputs
    const folderId = parseFolderId(driveFolderUrl);

    // 3. Get photos from Drive
    console.log("Fetching photos from Drive folder...");
    photos = await getPhotoUrls(folderId);
    console.log(`Found ${photos.length} photos`);

    // 4. Read comps from Sheet (if provided and sections enabled)
    let salesComps = [];
    let leaseComps = [];

    if (sheetUrl) {
      const sheetId = parseSheetId(sheetUrl);
      const tabs = await listSheetTabs(sheetId);

      if (sections.salesComps && tabs.includes("Sales Comps")) {
        salesComps = await readComps(sheetId, "Sales Comps");
        console.log(`Read ${salesComps.length} sales comps`);
      }
      if (sections.leaseComps && tabs.includes("Lease Comps")) {
        leaseComps = await readComps(sheetId, "Lease Comps");
        console.log(`Read ${leaseComps.length} lease comps`);
      }
    }

    // 5. Duplicate the Slides template
    const address = propertyData["{{ADDRESS}}"] || "Property";
    const title = `BOV - ${address} - ${new Date().toLocaleDateString()}`;
    console.log(`Duplicating template as "${title}"...`);
    const presentationId = await duplicateTemplate(template.slideId, title);
    const presentationUrl = `https://docs.google.com/presentation/d/${presentationId}/edit`;

    // 6. Replace text placeholders
    const replacements = { ...propertyData };
    replacements["{{DATE}}"] = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    console.log("Replacing text placeholders...");
    await replaceText(presentationId, replacements);

    // 7. Insert photos
    if (photos.length > 0 && template.photoPlaceholders?.length > 0) {
      console.log("Inserting photos...");
      await insertPhotos(presentationId, photos, template.photoPlaceholders);
    }

    // 8. Build comp tables
    if (sections.salesComps && salesComps.length > 0) {
      console.log("Building sales comps table...");
      await buildCompTable(presentationId, "SALES_COMPS_TABLE", salesComps);
    }
    if (sections.leaseComps && leaseComps.length > 0) {
      console.log("Building lease comps table...");
      await buildCompTable(presentationId, "LEASE_COMPS_TABLE", leaseComps);
    }

    // 9. Build individual comp breakdown slides (if enabled)
    if (sections.compBreakdown) {
      // Use sales comps for breakdown (or lease comps if no sales comps)
      const breakdownComps = salesComps.length > 0 ? salesComps : leaseComps;

      if (breakdownComps.length > 0) {
        console.log(`Building ${breakdownComps.length} individual comp breakdown slides...`);

        // Fetch per-comp photos from Drive folders specified in the Sheet
        // Look for a "Photo Folder" column in the comp data
        for (const comp of breakdownComps) {
          const photoFolderUrl = comp["Photo Folder"] || comp["photo_folder"] || comp["Photos"] || "";
          if (photoFolderUrl) {
            try {
              const compFolderId = parseFolderId(photoFolderUrl);
              const compPhotoSet = await getPhotoUrls(compFolderId);
              // Limit to 3 photos per comp
              compPhotos.push(compPhotoSet.slice(0, 3));
            } catch (err) {
              console.warn(`Failed to fetch photos for comp: ${err.message}`);
              compPhotos.push([]);
            }
          } else {
            compPhotos.push([]);
          }
        }

        const breakdownTag = template.slideTags?.compBreakdown || "COMP_BREAKDOWN_TEMPLATE";
        await buildCompBreakdownSlides(presentationId, breakdownTag, breakdownComps, compPhotos);
      }
    }

    // 10. Generate comp map
    if (sections.compMap) {
      console.log("Generating comp map...");
      const compAddresses = salesComps
        .map((c) => c["Address"] || c["address"] || "")
        .filter(Boolean);

      if (compAddresses.length > 0 && address) {
        mapResult = await generateCompMap(address, compAddresses);
        if (mapResult) {
          await insertMapImage(presentationId, mapResult.url);
        }
      }
    }

    // 11. Delete slides for excluded sections
    // Skip compBreakdown here — it's already handled above (template slide deleted after duplication)
    const slidesToDelete = [];
    for (const section of template.optionalSections || []) {
      if (section.key === "compBreakdown" && sections.compBreakdown) continue;
      if (!sections[section.key] && template.slideTags?.[section.key]) {
        slidesToDelete.push(template.slideTags[section.key]);
      }
    }
    if (slidesToDelete.length > 0) {
      console.log(`Deleting ${slidesToDelete.length} excluded section slides...`);
      await deleteSlides(presentationId, slidesToDelete);
    }

    // 12. Move to output folder if configured
    const outputFolderId = process.env.OUTPUT_FOLDER_ID;
    if (outputFolderId) {
      await moveToFolder(presentationId, outputFolderId);
    }

    console.log(`BOV generated: ${presentationUrl}`);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: presentationUrl, title }),
    };
  } catch (err) {
    console.error("Error generating BOV:", err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || "Failed to generate BOV" }),
    };
  } finally {
    // Cleanup temporary photo permissions
    if (photos.length > 0) {
      await cleanupPhotoPermissions(photos);
    }
    // Cleanup per-comp photo permissions
    for (const photoSet of compPhotos) {
      if (photoSet.length > 0) {
        await cleanupPhotoPermissions(photoSet);
      }
    }
    // Cleanup map image permission
    if (mapResult) {
      try {
        await removePublic(mapResult.fileId, mapResult.permissionId);
      } catch (e) {
        console.warn("Failed to cleanup map permission:", e.message);
      }
    }
  }
};
