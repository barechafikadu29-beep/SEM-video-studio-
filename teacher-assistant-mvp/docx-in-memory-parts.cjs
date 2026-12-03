'use strict';

// Reads selected DOCX package parts into bounded in-memory buffers.
// No filesystem access, extraction, XML parsing, or relationship traversal.
const { inflateRawSync } = require('node:zlib');
const { preflightDocxZip, DEFAULT_LIMITS } = require('./docx-zip-preflight.cjs');

const READER_DEFAULTS = Object.freeze({
  maxRequestedParts: 64,
  maxPartBytes: DEFAULT_LIMITS.maxEntryUncompressedBytes,
  maxTotalBytes: DEFAULT_LIMITS.maxTotalUncompressedBytes
});

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) {
      value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validatePartName(name) {
  if (typeof name !== 'string' || !name || name.length > 1024 ||
      name.startsWith('/') || name.endsWith('/') || name.includes('\\') ||
      name.includes('\\u0000') || name.includes('%') || name.includes(':') ||
      name.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    fail('INVALID_DOCX_PART_NAME', 'Requested DOCX part name is not a canonical package path.');
  }
}

function readDocxParts(input, requestedNames, customLimits = {}) {
  if (!Array.isArray(requestedNames) ||
      requestedNames.length < 1 ||
      requestedNames.length > READER_DEFAULTS.maxRequestedParts) {
    fail('INVALID_DOCX_PART_REQUEST', 'DOCX part request is empty or exceeds its limit.');
  }

  const limits = { ...READER_DEFAULTS, ...customLimits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Object.hasOwn(READER_DEFAULTS, key) ||
        !Number.isSafeInteger(value) || value < 1) {
      fail('INVALID_DOCX_PART_LIMITS', 'DOCX part limits must be positive safe integers with known names.');
    }
  }

  const requested = new Set();
  for (const name of requestedNames) {
    validatePartName(name);
    if (requested.has(name)) {
      fail('DUPLICATE_DOCX_PART_REQUEST', 'A DOCX part may only be requested once.');
    }
    requested.add(name);
  }

  const index = preflightDocxZip(input);
  const entries = new Map(index.entries.map(entry => [entry.name, entry]));
  const parts = new Map();
  let totalBytes = 0;

  for (const name of requested) {
    const entry = entries.get(name);
    if (!entry) fail('MISSING_DOCX_PART', 'A requested DOCX package part is missing.');
    if (entry.expandedSize > limits.maxPartBytes) {
      fail('DOCX_PART_SIZE_LIMIT', 'A requested DOCX part exceeds its expanded-size limit.');
    }
    totalBytes += entry.expandedSize;
    if (!Number.isSafeInteger(totalBytes) || totalBytes > limits.maxTotalBytes) {
      fail('DOCX_PART_TOTAL_LIMIT', 'Requested DOCX parts exceed the total expanded-size limit.');
    }

    const compressed = input.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
    let data;
    try {
      if (entry.method === 0) {
        if (entry.compressedSize !== entry.expandedSize) {
          fail('INVALID_DOCX_PART', 'Stored DOCX part has inconsistent compressed and expanded sizes.');
        }
        data = Buffer.from(compressed);
      } else if (entry.method === 8) {
        data = inflateRawSync(compressed, { maxOutputLength: limits.maxPartBytes });
      } else {
        fail('UNSUPPORTED_ZIP_COMPRESSION', 'DOCX part uses an unsupported compression method.');
      }
    } catch (error) {
      if (error && typeof error.code === 'string' &&
          ['INVALID_DOCX_PART', 'UNSUPPORTED_ZIP_COMPRESSION'].includes(error.code)) throw error;
      fail('INVALID_DOCX_PART', 'DOCX part could not be safely decompressed.');
    }

    if (data.length !== entry.expandedSize) {
      fail('INVALID_DOCX_PART', 'Decompressed DOCX part size does not match its ZIP metadata.');
    }
    if (crc32(data) !== entry.crc32) {
      fail('DOCX_PART_CRC_MISMATCH', 'Decompressed DOCX part failed its CRC integrity check.');
    }
    parts.set(name, data);
  }

  return Object.freeze({
    parts,
    totalBytes,
    partCount: parts.size
  });
}

module.exports = { readDocxParts, crc32, READER_DEFAULTS };
