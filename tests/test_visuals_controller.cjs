'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {models:foundationModels}=require('../ai-visuals-foundations.js');
const source=fs.readFileSync(path.join(__dirname,'../ai-visuals.js'),'utf8');
const MODEL_IDS=['tokenization','embeddings','neural-network','self-attention','transformer','sampling','generation-cache','lora','quantization','distillation','rag','agent-loop','mcp','evaluation','routing-cache','security','deployment','backend'];

// No browser is started. This harness drives the real controller event handlers;
// model calculations are the actual foundation models and renderer calls are recorded.
function harness(initialHash='#/quantization',withLevels=false){
  const elements=new Map(),windowListeners=new Map(),documentListeners=new Map(),frames=new Map(),renderers=[],clipboard=[];
  let frameId=0,timerId=0,document;
  class Element{
    constructor(id,tagName='DIV'){this.id=id;this.tagName=tagName;this.value='';this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;this.dataset={};this.attributes={};this.listeners=new Map();const classes=new Set();this.classList={add:x=>classes.add(x),remove:x=>classes.delete(x),toggle:x=>{if(classes.has(x)){classes.delete(x);return false;}classes.add(x);return true;},contains:x=>classes.has(x)};}
    addEventListener(name,fn){const list=this.listeners.get(name)||[];list.push(fn);this.listeners.set(name,list);}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    focus(){document.activeElement=this;}
    matches(selector){return selector==='input[data-control]'?this.tagName==='INPUT'&&!!this.dataset.control:selector==='select[data-control]'?this.tagName==='SELECT'&&!!this.dataset.control:false;}
    querySelectorAll(selector){return selector==='input[name="learning-level"]'?(this.radios??=['beginner','intermediate','advanced'].map(value=>({value,checked:false}))):[];}
    querySelector(selector){return selector==='.learning-level-status'?get(this.id+'-status'):null;}
    closest(selector){return selector==='[data-step]'&&this.dataset.step!==undefined?this:null;}
  }
  const get=id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id);};
  const cameraButtons=['left','right','up','down','in','out'].map(action=>{const e=new Element('camera-'+action,'BUTTON');e.dataset.camera=action;return e;});
  document={hidden:false,documentElement:{dataset:{}},activeElement:null,getElementById:get,querySelectorAll:selector=>selector==='[data-camera]'?cameraButtons:[],addEventListener(name,fn){const list=documentListeners.get(name)||[];list.push(fn);documentListeners.set(name,list);}};
  get('play-speed').value='1';get('node-labels').value='all';get('model-search').value='';
  const location={hash:initialHash,get href(){return 'https://example.test/ai-visuals'+this.hash;}};
  class Renderer{
    constructor(canvas,onSelect,onCameraChange){this.canvas=canvas;this.onSelect=onSelect;this.onCameraChange=onCameraChange;this.ctx={};this.flat=false;this.phase=.32;this.calls=[];renderers.push(this);}
    set(scene,step,selected){this.last={scene,step,selected};this.calls.push(this.last);}
    setPhase(v){this.phase=v;}
    camera(action){if(action==='flat')this.flat=!this.flat;else if(action==='reset')this.flat=false;this.onCameraChange(this.flat);}
    resize(){}
    draw(){}
    dispose(){this.disposed=true;}
  }
  const realModels=withLevels?[...foundationModels,...require('../ai-visuals-math.js').models,...require('../ai-visuals-systems.js').models]:foundationModels;
  const realById=new Map(realModels.map(m=>[m.id,m]));
  const placeholder={group:'llm',subtitle:'Controller harness placeholder',description:'A placeholder for models unrelated to these state tests.',controls:[],related:[],sources:[],limitation:'Test fixture',compute:()=>({scene:{nodes:[{id:'one',label:'One',position:[0,0,0]}],edges:[]},steps:[{title:'Start',explain:'Start',active:['one']},{title:'End',explain:'End',active:['one']}],explore:[]})};
  const motion={matches:false,addEventListener(){}};
  const window={AIVisualModels:MODEL_IDS.map(id=>realById.get(id)||{...placeholder,id,title:id}),AIVisualCatalog:{topics:{}},AIVisualRenderer:Renderer,matchMedia:()=>motion,scrollTo(){},addEventListener(name,fn){const list=windowListeners.get(name)||[];list.push(fn);windowListeners.set(name,list);}};
  const sandbox={window,document,location,history:{replaceState(_state,_title,url){location.hash=String(url);}},navigator:{clipboard:{async writeText(text){clipboard.push(text);}}},URLSearchParams,FormData:class{constructor(form){this.form=form;}get(key){return this.form.formValues?.[key]??null;}},setTimeout(){return++timerId;},clearTimeout(){},requestAnimationFrame(fn){const id=++frameId;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);},console};
  if(withLevels){const memory=new Map();Object.assign(window,{AIVisualTeaching:require('../ai-visuals-teaching.js'),document,location,localStorage:{getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value)}});vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../learning-level.js'),'utf8'),sandbox,{filename:'learning-level.js'});}
  vm.runInNewContext(source,sandbox,{filename:'ai-visuals.js'});
  async function event(el,type,extra={}){for(const fn of el.listeners.get(type)||[])await fn({target:el,preventDefault(){},...extra});}
  async function navigate(hash){location.hash=hash;for(const fn of windowListeners.get('hashchange')||[])await fn({});}
  async function input(id,value,type='range'){const el=new Element('input-'+id,type==='range'?'INPUT':'SELECT');el.dataset.control=id;el.value=String(value);await event(get('model-controls'),type==='range'?'input':'change',{target:el});}
  function frame(time){const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(time);}
  function param(name){return new URLSearchParams(location.hash.split('?')[1]||'').get(name);}
  return{get,location,clipboard,renderers,frames,document,param,event,navigate,input,frame,async click(id){await event(get(id),'click');},async documentEvent(name){for(const fn of documentListeners.get(name)||[])await fn({});}};
}

test('copied default view overrides remembered nondefault inputs and stage',async()=>{
  const h=harness();
  assert.equal(h.get('step-counter').textContent,'1 / 7');
  await h.click('share-view');
  const shared=h.clipboard[0].slice(h.clipboard[0].indexOf('#'));
  const params=new URLSearchParams(shared.split('?')[1]||'');
  assert.equal(params.get('step'),'0','a default stage must be explicit in a shared view');
  assert.equal(params.get('v.outlier'),'1.1','a default control must be explicit in a shared view');
  await h.input('outlier',6);
  await h.click('step-next');await h.click('step-next');await h.click('step-next');
  assert.equal(h.param('v.outlier'),'6');assert.equal(h.get('step-counter').textContent,'4 / 7');
  await h.navigate('#/tokenization');
  await h.navigate(shared);
  assert.equal(h.param('v.outlier'),'1.1');
  assert.equal(h.get('step-counter').textContent,'1 / 7');
  assert.match(h.get('model-controls').innerHTML,/id="input-outlier"[^>]*value="1\.1"/);
});

test('shared nondefault inputs, stage and front view survive a new model visit',async()=>{
  const h=harness();
  await h.input('bits','8','select');await h.input('outlier',2.5);
  await h.click('step-next');await h.click('step-next');await h.click('flat-view');
  await h.click('share-view');
  const shared=h.clipboard[0].slice(h.clipboard[0].indexOf('#'));
  await h.navigate('#/embeddings');await h.navigate(shared);
  assert.equal(h.param('v.bits'),'8');assert.equal(h.param('v.outlier'),'2.5');assert.equal(h.param('step'),'2');assert.equal(h.param('view'),'flat');
  assert.equal(h.get('step-counter').textContent,'3 / 7');
  assert.equal(h.renderers.at(-1).flat,true);
  assert.equal(h.get('flat-view').getAttribute('aria-pressed'),'true');
});

test('input events recompute actual model values and reset restores the initial example',async()=>{
  const h=harness();
  const rebuilt=()=>h.renderers.at(-1).last.scene.nodes.find(n=>n.id==='d5').value;
  const starting=rebuilt();
  await h.click('step-next');await h.input('outlier',6);
  assert.notEqual(rebuilt(),starting);
  assert.equal(h.param('v.outlier'),'6');assert.equal(h.get('value-outlier').textContent,'6');
  assert.equal(h.get('step-counter').textContent,'2 / 7','changing a value keeps a valid current stage');
  await h.click('reset-inputs');
  assert.equal(rebuilt(),starting);assert.equal(h.param('v.outlier'),'1.1');assert.equal(h.param('step'),'0');
  assert.equal(h.get('step-counter').textContent,'1 / 7');
  assert.equal(h.get('step-prev').disabled,true);
});

test('playback stops at the final stage and also stops when the document is hidden',async()=>{
  const h=harness('#/quantization?step=5');
  await h.click('play-pause');assert.equal(h.get('play-pause').textContent,'Pause process');
  let time=1;
  for(let i=0;i<80&&h.frames.size;i++){h.frame(time);time+=250;}
  assert.equal(h.get('step-counter').textContent,'7 / 7');
  assert.equal(h.get('play-pause').textContent,'Play process');
  assert.equal(h.get('play-pause').getAttribute('aria-pressed'),'false');
  assert.equal(h.frames.size,0);
  assert.match(h.get('visual-toast').textContent,/Process complete/);
  await h.click('play-pause');
  assert.equal(h.get('step-counter').textContent,'1 / 7','replay starts from the beginning');
  h.frame(time);h.document.hidden=true;await h.documentEvent('visibilitychange');
  assert.equal(h.frames.size,0);assert.equal(h.get('play-pause').textContent,'Play process');
});


test('skill-level changes replace explanations while keeping the actual simulation inputs and stage',async()=>{
  const h=harness('#/neural-network',true);
  assert.equal(h.param('level'),'beginner');
  assert.equal(h.get('calculation-details').open,false);
  assert.equal(h.get('step-metrics').hidden,true);
  await h.click('step-next');await h.input('x1',0.5);
  const beginner=h.get('step-explanation').innerHTML;
  const before=h.renderers.at(-1).last.scene;
  await h.event(h.get('visual-learning-level'),'change',{target:{name:'learning-level',value:'advanced'}});
  assert.equal(h.param('level'),'advanced');
  assert.match(h.get('related-lessons').innerHTML,/level=advanced/,'lesson links carry the new level');
  assert.equal(h.param('step'),'1');assert.equal(h.param('v.x1'),'0.5');
  assert.equal(h.get('calculation-details').open,true);
  assert.equal(h.get('step-metrics').hidden,false);
  assert.notEqual(h.get('step-explanation').innerHTML,beginner);
  assert.equal(h.renderers.at(-1).last.scene,before,'changing reading level does not change the calculation');
  await h.click('share-view');assert.match(h.clipboard.at(-1),/level=advanced/);
});

test('a shared Beginner view overrides an Advanced preference and shows each control only once',async()=>{
  const h=harness('#/transformer?level=advanced&step=17',true);
  await h.navigate('#/transformer?level=beginner&step=2&v.prompt=dog');
  assert.equal(h.param('level'),'beginner');assert.equal(h.param('step'),'2');assert.equal(h.param('v.prompt'),'dog');
  assert.equal(h.get('calculation-details').open,false);
  assert.match(h.get('step-explanation').innerHTML,/What happens/);
  for(const id of MODEL_IDS){
    await h.navigate('#/'+id+'?level=beginner');
    const ids=[...h.get('model-controls').innerHTML.matchAll(/ id="input-([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length,id+' controls must not duplicate');
    assert.ok(ids.length>0,id+' has controls');
    assert.equal(h.get('model-error').hidden,true,id+' rendered');
  }
});
