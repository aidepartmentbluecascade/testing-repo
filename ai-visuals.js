/* Visual Studio controller: the models are pure data; this file owns learner interactions. */
(function() {
  'use strict';
  const $=id=>document.getElementById(id);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const order=['tokenization','embeddings','neural-network','self-attention','transformer','sampling','generation-cache','lora','quantization','distillation','rag','agent-loop','mcp','evaluation','routing-cache','security','deployment','backend'];
  const glyphs={'tokenization':'Aa','embeddings':'xyz','neural-network':'Σ','self-attention':'QK','transformer':'T','sampling':'p','generation-cache':'KV','lora':'AB','quantization':'int','distillation':'τ','rag':'[ ]','agent-loop':'↻','mcp':'{ }','evaluation':'F1','routing-cache':'$','security':'◇','deployment':'%','backend':'API'};
  const groupNames={llm:'LLM & neural networks',rag:'Retrieval',agents:'AI Agents',evals:'Evaluation','system-design':'AI System Design',security:'AI Security',deployment:'Deployment',backend:'Backend'};
  const sections=[['Model internals',order.slice(0,10)],['Retrieval & agents',order.slice(10,13)],['Measure, protect & ship',order.slice(13)]];
  const allModels=window.AIVisualModels||[],modelMap=new Map(allModels.map(m=>[m.id,m]));
  const topicTitles=window.AIVisualCatalog?.topics||{};
  const levelEngine=window.LearningLevel;
  let level=levelEngine?.read()||'advanced',teaching,levelPicker;
  const beginnerOptions={'neural-network':{target:{'1':'Spam · the correct answer is 1','0':'Not spam · the correct answer is 0'}},transformer:{mode:{training:'Learn from an example',inference:'Make a prediction'},residual:{on:'Keep the shortcut paths',off:'Remove the shortcut paths'}},'self-attention':{mask:{causal:'This position and earlier positions',bidirectional:'All positions in the sentence'}}};
  const firstControls={'tokenization':['prompt','merges'],embeddings:['query','k'],'neural-network':['x1','target'],'self-attention':['query','mask'],transformer:['prompt','mode'],sampling:['temperature','topP'],'generation-cache':['outputs','cache'],lora:['rank','alpha'],quantization:['bits','outlier'],distillation:['temperature','softWeight'],rag:['query','tenant'],'agent-loop':['action','approval'],mcp:['trust','scope'],evaluation:['threshold'],'routing-cache':['cache','complexity'],security:['role','document'],deployment:['traffic','errors'],backend:['requests','key']};
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let model,values,result,index=0,selected,manualSelection=false,renderer,playing=false,raf=null,lastTick=0,elapsed=0,toastTimer;
  const memories=new Map();
  function toast(message){clearTimeout(toastTimer);$('visual-toast').textContent=message;$('visual-toast').hidden=false;toastTimer=setTimeout(()=>$('visual-toast').hidden=true,4500);}
  function setText(id,value){$(id).textContent=String(value??'');}
  function nodeScene(){return result.steps[index].scene||result.scene;}
  function currentStep(){return result.steps[index];}
  function defaults(m){return Object.fromEntries(m.controls.map(c=>[c.id,c.value]));}
  function readLocation(){
    const raw=location.hash.replace(/^#\/?/,''),question=raw.indexOf('?'),id=question<0?raw:raw.slice(0,question),query=new URLSearchParams(question<0?'':raw.slice(question+1));
    return{id:!id||id==='visual-main'?'tokenization':id,query};
  }
  function validValue(control,raw){
    if(control.type==='select')return control.options.some(o=>String(o.value)===String(raw))?String(raw):control.value;
    const n=Number(raw);if(!Number.isFinite(n))return control.value;
    const value=clamp(n,control.min,control.max),step=Number(control.step)||1;
    return Number(clamp(control.min+Math.round((value-control.min)/step)*step,control.min,control.max).toFixed(8));
  }
  function replaceLocation(){
    const params=new URLSearchParams();params.set('step',String(index));if(levelEngine)params.set('level',level);
    for(const c of model.controls)params.set('v.'+c.id,String(values[c.id]));
    if(renderer?.flat)params.set('view','flat');
    const query=params.toString();history.replaceState(null,'',`#/${model.id}${query?'?'+query:''}`);
  }
  function renderNavigation(){
    const query=$('model-search').value.toLowerCase().trim();let total=0;
    $('model-nav').innerHTML=sections.map(([label,ids])=>{
      const found=ids.map(id=>modelMap.get(id)).filter(Boolean).filter(m=>[m.title,m.subtitle,m.description,...m.related.map(k=>topicTitles[k]||k)].join(' ').toLowerCase().includes(query));total+=found.length;
      if(!found.length)return'';
      return`<h3 class="nav-group-title">${escape(label)}</h3>${found.map(m=>`<a class="model-link ${model?.id===m.id?'active':''}" href="#/${m.id}" ${model?.id===m.id?'aria-current="page"':''}><span class="model-glyph" aria-hidden="true">${escape(glyphs[m.id]||'3D')}</span><span>${escape(m.title)}</span></a>`).join('')}`;
    }).join('')||'<p class="muted small">No matching model. Try attention, tokens, training or queues.</p>';
    setText('model-count',total);
  }
  function renderControls(){
    const make=c=>{
      const copy=teaching?.controls?.[c.id]||{},label=copy.label||c.label,helpText=copy.help||c.help;
      const id='input-'+c.id,help=helpText?` aria-describedby="help-${escape(c.id)}"`:'';
      const input=c.type==='range'?`<label for="${escape(id)}">${escape(label)}<output for="${escape(id)}" id="value-${escape(c.id)}">${escape(values[c.id])}</output></label><input type="range" id="${escape(id)}" data-control="${escape(c.id)}" min="${c.min}" max="${c.max}" step="${c.step}" value="${values[c.id]}"${help}>`:`<label for="${escape(id)}">${escape(label)}</label><select id="${escape(id)}" data-control="${escape(c.id)}"${help}>${c.options.map(o=>`<option value="${escape(o.value)}" ${String(o.value)===String(values[c.id])?'selected':''}>${escape(level==='beginner'?(beginnerOptions[model.id]?.[c.id]?.[String(o.value)]||o.label):o.label)}</option>`).join('')}</select>`;
      return`<div class="input-control">${input}${helpText?`<p id="help-${escape(c.id)}" class="input-help">${escape(helpText)}</p>`:''}</div>`;
    };
    const configured=(firstControls[model.id]||[]).filter(id=>model.controls.some(c=>c.id===id));
    const primary=configured.length?configured:model.controls.slice(0,2).map(c=>c.id);
    const main=level==='beginner'?model.controls.filter(c=>primary.includes(c.id)):model.controls;
    const extra=level==='beginner'?model.controls.filter(c=>!primary.includes(c.id)):[];
    $('model-controls').innerHTML=main.map(make).join('')+(extra.length?`<details class="advanced-inputs"><summary>More things to experiment with (${extra.length})</summary><p class="input-help">Start with the controls above. Open these when you want to explore one more change.</p><div class="controls-grid">${extra.map(make).join('')}</div></details>`:'');
  }
  function prepareTeaching(){
    teaching=window.AIVisualTeaching?.get(model,result,values,level);
    if(levelEngine&&(!teaching||teaching.steps?.length!==result.steps.length))throw Error('The level-specific explanations could not be loaded. Please refresh after deployment.');
  }
  function renderIntro(){
    const title=teaching?.title||model.title,description=teaching?.description||model.description;
    $('model-intro').innerHTML=`<div class="model-intro-row"><div><span class="eyebrow">AI VISUAL STUDIO · ${escape(groupNames[model.group]||'LEARN BY EXPLORING')}</span><h1 id="model-title" tabindex="-1">${escape(title)}</h1><p>${escape(description)}</p>${levelEngine?`<span class="level-badge">${escape(levelEngine.labels[level])} explanation</span>`:''}</div><span class="model-intro-badge">${allModels.length} interactive models</span></div>`;
    if($('model-scenario'))$('model-scenario').innerHTML=teaching?`<div><strong>OUR EXAMPLE</strong><h2>${escape(teaching.scenario.title)}</h2><p>${escape(teaching.scenario.text)}</p></div><div class="scenario-goal"><strong>WHAT YOU WILL UNDERSTAND</strong><p>${escape(teaching.goal)}</p></div>`:'';
    $('related-lessons').innerHTML=model.related.map(key=>`<a href="/ai-roadmap#/learn/${escape(key)}/learn${levelEngine?'?level='+level:''}">${escape(topicTitles[key]||key.split('/').pop().replace(/-/g,' '))}</a>`).join('');
    if($('visual-glossary'))$('visual-glossary').innerHTML=teaching?`<h2>Words used in this model</h2><dl>${teaching.terms.map(t=>`<div><dt>${escape(t.term)}</dt><dd>${escape(t.meaning)}</dd></div>`).join('')}</dl>`:'';
  }
  function applyLevelPresentation(){
    if($('calculation-details'))$('calculation-details').open=level!=='beginner';
    if($('inspector-details'))$('inspector-details').open=level==='advanced';
    if($('step-map'))$('step-map').open=level!=='beginner';
    setText('calculation-heading',level==='beginner'?'Show the numbers (optional)':'Follow the calculations');
    setText('inspector-heading',level==='beginner'?'Explore a component (optional)':'Inspect the components');
    levelPicker?.update(level);
  }
  function changeLevel(next){
    if(next===level||!model)return;
    stopPlayback();level=next;
    try{prepareTeaching();renderIntro();renderControls();renderLearning();applyLevelPresentation();renderStep();toast(`${levelEngine.labels[level]} explanations are ready. Your inputs and current step are kept.`);}catch(error){showError(error);}
  }
  function compute(){
    const next=model.compute({...values});
    if(!next||!Array.isArray(next.steps)||!next.steps.length)throw Error('This model did not return a process.');
    result=next;index=clamp(index,0,result.steps.length-1);prepareTeaching();
    memories.set(model.id,{values:{...values},index});
  }
  function renderChallenge(){
    const c=teaching?.challenge||result.challenge;
    if(!c){$('prediction-form').innerHTML='<p>Explain the process in your own words, then compare it with the steps above.</p>';return;}
    $('prediction-form').innerHTML=`<fieldset><legend>${escape(c.question)}</legend>${c.choices.map((choice,i)=>`<label class="prediction-option"><input type="radio" name="prediction" value="${i}" required><span>${escape(choice)}</span></label>`).join('')}</fieldset><button class="button primary" type="submit">Check prediction</button>`;
    $('prediction-feedback').hidden=true;
  }
  function renderLearning(){
    $('explore-prompts').innerHTML=(teaching?.explore||result.explore||[]).map(x=>`<li>${escape(x)}</li>`).join('');
    renderChallenge();
  }
  function describeNode(){
    const scene=nodeScene(),step=currentStep(),node=scene.nodes.find(n=>n.id===selected);
    if(!node){$('node-detail').innerHTML='<p class="muted small">Select a component in the model or menu to inspect it.</p>';return;}
    const value=step.nodeValues?.[node.id]??node.value,active=(step.active||[]).includes(node.id);
    $('node-detail').innerHTML=`<div class="node-card"><h3>${escape(node.label)}</h3>${value!==undefined?`<span class="node-value">${escape(value)}</span>`:''}<p>${escape(node.detail||'This component participates in the current process. Follow the highlighted connections to see its inputs and outputs.')}</p><span class="node-state">${active?'Active in this stage':'Available in the process'}</span></div>`;
    const linked=scene.edges.filter(e=>e.from===selected||e.to===selected),byId=new Map(scene.nodes.map(n=>[n.id,n]));
    $('edge-details').innerHTML=linked.length?`<ul class="edge-list">${linked.map(e=>`<li><strong>${escape(byId.get(e.from)?.label||e.from)} to ${escape(byId.get(e.to)?.label||e.to)}</strong>${e.label?`<p>${escape(e.label)}</p>`:''}${e.detail?`<p>${escape(e.detail)}</p>`:''}${(step.activeEdges||[]).includes(e.id)?`<p>Highlighted ${step.reverse?'in the backward direction':'in the forward direction'} at this stage.</p>`:''}</li>`).join('')}</ul>`:'<p class="muted small">No connections for this component in the current stage.</p>';
  }
  function selectNode(id){if(!nodeScene().nodes.some(n=>n.id===id))return;if($('inspector-details'))$('inspector-details').open=true;manualSelection=true;selected=id;$('node-picker').value=id;describeNode();renderer?.set(nodeScene(),currentStep(),selected);}
  function renderStep({announce=false}={}){
    const step=currentStep(),scene=nodeScene(),lesson=teaching?.steps[index];
    if(!manualSelection||!selected||!scene.nodes.some(n=>n.id===selected))selected=step.active?.find(id=>scene.nodes.some(n=>n.id===id))||scene.nodes[0]?.id;
    setText('stage-area',groupNames[model.group]||'CURRENT STAGE');setText('stage-number',String(index+1).padStart(2,'0'));setText('step-title',lesson?.title||step.title);
    $('step-explanation').innerHTML=lesson?[["What happens",lesson.what,""],["Why this matters",lesson.why,""],["In our example",lesson.example,"teaching-example"],["Watch the model",lesson.watch,"teaching-watch"],["Try this",lesson.tryIt,"teaching-try"]].filter(([,value])=>value).map(([heading,value,style])=>`<section class="teaching-block ${style}"><h3>${heading}</h3>${String(value).split(/\n\s*\n/).map(p=>`<p>${escape(p)}</p>`).join('')}</section>`).join(''):String(step.explain||'').split(/\n\s*\n/).map(p=>`<p>${escape(p)}</p>`).join('');
    $('step-formula').hidden=!step.formula;setText('step-formula',step.formula);
    $('step-metrics').hidden=level==='beginner';
    $('step-metrics').innerHTML=(step.metrics||[]).map(m=>`<div class="metric"><strong>${escape(m.value)}</strong><span>${escape(m.label)}</span>${m.detail?`<small>${escape(m.detail)}</small>`:''}</div>`).join('');
    $('step-list').innerHTML=result.steps.map((s,i)=>`<li><button type="button" data-step="${i}" ${index===i?'aria-current="step"':''}><span>${String(i+1).padStart(2,'0')}</span>${escape(teaching?.steps[i]?.title||s.title)}</button></li>`).join('');
    $('step-tables').innerHTML=(step.panels||[]).map(p=>`<section class="table-block"><h3>${escape(p.title)}</h3><div class="table-scroll" tabindex="0" role="region" aria-label="${escape(p.title)}"><table><thead><tr>${p.columns.map(c=>`<th scope="col">${escape(c)}</th>`).join('')}</tr></thead><tbody>${p.rows.map(row=>`<tr>${row.map(cell=>`<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`).join('')||'<p class="muted">Inspect a component and follow the highlighted connections. This stage shows the process boundary; later stages show its calculations.</p>';
    $('node-picker').innerHTML=scene.nodes.map(n=>`<option value="${escape(n.id)}" ${n.id===selected?'selected':''}>${escape(n.label)}</option>`).join('');describeNode();
    setText('step-counter',`${index+1} / ${result.steps.length}`);setText('scene-step-label',`STEP ${index+1} OF ${result.steps.length}`);
    const scrubber=$('step-scrubber');scrubber.max=String(result.steps.length-1);scrubber.value=String(index);scrubber.setAttribute('aria-valuetext',`Stage ${index+1}: ${lesson?.title||step.title}`);
    $('step-prev').disabled=index===0;$('step-next').disabled=index===result.steps.length-1;
    $('scene-canvas').setAttribute('aria-label',`${teaching?.title||model.title}. Stage ${index+1} of ${result.steps.length}: ${lesson?.title||step.title}. ${scene.nodes.length} components. Drag to rotate or use the component inspector and calculation tables below.`);
    renderer?.set(scene,step,selected);memories.set(model.id,{values:{...values},index});replaceLocation();
    if(announce){$('step-title').focus({preventScroll:true});}
  }
  function setStep(next,announce=false){stopPlayback();index=clamp(next,0,result.steps.length-1);elapsed=0;renderer&&(renderer.phase=.32);renderStep({announce});}
  function cameraChanged(flat){const changed=$('flat-view').getAttribute('aria-pressed')!==String(flat);$('flat-view').setAttribute('aria-pressed',String(flat));setText('view-mode-label',flat?'Front process view':'3D process view');if(model&&changed)replaceLocation();}
  function loadModel(focus=false){
    stopPlayback();const parsed=readLocation(),found=modelMap.get(parsed.id);
    if(levelEngine){level=levelEngine.read(location.hash);levelEngine.save(level);}
    if(!found){$('model-error').hidden=false;$('model-error').innerHTML='<h2>Model not found</h2><p>Choose a process from the model library.</p><a class="button" href="#/tokenization">Open tokenization</a>';$('model-workspace').hidden=true;return;}
    model=found;const remembered=memories.get(model.id);values={...defaults(model),...(remembered?.values||{})};
    for(const c of model.controls)if(parsed.query.has('v.'+c.id))values[c.id]=validValue(c,parsed.query.get('v.'+c.id));
    const stepParam=Number(parsed.query.get('step'));index=parsed.query.has('step')&&Number.isFinite(stepParam)?Math.max(0,Math.floor(stepParam)):remembered?.index||0;selected=null;manualSelection=false;
    try{
      compute();$('model-error').hidden=true;$('model-workspace').hidden=false;
      renderIntro();applyLevelPresentation();
      renderControls();renderLearning();setText('model-limitation',model.limitation);
      $('model-sources').innerHTML=model.sources.map(s=>`<li><a href="${escape(s.url)}" target="_blank" rel="noopener noreferrer">${escape(s.label)}</a></li>`).join('');
      renderer?.dispose();renderer=new window.AIVisualRenderer($('scene-canvas'),selectNode,cameraChanged);
      $('canvas-fallback').hidden=!!renderer.ctx;$('scene-canvas').hidden=!renderer.ctx;
      if(parsed.query.get('view')==='flat')renderer.camera('flat');else cameraChanged(false);
      renderer.labelMode=$('node-labels').value;renderNavigation();renderStep();renderer.resize();
      $('model-library').classList.remove('open');$('library-toggle').setAttribute('aria-expanded','false');
      document.title=`${model.title} | AI Visual Studio | Arslan's Learning Studio`;
      if(focus){window.scrollTo({top:0,behavior:'instant'});$('model-title')?.focus({preventScroll:true});}
    }catch(error){showError(error);}
  }
  function showError(error){stopPlayback();$('model-error').hidden=false;$('model-error').innerHTML=`<h2>This model could not be prepared</h2><p>${escape(error.message)}</p><p>Try another model or reload the page.</p><a class="button" href="/ai-visuals">Reload Visual Studio</a>`;}
  function stopPlayback(){playing=false;cancelAnimationFrame(raf);raf=null;lastTick=0;$('play-pause').textContent='Play process';$('play-pause').setAttribute('aria-pressed','false');}
  function tick(time){
    if(!playing)return;const delta=lastTick?Math.min(time-lastTick,250):0;lastTick=time;elapsed+=delta;
    const duration=6200/Number($('play-speed').value);
    if(!reducedMotion.matches)renderer?.setPhase((elapsed/1900)%1);
    if(elapsed>=duration){elapsed=0;if(index>=result.steps.length-1){stopPlayback();toast('Process complete. Change an input or replay to explore another case.');return;}index++;renderStep();}
    raf=requestAnimationFrame(tick);
  }
  function togglePlayback(){if(!result)return;if(playing){stopPlayback();return;}if(index===result.steps.length-1){index=0;renderStep();}playing=true;elapsed=0;lastTick=0;setText('play-pause','Pause process');$('play-pause').setAttribute('aria-pressed','true');raf=requestAnimationFrame(tick);}
  function changeInput(input){
    const c=model.controls.find(c=>c.id===input.dataset.control);if(!c)return;
    stopPlayback();values[c.id]=validValue(c,input.value);if(c.type==='range')setText('value-'+c.id,values[c.id]);
    try{compute();renderIntro();renderLearning();renderStep();}catch(error){showError(error);}
  }
  $('model-search').addEventListener('input',renderNavigation);
  $('library-toggle').addEventListener('click',()=>{const open=$('model-library').classList.toggle('open');$('library-toggle').setAttribute('aria-expanded',String(open));if(open)$('model-search').focus();});
  $('step-prev').addEventListener('click',()=>setStep(index-1));$('step-next').addEventListener('click',()=>setStep(index+1));$('play-pause').addEventListener('click',togglePlayback);
  $('step-scrubber').addEventListener('input',e=>setStep(Number(e.target.value)));
  $('step-list').addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b)setStep(Number(b.dataset.step),true);});
  $('model-controls').addEventListener('input',e=>{if(e.target.matches('input[data-control]'))changeInput(e.target);});
  $('model-controls').addEventListener('change',e=>{if(e.target.matches('select[data-control]'))changeInput(e.target);});
  $('reset-inputs').addEventListener('click',()=>{stopPlayback();values=defaults(model);index=0;selected=null;manualSelection=false;try{compute();renderIntro();renderControls();renderLearning();renderStep();toast('Inputs reset to the starting example.');}catch(e){showError(e);}});
  $('node-picker').addEventListener('change',e=>selectNode(e.target.value));
  $('node-labels').addEventListener('change',e=>{if(renderer){renderer.labelMode=e.target.value;renderer.draw();}});
  document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>renderer?.camera(b.dataset.camera)));
  $('flat-view').addEventListener('click',()=>renderer?.camera('flat'));$('reset-camera').addEventListener('click',()=>renderer?.camera('reset'));
  $('prediction-form').addEventListener('submit',e=>{e.preventDefault();const selected=new FormData(e.target).get('prediction');if(selected===null)return;const c=teaching?.challenge||result.challenge,correct=Number(selected)===c.correct,feedback=$('prediction-feedback');feedback.className='prediction-feedback'+(correct?'':' wrong');feedback.innerHTML=`<strong>${correct?'That’s right.':'Let’s trace the difference.'}</strong><p>${escape(c.explanation)}</p>`;feedback.hidden=false;});
  $('share-view').addEventListener('click',async()=>{replaceLocation();try{await navigator.clipboard.writeText(location.href);toast('Link copied with this model, inputs and stage.');}catch{toast('Copy the address bar to share this model, inputs and stage.');}});
  window.addEventListener('hashchange',()=>{if(location.hash==='#visual-main'){ $('visual-main').focus();return;}loadModel(true);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPlayback();});
  window.addEventListener('pagehide',()=>{stopPlayback();renderer?.dispose();});
  window.addEventListener('pageshow',event=>{if(event.persisted)loadModel(false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('model-library').classList.remove('open');$('library-toggle').setAttribute('aria-expanded','false');}if(e.code==='Space'&&e.target===$('scene-canvas')){e.preventDefault();togglePlayback();}});
  function motionChanged(){ $('motion-note').hidden=!reducedMotion.matches;if(reducedMotion.matches)renderer?.setPhase(.32); }
  reducedMotion.addEventListener('change',motionChanged);motionChanged();
  levelPicker=levelEngine?.mount($('visual-learning-level'),changeLevel);
  if(allModels.length!==18||modelMap.size!==18||order.some(id=>!modelMap.has(id)))showError(Error('Some model files are missing. Refresh after deployment finishes.'));
  else{renderNavigation();loadModel(false);}
})();
