'use strict';

// Copy-only legacy archive preparation. This helper NEVER removes the source,
// changes ownership markers, activates an account, or performs cloud work.
// A later destructive phase would require separate review and authorization.

const PREFIX = 'semStudioV1';
const ARCHIVE_PREFIX = PREFIX + ':legacyArchive:';

function prepareLegacyArchive(storage, { sourceKey = PREFIX, archiveKey } = {}) {
  try {
    if (!storage || typeof storage.getItem !== 'function' ||
        typeof storage.setItem !== 'function') {
      throw new TypeError('invalid Storage-like object');
    }
    if (sourceKey !== PREFIX || typeof archiveKey !== 'string' ||
        !archiveKey.startsWith(ARCHIVE_PREFIX) ||
        archiveKey.length === ARCHIVE_PREFIX.length) {
      throw new TypeError('invalid archive key pair');
    }

    const sourceRaw = storage.getItem(sourceKey);
    if (typeof sourceRaw !== 'string') {
      return Object.freeze({ status: 'source_missing', sourcePreserved: true, writesPerformed: false });
    }

    const existingArchive = storage.getItem(archiveKey);
    if (existingArchive !== null && existingArchive !== sourceRaw) {
      return Object.freeze({
        status: 'archive_conflict',
        sourcePreserved: true,
        writesPerformed: false
      });
    }

    let writesPerformed = false;
    if (existingArchive === null) {
      try {
        storage.setItem(archiveKey, sourceRaw);
        writesPerformed = true;
      } catch (_error) {
        return Object.freeze({
          status: 'archive_write_failed',
          sourcePreserved: true,
          writesPerformed: false
        });
      }
    }

    let verified;
    try {
      verified = storage.getItem(archiveKey);
    } catch (_error) {
      return Object.freeze({
        status: 'archive_verification_failed',
        sourcePreserved: true,
        writesPerformed
      });
    }
    if (verified !== sourceRaw) {
      return Object.freeze({
        status: 'archive_verification_failed',
        sourcePreserved: true,
        writesPerformed
      });
    }

    let sourceAfterCopy;
    try {
      sourceAfterCopy = storage.getItem(sourceKey);
    } catch (_error) {
      return Object.freeze({
        status: 'source_recheck_failed',
        sourcePreserved: true,
        writesPerformed
      });
    }
    if (sourceAfterCopy !== sourceRaw) {
      return Object.freeze({
        status: 'source_changed_after_copy',
        sourcePreserved: true,
        writesPerformed
      });
    }

    return Object.freeze({
      status: existingArchive === null ? 'archive_copy_verified' : 'archive_already_verified',
      sourcePreserved: true,
      writesPerformed
    });
  } catch (_error) {
    return Object.freeze({
      status: 'invalid_input_or_storage_failure',
      sourcePreserved: true,
      writesPerformed: false
    });
  }
}

module.exports = { prepareLegacyArchive };
