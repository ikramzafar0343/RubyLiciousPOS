const side = 328;
const largestBytes = 40 * 1024;
const largestFileBytes = 25 * 1024 * 1024;

/**
 * Makes a photo from the PC small enough to keep in the database: a square WebP picture of at most 40 KB.
 * Returns null when the file is not a picture that can be read.
 */
export async function toSmallPicture(file: File): Promise<Uint8Array | null> {
  if (file.size > largestFileBytes) return null;
  const photo = await createImageBitmap(file).catch(() => null);
  if (!photo) return null;
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext('2d');
  if (!context) return null;
  // Dish pictures lie on a white ground, so see-through parts become white.
  context.fillStyle = 'white';
  context.fillRect(0, 0, side, side);
  const part = Math.min(photo.width, photo.height);
  context.drawImage(photo, (photo.width - part) / 2, (photo.height - part) / 2, part, part, 0, 0, side, side);
  photo.close();
  for (const quality of [0.86, 0.72, 0.55, 0.35, 0.15]) {
    const picture = await canvas.convertToBlob({ type: 'image/webp', quality });
    if (picture.size <= largestBytes) return new Uint8Array(await picture.arrayBuffer());
  }
  return null;
}
