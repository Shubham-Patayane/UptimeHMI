import { limits } from "@uptimehmi/model/screens.ts";

export const uploadTypes = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];
// Largest file whose base64 data URL still fits the saved image limit (about 150 KB).
const maxUploadBytes = Math.floor(((limits.imageData - 32) * 3) / 4);
const wrongFile = "Use a PNG, JPEG, SVG or WebP image under 150 KB.";

/** Reads an image file as a data URL, or reports why it cannot be used. */
export function readImage(
  file: File,
  onImage: (src: string) => void,
  onError: (message: string) => void,
) {
  if (!uploadTypes.includes(file.type) || file.size > maxUploadBytes) {
    onError(wrongFile);
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const src = typeof reader.result === "string" ? reader.result : "";
    if (!src || src.length > limits.imageData) onError(wrongFile);
    else onImage(src);
  };
  reader.onerror = () => onError("Could not read that file.");
  reader.readAsDataURL(file);
}
