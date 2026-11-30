'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../learning-level.js'),'utf8');
const levels=['beginner','intermediate','advanced'];
function preference(stored=null,fail=false){
  const values=new Map(stored?[['arslan-learning-level-v1',stored]]:[]);
  const window={location:{hash:''},localStorage:{getItem(k){if(fail)throw Error('blocked');return values.get(k)||null;},setItem(k,v){if(fail)throw Error('blocked');values.set(k,v);}}};
  vm.runInNewContext(source,{window,URLSearchParams});return window.LearningLevel;
}
test('new learners start at Beginner; valid shared links take precedence over saved choices',()=>{
  assert.equal(preference().read(''),'beginner');
  const p=preference('advanced');
  assert.equal(p.read(''),'advanced');
  assert.equal(p.read('#/transformer?level=beginner&step=3'),'beginner');
  assert.equal(p.read('#/transformer?level=unknown'),'advanced');
  assert.equal(p.save('intermediate'),true);
  assert.equal(p.read(''),'intermediate');
  assert.equal(p.save('__proto__'),false);
});
test('storage failure keeps the selected level usable in memory and URL helpers retain inputs',()=>{
  const p=preference(null,true);
  assert.equal(p.save('intermediate'),false);
  assert.equal(p.read(''),'intermediate');
  const url=p.withLevel('#/transformer?step=17&v.target=cat','advanced');
  const query=new URLSearchParams(url.split('?')[1]);
  assert.equal(query.get('step'),'17');assert.equal(query.get('v.target'),'cat');assert.equal(query.get('level'),'advanced');
});
test('all 160 original concepts have complete, distinct teaching content for all three levels',()=>{
  const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../'+name),'utf8'));
  const original=read('ai-roadmap-data.json');
  const content={...read('ai-roadmap-levels-a.json').topics,...read('ai-roadmap-levels-b.json').topics};
  const expected=original.areas.flatMap(a=>a.topics.map(t=>`${a.id}/${t.id}`));
  assert.equal(expected.length,160);assert.deepEqual(Object.keys(content).sort(),expected.slice().sort());
  for(const key of expected){
    for(const level of levels){
      const c=content[key][level],tag=`${key} ${level}`;
      assert.ok(c,tag);
      assert.ok(c.definition.length>25,tag+' definition');
      assert.ok(c.explanation.length>=2,tag+' explanation');
      assert.ok(c.example.scenario.length>35,tag+' scenario');
      assert.ok(c.example.walkthrough.length>=3,tag+' steps');
      assert.ok(c.example.result.length>15,tag+' result');
      assert.ok(c.exercise.prompt&&c.exercise.hint&&c.exercise.solution,tag+' practice');
      assert.equal(c.quiz.options.length,4,tag+' choices');
      assert.equal(new Set(c.quiz.options).size,4,tag+' unique choices');
      assert.ok(Number.isInteger(c.quiz.correct)&&c.quiz.correct>=0&&c.quiz.correct<4,tag+' answer');
      assert.ok(c.quiz.explanation.length>20,tag+' feedback');
      assert.ok(c.terms.length>=2&&c.terms.every(t=>t.term&&t.meaning),tag+' vocabulary');
      assert.ok(c.takeaways.length>=2&&c.pitfalls.length>=1,tag+' recall');
      assert.doesNotMatch(JSON.stringify(c),/\b(?:TODO|PLACEHOLDER)\b/,'unfinished text: '+tag);
    }
    assert.notEqual(content[key].beginner.definition,content[key].intermediate.definition,key+' actual content changes');
    assert.notEqual(content[key].beginner.example.scenario,content[key].advanced.example.scenario,key+' examples change');
    assert.notEqual(content[key].beginner.quiz.question,content[key].advanced.quiz.question,key+' checks change');
  }
});
