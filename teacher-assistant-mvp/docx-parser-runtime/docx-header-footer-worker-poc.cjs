'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { mergeDocxHeaderFooterPackage } = require('../docx-header-footer-package-poc.cjs');

try {
  const input = Buffer.from(workerData.docxBuffer);
  const result = mergeDocxHeaderFooterPackage(
    input,
    workerData.bodyModel,
    {
      partLimits: workerData.partLimits,
      xmlOptions: workerData.xmlOptions,
      modelLimits: workerData.modelLimits
    }
  );
  parentPort.postMessage({
    ok: true,
    model: {
      normalizedModel: result.model,
      warnings: result.warnings,
      sectionCount: result.sectionMap.sections.length,
      uniqueHeaderFooterPartCount: result.sectionMap.parts.length,
      loadedHeaderFooterBytes: result.loadedBytes
    }
  });
} catch (error) {
  parentPort.postMessage({
    ok: false,
    code: error && typeof error.code === 'string' ? error.code : 'HEADER_FOOTER_WORKER_FAILED',
    message: error && typeof error.message === 'string'
      ? error.message.slice(0, 300)
      : 'DOCX header/footer worker failed.'
  });
}
