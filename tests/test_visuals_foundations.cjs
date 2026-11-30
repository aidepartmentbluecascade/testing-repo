'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {models,math:m}=require('../ai-visuals-foundations.js');
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
const defaults=model=>Object.fromEntries(model.controls.map(c=>[c.id,c.value]));
const allTopicKeys=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-data.json'),'utf8')).areas.flatMap(a=>a.topics.map(t=>a.id+'/'+t.id)));

test('BPE chooses the lowest available ranked adjacent pair and preserves input order',()=>{
  const result=m.tokenizeBPE('cats sit');
  assert.deepEqual(result.tokens.map(t=>t.text),['▁cats','▁sit']);
  assert.equal(result.tokens.map(t=>t.text).join('').slice(1).replaceAll('▁',' '),'cats sit');
  for(const trace of result.trace){
    const ranks=trace.before.slice(0,-1).map((t,i)=>m.BPE_RULES.findIndex(([a,b])=>a===t.text&&b===trace.before[i+1].text)).filter(x=>x>=0);
    assert.equal(trace.rank,Math.min(...ranks)+1);
    assert.ok(trace.tokens.length<trace.before.length);
  }
  assert.deepEqual(result.tokens.flatMap(t=>t.indices),Array.from({length:result.characters.length},(_,i)=>i));
  for(let i=0;i<result.tokens.length;i++)assert.equal(m.BPE_VOCAB[result.ids[i]-1],result.tokens[i].text);
});

test('BPE zero-rule and Unicode cases explicitly use character units',()=>{
  const plain=m.tokenizeBPE('cat 🐈',0);
  assert.deepEqual(plain.characters,['▁','c','a','t','▁','🐈']);
  assert.equal(plain.tokens.length,6);
  assert.equal(plain.trace.length,0);
  const merged=m.tokenizeBPE('cat 🐈');
  assert.deepEqual(merged.tokens.map(t=>t.text),['▁cat','▁','🐈']);
  assert.ok(merged.embeddings.every(row=>row.length===3&&row.every(Number.isFinite)));
});

test('cosine is scale invariant and handles opposite, perpendicular and invalid vectors',()=>{
  near(m.cosine([1,0,0],[5,0,0]),1);
  near(m.cosine([1,0,0],[0,1,0]),0);
  near(m.cosine([1,0,0],[-1,0,0]),-1);
  assert.throws(()=>m.cosine([0,0,0],[1,2,3]),RangeError);
  const query=[1,.1,.1],scaled=query.map(x=>x*3);
  const a=m.rankVectors(query),b=m.rankVectors(scaled);
  assert.deepEqual(a.map(x=>x.id),b.map(x=>x.id));
  a.forEach((x,i)=>near(x.score,b[i].score));
  assert.equal(a[0].id,'cat');
});

test('KV accounting includes prefill and N minus one decode inputs',()=>{
  const cached=m.cacheCost(4,4,2,true),uncached=m.cacheCost(4,4,2,false);
  assert.deepEqual(cached.rows.map(x=>x.processed),[4,1,1,1]);
  assert.deepEqual(uncached.rows.map(x=>x.processed),[4,5,6,7]);
  assert.equal(cached.cachedWork,7);
  assert.equal(cached.uncachedWork,22);
  assert.equal(cached.storedPositions,7);
  assert.equal(cached.cacheBytes,7*2*2*2*4*2);
  assert.equal(uncached.cacheBytes,0);
  assert.equal(uncached.work,22);
  const firstOnly=m.cacheCost(8,1,4,true);
  assert.equal(firstOnly.cachedWork,firstOnly.uncachedWork);
  assert.equal(firstOnly.storedPositions,8);
});

test('KV cache memory scales with layers while the position-count metric does not',()=>{
  const a=m.cacheCost(3,5,1,true),b=m.cacheCost(3,5,4,true);
  assert.equal(b.cacheBytes,4*a.cacheBytes);
  assert.equal(a.work,b.work);
});

test('LoRA zero B and zero alpha preserve the frozen output for every allowed rank',()=>{
  for(const rank of [1,2,3]){
    const zeroB=m.loraCompute(rank,6,true),zeroAlpha=m.loraCompute(rank,0,false);
    zeroB.adapted.forEach((v,i)=>near(v,zeroB.base[i]));
    zeroAlpha.adapted.forEach((v,i)=>near(v,zeroAlpha.base[i]));
    assert.equal(zeroB.trainable,7*rank);
  }
});

test('LoRA factorized output equals the merged matrix multiplication',()=>{
  for(const rank of [1,2,3])for(const alpha of [.5,2,6]){
    const r=m.loraCompute(rank,alpha,false);
    const mergedOutput=r.merged.map(row=>row.reduce((s,w,j)=>s+w*m.LORA_X[j],0));
    mergedOutput.forEach((v,i)=>near(v,r.adapted[i]));
  }
});

test('symmetric quantization respects integer bounds and nearest-grid error',()=>{
  for(const bits of [2,4,8])for(const outlier of [.9,1.1,6]){
    const w=[-.92,-.61,-.18,0,.12,.47,.79,outlier],r=m.symmetricQuantize(w,bits);
    assert.ok(r.ints.every(v=>Number.isInteger(v)&&Math.abs(v)<=r.qmax));
    assert.equal(r.restored[3],0);
    assert.ok(r.maxError<=r.scale/2+1e-12);
    r.errors.forEach((e,i)=>near(e,r.restored[i]-w[i]));
  }
  assert.deepEqual(m.symmetricQuantize([-1,-.5,.5,1],2).ints,[-1,-1,1,1]);
  assert.deepEqual(m.symmetricQuantize([0,0],4).restored,[0,0]);
});

test('quantization highlights the actual maximum absolute weight that sets the scale',()=>{
  const model=models.find(m=>m.id==='quantization');
  for(const [outlier,expected] of [[.9,'w0'],[1.1,'w7']]){
    const result=model.compute({...defaults(model),outlier});
    const scaleStep=result.steps.find(s=>s.title==='Choose one shared scale');
    assert.equal(scaleStep.active[0],expected);
  }
});

test('a shared outlier increases scale and can collapse a small weight to zero',()=>{
  const small=m.symmetricQuantize([.12,1.1],4),large=m.symmetricQuantize([.12,6],4);
  assert.ok(large.scale>small.scale);
  assert.notEqual(small.ints[0],0);
  assert.equal(large.ints[0],0);
});

test('distillation analytic gradient matches finite differences with T-squared scaling',()=>{
  const epsilon=1e-5;
  for(const T of [.5,2,5])for(const alpha of [0,.7,1])for(const label of [0,1]){
    const r=m.distillObjective(m.STUDENT,m.TEACHER,T,alpha,label);
    for(let i=0;i<4;i++){
      const plus=[...m.STUDENT],minus=[...m.STUDENT];plus[i]+=epsilon;minus[i]-=epsilon;
      const numerical=(m.distillObjective(plus,m.TEACHER,T,alpha,label).loss-m.distillObjective(minus,m.TEACHER,T,alpha,label).loss)/(2*epsilon);
      near(r.gradient[i],numerical,2e-8);
    }
    near(r.gradient.reduce((a,b)=>a+b,0),0,1e-12);
    near(r.p.reduce((a,b)=>a+b,0),1);near(r.q.reduce((a,b)=>a+b,0),1);
  }
});

test('distillation update preserves teacher and zero-rate state; a small step lowers loss',()=>{
  const teacher=[...m.TEACHER],student=[...m.STUDENT];
  const frozen=m.distillStep(2,.7,0,0),updated=m.distillStep(2,.7,.5,0);
  assert.deepEqual(frozen.logits,student);near(frozen.before.loss,frozen.after.loss);
  assert.ok(updated.after.loss<updated.before.loss);
  assert.deepEqual(m.TEACHER,teacher);assert.deepEqual(m.STUDENT,student);
  near(m.distillObjective(m.TEACHER,m.TEACHER,2,1,0).kl,0);
});

test('all six models satisfy scene and lesson contracts at control boundaries',()=>{
  assert.equal(models.length,6);
  for(const model of models){
    assert.ok(model.related.every(k=>allTopicKeys.has(k)),model.id+' has an unknown topic');
    const base=defaults(model),variants=[base];
    for(const c of model.controls){
      for(const value of c.type==='range'?[c.min,c.max]:c.options.map(o=>o.value))variants.push({...base,[c.id]:value});
    }
    for(const values of variants){
      const result=model.compute(values);
      assert.ok(result.steps.length>=5&&result.steps.length<=12,model.id+' '+result.steps.length+' steps');
      assert.ok(result.challenge.correct>=0&&result.challenge.correct<result.challenge.choices.length);
      for(const step of result.steps){
        const scene=step.scene||result.scene;
        assert.ok(scene.nodes.length<=35);
        const ids=new Set(scene.nodes.map(n=>n.id));assert.equal(ids.size,scene.nodes.length);
        scene.nodes.forEach(n=>assert.ok(n.position.length===3&&n.position.every(Number.isFinite)));
        scene.edges.forEach(e=>assert.ok(ids.has(e.from)&&ids.has(e.to)));
        (step.active||[]).forEach(id=>assert.ok(ids.has(id),model.id+': '+id));
        const edgeIds=new Set(scene.edges.map(e=>e.id));
        (step.activeEdges||[]).forEach(id=>assert.ok(edgeIds.has(id),model.id+': '+id));
        (step.panels||[]).forEach(p=>p.rows.forEach(row=>assert.equal(row.length,p.columns.length)));
      }
    }
  }
});
