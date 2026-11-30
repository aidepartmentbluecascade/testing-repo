/* One learning preference shared by the roadmap and the visual studio. */
(function(root){
  'use strict';
  const key='arslan-learning-level-v1';
  const levels=['beginner','intermediate','advanced'];
  const labels={beginner:'Beginner',intermediate:'Intermediate',advanced:'Advanced'};
  const descriptions={beginner:'Plain words · everyday examples',intermediate:'How it works · practical examples',advanced:'Detailed mechanics · trade-offs'};
  let memory='beginner';
  const valid=value=>levels.includes(value);
  function read(hash){
    const query=new URLSearchParams(String(hash??root.location?.hash??'').split('?')[1]||'');
    const explicit=query.get('level');
    if(valid(explicit))return explicit;
    try{const stored=root.localStorage?.getItem(key);if(valid(stored))memory=stored;}catch{}
    return memory;
  }
  function save(value){
    if(!valid(value))return false;
    memory=value;
    try{root.localStorage?.setItem(key,value);return true;}catch{return false;}
  }
  function withLevel(url,level){
    if(!valid(level))level='beginner';
    const [path,query='']=String(url).split('?');
    const params=new URLSearchParams(query);params.set('level',level);
    return path+'?'+params.toString();
  }
  function mount(host,onChange){
    if(!host)return {update(){}};
    host.innerHTML='<fieldset class="learning-level-picker"><legend>Choose your learning level</legend><p class="learning-level-intro">Same concept, explained at your pace. You can switch at any time.</p><div class="learning-level-options">'+levels.map(level=>'<label class="learning-level-option"><input type="radio" name="learning-level" value="'+level+'"><span><strong>'+labels[level]+'</strong><small>'+descriptions[level]+'</small></span></label>').join('')+'</div><p class="learning-level-status" aria-live="polite"></p></fieldset>';
    function update(level){
      host.querySelectorAll('input[name="learning-level"]').forEach(input=>{input.checked=input.value===level;});
      const status=host.querySelector('.learning-level-status');
      if(status)status.textContent=level==='beginner'?'Start here if the terms are new. Formulas and extra controls are optional.':level==='intermediate'?'Build on the plain explanation with implementation steps and worked numbers.':'Explore the full calculations, assumptions, and limits.';
      if(root.document?.documentElement)root.document.documentElement.dataset.learningLevel=level;
    }
    host.addEventListener('change',event=>{
      const value=event.target?.value;
      if(event.target?.name!=='learning-level'||!valid(value))return;
      const persisted=save(value);update(value);onChange(value,{persisted});
      if(!persisted)host.querySelector('.learning-level-status').textContent+=' This choice is kept for this tab only because browser storage is unavailable.';
    });
    update(read());
    return {update};
  }
  const api={key,levels,labels,descriptions,valid,read,save,withLevel,mount};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.LearningLevel=api;
})(typeof window!=='undefined'?window:globalThis);
