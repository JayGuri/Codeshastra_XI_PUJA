/** The web app's host (Vercel) refuses request bodies over 4.5 MB. Larger photos are scaled to the size
 *  the server keeps anyway (2400 px on the long side) and re-encoded as JPEG in the browser first. */
export const UPLOAD_LIMIT = 4 * 1024 * 1024;
const MAX_SIDE = 2400;

export async function fitForUpload(file: File): Promise<Blob> {
  if (file.size <= UPLOAD_LIMIT) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file); // applies the photo's EXIF orientation
  } catch {
    throw new Error("That file couldn't be read as an image.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't resize this photo. Try a smaller copy.");
  ctx.fillStyle = "#fff"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob || blob.size > UPLOAD_LIMIT) throw new Error("That photo is too large to upload. Try a smaller copy.");
  return blob;
}
