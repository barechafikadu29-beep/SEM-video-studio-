'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');

test('loads differentiation validator before planner logic',()=>{
 const script=html.indexOf('<script src="differentiation-validator.js"></script>');
 const planner=html.indexOf("const KEY='sem_teacher_plans_mvp_v1'");
 assert.ok(script>=0&&planner>script);
});
test('provides optional teacher-authored variant editor with autonomy guidance',()=>{
 assert.match(html,/<textarea id="differentiationVariants"/);
 assert.match(html,/You decide whether and how to use each option/);
 assert.match(html,/not learner labels or fixed ability groups/);
});
test('parses flexible variant lines and validates objective references',()=>{
 assert.match(html,/function differentiationFromForm\\(alignment\\)/);
 assert.match(html,/differentiationFromForm\\(alignment\\)/);
 assert.match(html,/SemDifferentiation\.validateDifferentiation/);
 assert.match(html,/invalid objective reference/);
});
test('restores and saves differentiation variants with stable matching IDs',()=>{
 assert.match(html,/const d=p\?\.differentiation/);
 assert.match(html,/previous\?\.variants\?\.find/);
 assert.match(html,/p\.differentiation=differentiation/);
});
test('backup import allowlists and validates optional differentiation before merge confirmation',()=>{
 assert.match(html,/'differentiation'/);
 const validation=html.indexOf('SemDifferentiation.validateDifferentiation(row.differentiation,objectiveIds)');
 const confirmation=html.indexOf("if(!confirm('Merge ");
 assert.ok(validation>=0&&confirmation>validation);
});
test('legacy backups without differentiation remain compatible',()=>{
 assert.match(html,/if\(row\.differentiation!==undefined\)/);
});
test('restored multiline editors join entries with real newline characters',()=>{
 const start=html.indexOf('function writeForm(p){');
 const end=html.indexOf('\nfunction save()',start);
 assert.ok(start>=0&&end>start,'writeForm function should be present');
 const writeForm=html.slice(start,end);
 const actual=".join('\\n')";
 const escaped=".join('\\\\n')";
 for(const field of ['alignmentObjectives','alignmentActivities','alignmentAssessments','alignmentNotAssessed','differentiationVariants']){
  assert.ok(writeForm.includes("$('"+field+"').value="),'writeForm should restore '+field);
 }
 assert.equal(writeForm.split(actual).length-1,5,'all five multiline editor fields should use real newline joins');
 assert.equal(writeForm.includes(escaped),false,'restoration must not join with a literal backslash-n');
});
