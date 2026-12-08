// Armazenamento temporário OFFLINE no dispositivo (IndexedDB) para fotos do RDO.
// ZERO gravação de imagens no banco de dados (Supabase).
// As fotos são comprimidas automaticamente no celular e apagadas assim que o PDF é baixado.

export interface RdoTempPhoto {
  id: string;
  date: string;       // YYYY-MM-DD
  teamKey: string;    // ID da equipe ou "geral"
  dataUrl: string;    // JPEG comprimido em base64
  width: number;
  height: number;
  sizeBytes: number;
  capturedAt: string; // HH:MM
  caption: string;
  createdAt: number;
}

const DB_NAME = "ponto_rdo_temp_photos_db";
const STORE_NAME = "photos";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB não disponível"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("by_date", "date", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function compressPhotoFile(
  file: File,
  maxDimension = 1280,
  quality = 0.76
): Promise<{ dataUrl: string; width: number; height: number; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler arquivo de imagem"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Imagem inválida"));
      img.onload = () => {
        let targetW = img.naturalWidth || img.width;
        let targetH = img.naturalHeight || img.height;

        if (targetW > maxDimension || targetH > maxDimension) {
          if (targetW >= targetH) {
            targetH = Math.round((targetH * maxDimension) / targetW);
            targetW = maxDimension;
          } else {
            targetW = Math.round((targetW * maxDimension) / targetH);
            targetH = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas indisponível"));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const sizeBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({ dataUrl, width: targetW, height: targetH, sizeBytes });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export async function saveRdoTempPhoto(photo: RdoTempPhoto): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(photo);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Aviso ao gravar foto temporária no IndexedDB:", err);
  }
}

export async function getRdoTempPhotosForDate(date: string): Promise<RdoTempPhoto[]> {
  try {
    const db = await openDb();
    const results = await new Promise<RdoTempPhoto[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const index = tx.objectStore(STORE_NAME).index("by_date");
      const req = index.getAll(date);
      req.onsuccess = () => resolve((req.result as RdoTempPhoto[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return results.sort((a, b) => a.createdAt - b.createdAt);
  } catch (err) {
    console.warn("Aviso ao ler fotos temporárias do IndexedDB:", err);
    return [];
  }
}

export async function updateRdoTempPhotoCaption(id: string, caption: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as RdoTempPhoto | undefined;
        if (existing) {
          store.put({ ...existing, caption });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Aviso ao atualizar legenda no IndexedDB:", err);
  }
}

export async function deleteRdoTempPhoto(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Aviso ao deletar foto temporária no IndexedDB:", err);
  }
}

export async function clearRdoTempPhotosForDate(date: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("by_date");
      const cursorReq = index.openCursor(IDBKeyRange.only(date));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Aviso ao limpar fotos temporárias do IndexedDB:", err);
  }
}
