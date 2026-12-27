// The JSON backup, the photo archive and the merge of an imported backup. The backup file
// carries photo references ("sb:<storage path>"), never the photos themselves.
import type { SheinItem, SheinState } from "@/lib/cloud-sync";
import { isRecord } from "@/lib/plain";

const REF_PREFIX = "sb:";

export type ImportMode = "skip" | "update";

export interface BackupFile {
  orders: SheinItem[];
  shipments: SheinItem[];
}

export interface ImportCount {
  total: number;
  fresh: number;
  duplicate: number;
}

export interface ImportPreview {
  orders: ImportCount;
  shipments: ImportCount;
}

export interface MergeResult {
  orders: SheinItem[];
  shipments: SheinItem[];
  added: number;
  updated: number;
  skipped: number;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function dateStamp(now: Date) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function backupFileName(now: Date) {
  return `shein-orders-backup-${dateStamp(now)}.json`;
}

export function imagesZipName(now: Date) {
  return `shein-images-${dateStamp(now)}.zip`;
}

function lightItem(item: SheinItem): SheinItem {
  if (!Array.isArray(item.images)) return item;
  return {
    ...item,
    // Only storage references survive; raw image data and expiring links are left out.
    images: item.images.filter((s) => typeof s === "string" && s.startsWith(REF_PREFIX)),
  };
}

/** The backup file's content. `state` must already carry photo references instead of photos. */
export function buildBackup(state: SheinState, now: Date) {
  return {
    version: 2,
    exportedAt: now.toISOString(),
    designer: "ENG. Mohammed Alhakeemi 00967-783490183",
    fxRate: state.fxRate,
    usdRate: state.usdRate,
    displayCurrency: state.displayCurrency,
    orders: state.orders.map(lightItem),
    shipments: state.shipments.map(lightItem),
    activityLogs: state.activityLogs,
  };
}

function readItems(value: unknown, idPrefix: string): SheinItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: SheinItem[] = [];
  value.forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const record = raw;
    const rawId = record["id"];
    const id =
      typeof rawId === "string" && rawId.trim()
        ? rawId.trim()
        : typeof rawId === "number"
          ? String(rawId)
          : `${idPrefix}_import_${Date.now()}_${index}`;
    if (seen.has(id)) return;
    seen.add(id);
    const images = Array.isArray(record["images"])
      ? record["images"].filter((s): s is string => typeof s === "string" && s !== "")
      : [];
    items.push({ ...record, id, images });
  });
  return items;
}

/** Reads a backup file's text. Throws when it is not a backup of this app. */
export function parseBackup(text: string): BackupFile {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) throw new Error("invalid backup");
  const file = parsed;
  if (!Array.isArray(file["orders"])) throw new Error("invalid backup");
  return {
    orders: readItems(file["orders"], "ord"),
    shipments: readItems(file["shipments"], "sh"),
  };
}

function trackingOf(item: SheinItem): string {
  const tracking = item["tracking"];
  return typeof tracking === "string" ? tracking.trim().toLowerCase() : "";
}

/** Index of the saved record an imported one repeats: same id, or for a shipment the same tracking number. */
function findExisting(existing: SheinItem[], item: SheinItem, byTracking: boolean): number {
  const byId = existing.findIndex((e) => e.id === item.id);
  if (byId !== -1 || !byTracking) return byId;
  const tracking = trackingOf(item);
  return tracking ? existing.findIndex((e) => trackingOf(e) === tracking) : -1;
}

function countItems(existing: SheinItem[], incoming: SheinItem[], byTracking: boolean): ImportCount {
  const duplicate = incoming.filter((item) => findExisting(existing, item, byTracking) !== -1).length;
  return { total: incoming.length, fresh: incoming.length - duplicate, duplicate };
}

export function previewImport(current: BackupFile, incoming: BackupFile): ImportPreview {
  return {
    orders: countItems(current.orders, incoming.orders, false),
    shipments: countItems(current.shipments, incoming.shipments, true),
  };
}

function mergeItems(existing: SheinItem[], incoming: SheinItem[], mode: ImportMode, byTracking: boolean) {
  const kept = [...existing];
  const fresh: SheinItem[] = [];
  let updated = 0;
  let skipped = 0;
  for (const item of incoming) {
    const at = findExisting(kept, item, byTracking);
    const saved = at === -1 ? undefined : kept[at];
    if (!saved) {
      fresh.push(item);
    } else if (mode === "update") {
      // A backup whose photos are gone must not wipe the photos the saved record still has.
      const images = item.images?.length ? item.images : (saved.images ?? []);
      kept[at] = { ...saved, ...item, id: saved.id, images };
      updated++;
    } else {
      skipped++;
    }
  }
  return { items: [...fresh, ...kept], added: fresh.length, updated, skipped };
}

/** Adds the backup's new records to the current ones; nothing already saved is ever removed. */
export function mergeImport(current: BackupFile, incoming: BackupFile, mode: ImportMode): MergeResult {
  const orders = mergeItems(current.orders, incoming.orders, mode, false);
  const shipments = mergeItems(current.shipments, incoming.shipments, mode, true);
  return {
    orders: orders.items,
    shipments: shipments.items,
    added: orders.added + shipments.added,
    updated: orders.updated + shipments.updated,
    skipped: orders.skipped + shipments.skipped,
  };
}

export interface ZipEntry {
  name: string;
  src: string;
  kind: "orders" | "shipments";
  itemId: string;
  imageIndex: number;
}

function safeName(value: unknown, fallback: string): string {
  const text = typeof value === "string" ? value : "";
  // Control characters and the characters a file name cannot hold become spaces.
  const printable = Array.from(text, (ch) => (ch.charCodeAt(0) < 32 ? " " : ch)).join("");
  const clean = printable.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  return clean || fallback;
}

function extensionOf(src: string, path: string | undefined): string {
  const fromPath = path ? /\.([a-z0-9]+)$/i.exec(path)?.[1] : undefined;
  if (fromPath) return fromPath.toLowerCase();
  const mime = /^data:image\/([a-z0-9]+)/i.exec(src)?.[1]?.toLowerCase();
  if (mime) return mime === "jpeg" ? "jpg" : mime;
  return "jpg";
}

/** One archive entry per photo, in a folder per order or shipment. */
export function zipEntries(state: BackupFile, pathOf: (src: string) => string | undefined): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const groups: [string, SheinItem[], (item: SheinItem) => unknown][] = [
    ["الطلبات", state.orders, (o) => o["customerName"]],
    ["الشحنات", state.shipments, (s) => s["tracking"] || s["description"]],
  ];
  for (const [folder, items, labelOf] of groups) {
    for (const item of items) {
      const images = Array.isArray(item.images) ? item.images : [];
      images.forEach((src, index) => {
        if (typeof src !== "string" || !src) return;
        const sub = `${safeName(labelOf(item), "بدون اسم")} - ${safeName(item.id, "id")}`;
        entries.push({ name: `${folder}/${sub}/${index + 1}.${extensionOf(src, pathOf(src))}`, src,
          kind: folder === "الطلبات" ? "orders" : "shipments", itemId: item.id, imageIndex: index });
      });
    }
  }
  return entries;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Called directly from the ready-download button, preserving mobile user activation. */
export async function deliverArchive(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  saveBlob(blob, name);
}

/** A self-contained backup: never offer an incomplete transfer as a complete one. */
export async function prepareFullBackup(
  state: BackupFile,
  pathOf: (src: string) => string | undefined,
  onProgress: (percent: number) => void,
): Promise<{ blob: Blob; name: string; count: number }> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const portable: BackupFile = { orders: [], shipments: [] };
  let count = 0;
  let totalBytes = 0;
  const total = zipEntries(state, pathOf).length;
  for (const kind of ["orders", "shipments"] as const) {
    for (const [recordIndex, item] of state[kind].entries()) {
      const images: string[] = [];
      for (const [imageIndex, src] of (item.images ?? []).entries()) {
        if (!src) continue;
        const response = await fetch(src);
        if (!response.ok) throw new Error("تعذر قراءة إحدى الصور؛ لم تُجهّز النسخة. تحققي من الاتصال وحاولي مجدداً");
        const bytes = await response.arrayBuffer();
        totalBytes += bytes.byteLength;
        if (bytes.byteLength > 10 * 1024 * 1024 || totalBytes > 190 * 1024 * 1024) {
          throw new Error("الحد الأقصى 10 ميجابايت للصورة و190 ميجابايت لمجموع الصور في النسخة");
        }
        // Numeric positions keep names unique even when sanitized IDs or labels collide.
        const name = `${kind}/${recordIndex + 1}/${imageIndex + 1}.${extensionOf(src, pathOf(src))}`;
        zip.file(name, bytes);
        images.push(`zip:${name}`);
        count++;
        onProgress(Math.round(count / Math.max(total, 1) * 90));
      }
      portable[kind].push({ ...item, images });
    }
  }
  const manifest = JSON.stringify({ version: 3, ...portable });
  if (manifest.length > 10 * 1024 * 1024 || count + 1 > 2990) {
    throw new Error("النسخة كبيرة جداً؛ الحد الأقصى 2989 صورة و10 ميجابايت لبيانات الطلبات");
  }
  zip.file("backup.json", manifest);
  if (Object.keys(zip.files).length > 3000) {
    throw new Error("تحتوي النسخة على عدد كبير جداً من ملفات الصور والمجلدات");
  }
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" }, (meta) =>
    onProgress(90 + Math.round(meta.percent / 10)),
  );
  if (blob.size > 200 * 1024 * 1024) throw new Error("حجم النسخة أكبر من 200 ميجابايت");
  return { blob, name: `shein-complete-backup-${dateStamp(new Date())}.zip`, count };
}

export function downloadBackup(state: SheinState): string {
  const now = new Date();
  const name = backupFileName(now);
  const blob = new Blob([JSON.stringify(buildBackup(state, now), null, 2)], { type: "application/json" });
  saveBlob(blob, name);
  return name;
}

/**
 * Collects every photo into one archive, one photo at a time so the phone stays responsive.
 * `onProgress` gets a 0-100 figure. Returns how many photos went in and how many could not be read.
 */
export async function downloadImagesZip(
  state: BackupFile,
  pathOf: (src: string) => string | undefined,
  onProgress: (percent: number) => void,
): Promise<{ name: string; count: number; failed: number }> {
  const entries = zipEntries(state, pathOf);
  const name = imagesZipName(new Date());
  if (!entries.length) return { name, count: 0, failed: 0 };
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const portable: BackupFile = {
    orders: state.orders.map((item) => ({ ...item, images: [] })),
    shipments: state.shipments.map((item) => ({ ...item, images: [] })),
  };
  let count = 0;
  let failed = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    try {
      const response = await fetch(entry.src);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      zip.file(entry.name, await response.arrayBuffer());
      const item = portable[entry.kind].find((record) => record.id === entry.itemId);
      item?.images?.push(`zip:${entry.name}`);
      count++;
    } catch (error) {
      console.error(error);
      failed++;
    }
    // Fetching is the first 90%, packing the last 10%.
    onProgress(Math.round(((i + 1) / entries.length) * 90));
  }
  if (!count) throw new Error("no image could be read");
  // The archive is portable across accounts: every image points to a file inside it.
  zip.file("backup.json", JSON.stringify({ version: 3, ...portable }));
  // The photos are already compressed, so they are stored as they are.
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" }, (meta) =>
    onProgress(90 + Math.round(meta.percent / 10)),
  );
  saveBlob(blob, name);
  return { name, count, failed };
}
