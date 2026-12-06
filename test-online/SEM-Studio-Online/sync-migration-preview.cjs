'use strict';

// Pure, read-only workspace migration preview. This module intentionally has
// no browser, storage, authentication, Supabase, or network dependencies.

const COLLECTIONS = Object.freeze({
  episodes: Object.freeze({ cloudTable: 'sem_scripts', required: ['id', 'title', 'category', 'language', 'format', 'status', 'body', 'created'] }),
  plans: Object.freeze({ cloudTable: 'sem_content_plans', required: ['id', 'title', 'date', 'platform', 'language'] }),
  media: Object.freeze({ cloudTable: 'sem_media_assets', required: ['id', 'title', 'url', 'language', 'type'] })
});
const KEYS = Object.freeze({
  global: 'semStudioV1',
  owner: 'semStudioV1:owner',
  scopedPrefix: 'semStudioV1:',
  archivePrefix: 'semStudioV1:legacyArchive:'
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneStrict(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('input contains a non-finite number');
    return value;
  }
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) throw new TypeError('input arrays must be plain arrays');
    if (seen.has(value)) throw new TypeError('input contains a cycle');
    seen.add(value);
    const keys = Reflect.ownKeys(value);
    if (keys.some(k => typeof k === 'symbol')) throw new TypeError('input contains symbol keys');
    for (const key of keys) {
      if (key === 'length') continue;
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || String(index) !== key || index >= value.length) {
        throw new TypeError('input arrays contain extra properties');
      }
    }
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !d.enumerable || !Object.prototype.hasOwnProperty.call(d, 'value')) {
        throw new TypeError('input arrays must be dense data arrays');
      }
      out.push(cloneStrict(d.value, seen));
    }
    seen.delete(value);
    return out;
  }
  if (!isPlainRecord(value)) throw new TypeError('input must contain plain JSON objects');
  if (seen.has(value)) throw new TypeError('input contains a cycle');
  seen.add(value);
  const out = {};
  const keys = Reflect.ownKeys(value);
  if (keys.some(k => typeof k === 'symbol')) throw new TypeError('input contains symbol keys');
  for (const key of keys.sort()) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !d.enumerable || !Object.prototype.hasOwnProperty.call(d, 'value')) {
      throw new TypeError('input object fields must be enumerable data properties');
    }
    if (d.value === undefined) throw new TypeError('input contains undefined');
    Object.defineProperty(out, key, {
      value: cloneStrict(d.value, seen), enumerable: true, configurable: true, writable: true
    });
  }
  seen.delete(value);
  return out;
}

function idClass(value, collection) {
  if (value === undefined || value === null || value === '') return 'missing';
  if (typeof value !== 'string') return 'malformed';
  if (UUID.test(value)) return 'uuid';
  if (/^SEM\d+$/i.test(value)) return 'legacy_sem_id';
  const prefix = collection === 'episodes' ? 'ep' : collection === 'plans' ? 'p' : 'm';
  if (new RegExp('^' + prefix + '\\d+(?:-.+)?$', 'i').test(value)) return 'legacy_timestamp_id';
  if (value.trim() !== value || /[\u0000-\u001f]/.test(value)) return 'malformed';
  return 'other_string';
}

function ownerClaim(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'string') return parsed;
    if (isPlainRecord(parsed)) {
      if (typeof parsed.userId === 'string') return parsed.userId;
      if (typeof parsed.user_id === 'string') return parsed.user_id;
    }
  } catch { /* Treat a plain legacy marker as an opaque claim. */ }
  return raw;
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (isPlainRecord(value)) {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function localCloudPayload(local, collection) {
  if (collection === 'episodes') {
    return [
      ['title', local.title],
      ['category', local.category || null],
      ['language', local.language || 'English'],
      ['format', local.format || '9:16'],
      ['script_text', local.body || ''],
      ['status', local.status || 'Draft']
    ];
  }
  if (collection === 'plans') {
    return [
      ['title', local.title],
      ['platform', local.platform || null],
      ['language', local.language || null],
      ['planned_date', local.date || null],
      ['status', local.status || 'Idea'],
      ['notes', local.notes || '']
    ];
  }
  return [
    ['title', local.title],
    ['media_type', local.type || null],
    ['language', local.language || null],
    ['file_url', local.url || null],
    ['notes', local.notes || '']
  ];
}

function remoteCloudPayload(remote, collection) {
  const fields = collection === 'episodes'
    ? ['title', 'category', 'language', 'format', 'script_text', 'status']
    : collection === 'plans'
      ? ['title', 'platform', 'language', 'planned_date', 'status', 'notes']
      : ['title', 'media_type', 'language', 'file_url', 'notes'];
  // Presence is represented separately so an omitted field is not confused
  // with an explicit SQL NULL.
  return fields.map(field => [field, Object.prototype.hasOwnProperty.call(remote, field),
    Object.prototype.hasOwnProperty.call(remote, field) ? remote[field] : null]);
}

function payloadStatus(local, remote, collection) {
  const localPairs = localCloudPayload(local, collection).map(([field, value]) => [field, true, value]);
  const remotePairs = remoteCloudPayload(remote, collection);
  return canonical(localPairs) === canonical(remotePairs)
    ? 'same_id_same_payload'
    : 'same_id_different_payload';
}

function sourceKind(key, activeAccountId) {
  if (key === KEYS.global) return { kind: 'unclaimed_legacy', accountClaim: null };
  if (key === KEYS.owner) return { kind: 'owner_marker', accountClaim: null };
  if (key.startsWith(KEYS.archivePrefix)) {
    const suffix = key.slice(KEYS.archivePrefix.length);
    return suffix && !suffix.includes(':')
      ? { kind: 'archived_candidate', accountClaim: suffix }
      : { kind: 'ownership_ambiguous', accountClaim: suffix || null };
  }
  if (key.startsWith(KEYS.scopedPrefix)) {
    const suffix = key.slice(KEYS.scopedPrefix.length);
    if (!suffix || suffix.includes(':')) return { kind: 'ownership_ambiguous', accountClaim: suffix || null };
    return {
      kind: activeAccountId ? (suffix === activeAccountId ? 'account_scoped_candidate' : 'other_account_candidate') : 'ownership_ambiguous',
      accountClaim: suffix
    };
  }
  return { kind: 'ignored', accountClaim: null };
}

function summarizeCollection(workspace, collection, sourceKey, sourceReport, recordReports, idIndex) {
  if (!Object.prototype.hasOwnProperty.call(workspace, collection)) {
    sourceReport.issues.push({ code: 'missing_collection', collection });
    return;
  }
  const rows = workspace[collection];
  if (!Array.isArray(rows)) {
    sourceReport.issues.push({ code: 'invalid_collection_shape', collection });
    return;
  }
  sourceReport.collections[collection] = { total: rows.length, valid: 0, invalid: 0 };
  rows.forEach((row, index) => {
    const report = {
      sourceKey, collection, index, id: null, idType: 'missing',
      validation: 'valid', unknownFields: [], duplicateGroup: null, cloudMatch: 'not_checked'
    };
    if (!isPlainRecord(row)) {
      report.validation = 'invalid_record_shape';
      sourceReport.collections[collection].invalid += 1;
      recordReports.push(report);
      return;
    }
    const id = Object.prototype.hasOwnProperty.call(row, 'id') ? row.id : undefined;
    report.id = id === undefined ? null : id;
    report.idType = idClass(id, collection);
    const required = COLLECTIONS[collection].required;
    const missing = required.filter(field => !Object.prototype.hasOwnProperty.call(row, field));
    const wrong = required.filter(field => Object.prototype.hasOwnProperty.call(row, field) &&
      typeof row[field] !== 'string');
    const empty = required.filter(field => typeof row[field] === 'string' && row[field].length === 0);
    if (missing.length) {
      report.validation = 'missing_required_fields';
      report.missingFields = missing;
    } else if (wrong.length) {
      report.validation = 'invalid_field_type';
      report.invalidFields = wrong;
    } else if (empty.length) {
      report.validation = 'valid_with_empty_fields';
      report.emptyFields = empty;
    }
    const known = new Set([...required, ...(collection === 'plans' ? ['status', 'notes'] : collection === 'media' ? ['notes'] : [])]);
    report.unknownFields = Object.keys(row).filter(k => !known.has(k)).sort();
    if (report.validation === 'valid' && report.unknownFields.length) report.validation = 'valid_with_unknown_fields';
    if (report.validation === 'valid' || report.validation === 'valid_with_unknown_fields' || report.validation === 'valid_with_empty_fields') {
      sourceReport.collections[collection].valid += 1;
    } else {
      sourceReport.collections[collection].invalid += 1;
    }
    if (typeof id === 'string' && id.length) {
      const identityId = report.idType === 'uuid' ? id.toLowerCase() : id;
      const key = collection + '\\u0000' + identityId;
      if (!idIndex.has(key)) idIndex.set(key, []);
      idIndex.get(key).push(report);
    }
    recordReports.push(report);
  });
}

function previewWorkspaceMigration({ storageEntries, activeAccountId = null, cloudSnapshot = null, policyVersion }) {
  if (typeof policyVersion !== 'string' || !policyVersion.trim()) throw new TypeError('policyVersion is required');
  const entries = cloneStrict(storageEntries);
  if (!Array.isArray(entries)) throw new TypeError('storageEntries must be an array');
  if (activeAccountId !== null && (typeof activeAccountId !== 'string' || !activeAccountId.trim())) {
    throw new TypeError('activeAccountId must be null or a non-empty string');
  }
  const accountId = activeAccountId;
  const cloud = cloudSnapshot === null ? null : cloneStrict(cloudSnapshot);
  if (cloud !== null && !isPlainRecord(cloud)) throw new TypeError('cloudSnapshot must be a plain object');

  const entryMap = new Map();
  for (const entry of entries) {
    if (!isPlainRecord(entry) || typeof entry.key !== 'string' || typeof entry.value !== 'string') {
      throw new TypeError('each storage entry must contain string key and value fields');
    }
    if (entryMap.has(entry.key)) throw new TypeError('duplicate storage key: ' + entry.key);
    entryMap.set(entry.key, entry.value);
  }

  const markerClaim = entryMap.has(KEYS.owner) ? ownerClaim(entryMap.get(KEYS.owner)) : null;
  const sourceReports = [];
  const records = [];
  let blocking = false;
  let review = false;
  const recognized = [...entryMap.keys()].filter(k =>
    k === KEYS.global || k === KEYS.owner ||
    (k.startsWith(KEYS.scopedPrefix) && !k.startsWith(KEYS.archivePrefix)));
  // Include archives separately; they are intentionally never merged into a live workspace.
  for (const key of entryMap.keys()) if (key.startsWith(KEYS.archivePrefix)) recognized.push(key);

  for (const key of recognized) {
    if (key === KEYS.owner) {
      sourceReports.push({ key, characterCount: entryMap.get(key).length, ownership: { kind: 'owner_marker', accountClaim: markerClaim, verified: false }, status: 'metadata_only', issues: [], collections: {} });
      continue;
    }
    const classification = sourceKind(key, accountId);
    const source = {
      key, characterCount: entryMap.get(key).length,
      ownership: { ...classification, verified: false }, status: 'parsed',
      issues: [], collections: {}
    };
    if (markerClaim && key === KEYS.global && accountId && markerClaim !== accountId) {
      source.ownership = { kind: 'ownership_ambiguous', accountClaim: markerClaim, verified: false };
      source.issues.push({ code: 'owner_marker_conflicts_with_active_account' });
    }
    let parsed;
    try { parsed = cloneStrict(JSON.parse(entryMap.get(key))); }
    catch (error) {
      source.status = 'unparseable_json';
      source.issues.push({ code: 'unparseable_json', message: error instanceof SyntaxError ? 'Stored value is not valid JSON' : 'Stored value is not safe plain JSON' });
      sourceReports.push(source);
      blocking = true;
      continue;
    }
    if (!isPlainRecord(parsed)) {
      source.status = 'invalid_workspace_shape';
      source.issues.push({ code: 'invalid_workspace_shape' });
      sourceReports.push(source);
      blocking = true;
      continue;
    }
    const localIds = new Map();
    for (const collection of Object.keys(COLLECTIONS)) {
      summarizeCollection(parsed, collection, key, source, records, localIds);
      if (source.issues.some(x => x.code === 'invalid_collection_shape' || x.code === 'missing_collection')) blocking = true;
    }
    for (const [identity, refs] of localIds) {
      if (refs.length > 1) {
        const group = key + ':' + identity;
        refs.forEach(ref => { ref.duplicateGroup = group; });
        source.issues.push({ code: 'duplicate_id_within_collection', collection: refs[0].collection, id: refs[0].id, count: refs.length });
        review = true;
      }
    }
    if (source.ownership.kind === 'ownership_ambiguous') blocking = true;
    if (source.ownership.kind === 'other_account_candidate' || source.ownership.kind === 'unclaimed_legacy' || source.ownership.kind === 'archived_candidate') review = true;
    if (records.some(r => r.sourceKey === key && (r.idType === 'legacy_sem_id' || r.idType === 'legacy_timestamp_id' || r.idType === 'other_string' || r.validation !== 'valid'))) review = true;
    sourceReports.push(source);
  }

  // Cross-collection/source collisions are diagnostic only; never deduplicate.
  const cross = new Map();
  for (const record of records) {
    if (typeof record.id !== 'string' || !record.id) continue;
    const k = record.id.toLowerCase();
    if (!cross.has(k)) cross.set(k, []);
    cross.get(k).push(record);
  }
  for (const [id, refs] of cross) {
    const scopes = new Set(refs.map(r => r.collection + '|' + r.sourceKey));
    if (scopes.size > 1) {
      const group = 'cross:' + id;
      refs.forEach(r => { r.duplicateGroup = r.duplicateGroup || group; });
      review = true;
    }
  }

  const cloudSeen = new Map();
  if (cloud !== null) {
    for (const [collection, config] of Object.entries(COLLECTIONS)) {
      const rows = cloud[config.cloudTable];
      if (!Array.isArray(rows)) throw new TypeError('cloud snapshot must include an array for ' + config.cloudTable);
      for (const row of rows) {
        if (!isPlainRecord(row) || typeof row.id !== 'string' || !UUID.test(row.id)) continue;
        const key = collection + '\u0000' + row.id.toLowerCase();
        if (!cloudSeen.has(key)) cloudSeen.set(key, []);
        cloudSeen.get(key).push(row);
      }
    }
    for (const record of records) {
      if (record.idType !== 'uuid') { record.cloudMatch = 'invalid_identity'; continue; }
      const key = record.collection + '\u0000' + record.id.toLowerCase();
      const matches = cloudSeen.get(key) || [];
      if (!matches.length) record.cloudMatch = 'local_only';
      else if (matches.length > 1) record.cloudMatch = 'same_id_different_payload';
      else record.cloudMatch = payloadStatus(
        // Compare using the active app's exact local-to-cloud field mapping and defaults.
        findRecord(entries, record.sourceKey, record.collection, record.index),
        matches[0],
        record.collection
      );
    }
    for (const [key, rows] of cloudSeen) {
      const [collection, id] = key.split('\u0000');
      if (!records.some(r => r.collection === collection && typeof r.id === 'string' && r.id.toLowerCase() === id)) {
        for (const row of rows) {
          records.push({ sourceKey: null, collection, index: null, id: row.id, idType: 'uuid', validation: 'cloud_only', unknownFields: [], duplicateGroup: null, cloudMatch: 'cloud_only' });
        }
      }
    }
  }

  const totals = { sources: sourceReports.length, records: records.length, valid: 0, invalid: 0, cloudMatches: {} };
  for (const record of records) {
    if (record.validation === 'valid' || record.validation === 'valid_with_unknown_fields' || record.validation === 'valid_with_empty_fields') totals.valid += 1;
    else if (record.validation !== 'cloud_only') totals.invalid += 1;
    totals.cloudMatches[record.cloudMatch] = (totals.cloudMatches[record.cloudMatch] || 0) + 1;
  }
  const readiness = blocking ? 'blocked' : review ? 'review_required' : 'preview_only';
  return {
    policyVersion, previewOnly: true, migrationReadiness: readiness,
    notice: 'Preview only — no data has been moved or changed.',
    activeAccountId: accountId,
    ignoredStorageKeyCount: [...entryMap.keys()].filter(k => !recognized.includes(k)).length,
    sources: sourceReports,
    records,
    totals,
    warnings: [
      ...(markerClaim ? [{ code: 'owner_marker_unverified', accountClaim: markerClaim }] : []),
      ...(cloud === null ? [{ code: 'cloud_snapshot_not_supplied' }] : []),
      ...(records.some(r => r.cloudMatch === 'same_id_different_payload') ? [{ code: 'cloud_payload_conflicts_require_human_review' }] : [])
    ],
    sideEffects: { localStorageWrites: 0, indexedDbWrites: 0, networkRequests: 0 }
  };
}

function findRecord(entries, sourceKey, collection, index) {
  const entry = entries.find(x => x.key === sourceKey);
  if (!entry) return null;
  const parsed = JSON.parse(entry.value);
  const row = parsed && Array.isArray(parsed[collection]) ? parsed[collection][index] : null;
  return row === undefined ? null : row;
}

module.exports = { previewWorkspaceMigration, COLLECTIONS, KEYS };
