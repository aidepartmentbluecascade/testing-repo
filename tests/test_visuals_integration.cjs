'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const models=['math','foundations','systems'].flatMap(n=>require(path.join(root,`ai-visuals-${n}.js`)).models);
const source=JSON.parse(fs.readFileSync(path.join(root,'ai-roadmap-data.json'),'utf8'));
const topics=new Set(source.areas.flatMap(a=>a.topics.map(t=>`${a.id}/${t.id}`)));
const defaults=m=>Object.fromEntries(m.controls.map(c=>[c.id,c.value]));

test('all 18 models and generated links match real roadmap topics without changing the 160 concepts',()=>{
  assert.equal(models.length,18);assert.equal(new Set(models.map(m=>m.id)).size,18);assert.equal(topics.size,160);
  const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'ai-visuals-links.js'),'utf8'),context);
  const catalog=context.window.AIVisualCatalog;
  assert.equal(catalog.models.length,18);
  for(const m of models){
    const item=catalog.models.find(x=>x.id===m.id);assert.ok(item);assert.equal(item.title,m.title);
    assert.deepEqual(Array.from(item.related),m.related);
    for(const key of m.related){assert.ok(topics.has(key),`${m.id} invalid topic ${key}`);assert.ok(catalog.byTopic[key].includes(m.id));}
    assert.ok(m.limitation.length>30,`${m.id} needs visible assumptions`);
    assert.ok(m.sources.length>0);for(const s of m.sources){assert.ok(s.label);assert.equal(new URL(s.url).protocol,'https:');}
  }
  assert.equal(Object.keys(catalog.byArea).length,8);
});

test('every stage has finite 3D geometry, valid highlights, rectangular calculations and a usable challenge',()=>{
  for(const m of models){
    const cases=[defaults(m)];
    for(const c of m.controls){const variants=c.type==='range'?[c.min,c.max]:c.options.map(o=>o.value);for(const value of variants)cases.push({...defaults(m),[c.id]:value});}
    for(const values of cases){
      const r=m.compute(values);assert.ok(r.steps.length>=5,`${m.id} needs a process`);assert.ok(r.explore.length>=2);assert.ok(r.challenge.choices.length>=2);assert.ok(Number.isInteger(r.challenge.correct));assert.ok(r.challenge.correct>=0&&r.challenge.correct<r.challenge.choices.length);
      for(const step of r.steps){
        assert.ok(step.title&&step.explain,`${m.id} empty stage`);
        const scene=step.scene||r.scene,ids=new Set(scene.nodes.map(n=>n.id)),edges=new Set(scene.edges.map(e=>e.id));
        assert.equal(ids.size,scene.nodes.length);assert.equal(edges.size,scene.edges.length);assert.ok(scene.nodes.length<=40,`${m.id} scene is too crowded`);
        for(const node of scene.nodes){assert.equal(node.position.length,3);assert.ok(node.position.every(Number.isFinite),`${m.id}/${node.id} invalid coordinate`);assert.ok(node.label&&node.detail);}
        for(const edge of scene.edges){assert.ok(ids.has(edge.from));assert.ok(ids.has(edge.to));if(edge.weight!==undefined){assert.ok(Number.isFinite(edge.weight));assert.ok(edge.weight>=0&&edge.weight<=1);}}
        for(const id of step.active||[])assert.ok(ids.has(id),`${m.id} missing active node ${id}`);
        for(const id of step.activeEdges||[])assert.ok(edges.has(id),`${m.id} missing active edge ${id}`);
        for(const p of step.panels||[]){assert.ok(p.columns.length>0);for(const row of p.rows)assert.equal(row.length,p.columns.length,`${m.id} ragged table ${p.title}`);}
        for(const metric of step.metrics||[]){assert.ok(!/\b(?:NaN|undefined|Infinity)\b/.test(String(metric.value)),`${m.id} invalid displayed metric`);}
      }
    }
  }
});

test('studio HTML references local allowlisted assets and has text/keyboard alternatives',()=>{
  const html=fs.readFileSync(path.join(root,'ai-visuals.html'),'utf8');
  for(const match of html.matchAll(/(?:src|href)="(\/ai-visuals[^"#]+)"/g))assert.ok(fs.existsSync(path.join(root,match[1])));
  assert.doesNotMatch(html,/\son(?:click|load|error)=/);
  for(const id of ['scene-canvas','node-picker','step-scrubber','step-tables','flat-view','step-prev','step-next','play-pause'])assert.ok(html.includes(`id="${id}"`));
  assert.match(html,/canvas[^>]+tabindex="0"/);
  assert.match(fs.readFileSync(path.join(root,'ai-roadmap.js'),'utf8'),/visualLinks\(t\)/);
});
