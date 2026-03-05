const { getDrive } = require("./google-auth");

const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

/**
 * Extract a Google Drive folder ID from a URL or raw ID.
 */
function parseFolderId(input) {
  const match = input.match(/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : input.trim();
}

/**
 * List image files in a Drive folder, sorted by name.
 */
async function listPhotos(folderId) {
  const drive = getDrive();
  const res = await drive.files.list({
    q: `'${folderId}' in parents and trashed = false and (${IMAGE_MIME_TYPES.map((m) => `mimeType='${m}'`).join(" or ")})`,
    fields: "files(id, name, mimeType, webContentLink)",
    orderBy: "name",
    pageSize: 50,
  });
  return res.data.files || [];
}

/**
 * Make a file publicly readable so the Slides API can fetch it.
 * Returns the permission ID for later cleanup.
 */
async function makePublic(fileId) {
  const drive = getDrive();
  const res = await drive.permissions.create({
    fileId,
    requestBody: { role: "reader", type: "anyone" },
    fields: "id",
  });
  return res.data.id;
}

/**
 * Remove the public permission from a file.
 */
async function removePublic(fileId, permissionId) {
  const drive = getDrive();
  await drive.permissions.delete({ fileId, permissionId });
}

/**
 * Get publicly accessible URLs for all photos in a folder.
 * Makes each photo temporarily public, returns info for cleanup later.
 */
async function getPhotoUrls(folderId) {
  const files = await listPhotos(folderId);
  const results = [];

  for (const file of files) {
    const permissionId = await makePublic(file.id);
    results.push({
      name: file.name,
      fileId: file.id,
      permissionId,
      // Publicly accessible URL for the Slides API
      url: `https://drive.google.com/uc?id=${file.id}&export=download`,
    });
  }

  return results;
}

/**
 * Clean up temporary public permissions on photos.
 */
async function cleanupPhotoPermissions(photos) {
  for (const photo of photos) {
    try {
      await removePublic(photo.fileId, photo.permissionId);
    } catch (err) {
      console.warn(`Failed to remove permission for ${photo.fileId}:`, err.message);
    }
  }
}

/**
 * Upload a buffer as an image to Google Drive.
 * Returns the file ID.
 */
async function uploadImage(buffer, name, mimeType = "image/png", folderId) {
  const drive = getDrive();
  const { Readable } = require("stream");

  const fileMetadata = { name };
  if (folderId) fileMetadata.parents = [folderId];

  const res = await drive.files.create({
    requestBody: fileMetadata,
    media: {
      mimeType,
      body: Readable.from(buffer),
    },
    fields: "id",
  });

  return res.data.id;
}

module.exports = {
  parseFolderId,
  listPhotos,
  makePublic,
  removePublic,
  getPhotoUrls,
  cleanupPhotoPermissions,
  uploadImage,
};
