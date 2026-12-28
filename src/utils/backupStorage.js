const DB_NAME = 'finances-backup-db';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'backup-file-handle';

const openDB = () => new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
        }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
});

export const getBackupFileHandle = async () => {
    try {
        const db = await openDB();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    } catch {
        return null;
    }
};

export const saveBackupFileHandle = async (handle) => {
    try {
        const db = await openDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const req = tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    } catch {
        // Ignore persistence errors; backup write itself already succeeded
    }
};

export const clearBackupFileHandle = async () => {
    try {
        const db = await openDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const req = tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    } catch {
        // Ignore cleanup errors
    }
};

export const supportsFileSystemAccess = () => (
    typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function'
);

export const supportsFileShare = () => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
    try {
        const probe = new File(['{}'], 'probe.json', { type: 'application/json' });
        return navigator.canShare({ files: [probe] });
    } catch {
        return false;
    }
};

const ensureWritePermission = async (handle) => {
    if (!handle) return false;
    const opts = { mode: 'readwrite' };
    if (typeof handle.queryPermission === 'function' && (await handle.queryPermission(opts)) === 'granted') {
        return true;
    }
    if (typeof handle.requestPermission === 'function' && (await handle.requestPermission(opts)) === 'granted') {
        return true;
    }
    return false;
};

const writeToHandle = async (handle, payload) => {
    const writable = await handle.createWritable();
    await writable.write(payload);
    await writable.close();
};

const downloadFallback = (payload, filename) => {
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, 100);
    return { method: 'download', fileName: filename, canceled: false };
};

/**
 * Saves backup payload using the best frontend-only native API available:
 * 1. Desktop File System Access API (overwrite linked file in place, or pick once & remember handle).
 * 2. Mobile Web Share API (opens iOS/Android Share Sheet directly for "Save to Files" / iCloud).
 * 3. Standard blob download fallback.
 */
export const saveBackupFile = async (payload, filename = 'finance_backup.json') => {
    // 1. Desktop Chrome/Edge: in-place overwrite via persisted FileSystemFileHandle
    if (supportsFileSystemAccess()) {
        const existingHandle = await getBackupFileHandle();
        if (existingHandle) {
            try {
                const granted = await ensureWritePermission(existingHandle);
                if (granted) {
                    await writeToHandle(existingHandle, payload);
                    return {
                        method: 'fs-overwrite',
                        fileName: existingHandle.name || filename,
                        canceled: false
                    };
                }
            } catch (err) {
                if (err?.name === 'AbortError') {
                    return { method: 'canceled', fileName: null, canceled: true };
                }
                // File moved/deleted or handle invalidated; clear and fall through to picker
                await clearBackupFileHandle();
            }
        }

        try {
            const handle = await window.showSaveFilePicker({
                suggestedName: filename,
                types: [{
                    description: 'JSON Backup',
                    accept: { 'application/json': ['.json'] }
                }]
            });
            await writeToHandle(handle, payload);
            await saveBackupFileHandle(handle);
            return {
                method: 'fs-pick',
                fileName: handle.name || filename,
                canceled: false
            };
        } catch (err) {
            if (err?.name === 'AbortError') {
                return { method: 'canceled', fileName: null, canceled: true };
            }
            // Fall through to share / download if picker fails unexpectedly
        }
    }

    // 2. iOS / Mobile Safari: native Share Sheet with file
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
        const file = new File([payload], filename, { type: 'application/json' });
        let canShare = false;
        try {
            canShare = navigator.canShare({ files: [file] });
        } catch {
            canShare = false;
        }
        if (canShare) {
            try {
                await navigator.share({
                    files: [file],
                    title: 'Finance Manager Backup'
                });
                return { method: 'share', fileName: filename, canceled: false };
            } catch (err) {
                if (err?.name === 'AbortError') {
                    return { method: 'canceled', fileName: null, canceled: true };
                }
                // NotAllowedError (expired user gesture) or unsupported share target -> fall back to download
            }
        }
    }

    // 3. Fallback: standard browser download
    return downloadFallback(payload, filename);
};
