'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');

const DEFAULTS = Object.freeze({
  maxInputBytes: 10 * 1024 * 1024,
  timeoutMs: 15000,
  maxOldGenerationSizeMb: 128,
  maxYoungGenerationSizeMb: 32
});

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function waitForWorker(worker, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
      try {
        Promise.resolve(worker.terminate()).catch(() => {});
      } catch {
        // The primary parse result must not be replaced by a cleanup error.
      }
    };

    const timer = setTimeout(() => {
      finish(fail('PARSER_TIMEOUT', 'DOCX parsing exceeded the allowed time.'));
    }, timeoutMs);

    worker.once('message', message => {
      if (!message || message.ok !== true) {
        finish(fail(
          message && typeof message.code === 'string' ? message.code : 'DOCX_WORKER_FAILED',
          message && typeof message.message === 'string' ? message.message : 'DOCX parsing failed.'
        ));
        return;
      }
      finish(null, message.model);
    });
    worker.once('error', () => finish(fail('DOCX_WORKER_FAILED', 'DOCX parser worker failed.')));
    worker.once('exit', code => {
      if (!settled && code !== 0) {
        finish(fail('DOCX_WORKER_EXITED', 'DOCX parser worker exited unexpectedly.'));
      } else if (!settled) {
        finish(fail('DOCX_WORKER_NO_RESULT', 'DOCX parser worker returned no result.'));
      }
    });
  });
}

function parseDocxBuffer(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return Promise.reject(fail('INVALID_INPUT', 'DOCX input must be a non-empty Buffer.'));
  }

  const config = { ...DEFAULTS, ...options };
  if (buffer.length > config.maxInputBytes) {
    return Promise.reject(fail('INPUT_LIMIT_EXCEEDED', 'DOCX input exceeds the configured size limit.'));
  }
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 100 || config.timeoutMs > 60000 ||
      !Number.isSafeInteger(config.maxOldGenerationSizeMb) ||
      config.maxOldGenerationSizeMb < 32 || config.maxOldGenerationSizeMb > 512 ||
      !Number.isSafeInteger(config.maxYoungGenerationSizeMb) ||
      config.maxYoungGenerationSizeMb < 8 || config.maxYoungGenerationSizeMb > 128) {
    return Promise.reject(fail('INVALID_WORKER_LIMITS', 'Worker limits are outside the permitted range.'));
  }

  const worker = new Worker(path.join(__dirname, 'worker.cjs'), {
    workerData: buffer,
    resourceLimits: {
      maxOldGenerationSizeMb: config.maxOldGenerationSizeMb,
      maxYoungGenerationSizeMb: config.maxYoungGenerationSizeMb,
      stackSizeMb: 4
    }
  });
  return waitForWorker(worker, config.timeoutMs);
}

module.exports = { parseDocxBuffer, DEFAULTS, waitForWorker };
