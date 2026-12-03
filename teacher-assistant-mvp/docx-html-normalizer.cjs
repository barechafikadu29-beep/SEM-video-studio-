'use strict';

// Converts Mammoth's untrusted HTML into SEM's plain-text structural model.
// Parsing is delegated to parse5 (HTML5 tree construction); no HTML is rendered.
const MAX_HTML_CHARACTERS = 2 * 1024 * 1024;
const MAX_BLOCKS = 10000;
const MAX_TEXT_PER_BLOCK = 20000;
const MAX_TOTAL_TEXT = 1000000;
const MAX_WARNINGS = 200;

const SUPPORTED_INLINE = new Set([
  'a', 'b', 'strong', 'i', 'em', 'u', 's', 'span', 'sub', 'sup',
  'code', 'small', 'mark'
]);
const SUPPORTED_BLOCK = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div',
  'ol', 'ul', 'li', 'table', 'thead', 'tbody', 'tfoot',
  'tr', 'th', 'td', 'blockquote', 'br', 'hr'
]);
const IGNORED_SUBTREES = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math',
  'template', 'noscript'
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function createHtmlNormalizer({ parse } = {}) {
  if (typeof parse !== 'function') {
    fail('INVALID_HTML_PARSER', 'A parse5-compatible HTML parser function is required.');
  }

  return async function htmlToNormalizedModel(html) {
    if (typeof html !== 'string') fail('INVALID_HTML', 'Converted HTML must be a string.');
    if (html.length > MAX_HTML_CHARACTERS) {
      fail('HTML_LIMIT_EXCEEDED', 'Converted HTML exceeds the normalizer limit.');
    }

    let document;
    try {
      document = parse(html);
    } catch {
      fail('HTML_PARSE_FAILED', 'Converted HTML could not be parsed.');
    }
    if (!document || typeof document !== 'object') {
      fail('HTML_PARSE_FAILED', 'HTML parser returned an invalid document tree.');
    }

    const blocks = [];
    const warnings = [];
    let totalText = 0;

    function warn(message) {
      if (warnings.length < MAX_WARNINGS && !warnings.includes(message)) warnings.push(message);
    }

    function nodeText(node, depth = 0) {
      if (!node || depth > 80) {
        if (depth > 80) warn('Deeply nested content was truncated.');
        return '';
      }
      if (typeof node.value === 'string') return node.value;
      const tag = node.tagName || node.nodeName;
      if (tag === 'br') return '\n';
      if (tag && IGNORED_SUBTREES.has(tag)) return '';
      const children = Array.isArray(node.childNodes) ? node.childNodes : [];
      return children.map(child => nodeText(child, depth + 1)).join('');
    }

    function cleanText(value) {
      return value
        .replace(/\u00a0/g, ' ')
        .replace(/[\t\f\v ]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    function addBlock(kind, text, extra = {}) {
      const value = cleanText(text);
      if (blocks.length >= MAX_BLOCKS) fail('BLOCK_LIMIT_EXCEEDED', 'Document contains too many structural blocks.');
      if (value.length > MAX_TEXT_PER_BLOCK) fail('BLOCK_TEXT_LIMIT', 'A structural block exceeds the text limit.');
      totalText += value.length;
      if (totalText > MAX_TOTAL_TEXT) fail('TOTAL_TEXT_LIMIT', 'Extracted document text exceeds the total limit.');
      const block = {
        id: 'html-' + blocks.length,
        kind,
        text: value,
        order: blocks.length,
        ...extra
      };
      blocks.push(block);
      return block;
    }

    function tagOf(node) {
      return node && (node.tagName || node.nodeName) || '';
    }

    function cellSpanAttributes(node) {
      const attributes = Array.isArray(node && node.attrs) ? node.attrs : [];
      const spans = {};
      for (const name of ['colspan', 'rowspan']) {
        const attribute = attributes.find(item => item && item.name === name);
        if (!attribute || typeof attribute.value !== 'string' || !/^(0|[1-9][0-9]{0,4})$/.test(attribute.value)) continue;
        const value = Number(attribute.value);
        const valid = name === 'colspan' ? value >= 1 && value <= 1000 : value <= 65534;
        if (valid && (value !== 1 || name === 'rowspan' && value === 0)) {
          spans[name === 'colspan' ? 'columnSpan' : 'rowSpan'] = value;
        }
      }
      return spans;
    }

    function childrenOf(node) {
      return Array.isArray(node && node.childNodes) ? node.childNodes : [];
    }

    function textOutsideNestedTables(node, depth = 0) {
      if (!node || depth > 80) return '';
      const tag = tagOf(node);
      if (tag === 'table' && depth > 0) return '';
      if (tag === 'br') return '\\n';
      if (tag && IGNORED_SUBTREES.has(tag)) return '';
      if (typeof node.value === 'string') return node.value;
      return childrenOf(node).map(child => textOutsideNestedTables(child, depth + 1)).join('');
    }

    function walkNestedTables(node, context, depth = 0) {
      if (!node || depth > 80) return;
      for (const child of childrenOf(node)) {
        if (tagOf(child) === 'table') {
          walk(child, { ...context, tableDepth: (context.tableDepth || 1) + 1 }, depth + 1);
        } else if (!IGNORED_SUBTREES.has(tagOf(child))) {
          walkNestedTables(child, context, depth + 1);
        }
      }
    }

    function walk(node, context = {}, depth = 0) {
      if (!node || depth > 80) {
        if (depth > 80) warn('Deeply nested content was truncated.');
        return;
      }
      const tag = tagOf(node);
      if (!tag || tag === '#document' || tag === '#document-fragment' ||
          tag === 'html' || tag === 'body') {
        for (const child of childrenOf(node)) walk(child, context, depth + 1);
        return;
      }
      if (tag.startsWith('#')) return;
      if (tag === 'head') return;
      if (IGNORED_SUBTREES.has(tag)) {
        warn('Unsupported embedded or active content was omitted (' + tag + ').');
        return;
      }

      if (/^h[1-6]$/.test(tag)) {
        addBlock(tag === 'h1' ? 'title' : 'heading', nodeText(node, depth + 1), {
          headingLevel: Number(tag.slice(1))
        });
        return;
      }
      if (tag === 'p' || tag === 'blockquote') {
        const value = nodeText(node, depth + 1);
        if (cleanText(value)) addBlock('paragraph', value, tag === 'blockquote' ? { quote: true } : {});
        emitImagePlaceholders(node, depth + 1);
        return;
      }
      if (tag === 'ol' || tag === 'ul') {
        const listContext = {
          listType: tag === 'ol' ? 'number' : 'bullet',
          listDepth: (context.listDepth || 0) + 1
        };
        for (const child of childrenOf(node)) walk(child, listContext, depth + 1);
        return;
      }
      if (tag === 'li') {
        const nestedLists = childrenOf(node).filter(child => ['ol', 'ul'].includes(tagOf(child)));
        const textNodes = childrenOf(node).filter(child => !['ol', 'ul'].includes(tagOf(child)));
        const value = textNodes.map(child => nodeText(child, depth + 1)).join('');
        if (cleanText(value)) addBlock('list_item', value, {
          listType: context.listType || 'bullet',
          listDepth: context.listDepth || 1
        });
        for (const child of textNodes) emitImagePlaceholders(child, depth + 1);
        for (const list of nestedLists) walk(list, context, depth + 1);
        return;
      }
      if (tag === 'table') {
        const tableDepth = context.tableDepth || 1;
        addBlock('table', '', { tableDepth });
        const tableContext = { ...context, tableDepth };
        for (const child of childrenOf(node)) walk(child, tableContext, depth + 1);
        return;
      }
      if (tag === 'tr') {
        addBlock('table_row', '', { tableDepth: context.tableDepth || 1 });
        for (const child of childrenOf(node)) walk(child, context, depth + 1);
        return;
      }
      if (tag === 'td' || tag === 'th') {
        addBlock('table_cell', textOutsideNestedTables(node), {
          headerCell: tag === 'th',
          tableDepth: context.tableDepth || 1,
          ...cellSpanAttributes(node)
        });
        emitImagePlaceholders(node, depth + 1);
        walkNestedTables(node, context, depth + 1);
        return;
      }
      if (tag === 'img') {
        addBlock('image_placeholder', '', { reason: 'Image content is not extracted in this pilot.' });
        warn('An image was omitted; visual content requires teacher review.');
        return;
      }
      if (tag === 'hr') {
        addBlock('unknown', '', { reason: 'Horizontal rule' });
        return;
      }
      if (tag === 'div' || tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
        for (const child of childrenOf(node)) walk(child, context, depth + 1);
        return;
      }
      if (SUPPORTED_INLINE.has(tag)) {
        // Inline formatting is intentionally reduced to its text content.
        if (childrenOf(node).length) {
          for (const child of childrenOf(node)) walkInlineOnly(child, depth + 1);
        }
        return;
      }
      if (SUPPORTED_BLOCK.has(tag)) {
        for (const child of childrenOf(node)) walk(child, context, depth + 1);
        return;
      }

      warn('Unrecognized document element was reduced to text (' + String(tag).slice(0, 40) + ').');
      const value = nodeText(node, depth + 1);
      if (cleanText(value)) addBlock('unknown', value, { sourceTag: String(tag).slice(0, 40) });
    }

    function emitImagePlaceholders(node, depth = 0) {
      if (!node || depth > 80) return;
      const tag = tagOf(node);
      if (tag === 'img') {
        addBlock('image_placeholder', '', { reason: 'Image content is not extracted in this pilot.' });
        warn('An image was omitted; visual content requires teacher review.');
        return;
      }
      if (tag && IGNORED_SUBTREES.has(tag)) return;
      for (const child of childrenOf(node)) emitImagePlaceholders(child, depth + 1);
    }

    function walkInlineOnly(node, depth) {
      if (!node || depth > 80) return;
      const tag = tagOf(node);
      if (tag && IGNORED_SUBTREES.has(tag)) return;
      if (tag === 'br') return;
      if (typeof node.value === 'string') return;
      for (const child of childrenOf(node)) walkInlineOnly(child, depth + 1);
    }

    walk(document);
    const firstTitle = blocks.find(block => block.kind === 'title' || block.kind === 'heading');
    return {
      document: { title: firstTitle ? firstTitle.text.slice(0, 500) : '' },
      blocks,
      warnings
    };
  };
}

async function normalizeMammothHtml(html, { parse } = {}) {
  if (typeof parse !== 'function') {
    fail('HTML_PARSER_NOT_INSTALLED', 'Inject the reviewed parse5 parser from the isolated runtime workspace.');
  }
  return createHtmlNormalizer({ parse })(html);
}

module.exports = {
  createHtmlNormalizer,
  normalizeMammothHtml,
  LIMITS: Object.freeze({
    maxHtmlCharacters: MAX_HTML_CHARACTERS,
    maxBlocks: MAX_BLOCKS,
    maxTextPerBlock: MAX_TEXT_PER_BLOCK,
    maxTotalText: MAX_TOTAL_TEXT,
    maxWarnings: MAX_WARNINGS
  })
};
