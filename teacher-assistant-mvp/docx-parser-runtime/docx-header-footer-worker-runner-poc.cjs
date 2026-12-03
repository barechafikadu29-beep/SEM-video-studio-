'use strict';

// Experimental package-level header/footer worker. Not connected to production.
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { waitForWorker } = require('./index.cjs');

const DEFAULT_LIMITS = Object.freeze({
  maxInputBytes: 10 * 1024 * 1024,
  timeoutMs: 10000,
  maxOldGenerationSizeMb: 96,
  maxYoungGenerationSizeMb: 24,
  maxPartBytes: 20 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  maxXmlBytes: 2 * 1024 * 1024
});

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function parseDocxHeaderFooterBufferInWorker(buffer, bodyModel, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return Promise.reject(fail('INVALID_INPUT', 'DOCX input must be a non-empty Buffer.'));
  }
  if (!bodyModel || typeof bodyModel !== 'object' || Array.isArray(bodyModel)) {
    return Promise.reject(fail('INVALID_BODY_MODEL', 'A normalized body model is required.'));
  }

  const config = { ...DEFAULT_LIMITS, ...options };
  if (!Number.isSafeInteger(config.maxInputBytes) || config.maxInputBytes < 1) {
    return Promise.reject(fail('INVALID_WORKER_LIMITS', 'Header/footer worker limits are invalid.'));
  }
  if (buffer.length > config.maxInputBytes) {
    return Promise.reject(fail('INPUT_LIMIT_EXCEEDED', 'DOCX input exceeds the worker byte limit.'));
  }
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 100 || config.timeoutMs > 60000 ||
      !Number.isSafeInteger(config.maxOldGenerationSizeMb) ||
      config.maxOldGenerationSizeMb < 32 || config.maxOldGenerationSizeMb > 512 ||
      !Number.isSafeInteger(config.maxYoungGenerationSizeMb) ||
      config.maxYoungGenerationSizeMb < 8 || config.maxYoungGenerationSizeMb > 128 ||
      !Number.isSafeInteger(config.maxPartBytes) || config.maxPartBytes < 1 ||
      !Number.isSafeInteger(config.maxTotalBytes) || config.maxTotalBytes < 1 ||
      !Number.isSafeInteger(config.maxXmlBytes) || config.maxXmlBytes < 1) {
    return Promise.reject(fail('INVALID_WORKER_LIMITS', 'Header/footer worker limits are invalid.'));
  }

  const worker = new Worker(path.join(__dirname, 'docx-header-footer-worker-poc.cjs'), {
    workerData: {
      docxBuffer: buffer,
      bodyModel,
      partLimits: {
        maxPartBytes: config.maxPartBytes,
        maxTotalBytes: config.maxTotalBytes
      },
      xmlOptions: { maxXmlBytes: config.maxXmlBytes }
    },
    resourceLimits: {
      maxOldGenerationSizeMb: config.maxOldGenerationSizeMb,
      maxYoungGenerationSizeMb: config.maxYoungGenerationSizeMb,
      stackSizeMb: 4
    }
  });
  return waitForWorker(worker, config.timeoutMs);
}

module.exports = { parseDocxHeaderFooterBufferInWorker, DEFAULT_LIMITS };
