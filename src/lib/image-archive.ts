import type JSZip from "jszip";

import { parseBackup, zipEntries, type BackupFile } from "./backup";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;

function imageMime(bytes: Uint8Array): string {
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  const header = new TextDecoder().decode(bytes.subarray(0, 12));
  if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "image/webp";
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "image/gif";
  throw new Error("يحتوي الملف على صورة غير مدعومة؛ استخدمي PNG أو JPG أو WEBP أو GIF");
}

function dataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Read only local archive entries, never URLs supplied by the archive. */
async function readImages(zip: JSZip, file: BackupFile, progress: (count: number) => void) {
  let totalBytes = 0;
  let count = 0;
  for (const kind of ["orders", "shipments"] as const) {
    for (const item of file[kind]) {
      const images: string[] = [];
      for (const src of item.images ?? []) {
        if (!src.startsWith("zip:")) {
          // Ordinary references use the existing account-scoped import path.
          if (src.startsWith("sb:") || src.startsWith("data:image/")) images.push(src);
          continue;
        }
        const path = src.slice(4);
        if (path.split("/").some((part) => part === "..") || path.startsWith("/")) {
          throw new Error("مسار صورة غير صالح داخل الملف");
        }
        const entry = zip.file(path);
        if (!entry) throw new Error("الملف ناقص: إحدى صور الطلبات أو الشحنات غير موجودة");
        const bytes = await entry.async("uint8array");
        totalBytes += bytes.byteLength;
        if (bytes.byteLength > MAX_IMAGE_BYTES || totalBytes > MAX_ARCHIVE_BYTES) {
          throw new Error("الحد الأقصى 10 ميجابايت للصورة و200 ميجابايت لمجموع الصور");
        }
        images.push(dataUrl(bytes, imageMime(bytes)));
        count++;
        progress(count);
      }
      item.images = images;
    }
  }
  return count;
}

/** New ZIPs contain their records; old image ZIPs match the records already imported from JSON. */
export async function readImageArchive(
  blob: Blob,
  current: BackupFile,
  pathOf: (src: string) => string | undefined,
  progress: (count: number) => void,
): Promise<{ file: BackupFile; count: number; legacy: boolean; unmatched: number }> {
  if (blob.size > MAX_ARCHIVE_BYTES) throw new Error("حجم الملف أكبر من 200 ميجابايت");
  const { default: Zip } = await import("jszip");
  const zip = await Zip.loadAsync(await blob.arrayBuffer());
  if (Object.keys(zip.files).length > 3000) throw new Error("الملف يحتوي على عدد كبير جداً من الملفات");
  const manifest = zip.file("backup.json");
  let file: BackupFile;
  let unmatched = 0;
  if (manifest) {
    const text = await manifest.async("string");
    if (text.length > 10 * 1024 * 1024) throw new Error("ملف بيانات النسخة كبير جداً");
    file = parseBackup(text);
  } else {
    file = { orders: [], shipments: [] };
    const expected = zipEntries(current, pathOf);
    const used = new Set<string>();
    for (const entry of expected) {
      if (!zip.file(entry.name)) continue;
      let item = file[entry.kind].find((record) => record.id === entry.itemId);
      if (!item) {
        const original = current[entry.kind].find((record) => record.id === entry.itemId);
        if (!original) continue;
        item = { ...original, images: [...(original.images ?? [])] };
        file[entry.kind].push(item);
      }
      if (item.images) item.images[entry.imageIndex] = `zip:${entry.name}`;
      used.add(entry.name);
    }
    unmatched = Object.values(zip.files).filter((entry) => !entry.dir && /\.(png|jpe?g|webp|gif)$/i.test(entry.name) && !used.has(entry.name)).length;
    if (!used.size) throw new Error("لم نجد طلبات مطابقة للصور. استوردي ملف JSON أولاً، ثم ارفعي ملف الصور الأصلي دون تغيير أسماء المجلدات");
  }
  const count = await readImages(zip, file, progress);
  return { file, count, legacy: !manifest, unmatched };
}