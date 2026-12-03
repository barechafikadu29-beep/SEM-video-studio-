'use strict';

// Pure in-memory OPC relationship helpers. These functions never touch the
// filesystem, network, ZIP reader, or XML parser.
const path = require('node:path').posix;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function decodeTargetSegment(segment) {
  let decoded;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    fail('INVALID_RELATIONSHIP_TARGET', 'Relationship target contains invalid URI escaping.');
  }
  if (!decoded || decoded.includes('/') || decoded.includes('\\') ||
      decoded.includes('\\u0000') || decoded.includes('%') ||
      decoded.includes(':') ||
      ((decoded === '.' || decoded === '..') && segment !== decoded)) {
    fail('UNSAFE_RELATIONSHIP_TARGET', 'Relationship target contains an unsafe path segment.');
  }
  return decoded;
}

/**
 * Resolve an OPC internal relationship target to a canonical ZIP entry name.
 * sourcePart is '' for package-level relationships or a package-relative part
 * name such as 'word/document.xml'. Absolute targets and external targets are
 * deliberately not accepted by this DOCX pilot.
 */
function resolveInternalTarget(sourcePart, target, targetMode) {
  if (targetMode !== undefined && targetMode !== null &&
      targetMode !== '' && targetMode !== 'Internal') {
    fail('EXTERNAL_RELATIONSHIP', 'External relationship targets are never dereferenced.');
  }
  if (typeof sourcePart !== 'string' || typeof target !== 'string' ||
      !target || target.length > 2048) {
    fail('INVALID_RELATIONSHIP_TARGET', 'Relationship source or target is invalid.');
  }
  if (sourcePart !== '' &&
      (sourcePart.startsWith('/') || sourcePart.includes('\\') ||
       sourcePart.includes('\\u0000') || sourcePart.includes('?') ||
       sourcePart.includes('#') || sourcePart.includes('%') ||
       sourcePart.includes(':') ||
       sourcePart.split('/').some(part => !part || part === '.' || part === '..'))) {
    fail('INVALID_RELATIONSHIP_SOURCE', 'Relationship source part name is invalid.');
  }
  if (target.startsWith('/') || target.startsWith('\\') ||
      target.includes('\\') || target.includes('\\u0000') ||
      target.includes('?') || target.includes('#') ||
      /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) {
    fail('UNSAFE_RELATIONSHIP_TARGET', 'Relationship target must be a relative package URI.');
  }

  const segments = target.split('/');
  if (segments.some(segment => segment === '')) {
    fail('UNSAFE_RELATIONSHIP_TARGET', 'Relationship target contains an empty path segment.');
  }
  const decodedSegments = segments.map(segment => {
    // Encoded separators are rejected before decoding. Literal dot segments
    // are normalized, but percent-encoded dot segments are rejected.
    if (/%(?:2f|5c)/i.test(segment)) {
      fail('UNSAFE_RELATIONSHIP_TARGET', 'Encoded path separators are not allowed.');
    }
    return decodeTargetSegment(segment);
  });

  const base = sourcePart ? path.dirname(sourcePart) : '';
  const stack = base ? base.split('/') : [];
  for (const segment of decodedSegments) {
    if (segment === '..') {
      if (!stack.length) fail('UNSAFE_RELATIONSHIP_TARGET', 'Relationship target escapes the package root.');
      stack.pop();
    } else if (segment !== '.') {
      stack.push(segment);
    }
  }
  if (!stack.length) fail('INVALID_RELATIONSHIP_TARGET', 'Relationship target does not identify a package part.');
  return stack.join('/');
}

/** Build a strict relationship ID index; duplicate IDs fail closed. */
function indexRelationships(relationships) {
  if (!Array.isArray(relationships) || relationships.length > 2000) {
    fail('INVALID_RELATIONSHIP_SET', 'Relationship set is invalid or exceeds its limit.');
  }
  const index = new Map();
  for (const relationship of relationships) {
    if (!relationship || typeof relationship !== 'object' ||
        typeof relationship.id !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(relationship.id) ||
        typeof relationship.type !== 'string' || !relationship.type ||
        typeof relationship.target !== 'string' || !relationship.target) {
      fail('INVALID_RELATIONSHIP', 'Relationship is missing a valid ID, type, or target.');
    }
    if (index.has(relationship.id)) {
      fail('DUPLICATE_RELATIONSHIP_ID', 'Relationship IDs must be unique within a relationship set.');
    }
    index.set(relationship.id, Object.freeze({ ...relationship }));
  }
  return index;
}

module.exports = { resolveInternalTarget, indexRelationships };
