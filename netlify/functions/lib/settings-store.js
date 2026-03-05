const { getStore } = require("@netlify/blobs");

const STORE_NAME = "bov-settings";
const SETTINGS_KEY = "config";

const DEFAULT_SETTINGS = {
  templates: [
    {
      id: "default-bov",
      name: "Default BOV Template",
      slideId: "",
      placeholders: [
        { tag: "{{ADDRESS}}", label: "Property Address", type: "text", required: true },
        { tag: "{{CITY_STATE_ZIP}}", label: "City, State, ZIP", type: "text", required: true },
        { tag: "{{PRICE}}", label: "Asking Price", type: "text", required: true },
        { tag: "{{PROPERTY_TYPE}}", label: "Property Type", type: "select", required: true,
          options: ["Office", "Retail", "Industrial", "Multifamily", "Land", "Mixed-Use", "Other"] },
        { tag: "{{SQFT}}", label: "Building Sq Ft", type: "text", required: false },
        { tag: "{{LOT_SIZE}}", label: "Lot Size", type: "text", required: false },
        { tag: "{{YEAR_BUILT}}", label: "Year Built", type: "text", required: false },
        { tag: "{{ZONING}}", label: "Zoning", type: "text", required: false },
        { tag: "{{HIGHLIGHTS}}", label: "Property Highlights", type: "textarea", required: false },
        { tag: "{{BROKER_NOTES}}", label: "Broker Notes / Opinion", type: "textarea", required: false },
        { tag: "{{RECOMMENDED_PRICE}}", label: "Recommended Price", type: "text", required: false },
        { tag: "{{RECOMMENDATION_RATIONALE}}", label: "Price Rationale", type: "textarea", required: false },
      ],
      photoPlaceholders: ["PHOTO_1", "PHOTO_2", "PHOTO_3", "PHOTO_4", "PHOTO_5", "PHOTO_6"],
      optionalSections: [
        { key: "salesComps", label: "Sales Comps", defaultOn: true },
        { key: "leaseComps", label: "Lease Comps", defaultOn: false },
        { key: "compBreakdown", label: "Individual Comp Breakdown Slides", defaultOn: false },
        { key: "compMap", label: "Geographic Comp Map", defaultOn: false },
        { key: "priceRecommendation", label: "Price Recommendation", defaultOn: true },
      ],
      slideTags: {
        salesComps: "SALES_COMPS_SLIDE",
        leaseComps: "LEASE_COMPS_SLIDE",
        compBreakdown: "COMP_BREAKDOWN_TEMPLATE",
        compMap: "MAP_SLIDE",
        priceRecommendation: "RECOMMENDATION_SLIDE",
      },
    },
  ],
};

function getBlobStore() {
  return getStore(STORE_NAME);
}

async function loadSettings() {
  try {
    const store = getBlobStore();
    const data = await store.get(SETTINGS_KEY, { type: "json" });
    return data || DEFAULT_SETTINGS;
  } catch (err) {
    console.warn("Failed to load settings, using defaults:", err.message);
    return DEFAULT_SETTINGS;
  }
}

async function saveSettings(settings) {
  const store = getBlobStore();
  await store.setJSON(SETTINGS_KEY, settings);
}

module.exports = { loadSettings, saveSettings, DEFAULT_SETTINGS };
