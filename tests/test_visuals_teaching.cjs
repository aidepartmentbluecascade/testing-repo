'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const teaching=require('../ai-visuals-teaching.js');
const models=['math','foundations','systems'].flatMap(group=>require('../ai-visuals-'+group+'.js').models);
const byId=new Map(models.map(model=>[model.id,model]));
const defaults=model=>Object.fromEntries(model.controls.map(control=>[control.id,control.value]));
function make(id,override={},level='beginner') {
  const model=byId.get(id),values={...defaults(model),...override},result=model.compute(values);
  return {model,values,result,lesson:teaching.get(model,result,values,level)};
}
function checkLesson(model,result,lesson) {
  assert.equal(lesson.steps.length,result.steps.length,model.id+' stage count');
  assert.deepEqual(lesson.coverage,{authored:result.steps.length,total:result.steps.length});
  assert.ok(lesson.goal.length>20);
  assert.ok(lesson.scenario.text.length>40);
  assert.ok(lesson.terms.length>=3);
  assert.deepEqual(Object.keys(lesson.controls).sort(),model.controls.map(control=>control.id).sort());
  for(const [i,step] of lesson.steps.entries()) {
    for(const key of ['title','what','why','example','watch','tryIt']) {
      assert.equal(typeof step[key],'string',`${model.id} ${i} ${key}`);
      assert.ok(step[key].trim().length>=8,`${model.id} ${i} ${key} missing`);
      assert.doesNotMatch(step[key],/\bNaN\b/,`${model.id} ${i} ${key} unresolved value`);
      if(key==='example')assert.doesNotMatch(step[key],/\bundefined\b/,`${model.id} ${i} unresolved example value`);
    }
  }
  const question=lesson.challenge;
  assert.ok(question.question.length>10);
  assert.ok(question.choices.length>=3);
  assert.ok(Number.isInteger(question.correct)&&question.correct>=0&&question.correct<question.choices.length);
  assert.ok(question.explanation.length>25);
}

test('all 18 models provide complete authored teaching at all three levels',()=>{
  assert.equal(models.length,18);
  assert.deepEqual([...teaching.modelIds].sort(),models.map(m=>m.id).sort());
  for(const model of models){
    const values=defaults(model),result=model.compute(values),original=JSON.stringify(result);
    const lessons=teaching.levels.map(level=>teaching.get(model,result,values,level));
    lessons.forEach(lesson=>checkLesson(model,result,lesson));
    assert.notEqual(lessons[0].steps[0].what,lessons[1].steps[0].what);
    assert.notEqual(lessons[0].challenge.question,lessons[1].challenge.question);
    assert.equal(lessons[2].steps[0].what,result.steps[0].explain);
    assert.equal(JSON.stringify(result),original,'teaching must not modify calculations or scene data');
  }
});

test('every individual control option or endpoint yields readable teaching',()=>{
  for(const model of models){
    const base=defaults(model);
    for(const control of model.controls){
      const variants=control.type==='select'?control.options.map(option=>option.value):[control.min,control.max];
      for(const value of variants){
        const values={...base,[control.id]:value},result=model.compute(values);
        checkLesson(model,result,teaching.get(model,result,values,'beginner'));
      }
    }
  }
});

test('tokenization cards follow every phrase and every available merge count',()=>{
  for(const prompt of ['cats sit','the cat sat','a cat','cat 🐈'])for(let merges=0;merges<=15;merges++){
    const {model,result,lesson}=make('tokenization',{prompt,merges});checkLesson(model,result,lesson);
    assert.ok(lesson.scenario.text.includes(prompt));
    result.steps.forEach((step,i)=>{
      if(step.title.startsWith('Merge ')){
        assert.ok(lesson.steps[i].example.includes('now there are '+step.metrics.find(m=>m.label==='Pieces after').value));
        for(const piece of step.panels[0].rows)assert.ok(lesson.steps[i].example.includes('“'+piece[1]+'”'));
      }
    });
  }
});

test('generation cards adapt to output length and cache-on/off paths',()=>{
  for(const prompt of [2,8])for(let outputs=1;outputs<=6;outputs++)for(const cache of ['on','off']){
    const {model,result,lesson}=make('generation-cache',{prompt,outputs,cache});checkLesson(model,result,lesson);
    assert.equal(lesson.steps.filter(step=>step.title.startsWith('Produce output token')).length,outputs-1);
    assert.ok(lesson.scenario.text.includes(String(prompt)+' tokens'));
  }
});

test('transformer training and inference keep exact stages and current target examples',()=>{
  for(const mode of ['training','inference'])for(const prompt of ['cat','dog','article'])for(const position of ['0','1','2'])for(const residual of ['on','off']){
    const {model,result,lesson}=make('transformer',{mode,prompt,position,residual});checkLesson(model,result,lesson);
    assert.equal(lesson.steps.length,mode==='training'?22:12);
    if(mode==='training'){
      const supervised=result.steps[12].panels[0].rows[0];
      assert.ok(lesson.steps[12].example.includes('“'+supervised[1]+'”'));
      const losses=result.steps[21].panels[0].rows[1];
      assert.ok(lesson.steps[21].example.includes(losses[1])&&lesson.steps[21].example.includes(losses[2]));
    }
  }
});

test('neural-network story names concrete scaled features and explanations use recomputed numbers',()=>{
  const before=make('neural-network'),after=make('neural-network',{x1:-1.2,target:'0',rate:0});
  assert.match(before.lesson.scenario.text,/urgency score.*sender-familiarity score/);
  assert.match(before.lesson.scenario.text,/0 is the baseline/);
  assert.match(after.lesson.steps[0].example,/-1.2/);
  assert.notEqual(before.lesson.steps[4].example,after.lesson.steps[4].example);
  const update=after.result.steps[8].panels[0].rows[0];
  assert.equal(update[1],update[3]);
  assert.ok(after.lesson.steps[8].example.includes('step size 0'));
  assert.match(before.lesson.steps[5].example,/upward, increasing the spam chance/);
  assert.match(after.lesson.steps[5].example,/downward, decreasing the spam chance/);
  assert.doesNotMatch(before.lesson.goal,/gradient/);
  assert.equal(before.lesson.controls.x1.label,'Email urgency score');
  assert.equal(before.lesson.controls.x2.label,'Sender familiarity score');
  assert.match(make('neural-network',{},'intermediate').lesson.steps[5].example,/0\.6875.*1.*-0\.3125/);
});

test('beginner model-internals examples explain results without raw vector dumps',()=>{
  for(const id of ['neural-network','self-attention','transformer','embeddings','tokenization','lora','distillation']){
    const {lesson}=make(id);
    for(const step of lesson.steps)assert.doesNotMatch(step.example,/\[\s*-?\d/,id+' '+step.title);
  }
  assert.match(make('transformer',{},'intermediate').lesson.steps[0].example,/\[/,'the precise vectors remain available at a higher level');
});

test('attention examples follow selected position and actual mask shares',()=>{
  for(const query of ['0','1','2'])for(const mask of ['causal','bidirectional']){
    const {model,result,lesson}=make('self-attention',{query,mask});checkLesson(model,result,lesson);
    assert.ok(lesson.steps[0].example.includes('“'+['The','cat','sat'][Number(query)]+'”'));
    for(const r of result.steps[5].panels[0].rows)assert.ok(lesson.steps[5].example.includes((Number(r[2])*100).toFixed(1)+'%'));
    assert.ok(lesson.terms.some(t=>t.term==='Vector'&&t.meaning.includes('list of numbers')));
  }
});

test('blocked backend branches never describe downstream work as executed',()=>{
  for(const auth of ['valid','invalid'])for(const body of ['valid','invalid'])for(const key of ['yes','no'])for(const failure of ['none','before','after']){
    const {model,result,lesson}=make('backend',{auth,body,key,failure});checkLesson(model,result,lesson);
    if(auth==='invalid')assert.match(lesson.steps[6].what,/does not run/);
    else if(body==='invalid')assert.match(lesson.steps[6].what,/does not run/);
    else assert.doesNotMatch(lesson.steps[6].what,/already stopped/);
  }
});

test('agent and MCP cards expose validation, budget, permission and approval stops',()=>{
  for(const schema of ['valid','invalid'])for(const action of ['lookup','send'])for(const budget of [0,1,2,3])for(const approval of ['yes','no']){
    const {model,result,lesson}=make('agent-loop',{schema,action,budget,approval});checkLesson(model,result,lesson);
    if(schema==='invalid')assert.match(lesson.steps[4].what,/not executed/);
    if(schema==='valid'&&budget===0)assert.match(lesson.steps[4].what,/not executed/);
  }
  for(const trust of ['yes','no'])for(const scope of ['yes','no'])for(const args of ['valid','invalid']){
    const {model,result,lesson}=make('mcp',{trust,scope,arguments:args});checkLesson(model,result,lesson);
    if(trust==='no')assert.match(lesson.steps[5].what,/does not proceed/);
    else if(scope==='no'||args==='invalid')assert.match(lesson.steps[5].what,/not called/);
  }
});

test('cache-hit cards skip provider execution even when failure is selected',()=>{
  const cached=make('routing-cache',{cache:'semantic',match:'paraphrase',scope:'same',failure:'yes'});
  assert.match(cached.lesson.steps[4].what,/skipped/);
  assert.match(cached.lesson.steps[4].example,/No primary or fallback model is called/);
  const missed=make('routing-cache',{cache:'off',failure:'yes'});
  assert.match(missed.lesson.steps[4].example,/fails, so a compatible fallback is used/);
});

test('security explanations and advanced checks remain valid for benign and injected cases',()=>{
  for(const document of ['safe','injected'])for(const intent of ['read','export'])for(const tenant of ['A','B'])for(const role of ['viewer','admin'])for(const approval of ['yes','no']){
    const {model,result,lesson}=make('security',{document,intent,tenant,role,approval});checkLesson(model,result,lesson);
    const calls=Number(result.steps[6].metrics.find(m=>m.label==='Tool executions').value);
    assert.match(lesson.steps[6].what,calls===0?/does not execute/:/executes once/);
    assert.doesNotMatch(make('security',{document},'advanced').lesson.challenge.question,/this injected action/);
  }
});

test('deployment cards explicitly stop blocked candidates before traffic',()=>{
  for(const tests of ['pass','fail'])for(const quality of [0.2,0.8,1])for(const traffic of [5,50])for(const errors of [0,20]){
    const {model,result,lesson}=make('deployment',{tests,quality,traffic,errors});checkLesson(model,result,lesson);
    if(tests==='fail'||quality<0.8)assert.match(lesson.steps[4].what,/no canary traffic/);
  }
});

test('unknown level defaults to beginner and genuinely new dynamic stages are labeled incomplete',()=>{
  const {model,result,values}=make('tokenization');
  const lesson=teaching.get(model,result,values,'expert-ish');assert.equal(lesson.level,'beginner');
  const changed={...result,steps:[...result.steps,{title:'A newly introduced operation',panels:[],metrics:[]}]};
  const incomplete=teaching.get(model,changed,values,'beginner');
  assert.equal(incomplete.coverage.authored,changed.steps.length-1);
  assert.equal(incomplete.steps.at(-1).authored,false);
  assert.match(incomplete.steps.at(-1).what,/does not yet have/);
});
