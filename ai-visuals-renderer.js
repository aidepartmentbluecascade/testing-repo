/* A small dependency-free 3D scene renderer. Model math never depends on screen coordinates. */
(function(root) {
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const palette=['#78a9ff','#66dfc0','#b59bff','#ffcf7d','#ff8799'];
  function rotate(point,yaw,pitch) {
    const [x,y,z]=point,c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const rx=x*c+z*s,rz=-x*s+z*c;
    return [rx,y*cp-rz*sp,y*sp+rz*cp];
  }
  function shade(hex,factor) {
    const match=/^#([\da-f]{6})$/i.exec(hex||'');
    if(!match)return '#7ea6da';
    const n=parseInt(match[1],16);
    return `rgb(${[(n>>16)&255,(n>>8)&255,n&255].map(c=>Math.round(clamp(c*factor,0,255))).join(',')})`;
  }
  function rounded(ctx,x,y,w,h,r) {
    r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
  }
  class SceneRenderer {
    constructor(canvas,onSelect,onCameraChange) {
      this.canvas=canvas;this.ctx=canvas.getContext('2d');this.onSelect=onSelect;this.onCameraChange=onCameraChange;
      this.scene={nodes:[],edges:[]};this.step={};this.yaw=-0.36;this.pitch=0.24;this.zoom=1;this.flat=false;this.phase=0.32;this.selected=null;this.labelMode='auto';this.hitAreas=[];this.drag=null;this.handlers=[];
      if(!this.ctx)return;
      const bind=(type,fn,opts)=>{canvas.addEventListener(type,fn,opts);this.handlers.push([type,fn,opts]);};
      bind('pointerdown',e=>{if(e.button!==0)return;canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,id:e.pointerId};});
      bind('pointermove',e=>{
        if(this.drag&&e.pointerId===this.drag.id){const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;this.drag.moved ||= Math.hypot(e.clientX-this.drag.startX,e.clientY-this.drag.startY)>5;this.yaw+=dx*.009;this.pitch=clamp(this.pitch+dy*.007,-1.2,1.2);this.drag.x=e.clientX;this.drag.y=e.clientY;this.flat=false;this.onCameraChange?.(false);this.draw();}
        else{const b=canvas.getBoundingClientRect();canvas.style.cursor=this.hit(e.clientX-b.left,e.clientY-b.top)?'pointer':'grab';}
      });
      bind('pointerup',e=>{if(!this.drag||e.pointerId!==this.drag.id)return;const moved=this.drag.moved;this.drag=null;try{canvas.releasePointerCapture(e.pointerId);}catch{}if(!moved){const b=canvas.getBoundingClientRect(),hit=this.hit(e.clientX-b.left,e.clientY-b.top);if(hit)this.onSelect?.(hit.id);}this.draw();});
      bind('pointercancel',()=>{this.drag=null;});
      bind('wheel',e=>{if(document.activeElement!==canvas)return;e.preventDefault();this.zoom=clamp(this.zoom*Math.exp(-e.deltaY*.001),.55,2.4);this.draw();},{passive:false});
      bind('keydown',e=>{const map={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down','+':'in','=':'in','-':'out','0':'reset'};if(map[e.key]){e.preventDefault();this.camera(map[e.key]);}});
      this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);this.resize();
    }
    resize(){if(!this.ctx)return;const rect=this.canvas.getBoundingClientRect();this.width=Math.max(1,rect.width);this.height=Math.max(1,rect.height);this.dpr=Math.min(2,root.devicePixelRatio||1);this.canvas.width=Math.round(this.width*this.dpr);this.canvas.height=Math.round(this.height*this.dpr);this.draw();}
    dispose(){this.observer?.disconnect();for(const[type,fn,opts]of this.handlers)this.canvas.removeEventListener(type,fn,opts);this.handlers=[];}
    set(scene,step,selected){this.scene=scene;this.step=step;this.selected=selected;this.draw();}
    setPhase(value){this.phase=value;this.draw();}
    camera(action){
      if(action==='reset'){this.yaw=-.36;this.pitch=.24;this.zoom=1;this.flat=false;}
      else if(action==='flat'){this.flat=!this.flat;if(this.flat){this.yaw=0;this.pitch=0;}else{this.yaw=-.36;this.pitch=.24;}}
      else if(action==='in')this.zoom=clamp(this.zoom*1.15,.55,2.4);
      else if(action==='out')this.zoom=clamp(this.zoom/1.15,.55,2.4);
      else{if(action==='left')this.yaw-=.2;if(action==='right')this.yaw+=.2;if(action==='up')this.pitch=clamp(this.pitch-.15,-1.2,1.2);if(action==='down')this.pitch=clamp(this.pitch+.15,-1.2,1.2);this.flat=false;}
      this.onCameraChange?.(this.flat);this.draw();
    }
    hit(x,y){return [...this.hitAreas].reverse().find(p=>Math.hypot(p.x-x,p.y-y)<=p.radius+8);}
    prepareProjection(nodes){
      const positions=nodes.map(n=>n.position),bounds=[0,1,2].map(k=>[Math.min(...positions.map(p=>p[k])),Math.max(...positions.map(p=>p[k]))]);
      this.center=bounds.map(([a,b])=>(a+b)/2);this.radius=Math.max(2,...positions.map(p=>Math.hypot(...p.map((v,i)=>v-this.center[i]))));this.distance=this.radius*4+5;
      const raw=positions.map(p=>this.rawProject(p));const extentX=Math.max(1.5,...raw.map(p=>Math.abs(p[0]))),extentY=Math.max(1.5,...raw.map(p=>Math.abs(p[1])));
      const marginX=this.width<450?43:75,marginY=66;
      this.scale=Math.min((this.width/2-marginX)/extentX,(this.height/2-marginY)/extentY,76)*this.zoom;
      this.scale=Math.max(8,this.scale);
    }
    rawProject(position){const r=rotate(position.map((v,i)=>v-this.center[i]),this.yaw,this.pitch),perspective=this.flat?1:this.distance/(this.distance-r[2]);return[r[0]*perspective,r[1]*perspective,r[2],perspective];}
    project(position){const r=this.rawProject(position);return{x:this.width/2+r[0]*this.scale,y:this.height*.48-r[1]*this.scale,z:r[2],perspective:r[3]};}
    drawGrid(){
      const ctx=this.ctx,floor=Math.min(...this.scene.nodes.map(n=>n.position[1]))-.75,spread=Math.min(8,Math.ceil(this.radius)+1);
      ctx.lineWidth=.65;ctx.strokeStyle='#7894be16';
      for(let i=-spread;i<=spread;i++)for(const pair of [[[i,floor,-spread],[i,floor,spread]],[[-spread,floor,i],[spread,floor,i]]]){const[a,b]=pair.map(p=>this.project(p));ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
    }
    drawEdge(edge,byId,active){
      const from=byId.get(edge.from),to=byId.get(edge.to);if(!from||!to)return;
      const ctx=this.ctx,a=from.projected,b=to.projected,dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);if(length<2)return;
      const color=edge.color||from.node.color||'#76a9e4',weight=Number.isFinite(edge.weight)?clamp(edge.weight,0,1):.45;
      ctx.strokeStyle=color;ctx.globalAlpha=active?.68:.15;ctx.lineWidth=active?1.6+weight*2:.8+weight;
      const bend=(edge.from<edge.to?1:-1)*Math.min(17,length*.06),cx=(a.x+b.x)/2-dy/length*bend,cy=(a.y+b.y)/2+dx/length*bend;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(cx,cy,b.x,b.y);ctx.stroke();
      const bezier=t=>({x:(1-t)*(1-t)*a.x+2*(1-t)*t*cx+t*t*b.x,y:(1-t)*(1-t)*a.y+2*(1-t)*t*cy+t*t*b.y});
      if(active){
        const backwards=!!this.step.reverse,arrowT=backwards?.22:.78,p=bezier(arrowT),q=bezier(arrowT+(backwards?-.015:.015)),angle=Math.atan2(q.y-p.y,q.x-p.x);ctx.globalAlpha=.9;ctx.fillStyle=color;
        ctx.beginPath();ctx.moveTo(p.x+Math.cos(angle)*4,p.y+Math.sin(angle)*4);ctx.lineTo(p.x+Math.cos(angle+2.5)*5,p.y+Math.sin(angle+2.5)*5);ctx.lineTo(p.x+Math.cos(angle-2.5)*5,p.y+Math.sin(angle-2.5)*5);ctx.closePath();ctx.fill();
        for(let j=0;j<2;j++){let t=(this.phase+j*.5)%1;if(backwards)t=1-t;const dot=bezier(t);ctx.globalAlpha=.2;ctx.beginPath();ctx.arc(dot.x,dot.y,7,0,Math.PI*2);ctx.fill();ctx.globalAlpha=.95;ctx.beginPath();ctx.arc(dot.x,dot.y,2.7,0,Math.PI*2);ctx.fill();}
      }ctx.globalAlpha=1;
    }
    drawSphere(item,active,selected){
      const ctx=this.ctx,{x,y}=item.projected,r=item.radius,color=item.color;
      if(active||selected){const glow=ctx.createRadialGradient(x,y,0,x,y,r*2.4);glow.addColorStop(0,shade(color,.4));glow.addColorStop(1,'#12203700');ctx.fillStyle=glow;ctx.globalAlpha=.48;ctx.beginPath();ctx.arc(x,y,r*2.4,0,Math.PI*2);ctx.fill();}
      ctx.globalAlpha=active||selected?1:.57;
      const gradient=ctx.createRadialGradient(x-r*.35,y-r*.4,r*.05,x,y,r);gradient.addColorStop(0,shade(color,1.25));gradient.addColorStop(.45,color);gradient.addColorStop(1,shade(color,.48));ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle=shade(color,1.3);ctx.lineWidth=1;ctx.stroke();
      ctx.strokeStyle='#ffffff35';ctx.lineWidth=.8;ctx.beginPath();ctx.ellipse(x,y,r*.8,r*.28,-.4,0,Math.PI*2);ctx.stroke();
      if(selected){ctx.strokeStyle='#f1f8ff';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.arc(x,y,r+6,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}ctx.globalAlpha=1;
    }
    drawBox(item,active,selected){
      const ctx=this.ctx,n=item.node,unit=(n.size||1)*.27,color=item.color,pos=n.position;
      const vertices=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(v=>this.project(v.map((x,i)=>pos[i]+x*unit)));
      const faces=[[0,1,2,3],[4,5,6,7],[0,4,7,3],[1,5,6,2],[3,2,6,7],[0,1,5,4]].map((indexes,i)=>({points:indexes.map(k=>vertices[k]),shade:[.55,1,.75,.65,1.25,.5][i]})).sort((a,b)=>a.points.reduce((s,p)=>s+p.z,0)-b.points.reduce((s,p)=>s+p.z,0));
      ctx.globalAlpha=active||selected?1:.48;
      for(const f of faces){ctx.beginPath();f.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=shade(color,f.shade);ctx.fill();ctx.strokeStyle=shade(color,1.3);ctx.lineWidth=.75;ctx.stroke();}
      if(selected){ctx.globalAlpha=1;ctx.strokeStyle='#f1f8ff';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.arc(item.projected.x,item.projected.y,item.radius+8,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}ctx.globalAlpha=1;
    }
    drawLabels(items,activeIds){
      const ctx=this.ctx,placed=[];const ordered=[...items].sort((a,b)=>Number(a.node.id===this.selected)-Number(b.node.id===this.selected));
      for(const item of ordered){const n=item.node,active=activeIds.has(n.id),selected=n.id===this.selected;if((this.labelMode==='active'||(this.labelMode==='auto'&&(items.length>10||this.width<480)))&&!active&&!selected)continue;
        const text=String(n.label||n.id),value=this.step.nodeValues?.[n.id]??n.value;const label=text.length>28?text.slice(0,26)+'…':text,detail=value===undefined||value===null?'':String(value),short=(items.length>14||this.width<480)&&!selected?'':detail.length>28?detail.slice(0,26)+'…':detail;
        const font=14;ctx.font=`${active||selected?650:500} ${font}px system-ui,sans-serif`;const w=Math.max(ctx.measureText(label).width,short?ctx.measureText(short).width:0)+15,h=short?43:26;
        let x=clamp(item.projected.x-w/2,5,Math.max(5,this.width-w-5)),y=item.projected.y+item.radius+9;
        if(y+h>this.height-8)y=item.projected.y-item.radius-h-9;
        for(let k=0;k<5;k++){const conflict=placed.find(b=>x<b.x+b.w+3&&x+w>b.x-3&&y<b.y+b.h+3&&y+h>b.y-3);if(!conflict)break;y=conflict.y+conflict.h+5;if(y+h>this.height-5){y=item.projected.y-item.radius-h-10-k*5;break;}}
        y=clamp(y,4,this.height-h-4);ctx.globalAlpha=active||selected?1:.7;rounded(ctx,x,y,w,h,5);ctx.fillStyle=selected?'#263f5bef':'#102037df';ctx.fill();ctx.strokeStyle=selected?'#b4c8e9':'#607a9d35';ctx.lineWidth=.7;ctx.stroke();
        ctx.textAlign='center';ctx.textBaseline='top';ctx.fillStyle=active||selected?'#eff7ff':'#b8c9df';ctx.fillText(label,x+w/2,y+6);if(short){ctx.font=`500 ${font-1}px ui-monospace,monospace`;ctx.fillStyle=item.color;ctx.fillText(short,x+w/2,y+24);}ctx.globalAlpha=1;placed.push({x,y,w,h});
      }
    }
    drawGizmo(){const ctx=this.ctx,x=27,y=this.height-27;const axes=[[[1,0,0],'x','#f291a3'],[[0,1,0],'y','#88dac9'],[[0,0,1],'z','#91b6ff']];for(const[v,label,color]of axes){const r=rotate(v,this.yaw,this.pitch),ex=x+r[0]*18,ey=y-r[1]*18;ctx.strokeStyle=color;ctx.globalAlpha=.65;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.stroke();ctx.fillStyle=color;ctx.font='10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,ex+(ex>=x?6:-6),ey-3);}ctx.globalAlpha=1;}
    draw(){
      if(!this.ctx||!this.width)return;const ctx=this.ctx,w=this.width,h=this.height;ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.clearRect(0,0,w,h);
      const bg=ctx.createRadialGradient(w*.48,h*.35,0,w*.5,h*.5,w*.8);bg.addColorStop(0,'#1a2e4c');bg.addColorStop(1,'#101d32');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
      const nodes=this.scene.nodes||[];if(!nodes.length)return;this.prepareProjection(nodes);this.drawGrid();
      const activeIds=new Set(this.step.active||nodes.map(n=>n.id)),activeEdges=new Set(this.step.activeEdges||[]),items=nodes.map((node,i)=>({node,projected:this.project(node.position),color:node.color||palette[i%palette.length]}));
      for(const item of items)item.radius=clamp((item.node.size||1)*14*item.projected.perspective*Math.sqrt(this.scale/46),7,28);
      const byId=new Map(items.map(n=>[n.node.id,n]));for(const edge of this.scene.edges||[])this.drawEdge(edge,byId,activeEdges.has(edge.id));
      items.sort((a,b)=>a.projected.z-b.projected.z);this.hitAreas=[];
      for(const item of items){const active=activeIds.has(item.node.id),selected=item.node.id===this.selected;if(item.node.shape==='box')this.drawBox(item,active,selected);else this.drawSphere(item,active,selected);this.hitAreas.push({id:item.node.id,x:item.projected.x,y:item.projected.y,radius:Math.max(item.radius,item.node.shape==='box'?this.scale*.35:0)});}
      this.drawLabels(items,activeIds);this.drawGizmo();
    }
  }
  root.AIVisualRenderer=SceneRenderer;
  if(typeof module==='object'&&module.exports)module.exports={SceneRenderer,rotate,clamp};
})(typeof window==='object'?window:globalThis);
