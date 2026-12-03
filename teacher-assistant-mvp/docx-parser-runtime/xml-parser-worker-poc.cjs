'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { parseXmlPart } = require('./xml-parser-poc.cjs');

try {
  const input = Buffer.from(workerData.xmlBuffer);
  const document = parseXmlPart(input, { maxXmlBytes: workerData.maxXmlBytes });
  const root = document.documentElement;
  parentPort.postMessage({
    ok: true,
    model: {
      rootName: root.nodeName,
      localName: root.localName,
      namespaceURI: root.namespaceURI,
      textContent: root.textContent || ''
    }
  });
} catch (error) {
  parentPort.postMessage({
    ok: false,
    code: error && typeof error.code === 'string' ? error.code : 'XML_WORKER_FAILED',
    message: error && typeof error.message === 'string'
      ? error.message.slice(0, 300)
      : 'XML worker parsing failed.'
  });
}
