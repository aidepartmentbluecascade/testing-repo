/* Exercise the actual application handlers with small DOM/storage stubs. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const app=fs.readFileSync(path.join(__dirname,'../ai-roadmap.js'),'utf8');
const course=JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-data.json'),'utf8'));
const keys=course.areas.flatMap(a=>a.topics.map(t=>({key:`${a.id}/${t.id}`,quiz:t.quiz})));
const storageKey='arslan-ai-engineering-roadmap-v1';
const format='arslan-ai-roadmap-progress';
const clone=value=>JSON.parse(JSON.stringify(value));
function fixture(){
  return {version:1,studied:[keys[0].key],bookmarks:[keys[1].key],review:[keys[2].key],skipped:[keys[3].key],
    notes:{[keys[0].key]:'Earlier note'},practice:{[keys[0].key]:'Earlier draft'},
    answers:{[keys[0].key]:{choice:keys[0].quiz.correct,correct:true,attempts:2,firstCorrect:false}},
    lastTopic:keys[0].key};
}
function envelope(progress){return {format,exportedAt:'2026-11-30T00:00:00.000Z',progress};}
async function boot(progress=fixture()){
  const listeners={},elements={},storage=new Map([[storageKey,JSON.stringify(progress)]]);
  let exportedBlob,confirmValue=true,confirmCalls=0,timerId=0;
  function element(id){
    return elements[id]??=( {id,value:'',textContent:'',innerHTML:'',hidden:false,open:false,
      classList:{add(){},remove(){},toggle(){return false;}},
      setAttribute(){},removeAttribute(){},focus(){},scrollIntoView(){},
      addEventListener(){},hasAttribute(){return false;},
      showModal(){this.open=true;},close(){this.open=false;}} );
  }
  const location={hash:`#/learn/${progress.lastTopic||keys[0].key}/learn`};
  const sandbox={console,Blob,URLSearchParams,Date,Map,Set,
    location,history:{replaceState(_state,_title,hash){location.hash=hash;}},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    URL:{createObjectURL(blob){exportedBlob=blob;return 'blob:test-export';},revokeObjectURL(){}},
    setTimeout(){return ++timerId;},clearTimeout(){},
    confirm(){confirmCalls++;return confirmValue;},
    fetch:async()=>({ok:true,json:async()=>clone(course)}),
    navigator:{clipboard:{writeText:async()=>{}}},
    document:{hidden:false,title:'',body:{append(){}},getElementById:element,
      querySelectorAll:()=>[],querySelector:()=>null,
      addEventListener(type,handler){(listeners[type]??=[]).push(handler);},
      createElement(){return {click(){},remove(){}};}},
    window:{addEventListener(){},scrollTo(){},innerWidth:1200}
  };
  vm.runInNewContext(app,sandbox,{filename:'ai-roadmap.js'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(element('main').innerHTML,/We couldn’t load the roadmap/);
  async function dispatch(type,target){for(const handler of listeners[type]||[])await handler({target,preventDefault(){}});}
  return {element,location,stored:()=>storage.get(storageKey),
    get confirmCalls(){return confirmCalls;},
    setConfirm(value){confirmValue=value;},
    async type(id,value){await dispatch('input',{id,value,hasAttribute:()=>false});},
    async export(){const button={dataset:{action:'export'},disabled:false};await dispatch('click',{closest:()=>button});assert.ok(exportedBlob);return JSON.parse(await exportedBlob.text());},
    async import(value,size){const text=typeof value==='string'?value:JSON.stringify(value);
      const input={id:'import-file',value:'selected.json',hasAttribute:()=>false,
        files:[{size:size??Buffer.byteLength(text),text:async()=>text}]};
      await dispatch('change',input);assert.equal(input.value,'');return element('import-status').textContent;}
  };
}

test('actual export/import preserves progress, pending drafts, quiz history and resume position',async()=>{
  const source=await boot();
  const note='Unicode: مرحبا — literal <script> text\nSecond line';
  const practice='def answer():\n    return "saved before debounce"';
  await source.type('topic-notes',note);
  await source.type('practice-answer',practice);
  const backup=await source.export();
  assert.equal(backup.format,format);
  assert.ok(Number.isFinite(Date.parse(backup.exportedAt)));
  assert.equal(backup.progress.notes[keys[0].key],note);
  assert.equal(backup.progress.practice[keys[0].key],practice);
  assert.equal(backup.progress.answers[keys[0].key].firstCorrect,false);

  const prior=fixture();prior.lastTopic=keys[7].key;prior.notes={[keys[7].key]:'Destination work'};
  const destination=await boot(prior);destination.element('settings-dialog').open=true;
  assert.match(await destination.import(backup),/Backup restored and saved/);
  assert.deepEqual(JSON.parse(destination.stored()),backup.progress);
  assert.equal(destination.location.hash,`#/learn/${keys[0].key}/learn`);
  assert.equal(destination.element('settings-dialog').open,true);
  assert.equal(destination.confirmCalls,1);
});

test('cancelling a valid import leaves current progress and location unchanged',async()=>{
  const session=await boot(),before=session.stored(),hash=session.location.hash;
  session.setConfirm(false);
  const replacement=fixture();replacement.notes={};replacement.lastTopic=keys[5].key;
  assert.equal(await session.import(envelope(replacement)),'Import cancelled.');
  assert.equal(session.stored(),before);
  assert.equal(session.location.hash,hash);
});

test('malformed backups are rejected before confirmation without replacing existing data',async()=>{
  const invalid=[];
  invalid.push('{bad json');
  invalid.push({...envelope(fixture()),format:'another-course'});
  let value=fixture();value.version=2;invalid.push(envelope(value));
  value=fixture();value.studied=['unknown/topic'];invalid.push(envelope(value));
  value=fixture();value.answers[keys[0].key].choice=4;invalid.push(envelope(value));
  value=fixture();value.notes[keys[0].key]='x'.repeat(20001);invalid.push(envelope(value));
  value=fixture();value.lastTopic='missing/lesson';invalid.push(envelope(value));
  for(const backup of invalid){
    const session=await boot(),before=session.stored(),hash=session.location.hash;
    assert.match(await session.import(backup),/^Import rejected:/);
    assert.equal(session.stored(),before);assert.equal(session.location.hash,hash);
    assert.equal(session.confirmCalls,0);
  }
  const session=await boot(),before=session.stored();
  assert.match(await session.import(envelope(fixture()),32*1024*1024+1),/under 32 MB/);
  assert.equal(session.stored(),before);assert.equal(session.confirmCalls,0);
});

test('import normalizes duplicate marks, derives correctness and supports an empty resume position',async()=>{
  const session=await boot(),progress=fixture();
  progress.studied.push(keys[0].key);
  progress.answers[keys[0].key].correct=false;
  progress.lastTopic=null;
  assert.match(await session.import(envelope(progress)),/Backup restored/);
  const saved=JSON.parse(session.stored());
  assert.deepEqual(saved.studied,[keys[0].key]);
  assert.equal(saved.answers[keys[0].key].correct,true);
  assert.equal(saved.lastTopic,null);
  assert.equal(session.location.hash,'#/');
});
