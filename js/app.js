(() => {
  let settings = null;
  let currentTemplate = null;

  const templateSelect = document.getElementById("template-select");
  const propertyFields = document.getElementById("property-fields");
  const sectionToggles = document.getElementById("section-toggles");
  const recommendationSection = document.getElementById("recommendation-section");
  const form = document.getElementById("bov-form");
  const submitBtn = document.getElementById("submit-btn");
  const resultDiv = document.getElementById("result");

  // Load settings on page load
  async function init() {
    try {
      const res = await fetch("/api/get-settings");
      settings = await res.json();
      populateTemplateDropdown();
    } catch (err) {
      console.error("Failed to load settings:", err);
      templateSelect.innerHTML = '<option value="">Failed to load templates</option>';
    }
  }

  function populateTemplateDropdown() {
    templateSelect.innerHTML = "";
    if (!settings.templates || settings.templates.length === 0) {
      templateSelect.innerHTML = '<option value="">No templates configured — go to Settings</option>';
      return;
    }
    for (const t of settings.templates) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.name;
      templateSelect.appendChild(opt);
    }
    // Auto-select first template
    selectTemplate(settings.templates[0].id);
  }

  function selectTemplate(templateId) {
    currentTemplate = settings.templates.find((t) => t.id === templateId);
    if (!currentTemplate) return;
    renderPropertyFields();
    renderSectionToggles();
  }

  function renderPropertyFields() {
    propertyFields.innerHTML = "";
    const placeholders = currentTemplate.placeholders || [];

    // Filter out recommendation-related fields (handled separately)
    const recTags = ["{{RECOMMENDED_PRICE}}", "{{RECOMMENDATION_RATIONALE}}"];
    const fields = placeholders.filter((p) => !recTags.includes(p.tag));

    // Group into rows of 2 for short fields, full width for textareas
    let i = 0;
    while (i < fields.length) {
      const field = fields[i];
      if (field.type === "textarea") {
        propertyFields.appendChild(createFormGroup(field));
        i++;
      } else if (i + 1 < fields.length && fields[i + 1].type !== "textarea") {
        const row = document.createElement("div");
        row.className = "form-row";
        row.appendChild(createFormGroup(fields[i]));
        row.appendChild(createFormGroup(fields[i + 1]));
        propertyFields.appendChild(row);
        i += 2;
      } else {
        propertyFields.appendChild(createFormGroup(field));
        i++;
      }
    }
  }

  function createFormGroup(field) {
    const group = document.createElement("div");
    group.className = "form-group";

    const label = document.createElement("label");
    label.setAttribute("for", `field-${field.tag}`);
    label.textContent = field.label;
    if (field.required) {
      const req = document.createElement("span");
      req.className = "required";
      req.textContent = " *";
      label.appendChild(req);
    }
    group.appendChild(label);

    let input;
    if (field.type === "textarea") {
      input = document.createElement("textarea");
    } else if (field.type === "select" && field.options) {
      input = document.createElement("select");
      const blank = document.createElement("option");
      blank.value = "";
      blank.textContent = `Select ${field.label}...`;
      input.appendChild(blank);
      for (const opt of field.options) {
        const o = document.createElement("option");
        o.value = opt;
        o.textContent = opt;
        input.appendChild(o);
      }
    } else {
      input = document.createElement("input");
      input.type = "text";
    }

    input.id = `field-${field.tag}`;
    input.name = field.tag;
    if (field.required) input.required = true;
    group.appendChild(input);

    return group;
  }

  function renderSectionToggles() {
    sectionToggles.innerHTML = "";
    const sections = currentTemplate.optionalSections || [];

    for (const section of sections) {
      const label = document.createElement("label");
      label.className = "checkbox-label";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = `section-${section.key}`;
      checkbox.checked = section.defaultOn;
      checkbox.dataset.key = section.key;

      // Show/hide recommendation section
      if (section.key === "priceRecommendation") {
        checkbox.addEventListener("change", () => {
          recommendationSection.style.display = checkbox.checked ? "block" : "none";
        });
        recommendationSection.style.display = section.defaultOn ? "block" : "none";
      }

      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(section.label));
      sectionToggles.appendChild(label);
    }
  }

  templateSelect.addEventListener("change", () => {
    selectTemplate(templateSelect.value);
  });

  // CoStar screenshot parsing
  const parseCostarBtn = document.getElementById("parse-costar-btn");
  const costarStatus = document.getElementById("costar-status");

  parseCostarBtn.addEventListener("click", async () => {
    const driveUrl = document.getElementById("drive-url").value;
    if (!driveUrl) {
      costarStatus.textContent = "Enter a Drive folder URL first.";
      costarStatus.style.color = "var(--error)";
      return;
    }

    parseCostarBtn.disabled = true;
    parseCostarBtn.textContent = "Parsing...";
    costarStatus.textContent = "Scanning for CoStar screenshots and extracting data...";
    costarStatus.style.color = "var(--text-muted)";

    try {
      const res = await fetch("/api/parse-costar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveFolderUrl: driveUrl, parseType: "subject" }),
      });

      const result = await res.json();

      if (!res.ok) throw new Error(result.error || "Parse failed");

      if (!result.data) {
        costarStatus.textContent = result.message || "No CoStar screenshots found.";
        costarStatus.style.color = "var(--error)";
        return;
      }

      // Auto-fill form fields from parsed data
      fillFromCostarData(result.data);
      costarStatus.textContent = "Fields auto-filled from CoStar data. Review and adjust as needed.";
      costarStatus.style.color = "var(--success)";
    } catch (err) {
      costarStatus.textContent = `Error: ${err.message}`;
      costarStatus.style.color = "var(--error)";
    } finally {
      parseCostarBtn.disabled = false;
      parseCostarBtn.textContent = "Auto-fill from CoStar Screenshots";
    }
  });

  /**
   * Map parsed CoStar data to form fields.
   * Tries to match extracted keys to template placeholder tags.
   */
  function fillFromCostarData(data) {
    if (!currentTemplate) return;

    // Mapping from CoStar parsed keys to common placeholder tags
    const keyToTagMap = {
      address: "{{ADDRESS}}",
      city_state_zip: "{{CITY_STATE_ZIP}}",
      property_type: "{{PROPERTY_TYPE}}",
      sqft: "{{SQFT}}",
      lot_size: "{{LOT_SIZE}}",
      year_built: "{{YEAR_BUILT}}",
      zoning: "{{ZONING}}",
      price: "{{PRICE}}",
      highlights: "{{HIGHLIGHTS}}",
      cap_rate: "{{CAP_RATE}}",
      occupancy: "{{OCCUPANCY}}",
      parking: "{{PARKING}}",
    };

    for (const [key, value] of Object.entries(data)) {
      if (!value) continue;
      const tag = keyToTagMap[key];
      if (!tag) continue;

      const el = document.getElementById(`field-${tag}`);
      if (el) {
        el.value = value;
        // Trigger a subtle highlight to show which fields were filled
        el.style.backgroundColor = "#f0fff4";
        setTimeout(() => { el.style.backgroundColor = ""; }, 3000);
      }
    }
  }

  // Form submission
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentTemplate) return;

    // Collect property data
    const propertyData = {};
    for (const p of currentTemplate.placeholders) {
      const el = document.getElementById(`field-${p.tag}`);
      if (el) propertyData[p.tag] = el.value;
    }

    // Add recommendation fields if that section is enabled
    const recCheckbox = document.querySelector('[data-key="priceRecommendation"]');
    if (recCheckbox?.checked) {
      const recPrice = document.getElementById("recommended-price");
      const recRationale = document.getElementById("recommendation-rationale");
      if (recPrice) propertyData["{{RECOMMENDED_PRICE}}"] = recPrice.value;
      if (recRationale) propertyData["{{RECOMMENDATION_RATIONALE}}"] = recRationale.value;
    }

    // Collect section toggles
    const sections = {};
    document.querySelectorAll("#section-toggles input[type=checkbox]").forEach((cb) => {
      sections[cb.dataset.key] = cb.checked;
    });

    const payload = {
      templateId: currentTemplate.id,
      driveFolderUrl: document.getElementById("drive-url").value,
      sheetUrl: document.getElementById("sheet-url").value,
      propertyData,
      sections,
    };

    // UI: loading state
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> Generating...';
    resultDiv.style.display = "none";

    try {
      const res = await fetch("/api/generate-bov", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Generation failed");
      }

      resultDiv.className = "result success";
      resultDiv.innerHTML = `Your BOV is ready: <a href="${data.url}" target="_blank" rel="noopener">Open in Google Slides</a>`;
      resultDiv.style.display = "block";
    } catch (err) {
      resultDiv.className = "result error";
      resultDiv.textContent = `Error: ${err.message}`;
      resultDiv.style.display = "block";
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = "Generate BOV";
    }
  });

  init();
})();
