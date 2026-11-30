'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {models, math} = require('../ai-visuals-math.js');
const near = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not within ${tolerance} of ${expected}`);
const sum = xs => xs.reduce((a, b) => a + b, 0);
const clone = x => JSON.parse(JSON.stringify(x));
const defaults = model => Object.fromEntries(model.controls.map(c => [c.id, c.value]));

// Numerical differentiation independently checks the complete chain rule, not just output shape.
test('all nine backprop gradients match centered finite differences for both binary targets', () => {
  const epsilon = 1e-5;
  for (const target of [0, 1]) {
    const params = math.initialNetwork(), x = [0.8, -0.4], grad = math.networkGradients(params, math.networkForward(params, x, target));
    const paths = [['w', 0, 0], ['w', 0, 1], ['w', 1, 0], ['w', 1, 1], ['b', 0], ['b', 1], ['v', 0], ['v', 1], ['c']];
    const read = (object, path) => path.reduce((value, key) => value[key], object);
    const shift = (object, path, amount) => {let parent = object; for (const key of path.slice(0, -1)) parent = parent[key]; parent[path.at(-1)] += amount;};
    for (const path of paths) {
      const plus = clone(params), minus = clone(params); shift(plus, path, epsilon); shift(minus, path, -epsilon);
      const derivative = (math.networkForward(plus, x, target).loss - math.networkForward(minus, x, target).loss) / (2 * epsilon);
      near(read(grad, path), derivative, 1e-8);
    }
  }
});

test('input gradients also match finite differences and zero features give zero associated weight gradients', () => {
  const p = math.initialNetwork(), x = [0, -0.4], forward = math.networkForward(p, x, 1), g = math.networkGradients(p, forward), eps = 1e-5;
  near(g.w[0][0], 0); near(g.w[1][0], 0);
  for (let i = 0; i < 2; i++) {
    const plus = [...x], minus = [...x]; plus[i] += eps; minus[i] -= eps;
    near(g.dx[i], (math.networkForward(p, plus, 1).loss - math.networkForward(p, minus, 1).loss) / (2 * eps), 1e-8);
  }
});

test('one simultaneous SGD update preserves original parameters and reduces the default-example loss', () => {
  const p = math.initialNetwork(), original = clone(p), before = math.networkForward(p, [0.8, -0.4], 1), g = math.networkGradients(p, before), updated = math.networkUpdate(p, g, 0.25);
  assert.deepEqual(p, original);
  assert.ok(math.networkForward(updated, [0.8, -0.4], 1).loss < before.loss);
  assert.deepEqual(math.networkUpdate(p, g, 0), p);
  near(updated.w[0][0], p.w[0][0] - 0.25 * g.w[0][0]);
});

test('changing a target leaves the original forward prediction unchanged and changes the gradient sign', () => {
  const p = math.initialNetwork(), negative = math.networkForward(p, [0.8, -0.4], 0), positive = math.networkForward(p, [0.8, -0.4], 1);
  near(negative.probability, positive.probability);
  assert.ok(math.networkGradients(p, negative).delta > 0);
  assert.ok(math.networkGradients(p, positive).delta < 0);
});

test('binary cross-entropy stays finite for extreme positive and negative logits', () => {
  for (const c of [-1000, 1000]) for (const target of [0, 1]) {
    const p = math.initialNetwork(); p.c = c;
    const result = math.networkForward(p, [0, 0], target);
    assert.ok(Number.isFinite(result.loss)); assert.ok(result.loss >= 0);
    assert.ok(Number.isFinite(math.networkGradients(p, result).c));
  }
});

test('stable softmax is normalized, shift invariant, and handles masked entries exactly', () => {
  const p = math.softmax([1000, 1001, -Infinity]), q = math.softmax([0, 1, -Infinity]);
  near(sum(p), 1); near(p[0], q[0]); near(p[1], q[1]); assert.equal(p[2], 0);
  assert.throws(() => math.softmax([-Infinity, -Infinity]));
});

test('causal attention gives zero probability to future keys and the first output equals its own value', () => {
  const a = math.smallAttention({mask: 'causal', feature: 1});
  for (let i = 0; i < 3; i++) {near(sum(a.probabilities[i]), 1); for (let j = i + 1; j < 3; j++) assert.equal(a.probabilities[i][j], 0);}
  a.output[0].forEach((value, i) => near(value, a.v[0][i]));
  const unmasked = math.smallAttention({mask: 'bidirectional', feature: 1});
  assert.ok(unmasked.probabilities[0][2] > 0);
});

test('attention weighted sums match an independent scalar calculation', () => {
  const q = [[1, 0], [0, 1]], k = [[1, 0], [0, 1]], v = [[2, -1], [4, 3]];
  const a = math.attention(q, k, v, false), weight = Math.exp(1 / Math.sqrt(2)) / (Math.exp(1 / Math.sqrt(2)) + 1);
  near(a.probabilities[0][0], weight);
  near(a.output[0][0], 2 * weight + 4 * (1 - weight));
  near(a.output[0][1], -weight + 3 * (1 - weight));
});

test('layer norm uses population variance, normalizes per row, and handles constant rows', () => {
  const row = math.layerNorm([1, 2, 3, 4]); near(row.mean, 2.5); near(row.variance, 1.25);
  near(sum(row.output), 0); near(sum(row.output.map(x => x * x)) / 4, 1.25 / (1.25 + 1e-5));
  assert.deepEqual(math.layerNorm([7, 7, 7, 7]).output, [0, 0, 0, 0]);
});

test('the tiny transformer preserves expected tensor shapes and normalized probability rows', () => {
  const a = math.transformerForward({prompt: 'cat', positionScale: 0.25, residual: 'on'});
  assert.equal(a.x.length, 3); a.x.forEach(row => assert.equal(row.length, 4));
  assert.equal(a.heads.length, 2);
  a.heads.forEach(head => {head.output.forEach(row => assert.equal(row.length, 2)); head.probabilities.forEach((row, i) => {near(sum(row), 1); for (let j = i + 1; j < row.length; j++) assert.equal(row[j], 0);});});
  a.hidden.forEach(row => {assert.equal(row.length, 6); assert.ok(row.every(x => x >= 0));});
  a.probabilities.forEach(row => {assert.equal(row.length, 7); near(sum(row), 1); assert.ok(row.every(Number.isFinite));});
});

test('future token changes do not leak into an earlier decoder output', () => {
  const a = math.transformerForward({prompt: 'cat'}), b = math.transformerForward({prompt: 'dog'});
  a.probabilities[0].forEach((p, i) => near(p, b.probabilities[0][i], 1e-12));
  assert.notDeepEqual(a.probabilities[2], b.probabilities[2]);
});

test('position and residual controls alter actual transformer arithmetic', () => {
  const normal = math.transformerForward({positionScale: 0.25, residual: 'on'}), noPosition = math.transformerForward({positionScale: 0, residual: 'on'}), noResidual = math.transformerForward({positionScale: 0.25, residual: 'off'});
  assert.deepEqual(noPosition.x, noPosition.embedding);
  assert.notDeepEqual(normal.probabilities[2], noPosition.probabilities[2]);
  assert.deepEqual(noResidual.residual1, noResidual.projected);
  assert.deepEqual(noResidual.residual2, noResidual.ff);
  assert.notDeepEqual(normal.probabilities[2], noResidual.probabilities[2]);
});

test('top-p includes the threshold-crossing candidate, renormalizes, and keeps every candidate at one', () => {
  const logits = [Math.log(0.5), Math.log(0.3), Math.log(0.2)];
  const a = math.sampleDistribution(logits, 1, 0.7, 0.7);
  assert.deepEqual(a.kept, [0, 1]); near(a.mass, 0.8); near(sum(a.filtered), 1); assert.equal(a.filtered[2], 0);
  const all = math.sampleDistribution([2.4, 1.6, 0.8, 0.2, -0.7], 0.1, 1, 0);
  assert.equal(all.kept.length, 5);
});

test('sampling uses half-open cumulative intervals and a tiny nucleus is deterministic', () => {
  const logits = [0, 0];
  assert.equal(math.sampleDistribution(logits, 1, 1, 0).picked, 0);
  assert.equal(math.sampleDistribution(logits, 1, 1, 0.4999).picked, 0);
  assert.equal(math.sampleDistribution(logits, 1, 1, 0.5).picked, 1);
  assert.equal(math.sampleDistribution(logits, 1, 1, 0.999).picked, 1);
  for (const draw of [0, 0.5, 0.999]) assert.equal(math.sampleDistribution([2, 1, 0], 1, 0.1, draw).picked, 0);
  assert.throws(() => math.sampleDistribution(logits, 0, 1, 0.5));
  assert.throws(() => math.sampleDistribution(logits, 1, 1, 1));
});



test('transformer autodiff forward values match the independent numerical decoder', () => {
  for (const values of [{}, {prompt:'dog',position:1,residual:'off'}, {prompt:'article',positionScale:0,position:0}]) {
    const t = math.transformerTraining(values), a = math.transformerForward(values);
    const matrixNear = (left,right) => left.forEach((row,i)=>row.forEach((value,j)=>near(value,right[i][j],1e-10)));
    matrixNear(t.activations.x,a.x); matrixNear(t.activations.finalNorm,a.finalNorm.map(row=>row.output));
    matrixNear(t.activations.logits,a.logits);
    a.heads.forEach((head,h)=>{matrixNear(t.activations.heads[h].probabilities,head.probabilities); matrixNear(t.activations.heads[h].output,head.output);});
    near(t.loss,-Math.log(a.probabilities[t.index][t.target]),1e-10);
    assert.equal(t.parameterCount,150);
  }
});

test('representative transformer parameter gradients match finite differences through the whole decoder', () => {
  const paths = [
    ['embeddings',0,0], ['embeddings',2,1], ['embeddings',6,2],
    ['heads',0,'q',1,0], ['heads',0,'k',0,1], ['heads',0,'v',2,1],
    ['heads',1,'q',2,1], ['heads',1,'k',1,0], ['heads',1,'v',3,0],
    ['outputProjection',0,1], ['outputProjection',3,2],
    ['ff1',0,0], ['ff1',2,4], ['ff2',1,0], ['ff2',4,3], ['bias1',0], ['bias2',2]
  ];
  const read = (object,path) => path.reduce((value,key)=>value[key],object);
  const shift = (object,path,amount) => {let parent=object;for(const key of path.slice(0,-1))parent=parent[key];parent[path.at(-1)]+=amount;};
  for (const values of [{prompt:'cat',target:'auto',position:2,residual:'on'},{prompt:'dog',target:'cat',position:1,residual:'off'}]) {
    const params=math.transformerParameters(), t=math.transformerTraining(values,params), epsilon=1e-6;
    for(const path of paths){
      const plus=clone(params), minus=clone(params);shift(plus,path,epsilon);shift(minus,path,-epsilon);
      const plusLoss=math.categoricalLoss(math.transformerForward(values,plus).logits[t.index],t.target);
      const minusLoss=math.categoricalLoss(math.transformerForward(values,minus).logits[t.index],t.target);
      near(read(t.gradients,path),(plusLoss-minusLoss)/(2*epsilon),2e-6);
    }
  }
});

test('tied embedding gradients equal input-lookup plus output-projection contributions', () => {
  const t=math.transformerTraining({prompt:'cat',position:2});
  for(let token=0;token<7;token++)for(let coordinate=0;coordinate<4;coordinate++){
    const parts=t.tied[token][coordinate];near(parts.total,parts.lookup+parts.output,1e-10);
    near(parts.total,t.gradients.embeddings[token][coordinate],1e-10);
  }
  assert.ok(t.tied[2].some(part=>Math.abs(part.lookup)>1e-8));
  assert.ok(t.tied[2].some(part=>Math.abs(part.output)>1e-8));
  assert.ok(t.tied[6].every(part=>part.lookup===0));
  assert.ok(t.tied[6].some(part=>Math.abs(part.output)>1e-8));
});

test('causal backward masks future scores and future input lookups for an earlier-position loss', () => {
  const t=math.transformerTraining({position:0,target:'cat'});
  for(const head of t.adjoints.heads)for(let row=0;row<3;row++)for(let col=row+1;col<3;col++)assert.equal(head.scores[row][col],0);
  for(const row of t.adjoints.embedding.slice(1))for(const value of row)assert.equal(value,0);
  // E is tied: an unused input row may nevertheless get an output-projection gradient.
  assert.ok(t.gradients.embeddings[2].some(value=>Math.abs(value)>1e-8));
});

test('transformer target affects loss and gradients without changing the original prediction', () => {
  const a=math.transformerTraining({target:'cat'}),b=math.transformerTraining({target:'dog'});
  assert.deepEqual(a.activations.logits,b.activations.logits);
  assert.notEqual(a.loss,b.loss);assert.notDeepEqual(a.gradients,b.gradients);
  for(let j=0;j<7;j++)near(a.adjoints.logits[a.index][j],a.before.probabilities[a.index][j]-(j===a.target?1:0),1e-10);
});

test('transformer SGD is simultaneous, preserves fixed parameters, and recomputes the measured loss', () => {
  const params=math.transformerParameters(),snapshot=clone(params), t=math.transformerTraining({learningRate:0.01},params);
  assert.deepEqual(params,snapshot);assert.ok(t.afterLoss<t.loss);
  t.records.forEach(record=>near(record.after,record.before-0.01*record.gradient,1e-12));
  assert.equal(t.records.length,150);
  assert.ok(t.records.every(record=>!record.name.includes('position')&&!record.name.includes('norm')));
  const unchanged=math.transformerTraining({learningRate:0},params);
  assert.deepEqual(unchanged.updated,params);near(unchanged.afterLoss,unchanged.loss,1e-12);
  near(t.afterLoss,math.categoricalLoss(math.transformerForward({},t.updated).logits[t.index],t.target),1e-12);
});

test('transformer mode exposes a complete training path and leaves inference at the forward pass', () => {
  const model=models.find(m=>m.id==='transformer'), base=defaults(model), training=model.compute(base),inference=model.compute({...base,mode:'inference'});
  assert.equal(base.mode,'training');assert.equal(training.steps.length,22);assert.equal(inference.steps.length,12);
  assert.ok(training.steps.some(s=>s.title==='Accumulate tied embedding gradients'));
  assert.ok(training.steps.some(s=>s.reverse===true));
  assert.equal(training.steps.at(-1).title,'Recompute the transformer and its loss');
});

test('every model produces valid scene references and step tables at defaults and control extremes', () => {
  assert.deepEqual(models.map(m => m.id), ['neural-network', 'self-attention', 'transformer', 'sampling']);
  for (const model of models) {
    const cases = [defaults(model)];
    for (const control of model.controls) for (const value of control.type === 'range' ? [control.min, control.max] : control.options.map(o => o.value)) cases.push({...defaults(model), [control.id]: value});
    for (const values of cases) {
      const data = model.compute(values); assert.ok(data.steps.length >= 5 && data.steps.length <= (model.id === 'transformer' ? 22 : 12));
      for (const current of data.steps) {
        const scene = current.scene || data.scene, nodes = new Set(scene.nodes.map(n => n.id)), edges = new Set(scene.edges.map(e => e.id));
        assert.equal(nodes.size, scene.nodes.length); assert.equal(edges.size, scene.edges.length);
        for (const n of scene.nodes) {assert.equal(n.position.length, 3); assert.ok(n.position.every(Number.isFinite));}
        for (const e of scene.edges) {assert.ok(nodes.has(e.from)); assert.ok(nodes.has(e.to));}
        for (const id of current.active) assert.ok(nodes.has(id), `${model.id}: missing node ${id}`);
        for (const id of current.activeEdges) assert.ok(edges.has(id), `${model.id}: missing edge ${id}`);
        for (const panel of current.panels) for (const row of panel.rows) assert.equal(row.length, panel.columns.length);
      }
      assert.ok(data.challenge.correct >= 0 && data.challenge.correct < data.challenge.choices.length);
      assert.ok(data.explore.length >= 2);
    }
  }
});
