const db = new Promise((resolve, reject) => {
  const req = indexedDB.open("pcs13-policy-atlas-v1", 1);
  req.onupgradeneeded = () =>
    req.result.createObjectStore("runs", { keyPath: "id" });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
async function op(type, fn) {
  const d = await db;
  return new Promise((resolve, reject) => {
    const t = d.transaction("runs", type),
      request = fn(t.objectStore("runs"));
    t.oncomplete = () => resolve(request.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || Error("Storage interrupted"));
  });
}
export const listRuns = () => op("readonly", (s) => s.getAll());
export const saveRun = (r) => op("readwrite", (s) => s.put(r));
export const deleteRun = (id) => op("readwrite", (s) => s.delete(id));
