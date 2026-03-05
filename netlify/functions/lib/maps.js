const { uploadImage, makePublic } = require("./drive");

const MAPBOX_BASE = "https://api.mapbox.com";

/**
 * Geocode an address using Mapbox Geocoding API.
 * Returns [lng, lat] or null if not found.
 */
async function geocode(address, accessToken) {
  const encoded = encodeURIComponent(address);
  const url = `${MAPBOX_BASE}/search/geocode/v6/forward?q=${encoded}&access_token=${accessToken}&limit=1`;
  const res = await fetch(url);
  const data = await res.json();

  const feature = data.features?.[0];
  if (!feature) return null;

  return feature.geometry.coordinates; // [lng, lat]
}

/**
 * Generate a static map image with markers for subject property and comps.
 * Returns the image as a Buffer.
 */
async function generateMapImage(subjectCoords, compCoords, accessToken) {
  // Build marker overlays
  // Subject: large red marker
  const markers = [];
  markers.push(
    `pin-l-star+e74c3c(${subjectCoords[0]},${subjectCoords[1]})`
  );

  // Comps: numbered blue markers
  for (let i = 0; i < compCoords.length; i++) {
    const [lng, lat] = compCoords[i];
    const label = i + 1;
    markers.push(`pin-s-${label}+3498db(${lng},${lat})`);
  }

  const overlay = markers.join(",");

  // Auto-fit: use "auto" to zoom to fit all markers
  const url = `${MAPBOX_BASE}/styles/v1/mapbox/streets-v12/static/${overlay}/auto/800x600@2x?access_token=${accessToken}&padding=60`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Mapbox static image failed: ${res.status} ${res.statusText}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generate a comp map, upload to Drive, and return a publicly accessible URL.
 * @param {string} subjectAddress - The subject property address
 * @param {string[]} compAddresses - Array of comp addresses
 * @returns {{ url: string, fileId: string, permissionId: string } | null}
 */
async function generateCompMap(subjectAddress, compAddresses) {
  const accessToken = process.env.MAPBOX_ACCESS_TOKEN;
  if (!accessToken) {
    console.warn("MAPBOX_ACCESS_TOKEN not set, skipping map generation");
    return null;
  }

  // Geocode all addresses
  const subjectCoords = await geocode(subjectAddress, accessToken);
  if (!subjectCoords) {
    console.warn(`Could not geocode subject address: ${subjectAddress}`);
    return null;
  }

  const compCoords = [];
  for (const addr of compAddresses) {
    const coords = await geocode(addr, accessToken);
    if (coords) compCoords.push(coords);
  }

  if (compCoords.length === 0) {
    console.warn("No comp addresses could be geocoded");
    return null;
  }

  // Generate the map image
  const imageBuffer = await generateMapImage(subjectCoords, compCoords, accessToken);

  // Upload to Drive
  const fileId = await uploadImage(imageBuffer, "comp-map.png", "image/png");
  const permissionId = await makePublic(fileId);

  return {
    url: `https://drive.google.com/uc?id=${fileId}&export=download`,
    fileId,
    permissionId,
  };
}

module.exports = { geocode, generateCompMap };
