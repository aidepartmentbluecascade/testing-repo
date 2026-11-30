/* Unit checks for teaching calculations and controller decisions, without a browser. */
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
let elements,labs;
const ids=['llm','rag','agents','evals','system-design','security','deployment','backend'];
const context={areas:ids.map((id,i)=>({id,number:i+1,topics:[]})),topics:[],esc:String,pad:String,shortNames:Object.fromEntries(ids.map(id=>[id,id])),topicURL:()=>'',heading:()=>'',toast:()=>{}};
function set(id,value,min='',max=''){elements[id]={id,value:String(value),min:String(min),max:String(max),checked:Boolean(value),hidden:false,textContent:'',innerHTML:''};}
function output(){return elements['lab-output'].innerHTML;}
beforeEach(()=>{
  elements={'lab-output':{innerHTML:''}};
  const sandbox={window:{},document:{getElementById:id=>elements[id]||null,querySelectorAll:()=>[]}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ai-roadmap-labs.js'),'utf8'),sandbox);
  labs=sandbox.window.RoadmapLabs;
});
test('unknown and inherited lab names fall back to the LLM lab',()=>{
  for(const areaId of ['not-a-lab','toString','__proto__']){
    assert.match(labs.page(areaId,context),/Fit a request inside the context window/);
  }
});
test('context budget reserves output and detects an overflow',()=>{
  labs.page('llm',context);set('context-limit',8192,1,1000000);set('system-tokens',600,0,1000000);set('history-tokens',1800,0,1000000);set('retrieval-tokens',4200,0,1000000);set('output-tokens',1200,0,1000000);
  labs.render();assert.match(output(),/7,800/);assert.match(output(),/392 tokens of headroom/);
  elements['retrieval-tokens'].value='7000';labs.render();assert.match(output(),/Remove at least 2,408 tokens/);
});
test('cosine ranking and recall respond to k and query direction',()=>{
  labs.page('rag',context);set('query-angle',0,-90,180);set('top-k',1,1,4);labs.render();assert.match(output(),/50\.0%/);assert.match(output(),/<strong>A<\/strong>/);
  elements['top-k'].value='2';labs.render();assert.match(output(),/100\.0%/);
  elements['query-angle'].value='180';elements['top-k'].value='1';labs.render();assert.match(output(),/<strong>D<\/strong>/);assert.match(output(),/0\.0%/);
});
test('agent refuses a send without approval and enforces its tool budget',()=>{
  labs.page('agents',context);set('agent-action','send');set('agent-budget',1,0,5);set('agent-approve','');
  for(let i=0;i<3;i++)labs.action('agent-step');labs.action('agent-step');assert.match(output(),/Waiting for a person/);assert.doesNotMatch(output(),/Tool executed once/);
  labs.action('agent-approve');labs.action('agent-step');elements['agent-budget'].value='0';labs.action('agent-step');assert.match(output(),/Tool budget exhausted/);assert.doesNotMatch(output(),/Tool executed once/);
  elements['agent-budget'].value='1';labs.action('agent-step');labs.action('agent-step');assert.match(output(),/Run complete/);assert.equal((output().match(/Tool executed once/g)||[]).length,1);
});
test('evaluation threshold uses human labels and handles no accepted cases',()=>{
  labs.page('evals',context);set('eval-threshold',0.6,0,1);labs.render();assert.match(output(),/TP 2 · FP 1 · FN 2 · TN 3/);assert.match(output(),/66\.7%/);assert.match(output(),/57\.1%/);
  elements['eval-threshold'].value='1';labs.render();assert.match(output(),/TP 0 · FP 0 · FN 4 · TN 4/);assert.match(output(),/n\/a/);assert.doesNotMatch(output(),/NaN/);
});
test('only cache-eligible input tokens receive the cached rate',()=>{
  labs.page('system-design',context);for(const [id,value]of Object.entries({'requests':10000,'input-tokens':1800,'generated-tokens':350,'prefix-tokens':600,'cache-hit':40,'input-rate':2,'cached-rate':0.5,'output-rate':8}))set(id,value,0,100000000);
  labs.render();assert.match(output(),/\$60\.40/);assert.match(output(),/\$3\.60/);assert.match(output(),/\$28\.00/);
  elements['cache-hit'].value='0';labs.render();assert.match(output(),/\$64\.00/);
  elements['prefix-tokens'].value='3000';labs.render();assert.match(output(),/Prefix capped at input length/);
});
test('tenant authorization wins over admin role, approval and injected instructions',()=>{
  labs.page('security',context);set('policy-role','admin');set('policy-tenant','B');set('policy-action','delete');set('policy-approved',true);set('policy-injection',true);labs.render();assert.match(output(),/DENY — tool will not run/);assert.match(output(),/Untrusted document instructions ignored/);
  elements['policy-tenant'].value='A';elements['policy-approved'].checked=false;labs.render();assert.match(output(),/Deletion needs a trusted human approval/);
  elements['policy-approved'].checked=true;labs.render();assert.match(output(),/ALLOW — policy passed/);
});
test('canary gate catches a cohort regression hidden by blended errors',()=>{
  labs.page('deployment',context);set('canary-share',10,0,100);set('stable-error',1,0,20);set('candidate-error',4,0,20);set('canary-requests',10000,1,1000000);labs.render();assert.match(output(),/1\.30%/);assert.match(output(),/Hold expansion/);
  elements['canary-share'].value='0';labs.render();assert.match(output(),/No candidate traffic to assess/);
});
test('canary gate permits an exactly one-point increase despite floating-point representation',()=>{
  labs.page('deployment',context);set('canary-share',10,0,100);set('stable-error',1.2,0,20);set('candidate-error',2.2,0,20);set('canary-requests',10000,1,1000000);
  labs.render();assert.match(output(),/Toy error gate passed/);assert.doesNotMatch(output(),/Hold expansion/);
  elements['candidate-error'].value='2.3';labs.render();assert.match(output(),/Hold expansion/);
});
test('same idempotency key prevents a second effect after a lost response',()=>{
  labs.page('backend',context);set('idempotency-enabled',true);set('backoff-base',200,1,10000);set('backoff-cap',3200,1,60000);
  labs.action('retry-send');labs.action('retry-send');assert.match(output(),/Previous result reused/);assert.match(output(),/\$25\.00/);assert.match(output(),/0–3,200 ms/);assert.match(output(),/first retry n = 0/);
  elements['idempotency-enabled'].checked=false;labs.reset();labs.action('retry-send');labs.action('retry-send');assert.match(output(),/Duplicate side effect detected/);assert.match(output(),/\$50\.00/);
});
