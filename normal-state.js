const normalToolStorage = (() => {
    const storeName = 'normal-map';
    let databasePromise;

    function openDatabase() {
        databasePromise ??= new Promise((resolve, reject) => {
            const request = indexedDB.open('silverhawk-tools', 1);
            request.onupgradeneeded = () => request.result.createObjectStore(storeName);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        return databasePromise;
    }

    async function load() {
        const database = await openDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(storeName, 'readonly');
            const store = transaction.objectStore(storeName);
            const file = store.get('texture');
            const settings = store.get('settings');

            transaction.oncomplete = () => resolve({
                file: file.result ?? null,
                settings: settings.result ?? null,
            });
            transaction.onabort = () => reject(transaction.error);
        });
    }

    async function save(key, value) {
        const database = await openDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(storeName, 'readwrite');
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(transaction.error);
            transaction.objectStore(storeName).put(value, key);
        });
    }

    return {
        load,
        saveTexture: (file) => save('texture', file),
        saveSettings: (settings) => save('settings', settings),
    };
})();
