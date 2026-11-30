/* Prepared curriculum with browser-local learning tools. No external API calls. */
'use strict';
(() => {
  const STORAGE_KEY='arslan-ai-engineering-roadmap-v1',EXPORT_FORMAT='arslan-ai-roadmap-progress';
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const shortNames={llm:'LLM',rag:'RAG',agents:'AI Agents',evals:'Evals','system-design':'AI System Design',security:'AI Security',deployment:'Deployment',backend:'Backend'};
  const levelEngine=window.LearningLevel;
  let level=levelEngine?.read()||'advanced',levelPicker,levelContent={},baseTopics=[],baseTopicMap=new Map();
  const examplePositions=new Map();
  const levels=['beginner','intermediate','advanced'];
  const levelLabel=()=>levelEngine?.labels[level]||'Advanced';
  const symbols={llm:'Aa',rag:'[ ]',agents:'{ }',evals:'✓','system-design':'⌘',security:'◇',deployment:'↥',backend:'</>'};
  let course,areas=[],topics=[],topicMap=new Map(),route,state,saveTimer,toastTimer,searchTimer,storageAvailable=true;
  let quizRetry=new Set(),flashFilter='all',flashIndex=0,flashRevealed=false,nextTabFocus=null;
  const blankState=()=>({version:1,studied:[],bookmarks:[],review:[],skipped:[],notes:{},practice:{},answers:{},levelAnswers:{beginner:{},intermediate:{},advanced:{}},levelPractice:{beginner:{},intermediate:{},advanced:{}},levelSkipped:{beginner:[],intermediate:[],advanced:[]},lastTopic:null});
  const keyFor=(area,topic)=>`${area.id}/${topic.id}`;
  const topicURL=(t,tab='learn')=>`#/learn/${t.key}/${tab}${levelEngine?'?level='+level:''}`;
  const areaURL=a=>`#/area/${a.id}`;
  const has=(name,key)=>state[name].includes(key);
  const activeAnswers=()=>levelEngine?state.levelAnswers[level]:state.answers;
  const activePractice=()=>levelEngine?state.levelPractice[level]:state.practice;
  const activeSkipped=()=>levelEngine?state.levelSkipped[level]:state.skipped;
  const isSkipped=key=>has('skipped',key)||activeSkipped().includes(key);
  function clearCurrentSkip(key){if(levelEngine)state.levelSkipped[level]=state.levelSkipped[level].filter(k=>k!==key);else state.skipped=state.skipped.filter(k=>k!==key);}
  const answerFor=key=>activeAnswers()[key];
  const needsReview=key=>has('review',key)||isSkipped(key)||answerFor(key)?.correct===false;
  const reviewTopics=()=>topics.filter(t=>needsReview(t.key));
  const completed=area=>area.topics.filter(t=>has('studied',`${area.id}/${t.id}`)).length;
  const counts=()=>({studied:state.studied.length,correct:Object.values(activeAnswers()).filter(a=>a.correct).length,review:reviewTopics().length});
  const text=(id,value)=>{if($(id))$(id).textContent=value;};

  function validateProgress(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.version!==1)throw Error('This is not a supported roadmap backup.');
    const next=blankState();
    for(const name of ['studied','bookmarks','review','skipped']){
      if(!Array.isArray(raw[name])||raw[name].length>160||raw[name].some(k=>typeof k!=='string'||!topicMap.has(k)))throw Error(`The ${name} list is invalid.`);
      next[name]=[...new Set(raw[name])];
    }
    for(const name of ['notes','practice']){
      const values=raw[name];
      if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length>160)throw Error(`The ${name} entries are invalid.`);
      for(const [key,value]of Object.entries(values)){
        if(!topicMap.has(key)||typeof value!=='string'||value.length>20000)throw Error(`A ${name} entry is invalid or too large.`);
        next[name][key]=value;
      }
    }
    if(!raw.answers||typeof raw.answers!=='object'||Array.isArray(raw.answers)||Object.keys(raw.answers).length>160)throw Error('The quiz results are invalid.');
    for(const [key,a]of Object.entries(raw.answers)){
      if(!topicMap.has(key)||!a||typeof a!=='object'||!Number.isInteger(a.choice)||a.choice<0||a.choice>3||!Number.isInteger(a.attempts)||a.attempts<1||a.attempts>100000||typeof a.firstCorrect!=='boolean')throw Error('A quiz result is invalid.');
      next.answers[key]={choice:a.choice,correct:a.choice===(baseTopicMap.get(key)||topicMap.get(key)).quiz.correct,attempts:a.attempts,firstCorrect:a.firstCorrect};
    }
    for(const field of ['levelAnswers','levelPractice']){
      if(raw[field]===undefined)continue;
      if(!raw[field]||typeof raw[field]!=='object'||Array.isArray(raw[field])||Object.keys(raw[field]).some(k=>!levels.includes(k)))throw Error('The learning-level progress is invalid.');
      for(const name of levels){
        const entries=raw[field][name]||{};
        if(typeof entries!=='object'||Array.isArray(entries)||Object.keys(entries).length>160)throw Error('The level entries are invalid.');
        for(const [key,value] of Object.entries(entries)){
          if(!topicMap.has(key))throw Error('A level entry refers to an unknown topic.');
          if(field==='levelPractice'){
            if(typeof value!=='string'||value.length>20000)throw Error('A level practice draft is invalid.');
            next[field][name][key]=value;
          }else{
            if(!value||typeof value!=='object'||!Number.isInteger(value.choice)||value.choice<0||value.choice>3||!Number.isInteger(value.attempts)||value.attempts<1||value.attempts>100000||typeof value.firstCorrect!=='boolean')throw Error('A level quiz result is invalid.');
            const quiz=levelContent[key]?.[name]?.quiz||(baseTopicMap.get(key)||topicMap.get(key)).quiz;
            next[field][name][key]={choice:value.choice,correct:value.choice===quiz.correct,attempts:value.attempts,firstCorrect:value.firstCorrect};
          }
        }
      }
    }
    if(raw.levelSkipped!==undefined){
      if(!raw.levelSkipped||typeof raw.levelSkipped!=='object'||Array.isArray(raw.levelSkipped)||Object.keys(raw.levelSkipped).some(name=>!levels.includes(name)))throw Error('The learning-level skipped lists are invalid.');
      for(const name of levels){
        const entries=Object.hasOwn(raw.levelSkipped,name)?raw.levelSkipped[name]:[];
        if(!Array.isArray(entries)||entries.length>160||entries.some(key=>typeof key!=='string'||!topicMap.has(key)))throw Error('A learning-level skipped list is invalid.');
        next.levelSkipped[name]=[...new Set(entries)];
      }
    }
    if(raw.lastTopic!==null&&!topicMap.has(raw.lastTopic))throw Error('The saved lesson position is invalid.');
    next.lastTopic=raw.lastTopic;return next;
  }
  function storageWarning(message){storageAvailable=false;$('storage-warning').hidden=false;$('storage-warning').textContent=message+' You can keep learning and export a backup before closing this tab.';}
  function loadProgress(){try{const raw=localStorage.getItem(STORAGE_KEY);return raw?validateProgress(JSON.parse(raw)):blankState();}catch{storageWarning('Saved progress could not be read. This session starts with empty roadmap progress.');return blankState();}}
  function saveNow(){clearTimeout(saveTimer);try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));return true;}catch{storageWarning('Browser storage is unavailable or full. Changes are only in memory.');return false;}}
  function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{const ok=saveNow();text('note-save-status',ok?'Saved in this browser.':'Kept for this session. Export a backup to keep it.');text('practice-save-status',ok?'Saved in this browser.':'Kept for this session.');},350);}
  function toast(message){clearTimeout(toastTimer);text('toast',message);$('toast').hidden=false;toastTimer=setTimeout(()=>{$('toast').hidden=true;},4000);}
  function toggleList(name,key){state[name]=has(name,key)?state[name].filter(x=>x!==key):[...state[name],key];saveNow();}
  function routeInfo(){const raw=location.hash.replace(/^#\/?/,'');const[path,query='']=raw.split('?'),parts=path.split('/').filter(Boolean);return{type:parts[0]||'overview',area:parts[1],topic:parts[2],tab:parts[3]||'learn',query:new URLSearchParams(query).get('q')||''};}
  function currentTopic(){return topicMap.get(`${route?.area}/${route?.topic}`);}
  function sidebar(){
    const c=counts();text('side-progress-label',`${c.studied} / 160 studied`);$('side-progress').value=c.studied;text('review-count',c.review);
    document.querySelectorAll('.main-nav a').forEach(a=>{const active=a.dataset.route===route.type;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    $('area-nav').innerHTML=areas.map(a=>{const selected=route.area===a.id&&['area','learn','labs'].includes(route.type);return`<a class="area-nav-link ${selected?'active':''}" href="${areaURL(a)}" ${selected?'aria-current="true"':''}><span class="area-index">${pad(a.number)}</span><span>${esc(shortNames[a.id])}</span><span class="nav-progress">${completed(a)}/20</span></a>${selected&&route.type!=='labs'?`<div class="topic-nav">${a.topics.map(t=>{const k=keyFor(a,t);return`<a href="#/learn/${k}/learn${levelEngine?'?level='+level:''}" ${route.topic===t.id?'class="active" aria-current="page"':''}><span class="topic-tick" aria-label="${has('studied',k)?'Studied':'Not yet studied'}">${has('studied',k)?'✓':'·'}</span>${esc(t.title)}</a>`;}).join('')}</div>`:''}`;}).join('');
  }
  function heading(eyebrow,title,description){return`<div class="page-heading"><span class="eyebrow">${esc(eyebrow)}</span><h1 tabindex="-1" id="page-title">${esc(title)}</h1><p>${esc(description)}</p></div>`;}
  function topicRow(t,includeArea=false){let status=has('studied',t.key)?'<span class="badge green">Studied</span>':'<span class="badge">Start lesson</span>';if(needsReview(t.key))status='<span class="badge amber">Review</span>';else if(answerFor(t.key)?.correct)status='<span class="badge green">Quiz correct</span>';return`<a class="topic-row" href="${topicURL(t)}"><span class="topic-number">${pad(t.index+1)}</span><div><h3>${esc(t.title)}</h3><p>${includeArea?`${esc(shortNames[t.area.id])} · `:''}${esc(t.definition.length>170?t.definition.slice(0,167)+'…':t.definition)}</p></div>${status}</a>`;}
  function empty(title,description){return`<div class="empty-state"><h2>${esc(title)}</h2><p>${esc(description)}</p><a class="button primary" href="#/">Explore the roadmap</a></div>`;}
  function visualLinks(t){
    const catalog=window.AIVisualCatalog,ids=catalog?.byTopic?.[t.key]||[];
    if(!ids.length)return '';
    const models=ids.map(id=>catalog.models.find(m=>m.id===id)).filter(Boolean);
    return `<section class="visual-lesson-strip"><div><span class="visual-cube" aria-hidden="true">3D</span><div><strong>See the process, step by step</strong><p>Rotate a model, change its inputs, and follow the calculations.</p></div></div><div class="visual-lesson-links">${models.map(m=>`<a href="/ai-visuals#/${esc(m.id)}${levelEngine?'?level='+level:''}">${esc(m.title)}</a>`).join('')}</div></section>`;
  }
  function overview(){
    const c=counts(),next=topicMap.get(state.lastTopic)||topics.find(t=>!has('studied',t.key))||topics[0];
    return`<section class="hero"><div><span class="eyebrow">YOUR PATH FROM CONCEPTS TO SYSTEMS</span><h1 id="page-title" tabindex="-1">AI Engineering<br>Roadmap</h1><p class="hero-subtitle">Understand the idea. See it work. Try it yourself.<br>Your eight areas, turned into a practical learning experience.</p><div class="row"><a class="button primary" href="${topicURL(next)}">${state.lastTopic?'Continue learning':'Start learning'}</a><a class="button subtle" href="#/labs/llm">Explore the labs</a></div></div><div class="hero-course"><span class="small-label">${state.lastTopic?'PICK UP WHERE YOU LEFT OFF':'YOUR FIRST CONCEPT'}</span><strong class="next-topic">${esc(next.title)}</strong><p>Area ${pad(next.area.number)} · ${esc(shortNames[next.area.id])}</p><div class="mini-map" aria-hidden="true">${areas.map(a=>`<span class="${completed(a)===20?'done':''}"></span>`).join('')}</div><span class="small-label">8 AREAS · 160 CONCEPTS · AT YOUR PACE</span></div></section>
    <div class="stats-row"><div class="stat"><span class="stat-number">${c.studied}<small class="small">/160</small></span><span class="stat-label">Concepts<br>marked studied</span></div><div class="stat"><span class="stat-number">${c.correct}</span><span class="stat-label">Correct ${esc(levelLabel().toLowerCase())}<br>knowledge checks</span></div><div class="stat"><span class="stat-number">${c.review}</span><span class="stat-label">Concepts<br>in your review queue</span></div><div class="stat"><span class="stat-number">8</span><span class="stat-label">Interactive<br>learning labs</span></div></div>
    <section class="visual-studio-banner"><div class="visual-banner-art" aria-hidden="true"><span></span><span></span><span></span></div><div><span class="eyebrow">NEW · LEARN BY SEEING</span><h2>Explore the AI Visual Studio</h2><p>18 interactive models: tokens, neural networks, forward and backward passes, transformers, attention, and the systems around them.</p></div><a class="button primary" href="/ai-visuals">Open 3D models</a></section>
    <div class="section-heading"><div><h2>Eight areas. One complete roadmap.</h2><p>Your original sequence, with 20 concepts in every area.</p></div><span class="badge">Every topic is unlocked</span></div>
    <section class="area-grid" aria-label="The eight roadmap areas">${areas.map(a=>`<article class="area-card"><div class="area-card-top"><span class="area-icon" aria-hidden="true">${esc(symbols[a.id])}</span><span class="small-label">AREA ${pad(a.number)} / 08</span></div><h2>${esc(a.title)}</h2><p>${esc(a.summary)}</p><div class="concept-preview">${a.topics.slice(0,3).map(t=>esc(t.title)).join(' · ')} <span class="muted">+17 more</span></div><div class="card-bottom"><progress value="${completed(a)}" max="20" aria-label="${esc(shortNames[a.id])}: ${completed(a)} of 20 studied"></progress><div class="row between"><span class="small">${completed(a)} of 20 studied</span><a href="${areaURL(a)}">Explore area</a></div></div></article>`).join('')}</section>
    <section class="learning-loop"><h3>A learning rhythm that builds understanding</h3><div class="loop-steps"><div><strong>01 · Understand</strong><p>Choose your level. Start with a plain explanation and words you need to know.</p></div><div><strong>02 · See an example</strong><p>Follow one small example, with a clear input, action, and result.</p></div><div><strong>03 · Try it yourself</strong><p>Write your own solution before revealing the worked answer.</p></div><div><strong>04 · Check and revisit</strong><p>Get quiz feedback, practise recall, and return to difficult topics.</p></div></div></section>
    <p class="source-note">Curriculum reviewed ${esc(course.reviewedAt)}. Every lesson includes links to primary documentation or research. Examples illustrate the concepts; they do not describe your deployed TableOS implementation. Quiz results reflect practice, not a professional certification.</p>`;
  }
  function areaPage(a){return`<div class="breadcrumb"><a href="#/">Roadmap</a><span>/</span><span>Area ${pad(a.number)}</span></div>${heading(`AREA ${pad(a.number)} / 08 · 20 CONCEPTS`,a.title,a.summary)}<div class="row"><a class="button primary" href="${topicURL(topics.find(t=>t.area.id===a.id&&!has('studied',t.key))||topics.find(t=>t.area.id===a.id))}">Study this area</a><a class="button" href="#/labs/${a.id}">Open area lab</a><a class="button" href="/ai-visuals#/${esc(window.AIVisualCatalog?.byArea?.[a.id]?.[0]||'tokenization')}${levelEngine?'?level='+level:''}">Explore visual models</a><a class="button" href="#/flashcards?area=${a.id}">Practise recall</a><span class="badge">${completed(a)} / 20 studied</span></div><section class="goals"><h3>By the end of this area, you should be able to</h3><ul>${a.goals.map(g=>`<li>${esc(g)}</li>`).join('')}</ul></section><div class="topic-section-heading"><h2>Topics in your original order</h2></div><div class="topic-list">${topics.filter(t=>t.area.id===a.id).map(t=>topicRow(t)).join('')}</div>`;}
  function topicSources(t){return`<ul class="source-links">${t.sources.map(s=>`<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join('')}</ul>`;}
  function termsBlock(t){return t.terms?.length?`<section class="plain-terms lesson-word-list"><h3>Words to know first</h3><dl>${t.terms.map(term=>`<div><dt>${esc(term.term)}</dt><dd>${esc(term.meaning)}</dd></div>`).join('')}</dl></section>`:'';}
  function lessonLearn(t){return`<div class="definition"><span class="small-label">THE IDEA IN PLAIN WORDS</span><p><strong>${esc(t.title)}:</strong> ${esc(t.definition)}</p></div>${termsBlock(t)}<h3>${level==='beginner'?'Let’s understand it':level==='intermediate'?'How it works in practice':'Mechanics, decisions, and trade-offs'}</h3>${t.explanation.map(p=>`<p>${esc(p)}</p>`).join('')}<section class="lesson-example-preview"><h3>${esc(t.example.title)}</h3><p>${esc(t.example.scenario)}</p><a href="${topicURL(t,'example')}">Walk through this example one step at a time</a></section><div class="pitfalls"><h3>${level==='beginner'?'One thing to remember':'Common mistakes to avoid'}</h3><ul>${t.pitfalls.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></div><div class="row section-heading"><a class="button primary" href="${topicURL(t,'example')}">See the worked example</a></div>`;}
  function lessonExample(t){
    const steps=t.example.walkthrough,key=level+':'+t.key,index=Math.min(examplePositions.get(key)||0,steps.length-1),last=index===steps.length-1;
    return`<span class="eyebrow">${esc(levelLabel().toUpperCase())} · WORKED EXAMPLE</span><h3>${esc(t.example.title)}</h3><p>${esc(t.example.scenario)}</p><section class="example-stepper" aria-label="Worked example steps"><div class="stepper-track" aria-hidden="true">${steps.map((_,i)=>`<span class="${i<=index?'seen':''}"></span>`).join('')}</div><span class="stepper-position">Step ${index+1} of ${steps.length}</span><h3 id="example-step-title" tabindex="-1">${last?'Check the result':'Follow this step'}</h3><p>${esc(steps[index])}</p><div class="stepper-actions"><button class="button" type="button" data-action="example-prev" ${index===0?'disabled':''}>Previous step</button><button class="button primary" type="button" data-action="example-next" ${last?'disabled':''}>Next step</button><button class="button" type="button" data-action="example-restart">Start again</button></div>${last&&t.example.result?`<div class="example-result"><h3>What happened?</h3><p>${esc(t.example.result)}</p></div>`:''}<details><summary>Read all the steps together</summary><ol class="worked-steps">${steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>${t.example.result?`<p><strong>Result:</strong> ${esc(t.example.result)}</p>`:''}</details></section>${t.example.code?`<details class="example-code" ${level==='advanced'?'open':''}><summary>${level==='beginner'?'Optional: see the code':'See the implementation'}</summary><div class="code-box"><div class="code-head"><span>${esc(t.example.language||'pseudocode')} · educational example</span><button type="button" data-action="copy-code">Copy example</button></div><pre><code>${esc(t.example.code)}</code></pre></div></details>`:''}<a class="button primary" href="${topicURL(t,'practice')}">Try the practice task</a>`;
  }
  function lessonPractice(t){return`<span class="eyebrow">${esc(levelLabel().toUpperCase())} · TRY IT YOURSELF</span><h3>Your practice task</h3><p>${esc(t.exercise.prompt)}</p>${t.exercise.hint?`<details class="practice-hint"><summary>Give me a small hint</summary><p>${esc(t.exercise.hint)}</p></details>`:''}<label for="practice-answer" class="small-label">${level==='beginner'?'EXPLAIN IT IN YOUR OWN WORDS':'YOUR ANSWER OR CODE'}</label><textarea id="practice-answer" maxlength="20000" placeholder="Write what you think happens. It is fine to start with a few words.">${esc(activePractice()[t.key]||'')}</textarea><p class="note-status" id="practice-save-status">${storageAvailable?'This '+levelLabel().toLowerCase()+' draft saves in this browser as you type.':'Session only; export to keep your work.'}</p><details class="practice-solution"><summary>Show the worked answer</summary><p>${esc(t.exercise.solution)}</p></details>${levelEngine&&state.practice[t.key]?`<details class="legacy-work"><summary>Your draft from before learning levels were added</summary><pre>${esc(state.practice[t.key])}</pre></details>`:''}<p class="small muted">Compare your answer with the worked answer. This written task is for practice; it is not automatically graded.</p><a class="button primary" href="${topicURL(t,'quiz')}">Check your understanding</a>`;}
  function legacySkipNotice(t){return levelEngine&&has('skipped',t.key)?`<div class="legacy-skip-note"><p>This concept was skipped before learning levels were added. That earlier mark is shared across your review queues.</p><button class="button" type="button" data-action="clear-legacy-skip" data-topic="${esc(t.key)}">Clear earlier skipped mark</button></div>`:'';}
  function legacyQuizRecord(t){
    if(!levelEngine)return'';
    const saved=state.answers[t.key],original=baseTopicMap.get(t.key);
    if(!saved&&!has('skipped',t.key))return'';
    const quiz=original.quiz;
    return`<details class="legacy-work legacy-quiz-record"><summary>Your earlier quiz history</summary><p>These attempts belong to the question from before learning levels were added. Your current level has its own question and results.</p>${saved?`<h3>Earlier question</h3><p>${esc(quiz.question)}</p><p><strong>Your last earlier answer:</strong> ${'ABCD'[saved.choice]}. ${esc(quiz.options[saved.choice])}</p><p><strong>Earlier correct answer:</strong> ${'ABCD'[quiz.correct]}. ${esc(quiz.options[quiz.correct])}</p><p>${saved.attempts} submitted attempt${saved.attempts===1?'':'s'} · Last answer ${saved.correct?'correct':'needed practice'} · First attempt ${saved.firstCorrect?'correct':'needed practice'}.</p><p>${esc(quiz.explanation)}</p>`:''}${legacySkipNotice(t)}</details>`;
  }
  function lessonQuiz(t){const saved=answerFor(t.key),checked=saved&&!quizRetry.has(t.key);return`<span class="eyebrow">${esc(levelLabel().toUpperCase())} · KNOWLEDGE CHECK</span><form id="quiz-form"><fieldset class="quiz-fieldset" ${checked?'disabled':''}><legend>${esc(t.quiz.question)}</legend>${t.quiz.options.map((o,i)=>`<label class="quiz-option ${checked&&i===t.quiz.correct?'correct':checked&&i===saved.choice?'wrong':''}"><input type="radio" name="answer" value="${i}" ${checked&&i===saved.choice?'checked':''} required><span class="quiz-letter">${'ABCD'[i]}.</span><span>${esc(o)}</span></label>`).join('')}</fieldset>${checked?`<div class="feedback ${saved.correct?'':'wrong'}" id="quiz-feedback" role="status" tabindex="-1"><strong>${saved.correct?'You got it.':'Not quite — let’s work through it.'}</strong><p><b>Correct answer: ${'ABCD'[t.quiz.correct]}.</b> ${esc(t.quiz.options[t.quiz.correct])}</p><p>${esc(t.quiz.explanation)}</p></div><div class="row"><button class="button" type="button" data-action="retry-quiz">Try again</button><a class="button primary" href="${topicURL(topics[t.globalIndex+1]||t,'learn')}">${t.globalIndex===159?'Review this concept':'Continue to next concept'}</a></div>`:`<div class="row"><button class="button primary" type="submit">Check answer</button><button class="button" type="button" data-action="skip-quiz">Skip for now</button></div>`}</form><p class="small muted toolbox-label">${saved?`${saved.attempts} submitted attempt${saved.attempts===1?'':'s'} · First attempt ${saved.firstCorrect?'correct':'needs practice'}. `:''}This check is saved for the ${esc(levelLabel().toLowerCase())} level. Skipping is not counted as wrong.</p>${legacyQuizRecord(t)}`;}
  function lessonPage(t){
    const tab=['learn','example','practice','quiz'].includes(route.tab)?route.tab:'learn',body={learn:lessonLearn,example:lessonExample,practice:lessonPractice,quiz:lessonQuiz}[tab](t),prev=topics[t.globalIndex-1],next=topics[t.globalIndex+1];
    return`<div class="breadcrumb"><a href="#/">Roadmap</a><span>/</span><a href="${areaURL(t.area)}">Area ${pad(t.area.number)}</a><span>/</span><span>Concept ${pad(t.index+1)} of 20</span></div><h1 class="lesson-area-title">${esc(t.area.title)}</h1><h2 class="lesson-title" id="page-title" tabindex="-1">${esc(t.title)}</h2><div class="lesson-meta"><span class="level-badge">${esc(levelLabel())}</span><span class="badge">Concept ${t.globalIndex+1} / 160</span>${has('studied',t.key)?'<span class="badge green">Marked studied</span>':''}${answerFor(t.key)?.correct?'<span class="badge green">Knowledge check correct</span>':''}${needsReview(t.key)?'<span class="badge amber">In review queue</span>':''}</div>${visualLinks(t)}<div class="lesson-layout"><div><article class="lesson-card"><nav class="lesson-tabs" role="tablist" aria-label="Lesson sections">${[['learn','Understand'],['example','Worked example'],['practice','Practise'],['quiz','Knowledge check']].map(([id,label])=>`<a id="tab-${id}" href="${topicURL(t,id)}" role="tab" aria-selected="${tab===id}" aria-controls="lesson-panel" tabindex="${tab===id?0:-1}">${label}</a>`).join('')}</nav><div class="lesson-body" id="lesson-panel" role="tabpanel" aria-labelledby="tab-${tab}" tabindex="0">${body}</div></article><section class="notes-panel"><h3>My notes and questions</h3><p>Explain this concept as if you were teaching a teammate. Add any question you want to revisit.</p><label class="sr-only" for="topic-notes">Notes for ${esc(t.title)}</label><textarea id="topic-notes" maxlength="20000" placeholder="What clicked? What still needs another example?">${esc(state.notes[t.key]||'')}</textarea><p id="note-save-status" class="note-status">${storageAvailable?'Saved in this browser as you type.':'Session only; export to keep your notes.'}</p></section><nav class="lesson-pagination" aria-label="Previous and next lessons">${prev?`<a href="${topicURL(prev)}"><small>PREVIOUS CONCEPT</small>${esc(prev.title)}</a>`:'<a href="#/"><small>BACK TO</small>Roadmap overview</a>'}${next?`<a href="${topicURL(next)}"><small>NEXT CONCEPT</small>${esc(next.title)}</a>`:'<a href="#/review"><small>FINISH THIS PASS</small>Open your review queue</a>'}</nav></div><aside class="lesson-aside" aria-label="Lesson tools and references"><section class="aside-panel"><span class="small-label">YOUR LEARNING TOOLS</span><button class="button ${has('studied',t.key)?'on':'primary'}" data-action="toggle-studied" aria-pressed="${has('studied',t.key)}">${has('studied',t.key)?'✓ Marked studied':'Mark as studied'}</button><button class="button ${has('bookmarks',t.key)?'on':''}" data-action="toggle-bookmark" aria-pressed="${has('bookmarks',t.key)}">${has('bookmarks',t.key)?'Bookmarked':'Bookmark concept'}</button><button class="button ${has('review',t.key)?'on':''}" data-action="toggle-review" aria-pressed="${has('review',t.key)}">${has('review',t.key)?'Remove review flag':'Review this again'}</button><a class="button" href="#/labs/${t.area.id}">Try this area's lab</a></section><section class="aside-panel"><h3>Remember these</h3><ul>${t.takeaways.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></section><section class="aside-panel"><h3>Go to the source</h3><p>Primary docs and research for a deeper look.</p>${topicSources(t)}</section></aside></div>`;
  }
  function reviewPage(){const wrong=topics.filter(t=>answerFor(t.key)?.correct===false),manual=topics.filter(t=>has('review',t.key)||isSkipped(t.key)),bookmarks=topics.filter(t=>has('bookmarks',t.key));return`${heading('YOUR NEXT PRACTICE SESSION','My review queue','Missed and skipped questions follow your selected level. Earlier skipped marks and your own review flags stay shared across levels.')}<div class="row"><a class="button primary" href="#/flashcards?filter=review">Practise review cards</a><span class="badge">${reviewTopics().length} concepts to revisit</span></div><div class="topic-section-heading"><h2>Missed knowledge checks</h2><span class="badge">${wrong.length}</span></div>${wrong.length?`<div class="topic-list">${wrong.map(t=>topicRow(t,true)).join('')}</div>`:empty('No missed questions','Answer a knowledge check in any lesson. When you miss one, it will appear here.')}<div class="topic-section-heading"><h2>Flagged or skipped</h2><span class="badge">${manual.length}</span></div>${manual.length?`<div class="topic-list">${manual.map(t=>topicRow(t,true)).join('')}</div>`:'<p class="muted">Use “Review this again” in a lesson or skip a quiz to add it here.</p>'}<div class="topic-section-heading"><h2>Your bookmarks</h2><span class="badge">${bookmarks.length}</span></div>${bookmarks.length?`<div class="topic-list">${bookmarks.map(t=>topicRow(t,true)).join('')}</div>`:'<p class="muted">Bookmark any concept to keep it close for interview preparation or project work.</p>'}`;}
  function searchPage(){const q=route.query.toLowerCase().trim(),matches=q?topics.filter(t=>[t.title,t.definition,t.area.title,...t.explanation].join(' ').toLowerCase().includes(q)):[];return`${heading('FIND AN IDEA','Search the roadmap',q?`${matches.length} matching concepts for “${route.query}”.`:'Type a concept or phrase in the search box.')}<div class="topic-list">${matches.map(t=>topicRow(t,true)).join('')}</div>${q&&!matches.length?empty('No matching concepts','Try a shorter term, such as cache, token, auth or retrieval.'):''}`;}
  function flashDeck(){if(flashFilter==='review')return reviewTopics();if(flashFilter==='bookmarks')return topics.filter(t=>has('bookmarks',t.key));return areas.some(a=>a.id===flashFilter)?topics.filter(t=>t.area.id===flashFilter):topics;}
  function flashPage(){const deck=flashDeck();flashIndex=Math.min(flashIndex,Math.max(0,deck.length-1));const t=deck[flashIndex];return`${heading('ACTIVE RECALL','Can you explain it without looking?',level==='beginner'?'Explain the idea in your own words and give one example before revealing the card.':'Say the definition, give an example, and name a trade-off before revealing the card.')}<div class="filter-row"><label for="flash-filter">Choose your deck<select id="flash-filter">${[['all','All 160 concepts'],['review','My review queue'],['bookmarks','My bookmarks'],...areas.map(a=>[a.id,shortNames[a.id]])].map(([id,label])=>`<option value="${id}" ${id===flashFilter?'selected':''}>${esc(label)}</option>`).join('')}</select></label></div>${!t?empty('This deck is empty','Add review flags or bookmarks in your lessons, or select all concepts.'):`<article class="flashcard"><span class="eyebrow">AREA ${pad(t.area.number)} · ${esc(shortNames[t.area.id])}</span><h2 id="flash-card-title" tabindex="-1">${esc(t.title)}</h2><p class="muted">What does it mean? When would you use it?</p>${flashRevealed?`<div class="flash-answer"><p><strong>${esc(t.title)}:</strong> ${esc(t.definition)}</p><h3>A concrete example</h3><p>${esc(t.example.scenario)}</p><ul>${t.takeaways.map(s=>`<li>${esc(s)}</li>`).join('')}</ul><a href="${topicURL(t)}">Open the full lesson</a>${legacySkipNotice(t)}</div><div class="row"><button class="button primary" data-action="flash-remember">I can explain this</button><button class="button" data-action="flash-review">Review again</button></div>`:'<button class="button primary" data-action="flash-reveal">Reveal explanation</button>'}</article><p class="flashcard-count">Card ${flashIndex+1} of ${deck.length} · Self-assessment, separate from quiz results</p><div class="row between"><button class="button" data-action="flash-prev" ${flashIndex===0?'disabled':''}>Previous card</button><button class="button" data-action="flash-next">Skip to next card</button></div>`}`;}
  function prepareLevel(){
    topics=baseTopics.map(t=>({...t,...(levelContent[t.key]?.[level]||{})}));
    topicMap=new Map(topics.map(t=>[t.key,t]));
    levelPicker?.update(level);
  }
  function changeLevel(next){
    if(next===level)return;
    const labSnapshot=route?.type==='labs'?window.RoadmapLabs.snapshot?.():null;
    if(state)saveNow();level=next;quizRetry.clear();flashRevealed=false;prepareLevel();
    history.replaceState(null,'',levelEngine.withLevel(location.hash||'#/',level));
    render(false);if(labSnapshot)window.RoadmapLabs.restore(labSnapshot);toast(`${levelLabel()} lessons, examples, and questions are ready.`);
  }
  function render(focus=false){
    if(levelEngine){const requested=levelEngine.read(location.hash);if(requested!==level){level=requested;levelEngine.save(level);quizRetry.clear();prepareLevel();}}
    route=routeInfo();let html;
    if(route.type==='learn'){const t=currentTopic();if(!t)html=empty('Concept not found','Use the roadmap to choose one of the 160 lessons.');else{state.lastTopic=t.key;saveNow();html=lessonPage(t);}}
    else if(route.type==='area'){const a=areas.find(a=>a.id===route.area);html=a?areaPage(a):empty('Area not found','Choose an area from the course navigation.');}
    else if(route.type==='review')html=reviewPage();else if(route.type==='search')html=searchPage();else if(route.type==='flashcards')html=flashPage();
    else if(route.type==='labs')html=window.RoadmapLabs.page(route.area,{areas,topics,esc,pad,shortNames,topicURL,heading,toast,level});else html=overview();
    $('main').innerHTML=html;sidebar();if(route.type==='labs')window.RoadmapLabs.render();
    document.title=(route.type==='learn'&&currentTopic()?currentTopic().title+' | ':'')+"AI Engineering Roadmap | Arslan's Learning Studio";
    if(focus){window.scrollTo({top:0,behavior:'instant'});($(nextTabFocus)||$('page-title')||$('main')).focus({preventScroll:true});nextTabFocus=null;}
  }
  function downloadProgress(){saveNow();const json=JSON.stringify({format:EXPORT_FORMAT,exportedAt:new Date().toISOString(),learningLevel:level,progress:state},null,2),url=URL.createObjectURL(new Blob([json],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`AI_Roadmap_Progress_${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Roadmap progress exported.');}
  function configureFlashFromURL(){const p=new URLSearchParams(location.hash.split('?')[1]||''),value=p.get('filter')||p.get('area');if(value&&(['all','review','bookmarks'].includes(value)||areas.some(a=>a.id===value))){flashFilter=value;flashIndex=0;flashRevealed=false;}}
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-action]');if(!button||button.disabled||!state)return;const action=button.dataset.action,t=currentTopic();
    if(action==='close-settings')$('settings-dialog').close();else if(action==='export')downloadProgress();
    else if(action==='reset'){if(confirm('Reset all AI Engineering Roadmap progress, notes and practice answers? Export a backup first if you want to keep them.')){state=blankState();quizRetry.clear();saveNow();$('settings-dialog').close();location.hash='#/';render(true);toast('Roadmap progress reset.');}}
    else if(action.startsWith('toggle-')&&t){const name={'toggle-studied':'studied','toggle-bookmark':'bookmarks','toggle-review':'review'}[action];if(name){toggleList(name,t.key);render(false);document.querySelector(`[data-action="${action}"]`)?.focus({preventScroll:true});toast(name==='studied'?(has(name,t.key)?'Marked as studied.':'Studied mark removed.'):name==='bookmarks'?(has(name,t.key)?'Concept bookmarked.':'Bookmark removed.'):(has(name,t.key)?'Added to your review queue.':'Manual review flag removed.'));}}
    else if(action==='clear-legacy-skip'){const previous=topicMap.get(button.dataset.topic);if(previous&&has('skipped',previous.key)){state.skipped=state.skipped.filter(key=>key!==previous.key);saveNow();render(false);toast('Earlier skipped mark cleared.');}}
    else if(action.startsWith('example-')&&t){const key=level+':'+t.key,max=t.example.walkthrough.length-1,current=examplePositions.get(key)||0;examplePositions.set(key,action==='example-restart'?0:Math.max(0,Math.min(max,current+(action==='example-next'?1:-1))));render(false);$('example-step-title')?.focus({preventScroll:true});}
    else if(action==='retry-quiz'&&t){quizRetry.add(t.key);render(false);$('quiz-form')?.querySelector('input')?.focus();}
    else if(action==='skip-quiz'&&t){if(!activeSkipped().includes(t.key))activeSkipped().push(t.key);saveNow();toast('Skipped and saved for '+levelLabel().toLowerCase()+' review.');const next=topics[t.globalIndex+1];location.hash=next?topicURL(next,'quiz'):'#/review';}
    else if(action==='copy-code'&&t){try{await navigator.clipboard.writeText(t.example.code);toast('Example copied.');}catch{toast('Clipboard unavailable. Select the example and copy it manually.');}}
    else if(action.startsWith('flash-')){const deck=flashDeck(),card=deck[flashIndex];if(action==='flash-reveal')flashRevealed=true;else if(action==='flash-prev'){flashIndex=Math.max(0,flashIndex-1);flashRevealed=false;}else{if(card&&action==='flash-review'&&!has('review',card.key))state.review.push(card.key);if(card&&action==='flash-remember'){state.review=state.review.filter(k=>k!==card.key);clearCurrentSkip(card.key);}saveNow();if(action==='flash-remember'&&flashFilter==='review'&&!needsReview(card?.key))flashIndex=Math.min(flashIndex,Math.max(0,flashDeck().length-1));else flashIndex=(flashIndex+1)%Math.max(1,flashDeck().length);flashRevealed=false;}render(false);($('flash-card-title')||$('page-title'))?.focus({preventScroll:true});}
    else if(route.type==='labs')window.RoadmapLabs.action(action);
  });
  document.addEventListener('submit',event=>{
    if(event.target.id==='search-form'){event.preventDefault();clearTimeout(searchTimer);location.hash='#/search?q='+encodeURIComponent($('course-search').value.trim());$('sidebar').classList.remove('open');$('menu-button').setAttribute('aria-expanded','false');}
    if(event.target.id==='quiz-form'){event.preventDefault();const t=currentTopic(),picked=new FormData(event.target).get('answer');if(!t||picked===null)return;const choice=Number(picked);if(!Number.isInteger(choice)||choice<0||choice>3)return;const past=answerFor(t.key),correct=choice===t.quiz.correct;activeAnswers()[t.key]={choice,correct,attempts:Math.min(100000,(past?.attempts||0)+1),firstCorrect:past?past.firstCorrect:correct};clearCurrentSkip(t.key);quizRetry.delete(t.key);saveNow();render(false);$('quiz-feedback')?.focus({preventScroll:true});$('quiz-feedback')?.scrollIntoView({block:'nearest',behavior:'instant'});}
  });
  document.addEventListener('input',event=>{
    const e=event.target,t=currentTopic();
    if(e.id==='topic-notes'&&t){state.notes[t.key]=e.value;queueSave();text('note-save-status','Saving…');}
    else if(e.id==='practice-answer'&&t){activePractice()[t.key]=e.value;queueSave();text('practice-save-status','Saving…');}
    else if(e.hasAttribute('data-lab-input'))window.RoadmapLabs.render();
    else if(e.id==='course-search'){clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const hash='#/search?q='+encodeURIComponent(e.value.trim());history.replaceState(null,'',hash);render(false);},250);}
  });
  document.addEventListener('change',async event=>{
    const e=event.target;
    if(e.id==='flash-filter'){flashFilter=e.value;flashIndex=0;flashRevealed=false;render(false);$('flash-filter')?.focus();}
    else if(e.hasAttribute('data-lab-reset'))window.RoadmapLabs.reset();else if(e.hasAttribute('data-lab-input'))window.RoadmapLabs.render();
    else if(e.id==='import-file'){const file=e.files?.[0];if(!file)return;try{if(file.size>32*1024*1024)throw Error('Choose a roadmap progress JSON file under 32 MB.');const data=JSON.parse(await file.text());if(data.format!==EXPORT_FORMAT)throw Error('Choose an AI Engineering Roadmap backup, not a backup from a different course.');const next=validateProgress(data.progress);if(!confirm('Replace this roadmap’s current progress with the selected backup?')){text('import-status','Import cancelled.');return;}state=next;if(levelEngine&&levelEngine.valid(data.learningLevel)){level=data.learningLevel;levelEngine.save(level);prepareLevel();}quizRetry.clear();history.replaceState(null,'',next.lastTopic?topicURL(topicMap.get(next.lastTopic)):'#/');const persisted=saveNow();text('import-status',persisted?'Backup restored and saved in this browser.':'Backup restored for this session. Export before closing.');render(false);toast('Roadmap backup restored.');}catch(error){text('import-status','Import rejected: '+error.message);}finally{e.value='';}}
  });
  $('menu-button').addEventListener('click',()=>{const open=$('sidebar').classList.toggle('open');$('menu-button').setAttribute('aria-expanded',String(open));});
  $('settings-button').addEventListener('click',()=>{$('settings-dialog').showModal();});
  $('settings-dialog').addEventListener('click',e=>{if(e.target===$('settings-dialog')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close();}});
  window.addEventListener('hashchange',()=>{if(!course)return;clearTimeout(searchTimer);saveNow();configureFlashFromURL();$('sidebar').classList.remove('open');$('menu-button').setAttribute('aria-expanded','false');const info=routeInfo();if(info.type==='search')$('course-search').value=info.query;render(true);});
  window.addEventListener('pagehide',()=>{if(state)saveNow();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&state)saveNow();});
  document.addEventListener('keydown',event=>{const typing=/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');if(event.key==='/'&&!typing&&!$('settings-dialog').open){event.preventDefault();if(window.innerWidth<=760){$('sidebar').classList.add('open');$('menu-button').setAttribute('aria-expanded','true');}$('course-search').focus();}if(event.key==='Escape'){$('sidebar').classList.remove('open');$('menu-button').setAttribute('aria-expanded','false');}const tab=event.target.closest?.('[role="tab"]');if(tab&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const tabs=[...document.querySelectorAll('[role="tab"]')],i=tabs.indexOf(tab),n=event.key==='Home'?0:event.key==='End'?tabs.length-1:(i+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;nextTabFocus=tabs[n].id;location.hash=tabs[n].hash;}});
  async function start(){
    try{
      const paths=['/ai-roadmap-data.json',...(levelEngine?['/ai-roadmap-levels-a.json','/ai-roadmap-levels-b.json']:[])];
      const loaded=await Promise.all(paths.map(async path=>{const response=await fetch(path,{cache:'no-cache'});if(!response.ok)throw Error(`The curriculum request returned ${response.status}.`);return response.json();}));
      course=loaded[0];
      if(!Array.isArray(course.areas)||course.areas.length!==8||course.areas.some(a=>a.topics?.length!==20))throw Error('The curriculum must contain eight areas with 20 concepts each.');
      areas=course.areas;baseTopics=areas.flatMap(a=>a.topics.map((t,index)=>({...t,area:a,index,key:keyFor(a,t)})));
      baseTopics.forEach((t,i)=>{t.globalIndex=i;baseTopicMap.set(t.key,t);});
      if(baseTopicMap.size!==160)throw Error('The curriculum has duplicate topic identifiers.');
      if(levelEngine){
        levelContent={...loaded[1].topics,...loaded[2].topics};
        if(Object.keys(levelContent).length!==160||baseTopics.some(t=>levels.some(l=>!levelContent[t.key]?.[l]?.quiz||!levelContent[t.key]?.[l]?.example)))throw Error('Some learning-level lessons are missing. Refresh after deployment.');
        levelEngine.save(level);levelPicker=levelEngine.mount($('roadmap-learning-level'),changeLevel);
      }
      prepareLevel();state=loadProgress();configureFlashFromURL();route=routeInfo();
      if(route.type==='search')$('course-search').value=route.query;
      render(false);
    }catch(error){$('main').innerHTML=`<div class="empty-state"><h1>We couldn’t load the roadmap</h1><p>${esc(error.message)}</p><p>Refresh after the deployment finishes. Your existing browser progress has not been changed.</p><a class="button primary" href="/ai-roadmap">Reload page</a><a class="button" href="/">Portal home</a></div>`;}
  }
  start();
})();
