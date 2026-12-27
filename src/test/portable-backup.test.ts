// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { mergeImport, prepareFullBackup } from "@/lib/backup";
import { readImageArchive } from "@/lib/image-archive";

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const src = "data:image/png;base64,iVBORw0KGgo=";
const source = {
  orders: [{ id: "o1", customerName: "سارة", total: 120, images: [src, src] }, { id: "o2", images: [] }],
  shipments: [{ id: "s1", tracking: "TRACK-1", orderIds: ["o1"], images: [src] }],
};
afterEach(() => vi.unstubAllGlobals());

describe("complete portable backup", () => {
  it("restores all records, their image order and shipment links in a different account", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(png)));
    const prepared = await prepareFullBackup(source, () => undefined, vi.fn());
    const incoming = await readImageArchive(prepared.blob, { orders: [], shipments: [] }, () => undefined, vi.fn());
    const target = mergeImport({ orders: [], shipments: [] }, incoming.file, "skip");
    expect(prepared.count).toBe(3);
    expect(target.orders).toEqual(source.orders);
    expect(target.shipments).toEqual(source.shipments);
    expect(target.added).toBe(3);
    expect(mergeImport(target, incoming.file, "skip").added).toBe(0);
  });

  it("exports and imports records with no images", async () => {
    const records = { orders: [{ id: "o", images: [] }], shipments: [{ id: "s", images: [] }] };
    const prepared = await prepareFullBackup(records, () => undefined, vi.fn());
    const incoming = await readImageArchive(prepared.blob, { orders: [], shipments: [] }, () => undefined, vi.fn());
    expect(incoming.file).toEqual(records);
    expect(prepared.count).toBe(0);
  });

  it("does not offer a complete archive if any photo cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(png)).mockResolvedValueOnce(new Response(null, { status: 403 })));
    await expect(prepareFullBackup(source, () => undefined, vi.fn())).rejects.toThrow("تعذر قراءة إحدى الصور");
  });

  it("uses unique image filenames even for names and IDs that sanitize identically", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(png)));
    const records = { orders: [{ id: "a/b", images: [src] }, { id: "a:b", images: [src] }], shipments: [] };
    const prepared = await prepareFullBackup(records, () => undefined, vi.fn());
    const zip = await JSZip.loadAsync(await prepared.blob.arrayBuffer());
    expect(Object.values(zip.files).filter((f) => !f.dir && f.name.endsWith(".png"))).toHaveLength(2);
    const incoming = await readImageArchive(prepared.blob, { orders: [], shipments: [] }, () => undefined, vi.fn());
    expect(incoming.file).toEqual(records);
  });

  it("rejects a ZIP missing a referenced photo before merging any records", async () => {
    const zip = new JSZip();
    zip.file("backup.json", JSON.stringify({ orders: [{ id: "o", images: ["zip:missing.png"] }], shipments: [] }));
    const blob = new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
    await expect(readImageArchive(blob, { orders: [], shipments: [] }, () => undefined, vi.fn())).rejects.toThrow("الملف ناقص");
  });
});