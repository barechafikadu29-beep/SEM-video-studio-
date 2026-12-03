'use strict';

// Experimental XML parser worker runner; not wired into the production DOCX worker.
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { waitForWorker } = require('./index.cjs');
const { DEFAULT_MAX_XML_BYTES } = require('./xml-parser-poc.cjs');

const DEFAULT_WORKER_LIMITS = Object.freeze({
  timeoutMs: 5000,
  maxOldGenerationSizeMb: 64,
  maxYoungGenerationSizeMb: 16
});

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function parseXmlPartBufferInWorker(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return Promise.reject(fail('INVALID_XML_INPUT', 'XML worker input must be a non-empty Buffer.'));
  }
  const config = { ...DEFAULT_WORKER_LIMITS, ...options };
  const maxXmlBytes = config.maxXmlBytes === undefined ? DEFAULT_MAX_XML_BYTES : config.maxXmlBytes;

  if (!Number.isSafeInteger(maxXmlBytes) || maxXmlBytes < 1 ||
      buffer.length > maxXmlBytes) {
    return Promise.reject(fail('XML_SIZE_LIMIT', 'XML worker input exceeds its byte limit.'));
  }
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 100 || config.timeoutMs > 60000 ||
      !Number.isSafeInteger(config.maxOldGenerationSizeMb) ||
      config.maxOldGenerationSizeMb < 32 || config.maxOldGenerationSizeMb > 512 ||
      !Number.isSafeInteger(config.maxYoungGenerationSizeMb) ||
      config.maxYoungGenerationSizeMb < 8 || config.maxYoungGenerationSizeMb > 128) {
    return Promise.reject(fail('INVALID_WORKER_LIMITS', 'XML worker limits are outside the permitted range.'));
  }

  const worker = new Worker(path.join(__dirname, 'xml-parser-worker-poc.cjs'), {
    workerData: { xmlBuffer: buffer, maxXmlBytes },
    resourceLimits: {
      maxOldGenerationSizeMb: config.maxOldGenerationSizeMb,
      maxYoungGenerationSizeMb: config.maxYoungGenerationSizeMb,
      stackSizeMb: 4
    }
  });
  return waitForWorker(worker, config.timeoutMs);
}

module.exports = { parseXmlPartBufferInWorker, DEFAULT_WORKER_LIMITS };
