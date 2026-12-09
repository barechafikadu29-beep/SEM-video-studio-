'use strict';

(function () {
  const FIELD_OPTIONS = Object.freeze([
    ['title', 'Plan title'], ['language', 'Content language'], ['sourceLanguage', 'Source material language'],
    ['curriculum', 'Country / curriculum'], ['grade', 'Grade / learner level'], ['subject', 'Subject'],
    ['topic', 'Topic / unit'], ['duration', 'Duration (minutes)'], ['context', 'Learner context'],
    ['objectives', 'Learning objectives / success criteria'], ['prior', 'Prior knowledge / misconceptions'],
    ['materials', 'Resources and preparation'], ['approach', 'Teaching approach / style'],
    ['activities', 'Lesson sequence and activities'], ['differentiate', 'Differentiation / inclusion / support'],
    ['assessment', 'Assessment / feedback'], ['reflection', 'After-lesson reflection']
  ]);
  const $ = id => document.getElementById(id);
  const panel = $('templateImportPanel');
  if (!panel) return;

  let parsed = null;
  let mappings = [];
  let readSequence = 0;
  const input = $('templateFile');
  const status = $('templateImportStatus');
  const mappingStage = $('templateMappingStage');
  const previewStage = $('templatePreviewStage');
  const mappingRows = $('templateMappingRows');
  const previewRows = $('templatePreviewRows');
  const previewButton = $('previewTemplateButton');
  const applyButton = $('applyTemplateButton');

  function announce(message) {
    status.textContent = message;
    status.focus();
  }
  function reset() {
    readSequence += 1;
    parsed = null;
    mappings = [];
    input.value = '';
    mappingRows.replaceChildren();
    previewRows.replaceChildren();
    mappingStage.hidden = true;
    previewStage.hidden = true;
    previewButton.disabled = true;
    applyButton.disabled = true;
    $('closeTemplateImportButton').textContent = 'Cancel';
    announce('Select a file to inspect its sections.');
  }
  function open() {
    panel.hidden = false;
    reset();
    panel.scrollIntoView({ block: 'start' });
    input.focus();
  }
  function close() {
    panel.hidden = true;
    reset();
    $('openTemplateImportButton').focus();
  }
  function option(value, label) {
    const item = document.createElement('option');
    item.value = value;
    item.textContent = label;
    return item;
  }
  function renderMappings() {
    mappingRows.replaceChildren();
    parsed.sections.forEach((section, index) => {
      const row = document.createElement('div');
      row.className = 'field full';
      const label = document.createElement('label');
      const select = document.createElement('select');
      select.id = 'templateMap' + index;
      label.htmlFor = select.id;
      label.textContent = 'Map section "' + section.label + '" to';
      select.append(option('', 'Leave unmapped'));
      FIELD_OPTIONS.forEach(([value, text]) => select.append(option(value, text)));
      select.addEventListener('change', () => {
        mappings[index] = select.value;
        validateMappings();
      });
      const sample = document.createElement('pre');
      sample.className = 'muted small';
      sample.style.whiteSpace = 'pre-wrap';
      sample.style.overflowWrap = 'anywhere';
      sample.textContent = section.value;
      row.append(label, select, sample);
      mappingRows.append(row);
    });
    mappingStage.hidden = false;
    previewStage.hidden = true;
    announce(parsed.sections.length + ' sections inspected from ' + parsed.fileName + '. Map each section explicitly, or leave it unmapped.');
    validateMappings();
  }
  function validateMappings() {
    const assigned = mappings.filter(Boolean);
    const duplicates = assigned.filter((field, index) => assigned.indexOf(field) !== index);
    const duplicateFields = [...new Set(duplicates)];
    previewButton.disabled = !parsed || duplicateFields.length > 0 || !assigned.length;
    if (duplicateFields.length) announce('Each SEM field can be mapped once. Duplicate target: ' +
      duplicateFields.map(field => FIELD_OPTIONS.find(item => item[0] === field)[1]).join(', ') + '.');
    else if (!assigned.length) announce('Choose at least one target field, or cancel to leave the form unchanged.');
    else status.textContent = 'Mappings are ready to preview. Unmapped sections will be ignored and reported.';
  }
  function validateTargetValue(field, value) {
    if (value.length > 20000) return 'This section exceeds the 20,000-character lesson-field limit.';
    const target = $(field);
    if (!target) return 'The selected SEM field is unavailable.';
    if (target.tagName === 'SELECT' && !Array.from(target.options).some(item => item.value === value)) {
      return 'The imported value is not one of the available choices for this field. Choose another mapping or edit it manually after import.';
    }
    if (target.type === 'number') {
      const number = Number(value);
      if (!Number.isFinite(number) || number < Number(target.min || 0) || number > Number(target.max || Infinity)) {
        return 'Duration must be a number between ' + target.min + ' and ' + target.max + '.';
      }
    }
    return '';
  }
  function preview() {
    previewRows.replaceChildren();
    let invalid = false;
    let mapped = 0;
    let unmapped = 0;
    parsed.sections.forEach((section, index) => {
      const field = mappings[index];
      const row = document.createElement('div');
      row.className = 'field full';
      const heading = document.createElement('b');
      const value = document.createElement('pre');
      value.style.whiteSpace = 'pre-wrap';
      value.style.overflowWrap = 'anywhere';
      value.textContent = section.value;
      if (!field) {
        unmapped += 1;
        heading.textContent = section.label + ' — not mapped (will be ignored)';
      } else {
        mapped += 1;
        const fieldLabel = FIELD_OPTIONS.find(item => item[0] === field)[1];
        heading.textContent = section.label + ' → ' + fieldLabel;
        const error = validateTargetValue(field, section.value);
        if (error) {
          invalid = true;
          const warning = document.createElement('p');
          warning.setAttribute('role', 'alert');
          warning.textContent = error;
          row.append(heading, warning, value);
        } else row.append(heading, value);
      }
      if (!row.childNodes.length) row.append(heading, value);
      previewRows.append(row);
    });
    mappingStage.hidden = true;
    previewStage.hidden = false;
    applyButton.disabled = invalid || !mapped || !isPristineNewDraft();
    if (!isPristineNewDraft()) announce('Your current form contains unsaved information or an existing plan is open. Save or clear it yourself before applying this template; SEM will not overwrite it.');
    else if (invalid) announce('One or more mapped values cannot be applied safely. Go back and change those mappings.');
    else announce('Preview ready. ' + mapped + ' mapped section(s); ' + unmapped + ' unmapped section(s) will be ignored. Nothing has been changed yet.');
    $('backToTemplateMappingButton').focus();
  }
  function isPristineNewDraft() {
    const heading = $('formHeading').textContent.trim();
    if (heading !== 'Create a lesson plan') return false;
    const defaults = { duration: '40', language: 'English', status: 'Draft', sourceLanguage: '' };
    const ids = ['title', 'language', 'sourceLanguage', 'curriculum', 'grade', 'subject', 'topic',
      'duration', 'timeAllocation', 'status', 'context', 'objectives', 'prior', 'materials',
      'approach', 'activities', 'differentiate', 'assessment', 'reflection',
      'alignmentObjectives', 'alignmentActivities', 'alignmentAssessments', 'alignmentNotAssessed',
      'alignmentNotes', 'differentiationVariants'];
    return ids.every(id => $(id).value === (Object.prototype.hasOwnProperty.call(defaults, id) ? defaults[id] : ''));
  }
  async function readFile(file) {
    if (!file) return;
    const sequence = ++readSequence;
    // Invalidate any prior preview immediately. A slow file read must never leave
    // an older template actionable while the newly selected file is pending.
    parsed = null;
    mappings = [];
    mappingRows.replaceChildren();
    previewRows.replaceChildren();
    mappingStage.hidden = true;
    previewStage.hidden = true;
    previewButton.disabled = true;
    applyButton.disabled = true;
    announce('Reading the selected template locally. The previous preview has been cleared.');
    try {
      if (!window.SEMLessonTemplateParser || typeof window.SEMLessonTemplateParser.parseLessonTemplate !== 'function') {
        throw new Error('The local template parser did not load. Reload this page and try again.');
      }
      const bytes = await file.arrayBuffer();
      // A later selection, close, or reopen supersedes this asynchronous read.
      if (sequence !== readSequence) return;
      const nextParsed = window.SEMLessonTemplateParser.parseLessonTemplate({
        fileName: file.name,
        mimeType: file.type,
        bytes
      });
      if (sequence !== readSequence) return;
      parsed = nextParsed;
      mappings = parsed.sections.map(() => '');
      renderMappings();
    } catch (error) {
      if (sequence !== readSequence) return;
      parsed = null;
      mappings = [];
      mappingRows.replaceChildren();
      previewRows.replaceChildren();
      mappingStage.hidden = true;
      previewStage.hidden = true;
      previewButton.disabled = true;
      applyButton.disabled = true;
      // Clear the native file input so the teacher can select the same corrected
      // file again; browsers otherwise may not fire change for an unchanged file.
      input.value = '';
      announce(error.message || 'The selected file could not be read. Your lesson plan has not been changed.');
    }
  }
  function apply() {
    if (!parsed || !isPristineNewDraft()) {
      announce('The form is no longer a blank new draft. Clear it yourself before applying this template. No fields were changed.');
      applyButton.disabled = true;
      return;
    }
    const changes = [];
    for (let index = 0; index < parsed.sections.length; index += 1) {
      const field = mappings[index];
      if (!field) continue;
      const value = parsed.sections[index].value;
      const error = validateTargetValue(field, value);
      if (error) { announce(error + ' No fields were changed.'); return; }
      changes.push([field, value]);
    }
    if (!changes.length) { announce('No mapped fields to apply.'); return; }
    changes.forEach(([field, value]) => {
      const target = $(field);
      target.value = value;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    });
    mappingStage.hidden = true;
    previewStage.hidden = true;
    $('closeTemplateImportButton').textContent = 'Close';
    announce('Template values were added to a new unsaved draft. Review every field and use Save lesson plan when ready. No saved plan was changed.');
    $('title').focus();
  }

  $('openTemplateImportButton').addEventListener('click', open);
  $('closeTemplateImportButton').addEventListener('click', close);
  input.addEventListener('change', event => readFile(event.target.files && event.target.files[0]));
  previewButton.addEventListener('click', preview);
  $('backToTemplateMappingButton').addEventListener('click', () => {
    previewStage.hidden = true;
    mappingStage.hidden = false;
    $('previewTemplateButton').focus();
  });
  applyButton.addEventListener('click', apply);
})();
