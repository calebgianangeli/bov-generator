(() => {
  let settings = null;
  let editingIndex = -1; // -1 = not editing, -2 = adding new

  const templatesList = document.getElementById("templates-list");
  const editPanel = document.getElementById("edit-panel");
  const addTemplateBtn = document.getElementById("add-template-btn");
  const saveBtn = document.getElementById("save-btn");
  const saveResult = document.getElementById("save-result");

  async function init() {
    try {
      const res = await fetch("/api/get-settings");
      settings = await res.json();
    } catch {
      settings = { templates: [] };
    }
    renderTemplatesList();
  }

  function renderTemplatesList() {
    templatesList.innerHTML = "";
    for (let i = 0; i < settings.templates.length; i++) {
      const t = settings.templates[i];
      const card = document.createElement("div");
      card.className = "template-card";
      card.innerHTML = `
        <div class="template-card-header">
          <h3>${esc(t.name)}</h3>
          <div>
            <button class="btn btn-secondary btn-sm edit-btn" data-idx="${i}">Edit</button>
            <button class="btn btn-danger btn-sm delete-btn" data-idx="${i}">Delete</button>
          </div>
        </div>
        <div class="meta">
          Slides ID: ${esc(t.slideId || "(not set)")} &middot;
          ${t.placeholders?.length || 0} placeholders &middot;
          ${t.photoPlaceholders?.length || 0} photo slots
        </div>
      `;
      templatesList.appendChild(card);
    }

    // Bind edit/delete buttons
    templatesList.querySelectorAll(".edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => openEditor(parseInt(btn.dataset.idx)));
    });
    templatesList.querySelectorAll(".delete-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (confirm(`Delete template "${settings.templates[btn.dataset.idx].name}"?`)) {
          settings.templates.splice(parseInt(btn.dataset.idx), 1);
          renderTemplatesList();
          editPanel.style.display = "none";
        }
      });
    });
  }

  function openEditor(index) {
    editingIndex = index;
    const isNew = index === -2;
    const t = isNew
      ? {
          id: `template-${Date.now()}`,
          name: "",
          slideId: "",
          placeholders: [],
          photoPlaceholders: ["PHOTO_1", "PHOTO_2", "PHOTO_3", "PHOTO_4"],
          optionalSections: [
            { key: "salesComps", label: "Sales Comps", defaultOn: true },
            { key: "leaseComps", label: "Lease Comps", defaultOn: false },
            { key: "compMap", label: "Geographic Comp Map", defaultOn: false },
            { key: "priceRecommendation", label: "Price Recommendation", defaultOn: true },
          ],
          slideTags: {
            salesComps: "SALES_COMPS_SLIDE",
            leaseComps: "LEASE_COMPS_SLIDE",
            compMap: "MAP_SLIDE",
            priceRecommendation: "RECOMMENDATION_SLIDE",
          },
        }
      : JSON.parse(JSON.stringify(settings.templates[index]));

    editPanel.style.display = "block";
    editPanel.innerHTML = "";

    const panel = document.createElement("div");
    panel.className = "edit-panel";
    panel.innerHTML = `
      <h3>${isNew ? "Add New Template" : "Edit Template"}</h3>
      <div class="form-group">
        <label for="edit-name">Template Name</label>
        <input type="text" id="edit-name" value="${esc(t.name)}" placeholder="e.g. Default BOV Template">
      </div>
      <div class="form-group">
        <label for="edit-slide-url">Google Slides URL or ID</label>
        <input type="text" id="edit-slide-url" value="${esc(t.slideId)}" placeholder="Paste Slides URL or ID">
      </div>
      <div class="form-group">
        <label for="edit-photos">Photo Placeholders (comma-separated alt text tags)</label>
        <input type="text" id="edit-photos" value="${esc((t.photoPlaceholders || []).join(", "))}" placeholder="PHOTO_1, PHOTO_2, PHOTO_3">
      </div>

      <h3 style="margin-top: 1.5rem;">Text Placeholders</h3>
      <p style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.75rem;">
        Define the {{TAG}} values in your Slides template and how they appear in the form.
      </p>
      <div id="edit-placeholders"></div>
      <button class="btn btn-secondary btn-sm add-row" id="add-placeholder-btn">+ Add Placeholder</button>

      <div class="actions">
        <button class="btn btn-primary btn-sm" id="apply-edit-btn">${isNew ? "Add" : "Update"}</button>
        <button class="btn btn-secondary btn-sm" id="cancel-edit-btn">Cancel</button>
      </div>
    `;

    editPanel.appendChild(panel);

    // Render placeholders
    const phContainer = panel.querySelector("#edit-placeholders");
    renderPlaceholderRows(phContainer, t.placeholders);

    panel.querySelector("#add-placeholder-btn").addEventListener("click", () => {
      t.placeholders.push({ tag: "", label: "", type: "text", required: false });
      renderPlaceholderRows(phContainer, t.placeholders);
    });

    panel.querySelector("#apply-edit-btn").addEventListener("click", () => {
      // Collect values
      t.name = panel.querySelector("#edit-name").value.trim();
      t.slideId = extractSlideId(panel.querySelector("#edit-slide-url").value.trim());
      t.photoPlaceholders = panel
        .querySelector("#edit-photos")
        .value.split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      // Collect placeholders from rows
      t.placeholders = collectPlaceholderRows(phContainer);

      if (!t.name) { alert("Template name is required"); return; }

      if (isNew) {
        settings.templates.push(t);
      } else {
        settings.templates[index] = t;
      }

      editPanel.style.display = "none";
      renderTemplatesList();
    });

    panel.querySelector("#cancel-edit-btn").addEventListener("click", () => {
      editPanel.style.display = "none";
    });

    editPanel.scrollIntoView({ behavior: "smooth" });
  }

  function renderPlaceholderRows(container, placeholders) {
    container.innerHTML = "";
    for (let i = 0; i < placeholders.length; i++) {
      const p = placeholders[i];
      const row = document.createElement("div");
      row.className = "placeholder-item";
      row.innerHTML = `
        <input type="text" value="${esc(p.tag)}" placeholder="{{TAG}}" data-field="tag">
        <input type="text" value="${esc(p.label)}" placeholder="Display Label" data-field="label">
        <select data-field="type">
          <option value="text" ${p.type === "text" ? "selected" : ""}>Text</option>
          <option value="textarea" ${p.type === "textarea" ? "selected" : ""}>Textarea</option>
          <option value="select" ${p.type === "select" ? "selected" : ""}>Dropdown</option>
        </select>
        <button class="btn btn-danger btn-sm remove-ph" data-idx="${i}" title="Remove">&times;</button>
      `;
      container.appendChild(row);
    }

    container.querySelectorAll(".remove-ph").forEach((btn) => {
      btn.addEventListener("click", () => {
        placeholders.splice(parseInt(btn.dataset.idx), 1);
        renderPlaceholderRows(container, placeholders);
      });
    });
  }

  function collectPlaceholderRows(container) {
    const rows = container.querySelectorAll(".placeholder-item");
    const result = [];
    rows.forEach((row) => {
      const tag = row.querySelector('[data-field="tag"]').value.trim();
      const label = row.querySelector('[data-field="label"]').value.trim();
      const type = row.querySelector('[data-field="type"]').value;
      if (tag && label) {
        result.push({ tag, label, type, required: false });
      }
    });
    return result;
  }

  function extractSlideId(input) {
    const match = input.match(/presentation\/d\/([a-zA-Z0-9_-]+)/);
    return match ? match[1] : input;
  }

  addTemplateBtn.addEventListener("click", () => openEditor(-2));

  // Auto-Templatize
  const templatizeBtn = document.getElementById("templatize-btn");
  const templatizeUrl = document.getElementById("templatize-url");
  const templatizeStatus = document.getElementById("templatize-status");

  templatizeBtn.addEventListener("click", async () => {
    const url = templatizeUrl.value.trim();
    if (!url) {
      templatizeStatus.textContent = "Enter a Google Slides URL first.";
      templatizeStatus.style.color = "var(--error)";
      return;
    }

    templatizeBtn.disabled = true;
    templatizeBtn.textContent = "Analyzing...";
    templatizeStatus.textContent = "Reading slides and identifying placeholders... this may take a moment.";
    templatizeStatus.style.color = "var(--text-muted)";

    try {
      const res = await fetch("/api/templatize-slides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slidesUrl: url, applyChanges: true }),
      });

      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Templatization failed");

      // Create a new template config from the result
      const newTemplate = {
        id: `template-${Date.now()}`,
        name: "Auto-Templatized BOV",
        slideId: result.templateId,
        placeholders: result.placeholders || [],
        photoPlaceholders: result.photoPlaceholders || [],
        optionalSections: result.sections || [],
        slideTags: result.slideTags || {},
      };

      settings.templates.push(newTemplate);
      renderTemplatesList();

      templatizeStatus.innerHTML =
        `Template created with ${newTemplate.placeholders.length} placeholders and ` +
        `${newTemplate.photoPlaceholders.length} photo slots. ` +
        `<a href="${result.templateUrl}" target="_blank" rel="noopener">Open template to review</a>. ` +
        `Click <strong>Save Settings</strong> below to keep it.`;
      templatizeStatus.style.color = "var(--success)";
      templatizeUrl.value = "";
    } catch (err) {
      templatizeStatus.textContent = `Error: ${err.message}`;
      templatizeStatus.style.color = "var(--error)";
    } finally {
      templatizeBtn.disabled = false;
      templatizeBtn.textContent = "Auto-Templatize";
    }
  });

  // Save settings
  saveBtn.addEventListener("click", async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    saveResult.style.display = "none";

    try {
      const res = await fetch("/api/save-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Save failed");
      }

      saveResult.className = "result success";
      saveResult.textContent = "Settings saved successfully.";
      saveResult.style.display = "block";
    } catch (err) {
      saveResult.className = "result error";
      saveResult.textContent = `Error: ${err.message}`;
      saveResult.style.display = "block";
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Settings";
    }
  });

  function esc(str) {
    const div = document.createElement("div");
    div.textContent = str || "";
    return div.innerHTML;
  }

  init();
})();
