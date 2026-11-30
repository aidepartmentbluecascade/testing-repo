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
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const levelTopics={...JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-levels-a.json'),'utf8')).topics,...JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-levels-b.json'),'utf8')).topics};
function fixture(){
  return {version:1,studied:[keys[0].key],bookmarks:[keys[1].key],review:[keys[2].key],skipped:[keys[3].key],
    notes:{[keys[0].key]:'Earlier note'},practice:{[keys[0].key]:'Earlier draft'},
    answers:{[keys[0].key]:{choice:keys[0].quiz.correct,correct:true,attempts:2,firstCorrect:false}},
    lastTopic:keys[0].key};
}
function envelope(progress){return {format,exportedAt:'2026-11-30T00:00:00.000Z',progress};}
async function boot(progress=fixture(),withLevels=false){
  const listeners={},elements={},elementListeners={},windowListeners={},storage=new Map([[storageKey,JSON.stringify(progress)]]);
  let exportedBlob,confirmValue=true,confirmCalls=0,timerId=0;
  function element(id){
    return elements[id]??=( {id,value:'',textContent:'',innerHTML:'',hidden:false,open:false,
      classList:{add(){},remove(){},toggle(){return false;}},
      setAttribute(){},removeAttribute(){},focus(){},scrollIntoView(){},
      addEventListener(type,handler){(elementListeners[id+':'+type]??=[]).push(handler);},hasAttribute(){return false;},
      querySelectorAll(selector){return selector==='input[name="learning-level"]'?(this.radios??= ['beginner','intermediate','advanced'].map(value=>({value,checked:false}))):[];},
      querySelector(selector){return selector==='.learning-level-status'?element(id+'-status'):null;},
      showModal(){this.open=true;},close(){this.open=false;}} );
  }
  const location={hash:`#/learn/${progress.lastTopic||keys[0].key}/learn`};
  const levelFiles=withLevels?Object.fromEntries(['a','b'].map(id=>['/ai-roadmap-levels-'+id+'.json',JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-levels-'+id+'.json'),'utf8'))])):{};
  const sandbox={console,Blob,URLSearchParams,Date,Map,Set,
    FormData:class{constructor(form){this.form=form;}get(name){return this.form.values?.[name]??null;}},
    location,history:{replaceState(_state,_title,hash){location.hash=hash;}},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    URL:{createObjectURL(blob){exportedBlob=blob;return 'blob:test-export';},revokeObjectURL(){}},
    setTimeout(){return ++timerId;},clearTimeout(){},
    confirm(){confirmCalls++;return confirmValue;},
    fetch:async path=>({ok:true,json:async()=>clone(levelFiles[path]||course)}),
    navigator:{clipboard:{writeText:async()=>{}}},
    document:{hidden:false,title:'',documentElement:{dataset:{}},body:{append(){}},getElementById:element,
      querySelectorAll:()=>[],querySelector:()=>null,
      addEventListener(type,handler){(listeners[type]??=[]).push(handler);},
      createElement(){return {click(){},remove(){}};}},
    window:{addEventListener(type,handler){(windowListeners[type]??=[]).push(handler);},scrollTo(){},innerWidth:1200}
  };
  if(withLevels){Object.assign(sandbox.window,{document:sandbox.document,localStorage:sandbox.localStorage,location});vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../learning-level.js'),'utf8'),sandbox,{filename:'learning-level.js'});}
  vm.runInNewContext(app,sandbox,{filename:'ai-roadmap.js'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(element('main').innerHTML,/We couldn’t load the roadmap/);
  async function dispatch(type,target){for(const handler of listeners[type]||[])await handler({target,preventDefault(){}});}
  return {element,location,stored:()=>storage.get(storageKey),
    async level(value){for(const handler of elementListeners['roadmap-learning-level:change']||[])await handler({target:{name:'learning-level',value}});},
    async navigate(hash){location.hash=hash;for(const handler of windowListeners.hashchange||[])await handler({});},
    async answer(choice){await dispatch('submit',{id:'quiz-form',values:{answer:String(choice)}});},
    async action(action,data={}){const button={dataset:{action,...data},disabled:false};await dispatch('click',{closest:()=>button});},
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


test('learning levels replace explanations and questions, preserve separate drafts and results, and keep old work',async()=>{
  const session=await boot(fixture(),true);
  assert.match(session.element('main').innerHTML,/Beginner/);
  const first=session.element('main').innerHTML;
  const key=keys[0].key;
  const content=JSON.parse(fs.readFileSync(path.join(__dirname,'../ai-roadmap-levels-a.json'),'utf8')).topics[key];
  assert.ok(first.includes(content.beginner.definition));
  await session.type('practice-answer','Beginner explanation in my words');
  await session.answer(content.beginner.quiz.correct);
  await session.level('intermediate');
  assert.ok(session.element('main').innerHTML.includes(content.intermediate.definition));
  assert.match(session.location.hash,/level=intermediate/);
  await session.type('practice-answer','Intermediate implementation draft');
  await session.answer((content.intermediate.quiz.correct+1)%4);
  await session.level('beginner');
  const backup=await session.export();
  assert.equal(backup.learningLevel,'beginner');
  assert.equal(backup.progress.levelPractice.beginner[key],'Beginner explanation in my words');
  assert.equal(backup.progress.levelPractice.intermediate[key],'Intermediate implementation draft');
  assert.equal(backup.progress.levelAnswers.beginner[key].correct,true);
  assert.equal(backup.progress.levelAnswers.intermediate[key].correct,false);
  assert.equal(backup.progress.answers[key].attempts,2,'old question history is retained');
  assert.equal(backup.progress.practice[key],'Earlier draft','old practice is retained');
  assert.equal(backup.progress.notes[key],'Earlier note');
  const restored=await boot(fixture(),true);
  assert.match(await restored.import(backup),/Backup restored/);
  assert.deepEqual(JSON.parse(restored.stored()),backup.progress);
});

test('worked examples advance individually and retain their own position for each learning level',async()=>{
  const session=await boot(fixture(),true),key=keys[0].key;
  await session.navigate(`#/learn/${key}/example?level=beginner`);
  assert.match(session.element('main').innerHTML,/Step 1 of/);
  await session.action('example-next');assert.match(session.element('main').innerHTML,/Step 2 of/);
  await session.level('intermediate');assert.match(session.element('main').innerHTML,/Step 1 of/);
  await session.level('beginner');assert.match(session.element('main').innerHTML,/Step 2 of/);
  await session.action('example-restart');assert.match(session.element('main').innerHTML,/Step 1 of/);
});

test('invalid level progress is rejected before replacing a valid saved session',async()=>{
  const session=await boot(fixture(),true),saved=await session.export();
  saved.progress.levelAnswers.beginner[keys[0].key]={choice:4,attempts:1,firstCorrect:true};
  const before=session.stored();
  assert.match(await session.import(saved),/Import rejected: A level quiz result is invalid/);
  assert.equal(session.stored(),before);
  assert.equal(session.confirmCalls,0);
});

test('skipping and answering a question only changes the current level skip and review queue',async()=>{
  const progress=fixture(),key=keys[0].key;
  progress.review=[];progress.skipped=[];
  const session=await boot(progress,true);
  await session.navigate(`#/learn/${key}/quiz?level=advanced`);
  await session.action('skip-quiz');
  let saved=(await session.export()).progress;
  assert.deepEqual(saved.levelSkipped.advanced,[key]);
  assert.deepEqual(saved.levelSkipped.beginner,[]);
  assert.deepEqual(saved.skipped,[],'new skips do not become shared legacy marks');

  await session.navigate(`#/review?level=beginner`);
  assert.ok(!session.element('main').innerHTML.includes(`href="#/learn/${key}/learn?level=beginner"`),'an Advanced-only skip is not in the Beginner review queue');
  assert.match(session.element('main').innerHTML,/0 concepts to revisit/);
  await session.level('advanced');
  assert.ok(session.element('main').innerHTML.includes(`href="#/learn/${key}/learn?level=advanced"`));

  await session.navigate(`#/learn/${key}/quiz?level=beginner`);
  await session.action('skip-quiz');
  await session.navigate(`#/learn/${key}/quiz?level=beginner`);
  await session.answer(levelTopics[key].beginner.quiz.correct);
  saved=(await session.export()).progress;
  assert.deepEqual(saved.levelSkipped.beginner,[],'answering clears the current-level skip');
  assert.deepEqual(saved.levelSkipped.advanced,[key],'the Advanced skip survives a Beginner answer');
  assert.equal(saved.levelAnswers.beginner[key].correct,true);
  assert.equal(saved.levelAnswers.advanced[key],undefined);
  await session.navigate('#/review?level=beginner');
  assert.ok(!session.element('main').innerHTML.includes(`href="#/learn/${key}/learn?level=beginner"`));
  assert.match(session.element('main').innerHTML,/0 concepts to revisit/);
  await session.level('advanced');
  assert.match(session.element('main').innerHTML,/1 concepts to revisit/);
});

test('flashcard self-rating clears only current-level skips and preserves shared earlier marks until explicitly cleared',async()=>{
  const progress=fixture(),key=keys[0].key,earlierKey=keys[1].key;
  progress.review=[];progress.skipped=[earlierKey];
  progress.levelSkipped={beginner:[key,earlierKey],intermediate:[],advanced:[key,earlierKey]};
  const session=await boot(progress,true);
  await session.navigate('#/flashcards?filter=review&level=beginner');
  await session.action('flash-reveal');
  await session.action('flash-remember');
  let saved=(await session.export()).progress;
  assert.deepEqual(saved.levelSkipped.beginner,[earlierKey]);
  assert.deepEqual(saved.levelSkipped.advanced,[key,earlierKey]);
  assert.deepEqual(saved.skipped,[earlierKey]);

  await session.action('flash-reveal');
  assert.match(session.element('main').innerHTML,/Clear earlier skipped mark/);
  await session.action('flash-remember');
  saved=(await session.export()).progress;
  assert.deepEqual(saved.levelSkipped.beginner,[]);
  assert.deepEqual(saved.skipped,[earlierKey],'a current-level self-rating does not silently erase a shared old mark');
  assert.match(session.element('main').innerHTML,/Card 1 of 1/);

  await session.action('flash-reveal');
  await session.action('clear-legacy-skip',{topic:earlierKey});
  saved=(await session.export()).progress;
  assert.deepEqual(saved.skipped,[]);
  assert.deepEqual(saved.levelSkipped.advanced,[key,earlierKey],'explicitly clearing an old mark leaves per-level marks intact');
  assert.match(session.element('main').innerHTML,/This deck is empty/);
});

test('level skips round-trip through version-1 backups while old shared skips remain compatible',async()=>{
  const progress=fixture();
  progress.levelSkipped={beginner:[keys[0].key],intermediate:[keys[1].key],advanced:[keys[2].key]};
  const source=await boot(progress,true);
  await source.level('intermediate');
  const backup=await source.export();
  assert.equal(backup.format,format);assert.equal(backup.progress.version,1);
  assert.deepEqual(backup.progress.levelSkipped,progress.levelSkipped);
  assert.deepEqual(backup.progress.skipped,progress.skipped);
  const restored=await boot(fixture(),true);
  assert.match(await restored.import(backup),/Backup restored and saved/);
  assert.deepEqual(JSON.parse(restored.stored()),backup.progress);
  assert.match(restored.location.hash,/level=intermediate/);

  assert.match(await restored.import(envelope(fixture())),/Backup restored/);
  let saved=JSON.parse(restored.stored());
  assert.deepEqual(saved.levelSkipped,{beginner:[],intermediate:[],advanced:[]});
  assert.deepEqual(saved.skipped,fixture().skipped);
  for(const level of ['beginner','intermediate','advanced']){
    await restored.navigate(`#/review?level=${level}`);
    assert.ok(restored.element('main').innerHTML.includes(`href="#/learn/${keys[3].key}/learn?level=${level}"`),'legacy skips remain available at every level');
  }

  const partial=fixture();partial.levelSkipped={advanced:[keys[7].key,keys[7].key]};
  assert.match(await restored.import(envelope(partial)),/Backup restored/);
  saved=JSON.parse(restored.stored());
  assert.deepEqual(saved.levelSkipped,{beginner:[],intermediate:[],advanced:[keys[7].key]},'missing level lists default to empty and duplicate valid marks normalize');
});

test('invalid per-level skipped lists are rejected before confirmation and never replace saved work',async()=>{
  const session=await boot(fixture(),true),before=session.stored(),hash=session.location.hash;
  const invalid=[null,[],42,'beginner',{expert:[]},{beginner:null},{beginner:{}},{beginner:'all'},
    {beginner:[keys[0].key,5]},{intermediate:['missing/topic']},{advanced:Array(161).fill(keys[0].key)}];
  for(const levelSkipped of invalid){
    const progress=fixture();progress.levelSkipped=levelSkipped;
    assert.match(await session.import(envelope(progress)),/^Import rejected: .*learning-level skipped list/);
    assert.equal(session.stored(),before);assert.equal(session.location.hash,hash);
    assert.equal(session.confirmCalls,0);
  }
});

test('earlier quiz history is an optional original-question record and never answers the new level question',async()=>{
  const key=keys[0].key,progress=fixture(),original=keys[0].quiz;
  progress.answers[key].choice=(original.correct+1)%4;
  progress.answers[key].correct=true; // Import/load must derive correctness from the original question.
  const session=await boot(progress,true);
  for(const level of ['beginner','intermediate','advanced']){
    await session.navigate(`#/learn/${key}/quiz?level=${level}`);
    const html=session.element('main').innerHTML;
    assert.match(html,/<details class="legacy-work legacy-quiz-record">/,'history starts collapsed');
    assert.ok(html.includes(escapeHTML(original.question)));
    assert.ok(html.includes(escapeHTML(original.options[progress.answers[key].choice])));
    assert.ok(html.includes(escapeHTML(original.options[original.correct])));
    assert.match(html,/2 submitted attempts · Last answer needed practice · First attempt needed practice/);
    assert.ok(html.includes(`<legend>${escapeHTML(levelTopics[key][level].quiz.question)}</legend>`));
    assert.doesNotMatch(html,/<fieldset[^>]+disabled/,'an earlier answer cannot disable a different level question');
    assert.doesNotMatch(html,/id="quiz-feedback"/);
  }
  const saved=(await session.export()).progress;
  assert.deepEqual(saved.levelAnswers,{beginner:{},intermediate:{},advanced:{}});
  assert.equal(saved.answers[key].correct,false);
  assert.equal(saved.answers[key].attempts,2);

  const skippedKey=keys[3].key;
  await session.navigate(`#/learn/${skippedKey}/quiz?level=beginner`);
  assert.match(session.element('main').innerHTML,/Your earlier quiz history/);
  assert.match(session.element('main').innerHTML,/Clear earlier skipped mark/,'a skipped old question remains visible even without an answer record');
  assert.doesNotMatch(session.element('main').innerHTML,/<h3>Earlier question<\/h3>/);
  await session.answer(levelTopics[skippedKey].beginner.quiz.correct);
  assert.deepEqual((await session.export()).progress.skipped,[skippedKey],'answering a new question preserves the earlier shared skip');
  await session.action('clear-legacy-skip',{topic:skippedKey});
  assert.doesNotMatch(session.element('main').innerHTML,/Your earlier quiz history/);
  assert.equal((await session.export()).progress.answers[key].attempts,2,'clearing a skip does not delete other historical answers');
});

test('fallback mode without learning levels still clears the original shared skip when answered',async()=>{
  const progress=fixture(),key=keys[3].key,session=await boot(progress);
  await session.navigate(`#/learn/${key}/quiz`);
  await session.answer(keys[3].quiz.correct);
  const saved=(await session.export()).progress;
  assert.deepEqual(saved.skipped,[]);
  assert.deepEqual(saved.levelSkipped,{beginner:[],intermediate:[],advanced:[]});
  assert.equal(saved.answers[key].correct,true);
});
