const TABLE = 'h4sx_docs';

export function isSupabaseConfigured() {
  return Boolean(
    String(process.env.SUPABASE_URL || '').trim() &&
    String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  );
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) {
    const err = new Error('SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum ditetapkan dalam Vercel.');
    err.code = 'supabase/setup-required';
    throw err;
  }
  return { url, key };
}

function headers(key, extra = {}) {
  return {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
    ...extra
  };
}

function getPath(obj, path) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (path === '__name__') return obj.__id__;
  const parts = String(path).split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function setPath(target, path, value) {
  const parts = String(path).split('.');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== 'object' || Array.isArray(cur[k])) {
      cur[k] = {};
    }
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

function deepMerge(base, patch) {
  const out = structuredClone(base && typeof base === 'object' ? base : {});
  for (const [key, value] of Object.entries(patch || {})) {
    if (value && typeof value === 'object' && value.__h4sx_delete__ === true) {
      if (key.includes('.')) {
        const parts = key.split('.');
        let cur = out;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!cur || typeof cur !== 'object') { cur = null; break; }
          cur = cur[parts[i]];
        }
        if (cur && typeof cur === 'object') delete cur[parts[parts.length - 1]];
      } else {
        delete out[key];
      }
      continue;
    }
    if (key.includes('.')) {
      setPath(out, key, value);
    } else if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      out[key] &&
      typeof out[key] === 'object' &&
      !Array.isArray(out[key])
    ) {
      out[key] = deepMerge(out[key], value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

async function sbFetch(path, options = {}) {
  const { url, key } = supabaseConfig();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: headers(key, options.headers || {})
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Supabase REST error ${res.status}: ${text.slice(0, 200)}`);
    err.code = 'supabase/' + res.status;
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function upsertDocs(collection, docs) {
  if (!docs.length) return 0;
  const rows = docs.map(d => ({
    collection: String(collection),
    id: String(d.id),
    data: d.data || {},
    updated_at: new Date().toISOString()
  }));
  // Chunk in batches of 100
  let total = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    await sbFetch(`${TABLE}?on_conflict=collection,id`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(batch)
    });
    total += batch.length;
  }
  return total;
}

async function fetchDocRow(collection, id) {
  const qs = new URLSearchParams({
    collection: 'eq.' + collection,
    id: 'eq.' + id,
    select: 'id,data'
  });
  const rows = await sbFetch(`${TABLE}?${qs.toString()}`);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function fetchCollectionRows(collection) {
  const out = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 10000; offset += pageSize) {
    const qs = new URLSearchParams({
      collection: 'eq.' + collection,
      select: 'id,data,updated_at',
      limit: String(pageSize),
      offset: String(offset)
    });
    const rows = await sbFetch(`${TABLE}?${qs.toString()}`);
    if (!Array.isArray(rows) || !rows.length) break;
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}

function makeDocSnapshot(ref, row) {
  const exists = Boolean(row);
  const raw = exists ? structuredClone(row.data || {}) : undefined;
  return {
    id: ref.id,
    ref,
    exists,
    data: () => (exists ? structuredClone(raw) : undefined)
  };
}

function matchesWhere(docObj, filter) {
  const val = getPath(docObj, filter.field);
  const target = filter.value;
  if (filter.op === '==') return val === target;
  if (filter.op === '!=') return val !== target;
  if (filter.op === '<') return val != null && val < target;
  if (filter.op === '<=') return val != null && val <= target;
  if (filter.op === '>') return val != null && val > target;
  if (filter.op === '>=') return val != null && val >= target;
  if (filter.op === 'in') return Array.isArray(target) && target.includes(val);
  return true;
}

function makeQuery(collectionName, filters = [], orders = [], maxLimit = null, endAtVal = null, startAfterVal = null) {
  return {
    _isQuery: true,
    collectionName,
    where(field, op, value) {
      return makeQuery(collectionName, [...filters, { field, op, value }], orders, maxLimit, endAtVal, startAfterVal);
    },
    orderBy(field, direction = 'asc') {
      return makeQuery(collectionName, filters, [...orders, { field, direction: String(direction).toLowerCase() }], maxLimit, endAtVal, startAfterVal);
    },
    limit(n) {
      return makeQuery(collectionName, filters, orders, Math.max(0, Number(n) || 0), endAtVal, startAfterVal);
    },
    endAt(v) {
      return makeQuery(collectionName, filters, orders, maxLimit, v, startAfterVal);
    },
    startAfter(...vals) {
      return makeQuery(collectionName, filters, orders, maxLimit, endAtVal, vals);
    },
    select() {
      return this;
    },
    async get() {
      let rows = await fetchCollectionRows(collectionName);
      let items = rows.map(r => ({
        id: r.id,
        data: r.data || {},
        merged: { ...(r.data || {}), __id__: r.id }
      }));

      for (const f of filters) {
        items = items.filter(item => matchesWhere(item.merged, f));
      }

      if (orders.length) {
        items.sort((a, b) => {
          for (const o of orders) {
            const av = getPath(a.merged, o.field);
            const bv = getPath(b.merged, o.field);
            if (av === bv) continue;
            if (av == null) return o.direction === 'desc' ? 1 : -1;
            if (bv == null) return o.direction === 'desc' ? -1 : 1;
            if (av < bv) return o.direction === 'desc' ? 1 : -1;
            if (av > bv) return o.direction === 'desc' ? -1 : 1;
          }
          return 0;
        });
      }

      if (endAtVal != null) {
        const orderField = orders[0]?.field || '__name__';
        items = items.filter(item => {
          const v = getPath(item.merged, orderField);
          if (v == null) return false;
          if (typeof v === 'number' && typeof endAtVal === 'number') return v <= endAtVal;
          return String(v) <= String(endAtVal);
        });
      }

      if (startAfterVal != null && startAfterVal.length) {
        const orderField = orders[0]?.field || '__name__';
        const target = startAfterVal[0];
        const idx = items.findIndex(item => getPath(item.merged, orderField) === target);
        if (idx >= 0) items = items.slice(idx + 1);
      }

      if (maxLimit != null) items = items.slice(0, maxLimit);

      const docs = items.map(item => makeDocSnapshot(makeDocRef(collectionName, item.id), { id: item.id, data: item.data }));
      return {
        docs,
        empty: docs.length === 0,
        size: docs.length,
        forEach(fn) { docs.forEach(fn); }
      };
    }
  };
}

function makeDocRef(collectionName, id) {
  const ref = {
    _isDocRef: true,
    collectionName: String(collectionName),
    id: String(id),
    path: `${collectionName}/${id}`,
    async get() {
      const row = await fetchDocRow(collectionName, id);
      return makeDocSnapshot(ref, row);
    },
    async set(data, options = {}) {
      if (options?.merge) {
        const existing = await fetchDocRow(collectionName, id);
        const merged = deepMerge(existing?.data || {}, data || {});
        await upsertDocs(collectionName, [{ id, data: merged }]);
      } else {
        await upsertDocs(collectionName, [{ id, data: data || {} }]);
      }
    },
    async update(patch) {
      const existing = await fetchDocRow(collectionName, id);
      if (!existing) {
        const err = new Error(`Document ${collectionName}/${id} not found.`);
        err.code = 'not-found';
        throw err;
      }
      const merged = deepMerge(existing.data || {}, patch || {});
      await upsertDocs(collectionName, [{ id, data: merged }]);
    },
    async delete() {
      const qs = new URLSearchParams({
        collection: 'eq.' + collectionName,
        id: 'eq.' + id
      });
      await sbFetch(`${TABLE}?${qs.toString()}`, { method: 'DELETE' });
    }
  };
  return ref;
}

export function createSupabaseFirestore() {
  return {
    _isSupabaseAdapter: true,
    collection(name) {
      const base = makeQuery(String(name));
      return {
        ...base,
        doc(id) {
          return makeDocRef(String(name), String(id));
        }
      };
    },
    doc(fullPath) {
      const [col, ...rest] = String(fullPath || '').split('/');
      return makeDocRef(col, rest.join('/'));
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get(target) {
          return target.get();
        },
        set(ref, data, options) {
          ops.push({ type: 'set', ref, data, options });
          return tx;
        },
        update(ref, patch) {
          ops.push({ type: 'update', ref, patch });
          return tx;
        },
        delete(ref) {
          ops.push({ type: 'delete', ref });
          return tx;
        }
      };
      const result = await fn(tx);
      for (const op of ops) {
        if (op.type === 'set') await op.ref.set(op.data, op.options);
        else if (op.type === 'update') await op.ref.update(op.patch);
        else if (op.type === 'delete') await op.ref.delete();
      }
      return result;
    }
  };
}

function parseReviewTimestamp(value) {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const d = value.toDate();
      return d && Number.isFinite(d.getTime()) ? d.getTime() : 0;
    }
    const sec = typeof value._seconds === 'number' ? value._seconds : (typeof value.seconds === 'number' ? value.seconds : null);
    if (sec !== null) {
      const ns = typeof value._nanoseconds === 'number' ? value._nanoseconds : (typeof value.nanoseconds === 'number' ? value.nanoseconds : 0);
      return sec * 1000 + Math.floor(ns / 1e6);
    }
  }
  return 0;
}

function normalizeTimestampsDeep(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  if (Array.isArray(value)) return value.map(normalizeTimestampsDeep);
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const d = value.toDate();
      return d && Number.isFinite(d.getTime()) ? d.toISOString() : null;
    }
    const keys = Object.keys(value);
    const hasSec = typeof value._seconds === 'number' || typeof value.seconds === 'number';
    if (hasSec && keys.every(k => k === '_seconds' || k === '_nanoseconds' || k === 'seconds' || k === 'nanoseconds')) {
      const ms = parseReviewTimestamp(value);
      return ms ? new Date(ms).toISOString() : null;
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = normalizeTimestampsDeep(v);
    }
    return out;
  }
  return value;
}

function reviewSortTime(r) {
  return (
    parseReviewTimestamp(r?.diciptaPada) ||
    parseReviewTimestamp(r?.timestamp) ||
    parseReviewTimestamp(r?.createdAt) ||
    parseReviewTimestamp(r?.submittedAt) ||
    parseReviewTimestamp(r?.moderatedAt) ||
    0
  );
}

export async function listPublicReviewsFromSupabase() {
  const rows = await fetchCollectionRows('ratings');
  return rows
    .map(r => {
      const data = normalizeTimestampsDeep(r.data || {});
      const sortTime = reviewSortTime(data) || parseReviewTimestamp(r.updated_at);
      return { id: r.id, ...data, _sortTime: sortTime };
    })
    .filter(r => r && r.hidden !== true && r.trashed !== true && r.reportHidden !== true && !['hidden', 'trash', 'rejected', 'pending'].includes(String(r.moderationStatus || '').toLowerCase()))
    .sort((a, b) => (b._sortTime || 0) - (a._sortTime || 0))
    .map(({ _sortTime, ...rest }) => rest);
}

export async function migrateReviewsFromFirestoreToSupabase(firestore) {
  const collections = [
    'ratings',
    'review_pending',
    'review_codes',
    'review_reports',
    'review_edit_grants',
    'review_anonymous_names',
    'config'
  ];
  const counts = {};
  let total = 0;
  for (const name of collections) {
    const snap = await firestore.collection(name).get();
    const docs = snap.docs.map(d => ({ id: d.id, data: normalizeTimestampsDeep(d.data() || {}) }));
    const inserted = await upsertDocs(name, docs);
    counts[name] = inserted;
    total += inserted;
  }
  return { success: true, total, counts };
}
