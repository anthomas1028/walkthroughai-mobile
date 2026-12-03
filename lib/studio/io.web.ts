import type { Input } from "./model";
async function dbOp(
  uid: string,
  key: string,
  write?: string | null,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("walkthrough-studio-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(
        "drafts",
        write === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("drafts"),
        id = uid + "/" + key;
      const q =
        write === undefined
          ? store.get(id)
          : write === null
            ? store.delete(id)
            : store.put(write, id);
      tx.oncomplete = () => {
        db.close();
        resolve((q.result as string) || null);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export const storage = dbOp;
export function asData(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.readAsDataURL(blob);
  });
}
export function select(mode: string, cleanup: boolean): Promise<Input[]> {
  return new Promise((resolve) => {
    const el = document.createElement("input");
    el.type = "file";
    el.multiple = mode !== "camera";
    el.accept = cleanup
      ? ".csv,.xlsx"
      : mode === "camera"
        ? "image/*"
        : "image/*,.pdf,.heic,.heif";
    if (mode === "camera") el.setAttribute("capture", "environment");
    el.oncancel = () => resolve([]);
    el.onchange = () =>
      resolve(
        Array.from(el.files || []).map((f) => ({
          name: f.name,
          read: async () => {
            if (f.size > 12582912) throw Error("File exceeds 12 MB.");
            return asData(f);
          },
        })),
      );
    el.click();
  });
}
export async function share(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
