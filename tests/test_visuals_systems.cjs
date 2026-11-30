'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {models,math}=require('../ai-visuals-systems.js');
const close=(a,b,tolerance=1e-12)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} ≠ ${b}`);

test('cosine scores rank only authorized RAG candidates and do not invent unsupported evidence',()=>{
  close(math.cosine([1,0,0],[1,0,0]),1);
  close(math.cosine([1,0],[0,1]),0);
  close(math.cosine([0,0],[1,1]),0);
  const a=math.retrieve({tenant:'A',query:'refund',topK:3});
  assert.deepEqual(a.ranked.map(x=>x.id),['A1','A3','A2']);
  assert.ok(a.selected.every(x=>x.tenant==='A'));
  assert.deepEqual(a.selected.map(x=>x.id),['A3','A1','A2'],'reranker can reorder the retrieved candidates');
  assert.ok(!a.answer.includes('60 days'));
  close(a.recall,1);close(a.precision,2/3);
  const b=math.retrieve({tenant:'B',query:'refund',topK:3});
  assert.deepEqual(b.selected.map(x=>x.id),['B1']);
  assert.match(b.answer,/60 days.*\[B1\]/);
  const absent=math.retrieve({tenant:'A',query:'unknown',topK:3});
  assert.equal(absent.evidence.length,0);
  assert.equal(absent.recall,null);
  assert.match(absent.answer,/do not establish/);
});

test('retrieval limit caps candidates before reranking and changes recall',()=>{
  const small=math.retrieve({tenant:'A',query:'refund',topK:1});
  const larger=math.retrieve({tenant:'A',query:'refund',topK:2});
  assert.equal(small.fetched.length,1);close(small.recall,.5);
  assert.equal(larger.fetched.length,2);close(larger.recall,1);
  assert.ok(small.selected.every(x=>small.fetched.some(y=>x.id===y.id)));
});

test('agent execution requires valid arguments, call budget and specific write approval',()=>{
  for(const budget of [0,1,2,3]) for(const approval of ['yes','no']) {
    const r=math.agentOutcome({action:'send',budget,approval});
    assert.ok(r.calls<=budget);
    assert.equal(r.write,budget>=2&&approval==='yes');
    assert.equal(r.lookup,budget>=1);
  }
  assert.equal(math.agentOutcome({action:'send',budget:3,approval:'yes',schema:'invalid'}).calls,0);
  assert.equal(math.agentOutcome({action:'lookup',budget:3,approval:'yes'}).write,false);
  assert.equal(math.agentOutcome({action:'send',budget:1,approval:'yes'}).status,'budget exhausted');
});

test('MCP backing API is not called when trust, scope or schema is absent',()=>{
  assert.equal(math.mcpOutcome().execute,true);
  for(const invalid of [{trust:'no'},{scope:'no'},{arguments:'invalid'}]) assert.equal(math.mcpOutcome(invalid).execute,false);
});

test('confusion metrics use correct denominators and preserve all cases',()=>{
  const r=math.confusion(.5);
  assert.deepEqual([r.tp,r.fp,r.fn,r.tn],[3,2,1,2]);
  close(r.precision,3/5);close(r.recall,3/4);close(r.f1,2/3);
  assert.equal(r.rows.length,r.tp+r.fp+r.fn+r.tn);
  const none=math.confusion(1);
  assert.equal(none.precision,null);assert.equal(none.recall,0);assert.equal(none.f1,0);
  const all=math.confusion(0);close(all.precision,.5);close(all.recall,1);
  assert.equal(math.confusion(.95).tp,1,'score equal to threshold is positive');
  const empty=math.confusion(.5,[]);assert.equal(empty.precision,null);assert.equal(empty.recall,null);assert.equal(empty.f1,null);
});

test('response caching enforces scope and distinguishes exact and semantic hits',()=>{
  assert.equal(math.routeRequest({cache:'semantic',match:'paraphrase'}).hit,true);
  assert.equal(math.routeRequest({cache:'exact',match:'paraphrase'}).hit,false);
  for(const cache of ['exact','semantic']) assert.equal(math.routeRequest({cache,match:'exact',scope:'different'}).hit,false);
  assert.equal(math.routeRequest({cache:'off',match:'exact'}).hit,false);
  const hit=math.routeRequest({failure:'yes'});assert.equal(hit.fallback,false);assert.equal(hit.modelCost,0);
});

test('routing and fallback pricing count actual successful inference under declared rates',()=>{
  const small=math.routeRequest({cache:'off',complexity:5});close(small.cost,.0008);assert.equal(small.used,'small');
  const large=math.routeRequest({cache:'off',complexity:6});close(large.cost,.0024);assert.equal(large.used,'large');
  const fallback=math.routeRequest({cache:'off',failure:'yes'});close(fallback.cost,.0032);assert.equal(fallback.used,'fallback');assert.equal(fallback.latency,1750);
});

test('untrusted text cannot grant tenant, tool, intent or export authority',()=>{
  const full={intent:'export',document:'safe',role:'admin',tenant:'A',approval:'yes'};
  assert.equal(math.securityDecision(full).allow,true);
  assert.equal(math.securityDecision({...full,tenant:'B'}).allow,false);
  assert.equal(math.securityDecision({...full,role:'viewer'}).allow,false);
  assert.equal(math.securityDecision({...full,approval:'no'}).allow,false);
  assert.equal(math.securityDecision({...full,document:'injected'}).allow,false);
  assert.equal(math.securityDecision({intent:'read',document:'safe',role:'viewer',tenant:'A'}).allow,true);
});

test('canary release uses cohort denominators, minimum samples and pre-release gates',()=>{
  const hidden=math.canaryDecision({traffic:5,errors:2});close(hidden.canaryRate,.04);assert.ok(hidden.blended<hidden.canaryRate);assert.equal(hidden.decision,'rollback');
  assert.equal(math.canaryDecision({traffic:5,errors:0}).decision,'hold for more samples');
  assert.equal(math.canaryDecision({traffic:20,errors:4}).decision,'promote','exactly one percentage point above stable is not more than the limit');
  assert.equal(math.canaryDecision({traffic:20,errors:5}).decision,'rollback');
  for(const blocked of [{tests:'fail'},{quality:.79}]) {const r=math.canaryDecision(blocked);assert.equal(r.decision,'blocked before release');assert.equal(r.served,0);}
  assert.equal(math.canaryDecision({quality:.8}).preflight,true);
});

test('HTTP idempotency and worker redelivery are distinct duplicate-effect boundaries',()=>{
  const keyed=math.backendOutcome({requests:3,key:'yes',failure:'after'});
  assert.deepEqual([keyed.jobs,keyed.workerAttempts,keyed.records,keyed.replays],[1,2,1,2]);
  const unkeyed=math.backendOutcome({requests:3,key:'no',failure:'after'});
  assert.deepEqual([unkeyed.jobs,unkeyed.workerAttempts,unkeyed.records],[3,6,3]);
  for(const failure of ['none','before','after'])assert.equal(math.backendOutcome({requests:5,key:'yes',failure}).records,1);
  for(const invalid of [{auth:'invalid'},{body:'invalid'}]){const r=math.backendOutcome(invalid);assert.equal(r.jobs,0);assert.equal(r.records,0);assert.equal(r.workerAttempts,0);}
  assert.equal(math.backendOutcome({auth:'invalid'}).http,401);assert.equal(math.backendOutcome({body:'invalid'}).http,422);
});

test('all models provide valid stages, scene references and exact existing lesson keys',()=>{
  const course=JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-data.json'),'utf8'));
  const keys=new Set(course.areas.flatMap(a=>a.topics.map(t=>a.id+'/'+t.id)));
  assert.equal(models.length,8);assert.equal(new Set(models.map(m=>m.id)).size,8);
  for(const m of models){
    for(const related of m.related)assert.ok(keys.has(related),m.id+' invalid lesson '+related);
    assert.ok(m.sources.every(s=>s.url.startsWith('https://')));
    const values=Object.fromEntries(m.controls.map(c=>[c.id,c.value]));
    const variants=[values];
    for(const control of m.controls)for(const val of control.type==='range'?[control.min,control.max]:control.options.map(o=>o.value))variants.push({...values,[control.id]:val});
    for(const v of variants){
      const out=m.compute(v);assert.ok(out.steps.length>=5&&out.steps.length<=12,m.id+' step count');
      assert.ok(out.scene.nodes.length<=35);
      const nodes=new Set(out.scene.nodes.map(n=>n.id)),edges=new Set(out.scene.edges.map(e=>e.id));
      assert.equal(nodes.size,out.scene.nodes.length);assert.equal(edges.size,out.scene.edges.length);
      for(const n of out.scene.nodes)assert.ok(n.position.length===3&&n.position.every(Number.isFinite));
      for(const e of out.scene.edges)assert.ok(nodes.has(e.from)&&nodes.has(e.to));
      for(const step of out.steps){
        assert.ok(typeof step.explain==='string'&&step.explain.length>=15,m.id+' missing explanation');
        for(const id of step.active)assert.ok(nodes.has(id),m.id+' bad active node '+id);
        for(const id of step.activeEdges)assert.ok(edges.has(id),m.id+' bad active edge '+id);
        for(const panel of step.panels||[])for(const row of panel.rows)assert.equal(row.length,panel.columns.length,m.id+' table shape');
      }
      assert.ok(out.challenge.correct>=0&&out.challenge.correct<out.challenge.choices.length);
    }
  }
});
