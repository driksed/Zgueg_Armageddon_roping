export interface StoredMapMetadata {
  id: string;
  name: string;
  width: number;
  height: number;
  seed: number;
  thumbnail: Blob | null;
  createdAt: number;
  updatedAt: number;
}

interface StoredMapFile {
  id: string;
  png: Blob;
}

interface AppStateRecord {
  key: "selection";
  selectedMapId: string | null;
}

const DATABASE_NAME = "zgueg-armageddon";
const DATABASE_VERSION = 1;
const MAPS_STORE = "maps";
const FILES_STORE = "map-files";
const STATE_STORE = "app-state";

const requestResult = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), {
      once: true,
    });
    request.addEventListener(
      "error",
      () => reject(request.error ?? new Error("Requête IndexedDB impossible.")),
      { once: true },
    );
  });

const transactionComplete = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve(), { once: true });
    transaction.addEventListener(
      "abort",
      () => reject(transaction.error ?? new Error("Transaction IndexedDB annulée.")),
      { once: true },
    );
    transaction.addEventListener(
      "error",
      () => reject(transaction.error ?? new Error("Transaction IndexedDB impossible.")),
      { once: true },
    );
  });

export class MapRepository {
  private databasePromise: Promise<IDBDatabase> | null = null;

  async list(): Promise<StoredMapMetadata[]> {
    const database = await this.open();
    const transaction = database.transaction(MAPS_STORE, "readonly");
    const records = await requestResult(
      transaction.objectStore(MAPS_STORE).getAll() as IDBRequest<StoredMapMetadata[]>,
    );
    await transactionComplete(transaction);
    return records.sort((left, right) => right.updatedAt - left.updatedAt);
  }

  async getFile(id: string): Promise<Blob | null> {
    const database = await this.open();
    const transaction = database.transaction(FILES_STORE, "readonly");
    const record = await requestResult(
      transaction.objectStore(FILES_STORE).get(id) as IDBRequest<
        StoredMapFile | undefined
      >,
    );
    await transactionComplete(transaction);
    return record?.png ?? null;
  }

  async getSelectedMapId(): Promise<string | null> {
    const database = await this.open();
    const transaction = database.transaction(STATE_STORE, "readonly");
    const record = await requestResult(
      transaction.objectStore(STATE_STORE).get("selection") as IDBRequest<
        AppStateRecord | undefined
      >,
    );
    await transactionComplete(transaction);
    return record?.selectedMapId ?? null;
  }

  async saveMap(metadata: StoredMapMetadata, png: Blob): Promise<void> {
    const database = await this.open();
    const transaction = database.transaction(
      [MAPS_STORE, FILES_STORE, STATE_STORE],
      "readwrite",
    );
    transaction.objectStore(MAPS_STORE).put(metadata);
    transaction.objectStore(FILES_STORE).put({ id: metadata.id, png });
    transaction.objectStore(STATE_STORE).put({
      key: "selection",
      selectedMapId: metadata.id,
    } satisfies AppStateRecord);
    await transactionComplete(transaction);
  }

  async selectMap(id: string | null): Promise<void> {
    const database = await this.open();
    const transaction = database.transaction(STATE_STORE, "readwrite");
    transaction.objectStore(STATE_STORE).put({
      key: "selection",
      selectedMapId: id,
    } satisfies AppStateRecord);
    await transactionComplete(transaction);
  }

  async renameMap(id: string, name: string): Promise<StoredMapMetadata> {
    const records = await this.list();
    const current = records.find((record) => record.id === id);
    if (current === undefined) {
      throw new Error("Cette carte n'existe plus dans la bibliothèque.");
    }

    const renamed = { ...current, name, updatedAt: Date.now() };
    const database = await this.open();
    const transaction = database.transaction(MAPS_STORE, "readwrite");
    transaction.objectStore(MAPS_STORE).put(renamed);
    await transactionComplete(transaction);
    return renamed;
  }

  async deleteMap(id: string): Promise<void> {
    const selectedId = await this.getSelectedMapId();
    const database = await this.open();
    const transaction = database.transaction(
      [MAPS_STORE, FILES_STORE, STATE_STORE],
      "readwrite",
    );
    transaction.objectStore(MAPS_STORE).delete(id);
    transaction.objectStore(FILES_STORE).delete(id);
    if (selectedId === id) {
      transaction.objectStore(STATE_STORE).put({
        key: "selection",
        selectedMapId: null,
      } satisfies AppStateRecord);
    }
    await transactionComplete(transaction);
  }

  close(): void {
    void this.databasePromise?.then((database) => database.close());
    this.databasePromise = null;
  }

  private open(): Promise<IDBDatabase> {
    if (this.databasePromise !== null) {
      return this.databasePromise;
    }
    if (!("indexedDB" in globalThis)) {
      return Promise.reject(
        new Error("IndexedDB n'est pas disponible dans ce navigateur."),
      );
    }

    this.databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.addEventListener("upgradeneeded", () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(MAPS_STORE)) {
          database.createObjectStore(MAPS_STORE, { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains(FILES_STORE)) {
          database.createObjectStore(FILES_STORE, { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains(STATE_STORE)) {
          database.createObjectStore(STATE_STORE, { keyPath: "key" });
        }
      });
      request.addEventListener("success", () => {
        const database = request.result;
        database.addEventListener("versionchange", () => database.close());
        resolve(database);
      });
      request.addEventListener(
        "error",
        () => reject(request.error ?? new Error("IndexedDB est indisponible.")),
        { once: true },
      );
      request.addEventListener(
        "blocked",
        () => reject(new Error("La bibliothèque est ouverte dans un autre onglet.")),
        { once: true },
      );
    });

    return this.databasePromise;
  }
}
