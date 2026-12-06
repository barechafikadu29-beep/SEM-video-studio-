'use strict';

// Pure, read-only localStorage migration preview.
// No browser globals, storage APIs, network, Supabase, or ID generation.

const POLICY_VERSION = 'sem-local-workspace-preview-v1';
const COLLECTIONS = Object.freeze({
  episodes: Object.freeze({
    cloudTable: 'sem_scripts',
    allowed: new Set(['id', 'title', 'category', 'language', 'format', 'status', 'body', 'created']),
    required: ['id', 'title'],
    types: { title: 'string', category: 'string', language: 'string', format: 'string', status: 'string', body: 'string', created: 'string' },
    cloudFields: [['title', 'title'], ['category', 'category'], ['language', 'language'], ['format', 'format'], ['status', 'status'], ['body', 'script_text']]
  }),
  plans: Object.freeze({
    cloudTable: 'sem_content_plans',
    allowed: new Set(['id', 'title', 'date', 'platform', 'language', 'status', 'notes']),
    required: ['id', 'title'],
    types: { title: 'string', date: 'string', platform: 'string', language: 'string', status: 'string', notes: 'string' },
    cloudFields: [['title', 'title'], ['platform', 'platform'], ['language', 'language'], ['date', 'planned_date'], ['status', 'status'], ['notes', 'notes']]
  }),
  media: Object.freeze({
    cloudTable: 'sem_media_assets',
    allowed: new Set(['id', 'title', 'url', 'language', 'type', 'notes']),
    required: ['id', 'title'],
    types: { title: 'string', url: 'string', language: 'string', type: 'string', notes: 'string' },
    cloudFields: [['title', 'title'], ['type', 'media_type'], ['language', 'language'], ['url', 'file_url'], ['notes', 'notes']]
  })
});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function plainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertJson(value, path = '$', seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(path + ' contains a non-finite number');
    return;
  }
  if (typeof value !== 'object') throw new TypeError(path + ' is not JSON data');
  if (seen.has(value)) throw new TypeError(path + ' contains a cycle');
  seen.add(value);
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) throw new TypeError(path + ' has an unexpected array prototype');
    const keys = Reflect.ownKeys(value);
    for (let i = 0; i < value.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) throw new TypeError(path + ' contains a sparse array');
      const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) throw new TypeError(path + ' contains an accessor');
      assertJson(descriptor.value, path + '[' + i + ']', seen);
    }
    for (const key of keys) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length) {
        throw new TypeError(path + ' contains an unexpected array property');
      }
    }
  } else {
    if (!plainObject(value)) throw new TypeError(path + ' must be a plain object');
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') throw new TypeError(path + ' contains a symbol key');
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) throw new TypeError(path + '.' + key + ' is an accessor');
      assertJson(descriptor.value, path + '.' + key, seen);
    }
  }
  seen.delete(value);
}

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function classifyId(value, present) {
  if (!present) return 'missing';
  if (typeof value !== 'string') return 'malformed';
  if (!value.trim()) return 'malformed';
  if (UUID_RE.test(value)) return 'uuid';
  if (/^SEM\d+$/i.test(value)) return 'legacy_sem_id';
  if (/^(?:ep|p|m)\d+$/i.test(value)) return 'legacy_timestamp_id';
  return 'other_string';
}

function sourceKeyKind(key) {
  if (key === 'semStudioV1') return { kind: 'global', account: null };
  if (key === 'semStudioV1:owner') return { kind: 'owner', account: null };
  const archive = /^semStudioV1:legacyArchive:([^:]+)$/.exec(key);
  if (archive) return { kind: 'archive', account: archive[1] };
  const scoped = /^semStudioV1:([^:]+)$/.exec(key);
  if (scoped) return { kind: 'scoped', account: scoped[1] };
  return { kind: 'other', account: null };
}

function accountClass(kind, account, activeAccountId) {
  if (kind === 'global') return 'unclaimed_legacy';
  if (kind === 'owner') return 'not_applicable';
  if (kind === 'archive') return account === activeAccountId ? 'archived_candidate' : 'other_account_candidate';
  if (kind === 'scoped') return account === activeAccountId ? 'account_scoped_candidate' : 'other_account_candidate';
  return 'not_applicable';
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (plainObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}

function projectLocal(row, collection) {
  const spec = COLLECTIONS[collection];
  const out = {};
  for (const [localField] of spec.cloudFields) {
    if (own(row, localField)) out[localField] = row[localField];
  }
  return out;
}

function projectCloud(row, collection) {
  const spec = COLLECTIONS[collection];
  const out = {};
  for (const [localField, cloudField] of spec.cloudFields) {
    if (own(row, cloudField)) out[localField] = row[cloudField];
  }
  return out;
}

function comparePayload(localRow, cloudRow, collection) {
  return JSON.stringify(canonical(projectLocal(localRow, collection))) ===
    JSON.stringify(canonical(projectCloud(cloudRow, collection)));
}

function validateRecord(row, collection) {
  if (!plainObject(row)) return { status: 'invalid_record_shape', unknownFields: [], reasons: ['record_not_plain_object'] };
  const spec = COLLECTIONS[collection];
  const reasons = [];
  for (const field of spec.required) {
    if (!own(row, field)) reasons.push('missing_' + field);
    else if (field === 'id' && (typeof row.id !== 'string' || !row.id.trim())) reasons.push('invalid_id');
    else if (field === 'title' && (typeof row.title !== 'string' || !row.title.trim())) reasons.push('invalid_title');
  }
  for (const [field, type] of Object.entries(spec.types)) {
    if (own(row, field) && row[field] !== null && typeof row[field] !== type) reasons.push('invalid_' + field + '_type');
  }
  if (collection === 'episodes' && own(row, 'status') && !['Draft', 'Needs review', 'Approved'].includes(row.status)) reasons.push('invalid_status');
  if (collection === 'plans' && own(row, 'date') && row.date !== null && row.date !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) reasons.push('invalid_date');
  if (collection === 'media' && own(row, 'type') && row.type !== null && !['Video', 'Thumbnail', 'Audio', 'Image', 'Document'].includes(row.type)) reasons.push('unknown_media_type');
  const unknownFields = Object.keys(row).filter(key => !spec.allowed.has(key)).sort();
  if (reasons.length) return { status: 'invalid_field_type', unknownFields, reasons };
  return { status: unknownFields.length ? 'valid_with_unknown_fields' : 'valid', unknownFields, reasons: [] };
}

function validateCloudSnapshot(snapshot) {
  if (!plainObject(snapshot)) throw new TypeError('cloudSnapshot must be a plain object');
  const expected = ['sem_scripts', 'sem_content_plans', 'sem_media_assets'];
  for (const key of expected) {
    if (!Array.isArray(snapshot[key])) throw new TypeError('cloudSnapshot.' + key + ' must be an array');
    for (let i = 0; i < snapshot[key].length; i++) {
      const row = snapshot[key][i];
      if (!plainObject(row) || typeof row.id !== 'string' || !UUID_RE.test(row.id)) {
        throw new TypeError('cloudSnapshot.' + key + '[' + i + '] has an invalid identity');
      }
    }
  }
}

function previewLocalWorkspaceMigration(input) {
  if (!plainObject(input)) throw new TypeError('input must be a plain object');
  assertJson(input);
  if (input.policyVersion !== POLICY_VERSION) throw new TypeError('unsupported policyVersion');
  if (!Array.isArray(input.storageEntries)) throw new TypeError('storageEntries must be an array');
  if (input.activeAccountId !== undefined && (typeof input.activeAccountId !== 'string' || !input.activeAccountId.trim())) {
    throw new TypeError('activeAccountId must be a non-empty string when supplied');
  }
  if (input.cloudSnapshot !== undefined && input.cloudSnapshot !== null) validateCloudSnapshot(input.cloudSnapshot);

  const activeAccountId = input.activeAccountId || null;
  const sources = [];
  const records = [];
  const issues = [];
  const seenKeys = new Set();
  let ownerMarker = null;
  let blocked = false;
  let review = false;

  for (let sourceIndex = 0; sourceIndex < input.storageEntries.length; sourceIndex++) {
    const entry = input.storageEntries[sourceIndex];
    if (!plainObject(entry) || typeof entry.key !== 'string' || typeof entry.rawValue !== 'string') {
      throw new TypeError('storageEntries[' + sourceIndex + '] must contain string key and rawValue');
    }
    if (seenKeys.has(entry.key)) {
      blocked = true;
      issues.push({ code: 'duplicate_storage_key', sourceIndex, keyName: entry.key });
    }
    seenKeys.add(entry.key);
    const keyInfo = sourceKeyKind(entry.key);
    if (keyInfo.kind === 'other') continue;
    const source = {
      sourceIndex,
      keyName: entry.key,
      characterCount: entry.rawValue.length,
      accountClassification: accountClass(keyInfo.kind, keyInfo.account, activeAccountId),
      parseStatus: keyInfo.kind === 'owner' ? 'not_applicable' : 'not_parsed',
      collectionCounts: { episodes: 0, plans: 0, media: 0 },
      validationCounts: { valid: 0, valid_with_unknown_fields: 0, missing_required_fields: 0, invalid_field_type: 0, invalid_record_shape: 0 }
    };
    sources.push(source);
    if (keyInfo.kind === 'owner') {
      ownerMarker = entry.rawValue;
      source.parseStatus = 'owner_marker_unverified';
      continue;
    }
    let workspace;
    try {
      workspace = JSON.parse(entry.rawValue);
    } catch (_) {
      source.parseStatus = 'unparseable_json';
      blocked = true;
      issues.push({ code: 'unparseable_json', sourceIndex, keyName: entry.key });
      continue;
    }
    source.parseStatus = 'parsed';
    if (!plainObject(workspace)) {
      source.parseStatus = 'invalid_workspace_shape';
      blocked = true;
      issues.push({ code: 'invalid_workspace_shape', sourceIndex, keyName: entry.key });
      continue;
    }
    let validCollections = true;
    for (const collection of Object.keys(COLLECTIONS)) {
      if (!Array.isArray(workspace[collection])) {
        validCollections = false;
        source.parseStatus = 'invalid_collection_shape';
        issues.push({ code: own(workspace, collection) ? 'invalid_collection_shape' : 'missing_collection', sourceIndex, keyName: entry.key, collection });
        continue;
      }
      source.collectionCounts[collection] = workspace[collection].length;
      for (let rowIndex = 0; rowIndex < workspace[collection].length; rowIndex++) {
        const row = workspace[collection][rowIndex];
        const validation = validateRecord(row, collection);
        source.validationCounts[validation.status] = (source.validationCounts[validation.status] || 0) + 1;
        const idPresent = plainObject(row) && own(row, 'id');
        const idValue = idPresent ? row.id : undefined;
        const idClassification = classifyId(idValue, idPresent);
        const record = {
          sourceIndex,
          keyName: entry.key,
          accountClassification: source.accountClassification,
          collection,
          rowIndex,
          id: typeof idValue === 'string' ? idValue : null,
          idClassification,
          validation: validation.status,
          unknownFields: validation.unknownFields,
          reasons: validation.reasons,
          duplicateRefs: [],
          cloudMatch: input.cloudSnapshot ? 'not_matched' : 'not_checked'
        };
        records.push(record);
        if (validation.status !== 'valid') review = true;
        if (validation.status === 'invalid_field_type' || validation.status === 'invalid_record_shape') {
          issues.push({ code: validation.status, sourceIndex, keyName: entry.key, collection, rowIndex });
        }
        if (idClassification === 'missing' || idClassification === 'malformed') {
          blocked = true;
          issues.push({ code: 'invalid_identity', sourceIndex, keyName: entry.key, collection, rowIndex });
        } else if (idClassification !== 'uuid') review = true;
      }
    }
    if (!validCollections) {
      blocked = true;
      source.parseStatus = 'invalid_collection_shape';
    }
    if (source.accountClassification === 'other_account_candidate' || source.accountClassification === 'unclaimed_legacy' || source.accountClassification === 'archived_candidate' || source.accountClassification === 'account_scoped_candidate') review = true;
  }

  if (ownerMarker !== null && activeAccountId && ownerMarker !== activeAccountId) {
    blocked = true;
    issues.push({ code: 'owner_marker_mismatch', ownerMarkerMismatch: true });
    for (const source of sources) {
      if (source.keyName === 'semStudioV1') {
        source.accountClassification = 'ownership_ambiguous';
        for (const record of records) {
          if (record.sourceIndex === source.sourceIndex) record.accountClassification = 'ownership_ambiguous';
        }
      }
    }
  }

  const duplicateMap = new Map();
  const crossCollectionMap = new Map();
  for (const record of records) {
    if (!record.id || record.idClassification === 'missing' || record.idClassification === 'malformed') continue;
    const idKey = record.idClassification === 'uuid' ? record.id.toLowerCase() : record.id;
    const collectionKey = record.collection + '|' + idKey;
    const globalKey = idKey;
    if (!duplicateMap.has(collectionKey)) duplicateMap.set(collectionKey, []);
    duplicateMap.get(collectionKey).push(record);
    if (!crossCollectionMap.has(globalKey)) crossCollectionMap.set(globalKey, new Set());
    crossCollectionMap.get(globalKey).add(record.collection);
  }
  for (const group of duplicateMap.values()) {
    if (group.length > 1) {
      review = true;
      for (const record of group) {
        record.duplicateRefs = group.filter(other => other !== record).map(other => ({
          sourceIndex: other.sourceIndex, collection: other.collection, rowIndex: other.rowIndex
        }));
      }
    }
  }
  for (const [id, collections] of crossCollectionMap) {
    if (collections.size > 1) {
      review = true;
      issues.push({ code: 'cross_collection_id_collision', id, collections: Array.from(collections).sort() });
    }
  }

  const cloudRows = input.cloudSnapshot ? {
    episodes: input.cloudSnapshot.sem_scripts,
    plans: input.cloudSnapshot.sem_content_plans,
    media: input.cloudSnapshot.sem_media_assets
  } : null;
  const matchedCloud = new Set();
  if (cloudRows) {
    const cloudMaps = {};
    for (const collection of Object.keys(COLLECTIONS)) {
      cloudMaps[collection] = new Map();
      for (const row of cloudRows[collection]) {
        const key = row.id.toLowerCase();
        if (cloudMaps[collection].has(key)) {
          blocked = true;
          issues.push({ code: 'duplicate_cloud_identity', collection, id: row.id });
        }
        cloudMaps[collection].set(key, row);
      }
    }
    for (const record of records) {
      if (record.idClassification !== 'uuid' || !record.id) {
        record.cloudMatch = 'invalid_identity';
        continue;
      }
      if (record.validation === 'missing_required_fields' || record.validation === 'invalid_field_type' ||
          record.validation === 'invalid_record_shape') {
        record.cloudMatch = 'not_checked';
        continue;
      }
      const cloudRow = cloudMaps[record.collection].get(record.id.toLowerCase());
      if (!cloudRow) {
        record.cloudMatch = 'local_only';
        continue;
      }
      matchedCloud.add(record.collection + '|' + record.id.toLowerCase());
      const sourceWorkspace = JSON.parse(input.storageEntries[record.sourceIndex].rawValue);
      const localRow = sourceWorkspace[record.collection][record.rowIndex];
      record.cloudMatch = comparePayload(localRow, cloudRow, record.collection) ? 'same_id_same_payload' : 'same_id_different_payload';
      if (record.cloudMatch === 'same_id_different_payload') review = true;
    }
  }

  const cloudOnly = [];
  if (cloudRows) {
    for (const collection of Object.keys(COLLECTIONS)) {
      for (const row of cloudRows[collection]) {
        if (!matchedCloud.has(collection + '|' + row.id.toLowerCase())) {
          cloudOnly.push({ collection, id: row.id });
        }
      }
    }
  }

  const collectionTotals = { episodes: 0, plans: 0, media: 0 };
  const idCounts = { uuid: 0, legacy_sem_id: 0, legacy_timestamp_id: 0, missing: 0, malformed: 0, other_string: 0 };
  for (const record of records) {
    collectionTotals[record.collection]++;
    idCounts[record.idClassification]++;
  }
  if (!sources.some(source => source.parseStatus === 'parsed')) {
    blocked = true;
    issues.push({ code: 'no_valid_workspace_source' });
  }
  const readiness = blocked ? 'blocked' : review ? 'review_required' : 'preview_only';
  return {
    policyVersion: POLICY_VERSION,
    activeAccountId,
    sources,
    ownerMarkerPresent: ownerMarker !== null,
    collectionTotals,
    idCounts,
    records,
    cloudOnly,
    issues,
    migrationReadiness: readiness,
    previewOnly: true,
    writesPerformed: false,
    networkRequestsPerformed: false,
    idsGenerated: 0,
    conflictsAutomaticallyResolved: 0
  };
}

module.exports = { previewLocalWorkspaceMigration, POLICY_VERSION };
