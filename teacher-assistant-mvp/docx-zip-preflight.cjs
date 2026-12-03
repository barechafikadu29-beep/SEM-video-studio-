'use strict';

// Bounded, metadata-only ZIP preflight for the DOCX pilot.
// Does not decompress entries or extract files.
const DEFAULT_LIMITS = Object.freeze({
  maxEntries: 1000,
  maxEntryUncompressedBytes: 20 * 1024 * 1024,
  maxTotalUncompressedBytes: 50 * 1024 * 1024,
  maxCompressionRatio: 200
});

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function preflightDocxZip(input, customLimits = {}) {
  if (!Buffer.isBuffer(input) || input.length < 22) {
    fail('INVALID_ZIP', 'DOCX input is not a valid ZIP archive.');
  }
  const limits = { ...DEFAULT_LIMITS, ...customLimits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Object.hasOwn(DEFAULT_LIMITS, key) || !Number.isSafeInteger(value) || value < 1) {
      fail('INVALID_ZIP_LIMITS', 'ZIP limits must be positive safe integers with known names.');
    }
  }

  const minEocd = Math.max(0, input.length - 22 - 65535);
  let eocd = -1;
  for (let offset = input.length - 22; offset >= minEocd; offset--) {
    if (input.readUInt32LE(offset) === 0x06054b50) {
      const commentLength = input.readUInt16LE(offset + 20);
      if (offset + 22 + commentLength === input.length) {
        eocd = offset;
        break;
      }
    }
  }
  if (eocd < 0) fail('INVALID_ZIP', 'ZIP end-of-central-directory record was not found.');

  const diskNumber = input.readUInt16LE(eocd + 4);
  const centralDisk = input.readUInt16LE(eocd + 6);
  const entriesOnDisk = input.readUInt16LE(eocd + 8);
  const entryCount = input.readUInt16LE(eocd + 10);
  const centralSize = input.readUInt32LE(eocd + 12);
  const centralOffset = input.readUInt32LE(eocd + 16);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
    fail('UNSUPPORTED_ZIP_LAYOUT', 'Multi-disk ZIP archives are not supported.');
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    fail('UNSUPPORTED_ZIP64', 'ZIP64 DOCX archives are not supported by this pilot.');
  }
  if (entryCount < 1 || entryCount > limits.maxEntries) {
    fail('ZIP_ENTRY_LIMIT', 'DOCX archive contains an unsupported number of entries.');
  }
  if (centralOffset + centralSize !== eocd || centralOffset > eocd) {
    fail('INVALID_ZIP', 'ZIP central directory bounds are invalid.');
  }

  let cursor = centralOffset;
  let totalExpanded = 0;
  const names = new Set();
  const required = new Set(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
  const localRanges = [];
  const localOffsets = new Set();
  const entries = [];

  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > eocd || input.readUInt32LE(cursor) !== 0x02014b50) {
      fail('INVALID_ZIP', 'ZIP central directory entry is malformed.');
    }

    const flags = input.readUInt16LE(cursor + 8);
    const method = input.readUInt16LE(cursor + 10);
    const compressedSize = input.readUInt32LE(cursor + 20);
    const expandedSize = input.readUInt32LE(cursor + 24);
    const nameLength = input.readUInt16LE(cursor + 28);
    const extraLength = input.readUInt16LE(cursor + 30);
    const commentLength = input.readUInt16LE(cursor + 32);
    const diskStart = input.readUInt16LE(cursor + 34);
    const externalAttributes = input.readUInt32LE(cursor + 38);
    const localOffset = input.readUInt32LE(cursor + 42);
    const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;

    if (recordEnd > eocd || nameLength < 1) fail('INVALID_ZIP', 'ZIP entry metadata exceeds archive bounds.');
    if ((flags & 0x0001) !== 0) fail('ENCRYPTED_ZIP_ENTRY', 'Encrypted DOCX entries are not supported.');
    if ((flags & 0x0040) !== 0) fail('ENCRYPTED_ZIP_ENTRY', 'Strongly encrypted DOCX entries are not supported.');
    if (method !== 0 && method !== 8) fail('UNSUPPORTED_ZIP_COMPRESSION', 'DOCX entry uses an unsupported compression method.');
    if (diskStart !== 0) fail('UNSUPPORTED_ZIP_LAYOUT', 'Split ZIP entries are not supported.');
    if (compressedSize === 0xffffffff || expandedSize === 0xffffffff || localOffset === 0xffffffff) {
      fail('UNSUPPORTED_ZIP64', 'ZIP64 entries are not supported by this pilot.');
    }

    const nameBytes = input.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = nameBytes.toString('utf8');
    if (name.includes('\uFFFD') || name.includes('\\') || name.startsWith('/') ||
        name.includes(':') || name.includes('\u0000') ||
        name.split('/').some((part, partIndex, parts) =>
          part === '..' || part === '.' || (part === '' && partIndex !== parts.length - 1))) {
      fail('UNSAFE_ZIP_PATH', 'DOCX archive contains an unsafe entry path.');
    }
    if (names.has(name)) fail('DUPLICATE_ZIP_ENTRY', 'DOCX archive contains duplicate entry names.');
    names.add(name);

    const unixMode = externalAttributes >>> 16;
    if ((unixMode & 0xf000) === 0xa000) {
      fail('UNSAFE_ZIP_ENTRY_TYPE', 'Symbolic links are not supported in DOCX archives.');
    }

    if (expandedSize > limits.maxEntryUncompressedBytes) {
      fail('ZIP_ENTRY_SIZE_LIMIT', 'A DOCX archive entry exceeds the expanded-size limit.');
    }
    totalExpanded += expandedSize;
    if (!Number.isSafeInteger(totalExpanded) || totalExpanded > limits.maxTotalUncompressedBytes) {
      fail('ZIP_TOTAL_SIZE_LIMIT', 'DOCX archive exceeds the total expanded-size limit.');
    }
    if (expandedSize > 0 &&
        (compressedSize === 0 || expandedSize / compressedSize > limits.maxCompressionRatio)) {
      fail('ZIP_COMPRESSION_RATIO_LIMIT', 'DOCX archive contains an excessive compression ratio.');
    }

    if (localOffset + 30 > centralOffset || input.readUInt32LE(localOffset) !== 0x04034b50) {
      fail('INVALID_ZIP', 'ZIP local file header is invalid.');
    }
    if (localOffsets.has(localOffset)) {
      fail('INVALID_ZIP', 'ZIP entries cannot share a local file header.');
    }
    localOffsets.add(localOffset);

    const localFlags = input.readUInt16LE(localOffset + 6);
    const localMethod = input.readUInt16LE(localOffset + 8);
    const localCrc = input.readUInt32LE(localOffset + 14);
    const localCompressedSize = input.readUInt32LE(localOffset + 18);
    const localExpandedSize = input.readUInt32LE(localOffset + 22);
    const localNameLength = input.readUInt16LE(localOffset + 26);
    const localExtraLength = input.readUInt16LE(localOffset + 28);
    const localNameStart = localOffset + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;

    if (localFlags !== flags || localMethod !== method || localNameLength !== nameLength ||
        dataStart > centralOffset || dataEnd > centralOffset) {
      fail('INVALID_ZIP', 'ZIP local and central entry headers are inconsistent.');
    }
    const localNameBytes = input.subarray(localNameStart, localNameStart + localNameLength);
    if (!localNameBytes.equals(nameBytes)) {
      fail('INVALID_ZIP', 'ZIP local and central entry names do not match.');
    }

    let localRecordEnd = dataEnd;
    if ((flags & 0x0008) !== 0) {
      if (localCrc !== 0 || localCompressedSize !== 0 || localExpandedSize !== 0) {
        fail('INVALID_ZIP', 'ZIP entries using data descriptors must zero local CRC and size fields.');
      }
      const descriptorHasSignature = dataEnd + 16 <= centralOffset &&
        input.readUInt32LE(dataEnd) === 0x08074b50;
      const descriptorMatches = offset => offset + 12 <= centralOffset &&
        input.readUInt32LE(offset) === input.readUInt32LE(cursor + 16) &&
        input.readUInt32LE(offset + 4) === compressedSize &&
        input.readUInt32LE(offset + 8) === expandedSize;
      const withSignatureMatches = descriptorHasSignature && descriptorMatches(dataEnd + 4);
      const withoutSignatureMatches = descriptorMatches(dataEnd);
      if (!withSignatureMatches && !withoutSignatureMatches) {
        fail('INVALID_ZIP', 'ZIP data descriptor does not match its central directory entry.');
      }
      localRecordEnd = withSignatureMatches ? dataEnd + 16 : dataEnd + 12;
    } else if (localCrc !== input.readUInt32LE(cursor + 16) ||
        localCompressedSize !== compressedSize || localExpandedSize !== expandedSize) {
      fail('INVALID_ZIP', 'ZIP local and central CRC or size fields do not match.');
    }

    localRanges.push({ start: localOffset, end: localRecordEnd });
    entries.push(Object.freeze({
      name,
      method,
      flags,
      crc32: input.readUInt32LE(cursor + 16),
      compressedSize,
      expandedSize,
      dataOffset: dataStart
    }));
    required.delete(name);
    cursor = recordEnd;
  }

  if (cursor !== eocd) fail('INVALID_ZIP', 'ZIP central directory size does not match its entries.');
  localRanges.sort((a, b) => a.start - b.start);
  for (let index = 1; index < localRanges.length; index++) {
    if (localRanges[index].start < localRanges[index - 1].end) {
      fail('INVALID_ZIP', 'ZIP local entry records overlap.');
    }
  }
  if (required.size) fail('NOT_A_DOCX', 'ZIP archive is missing required DOCX package parts.');

  return Object.freeze({
    entryCount,
    totalExpandedBytes: totalExpanded,
    entries: Object.freeze(entries)
  });
}

module.exports = { preflightDocxZip, DEFAULT_LIMITS };
