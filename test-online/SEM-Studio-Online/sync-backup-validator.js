(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SEMBackupValidator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMAS = {
    episodes: {
      required: ['title'],
      strings: { id: 256, title: 500, category: 120, language: 80, format: 80, status: 80, body: 1000000, created: 80 }
    },
    plans: {
      required: ['title'],
      strings: { id: 256, title: 500, date: 40, platform: 120, language: 80, status: 80, notes: 1000000 }
    },
    media: {
      required: ['title'],
      strings: { id: 256, title: 500, url: 4096, language: 80, type: 80, notes: 1000000 }
    }
  };

  function fail(message) {
    const error = new Error(message);
    error.name = 'SEMBackupValidationError';
    throw error;
  }

  function isPlainRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function cloneSafeExtra(value, depth) {
    if (depth > 8) fail('A backup record contains nested data that is too deep.');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      if (value.length > 1000000) fail('A backup field is too long.');
      return value;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) fail('A backup field contains an invalid number.');
      return value;
    }
    if (Array.isArray(value)) {
      if (value.length > 5000) fail('A backup field contains too many items.');
      return value.map(item => cloneSafeExtra(item, depth + 1));
    }
    if (!isPlainRecord(value)) fail('A backup field contains an invalid object.');
    const keys = Object.keys(value);
    if (keys.length > 100) fail('A backup record contains too many fields.');
    const copy = {};
    for (const key of keys) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
        fail('A backup record contains a prohibited field name.');
      }
      Object.defineProperty(copy, key, {
        value: cloneSafeExtra(value[key], depth + 1),
        enumerable: true, writable: true, configurable: true
      });
    }
    return copy;
  }

  function validateBackup(input) {
    if (!isPlainRecord(input)) fail('The backup must be a JSON object.');
    const topKeys = Object.keys(input).sort();
    const expectedTopKeys = ['episodes', 'media', 'plans'];
    if (topKeys.length !== expectedTopKeys.length || topKeys.some((key, i) => key !== expectedTopKeys[i])) {
      fail('This file is not a supported SEM Studio workspace backup.');
    }

    const result = {};
    for (const groupName of Object.keys(SCHEMAS)) {
      const rows = input[groupName];
      if (!Array.isArray(rows)) fail('The backup contains an invalid ' + groupName + ' collection.');
      if (rows.length > 5000) fail('The backup contains too many ' + groupName + ' records.');
      const schema = SCHEMAS[groupName];
      const seenIds = new Set();
      result[groupName] = rows.map((row, index) => {
        if (!isPlainRecord(row)) fail('Invalid ' + groupName + ' record at position ' + (index + 1) + '.');
        const keys = Object.keys(row);
        if (keys.length > 100) fail('A backup record contains too many fields.');
        const copy = {};
        for (const key of keys) {
          if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
            fail('A backup record contains a prohibited field name.');
          }
          const value = row[key];
          if (Object.prototype.hasOwnProperty.call(schema.strings, key)) {
            if (typeof value !== 'string') fail('Field "' + key + '" must be text in ' + groupName + ' record ' + (index + 1) + '.');
            if (value.length > schema.strings[key]) fail('Field "' + key + '" is too long in ' + groupName + ' record ' + (index + 1) + '.');
            Object.defineProperty(copy, key, { value, enumerable: true, writable: true, configurable: true });
          } else {
            Object.defineProperty(copy, key, {
              value: cloneSafeExtra(value, 0), enumerable: true, writable: true, configurable: true
            });
          }
        }
        for (const field of schema.required) {
          if (typeof row[field] !== 'string' || !row[field].trim()) {
            fail('A title is required for every ' + groupName + ' record. No workspace data was changed.');
          }
        }
        if (Object.prototype.hasOwnProperty.call(row, 'id')) {
          if (!row.id.trim()) fail('Record IDs cannot be empty.');
          if (seenIds.has(row.id)) fail('Duplicate record ID in ' + groupName + '. No workspace data was changed.');
          seenIds.add(row.id);
        }
        return copy;
      });
    }
    return result;
  }

  return Object.freeze({ validateBackup });
});
