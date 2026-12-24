/* ShopTrack IndexedDB layer (no localStorage, no sample data) */
(function (root) {
  'use strict';

  const DB_NAME = 'ShopTrackDB';
  const DB_VERSION = 1;
  const STORE_CUSTOMERS = 'customers';
  const STORE_ENTRIES = 'entries';

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CUSTOMERS)) {
          const cust = db.createObjectStore(STORE_CUSTOMERS, { keyPath: 'id', autoIncrement: true });
          cust.createIndex('by_key', 'key', { unique: true });
        }
        if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
          const ent = db.createObjectStore(STORE_ENTRIES, { keyPath: 'id', autoIncrement: true });
          ent.createIndex('by_date', 'date', { unique: false });
          ent.createIndex('by_customer', 'customerKey', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Could not open ShopTrack database.'));
      };
    });
    return dbPromise;
  }

  function normKey(name) {
    return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function displayName(name) {
    return String(name || '').trim().replace(/\s+/g, ' ');
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Database transaction failed.'));
      tx.onabort = () => reject(tx.error || new Error('Database transaction aborted.'));
    });
  }

  async function getAllCustomers() {
    const db = await openDB();
    const tx = db.transaction(STORE_CUSTOMERS, 'readonly');
    const list = await reqToPromise(tx.objectStore(STORE_CUSTOMERS).getAll());
    await txDone(tx);
    return list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  async function getAllEntries() {
    const db = await openDB();
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const list = await reqToPromise(tx.objectStore(STORE_ENTRIES).getAll());
    await txDone(tx);
    return list.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.id || 0) - (a.id || 0);
    });
  }

  async function upsertCustomer(name, phone = '') {
    const cleanName = displayName(name);
    const key = normKey(cleanName);
    if (!key) throw new Error('Customer name is required.');
    const cleanPhone = String(phone || '').trim();
    const now = new Date().toISOString();

    const db = await openDB();
    const tx = db.transaction(STORE_CUSTOMERS, 'readwrite');
    const store = tx.objectStore(STORE_CUSTOMERS);
    const existing = await reqToPromise(store.index('by_key').get(key));

    let saved;
    if (existing) {
      saved = {
        ...existing,
        name: cleanName,
        phone: cleanPhone || existing.phone || '',
        updatedAt: now,
      };
      store.put(saved);
    } else {
      const record = { name: cleanName, key, phone: cleanPhone, createdAt: now, updatedAt: now };
      const id = await reqToPromise(store.add(record));
      saved = { ...record, id };
    }
    await txDone(tx);
    return saved;
  }

  async function updateCustomer(id, name, phone) {
    const cleanName = displayName(name);
    const newKey = normKey(cleanName);
    if (!newKey) throw new Error('Customer name is required.');
    const cleanPhone = String(phone || '').trim();
    const now = new Date().toISOString();

    const db = await openDB();
    const tx = db.transaction([STORE_CUSTOMERS, STORE_ENTRIES], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const entStore = tx.objectStore(STORE_ENTRIES);

    const existing = await reqToPromise(custStore.get(Number(id)));
    if (!existing) throw new Error('Customer not found.');

    const conflict = await reqToPromise(custStore.index('by_key').get(newKey));
    if (conflict && conflict.id !== existing.id) {
      throw new Error('Another customer already has that name.');
    }

    const oldKey = existing.key;
    const updated = {
      ...existing,
      name: cleanName,
      key: newKey,
      phone: cleanPhone,
      updatedAt: now,
    };
    custStore.put(updated);

    // Keep linked entries in sync when a customer is renamed
    if (oldKey !== newKey || existing.name !== cleanName) {
      const matching = await reqToPromise(entStore.index('by_customer').getAll(oldKey));
      for (const entry of matching) {
        entStore.put({
          ...entry,
          name: cleanName,
          customerKey: newKey,
          updatedAt: now,
        });
      }
    }

    await txDone(tx);
    return updated;
  }

  async function addEntry({ type, amount, name = '', date }) {
    const validTypes = new Set(['c', 'p', 'i', 'e']);
    if (!validTypes.has(type)) throw new Error('Invalid entry type.');
    const numAmount = Number(amount);
    if (!(numAmount > 0) || !Number.isFinite(numAmount)) throw new Error('Amount must be greater than 0.');
    if (!date) throw new Error('Date is required.');

    const cleanName = displayName(name);
    const customerKey = normKey(cleanName);
    if ((type === 'c' || type === 'p') && !customerKey) {
      throw new Error('Customer name is required for credit or payment.');
    }

    const now = new Date().toISOString();
    const db = await openDB();
    const tx = db.transaction([STORE_CUSTOMERS, STORE_ENTRIES], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const entStore = tx.objectStore(STORE_ENTRIES);

    if (customerKey && (type === 'c' || type === 'p')) {
      const existing = await reqToPromise(custStore.index('by_key').get(customerKey));
      if (!existing) {
        custStore.add({ name: cleanName, key: customerKey, phone: '', createdAt: now, updatedAt: now });
      }
    }

    const record = {
      type,
      amount: Math.round(numAmount * 100) / 100,
      name: cleanName,
      customerKey,
      date: String(date),
      createdAt: now,
      updatedAt: now,
    };
    const id = await reqToPromise(entStore.add(record));
    await txDone(tx);
    return { ...record, id };
  }

  async function updateEntry(id, { type, amount, name = '', date }) {
    const validTypes = new Set(['c', 'p', 'i', 'e']);
    if (!validTypes.has(type)) throw new Error('Invalid entry type.');
    const numAmount = Number(amount);
    if (!(numAmount > 0) || !Number.isFinite(numAmount)) throw new Error('Amount must be greater than 0.');
    if (!date) throw new Error('Date is required.');

    const cleanName = displayName(name);
    const customerKey = normKey(cleanName);
    if ((type === 'c' || type === 'p') && !customerKey) {
      throw new Error('Customer name is required for credit or payment.');
    }

    const now = new Date().toISOString();
    const db = await openDB();
    const tx = db.transaction([STORE_CUSTOMERS, STORE_ENTRIES], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const entStore = tx.objectStore(STORE_ENTRIES);

    const existing = await reqToPromise(entStore.get(Number(id)));
    if (!existing) throw new Error('Entry not found.');

    if (customerKey && (type === 'c' || type === 'p')) {
      const cust = await reqToPromise(custStore.index('by_key').get(customerKey));
      if (!cust) {
        custStore.add({ name: cleanName, key: customerKey, phone: '', createdAt: now, updatedAt: now });
      }
    }

    const updated = {
      ...existing,
      type,
      amount: Math.round(numAmount * 100) / 100,
      name: cleanName,
      customerKey,
      date: String(date),
      updatedAt: now,
    };
    entStore.put(updated);
    await txDone(tx);
    return updated;
  }

  async function deleteEntry(id) {
    const db = await openDB();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    tx.objectStore(STORE_ENTRIES).delete(Number(id));
    await txDone(tx);
  }

  async function exportBackup() {
    const [customers, entries] = await Promise.all([getAllCustomers(), getAllEntries()]);
    return {
      app: 'ShopTrack',
      version: 1,
      exportedAt: new Date().toISOString(),
      customers: customers.map(({ name, key, phone, createdAt, updatedAt }) => ({
        name,
        key: key || normKey(name),
        phone: phone || '',
        createdAt,
        updatedAt,
      })),
      entries: entries.map(({ type, amount, name, customerKey, date, createdAt, updatedAt }) => ({
        type,
        amount,
        name: name || '',
        customerKey: customerKey || normKey(name),
        date,
        createdAt,
        updatedAt,
      })),
    };
  }

  async function restoreBackup(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Backup file is not valid JSON.');
    }
    if (!Array.isArray(payload.customers) || !Array.isArray(payload.entries)) {
      throw new Error('Backup file is missing customers or entries.');
    }

    const validTypes = new Set(['c', 'p', 'i', 'e']);
    const now = new Date().toISOString();

    // Validate before touching the database
    const seenKeys = new Set();
    const cleanCustomers = [];
    for (const c of payload.customers) {
      const name = displayName(c?.name);
      const key = normKey(name);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      cleanCustomers.push({
        name,
        key,
        phone: String(c?.phone || '').trim(),
        createdAt: c?.createdAt || now,
        updatedAt: c?.updatedAt || now,
      });
    }

    const cleanEntries = [];
    for (const e of payload.entries) {
      const type = String(e?.type || '');
      const amount = Number(e?.amount);
      const date = String(e?.date || '').slice(0, 10);
      if (!validTypes.has(type) || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        continue;
      }
      const name = displayName(e?.name);
      const customerKey = normKey(name);
      cleanEntries.push({
        type,
        amount: Math.round(amount * 100) / 100,
        name,
        customerKey,
        date,
        createdAt: e?.createdAt || now,
        updatedAt: e?.updatedAt || now,
      });
      if (customerKey && (type === 'c' || type === 'p') && !seenKeys.has(customerKey)) {
        seenKeys.add(customerKey);
        cleanCustomers.push({ name, key: customerKey, phone: '', createdAt: now, updatedAt: now });
      }
    }

    const db = await openDB();
    const tx = db.transaction([STORE_CUSTOMERS, STORE_ENTRIES], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const entStore = tx.objectStore(STORE_ENTRIES);

    custStore.clear();
    entStore.clear();

    for (const c of cleanCustomers) custStore.add(c);
    for (const e of cleanEntries) entStore.add(e);

    await txDone(tx);
    return { customers: cleanCustomers.length, entries: cleanEntries.length };
  }

  root.ShopTrackDB = {
    openDB,
    normKey,
    displayName,
    getAllCustomers,
    getAllEntries,
    upsertCustomer,
    updateCustomer,
    addEntry,
    updateEntry,
    deleteEntry,
    exportBackup,
    restoreBackup,
  };
})(typeof window !== 'undefined' ? window : globalThis);
