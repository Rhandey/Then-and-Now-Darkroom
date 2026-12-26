function edgePixels(rgba, w, h){
  const count = w * h;
  const luma = new Float32Array(count), blur = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    luma[p] = (rgba[i] * .2126 + rgba[i+1] * .7152 + rgba[i+2] * .0722) * (rgba[i+3] / 255);
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y*w+x;
    blur[p] = (luma[p]*4 + (luma[p-1]+luma[p+1]+luma[p-w]+luma[p+w])*2 +
      luma[p-w-1]+luma[p-w+1]+luma[p+w-1]+luma[p+w+1]) / 16;
  }
  const gradients = new Uint8Array(count), hist = new Uint32Array(256);
  let samples = 0;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y*w+x;
    const gx = blur[p-w+1] + 2*blur[p+1] + blur[p+w+1] - blur[p-w-1] - 2*blur[p-1] - blur[p+w-1];
    const gy = blur[p+w-1] + 2*blur[p+w] + blur[p+w+1] - blur[p-w-1] - 2*blur[p-w] - blur[p-w+1];
    const strength = Math.min(255, Math.round(Math.hypot(gx, gy) / 4));
    gradients[p] = strength;
    hist[strength]++;
    samples++;
  }
  let threshold = 255, remaining = Math.round(samples * .09);
  while (threshold > 9 && remaining > hist[threshold]) remaining -= hist[threshold--];
  threshold = Math.max(9, threshold);
  const out = new Uint8ClampedArray(count*4);
  for (let p = 0; p < count; p++) {
    if (gradients[p] < threshold) continue;
    const i = p*4;
    out[i] = out[i+1] = out[i+2] = 255;
    out[i+3] = Math.min(255, 145 + (gradients[p] - threshold) * 8);
  }
  return out;
}

const labelColours = {white:'#ffffff',black:'#121212',red:'#ec4148',blue:'#4b9bff',gold:'#ffc55f'};
const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const panelNames = ['then','now'];
function labelText(p, name){
  if (p.kind === 'unknown') return 'Date unknown';
  if (p.kind === 'year') {
    if (/^[0-9]{4}$/.test(p.year) && +p.year > 0) return p.year;
    throw Error('Enter a four-digit year for the '+name+' photo.');
  }
  if (p.kind === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.date);
    if (m && +m[1] && months[+m[2]-1] && +m[3] >= 1 && +m[3] <= 31) return months[+m[2]-1]+' '+Number(m[3])+', '+Number(m[1]);
    throw Error('Choose a calendar date for the '+name+' photo.');
  }
  return '';
}

function drawDate(ctx,label,colour,align,x,y,w,h){
  if (!label) return;
  const inset=Math.max(5,Math.round(Math.min(w,h)*.034));
  const max=Math.max(1,Math.round(w*.84)), left=align==='left', anchor=left?x+inset:x+w-inset, top=y+inset;
  ctx.save();
  const font=n=>'600 '+n+'px system-ui, sans-serif';
  let size=Math.max(12,Math.round(Math.min(w,h)*.105));
  ctx.font=font(size);
  const width=ctx.measureText(label).width;
  if(width>max){size=Math.max(1,Math.floor(size*max/width));ctx.font=font(size);}
  ctx.textAlign=left?'left':'right'; ctx.textBaseline='top';
  const tw=Math.max(1,Math.ceil(ctx.measureText(label).width));
  let darkInk=false;
  try{
    let sum=0,count=0;
    for(let i=1;i<=4;i++) for(let j=1;j<=3;j++){
      const px=Math.max(x,Math.min(x+w-1,Math.round(anchor+(left?1:-1)*tw*i/5)));
      const py=Math.max(y,Math.min(y+h-1,Math.round(top+size*j/4)));
      const rgb=ctx.getImageData(px,py,1,1).data;
      sum+=(rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722); count++;
    }
    darkInk=sum/count>145;
  }catch{}
  const ink=labelColours[colour] || (darkInk?labelColours.black:labelColours.white);
  ctx.lineJoin='round';ctx.lineWidth=Math.max(1,size*.085);ctx.strokeStyle=ink===labelColours.black?'#faf2e8dc':'#171612e8';ctx.strokeText(label,anchor,top);ctx.fillStyle=ink;ctx.fillText(label,anchor,top);
  ctx.restore();
}

function wrapNote(ctx, text, max){
  const lines=[];
  for(const paragraph of text.split('\n')){
    if(!paragraph.trim()){lines.push('');continue;}
    let line='';
    for(const word of paragraph.trim().split(/\s+/)){
      const combined=line?line+' '+word:word;
      if(ctx.measureText(combined).width<=max){line=combined;continue;}
      if(line)lines.push(line);
      line='';
      for(const ch of word){
        if(line && ctx.measureText(line+ch).width>max){lines.push(line);line='';}
        line+=ch;
      }
    }
    lines.push(line);
  }
  return lines;
}
function sizeNote(ctx,text,width,photoShort){
  const pad=Math.max(12,Math.round(Math.min(width,photoShort)*.052));
  const size=Math.max(12,Math.min(Math.round(width*.044),Math.round(photoShort*.05)));
  const font='500 '+size+'px "Courier New", Courier, monospace';
  const lineH=Math.ceil(size*1.45);
  ctx.font=font;
  const lines=wrapNote(ctx,text,width-pad*2);
  return {pad,font,lineH,lines,height:pad*2+lines.length*lineH};
}
function drawNote(ctx,n,x,y,w,align){
  ctx.save();
  const paper=ctx.createLinearGradient(x,y,x+w,y+n.height);
  paper.addColorStop(0,'#f2ecdf');paper.addColorStop(.37,'#fbf9f1');paper.addColorStop(.78,'#f8f5eb');paper.addColorStop(1,'#ede7d8');
  ctx.fillStyle=paper;ctx.fillRect(x,y,w,n.height);
  // Fine paper grain, kept far lighter than the letters.
  ctx.fillStyle='rgba(128,111,77,.11)';
  for(let i=0;i<220;i++){
    const px=5+((i*1327)%997)/997*Math.max(1,w-10);
    const py=5+((i*1637)%991)/991*Math.max(1,n.height-10);
    ctx.fillRect(x+px,y+py,1+i%2,1);
  }
  ctx.font=n.font;ctx.fillStyle='#121110';ctx.textAlign=align;ctx.textBaseline='top';
  n.lines.forEach((line,i)=>ctx.fillText(line,align==='right'?x+w-n.pad:x+n.pad,y+n.pad+i*n.lineH));
  ctx.restore();
}



'use strict';
const $=id=>document.getElementById(id), cv=$('finder'), cx=cv.getContext('2d'), panes=['then','now'];
const pose=()=>({x:0,y:0,z:1,a:0}), pics={then:null,now:null}, lockedThen=Object.freeze(pose());
let assist=null, matchJob=null, keyTarget=null;
let nowPose=pose(), mode='photo', layout='side', view='align', scheduled=0, saving=false, saveURL, saveFile, loadSeq={then:0,now:0};
const clamp=(n,min,max)=>Math.min(max,Math.max(n,min)), angle=a=>((a+180)%360+360)%360-180;
const art=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const dims=im=>[im.naturalWidth||im.width,im.naturalHeight||im.height];
const both=()=>!!(pics.then&&pics.now);
const say=s=>$('status').textContent=s;
for(const p of panes){
 const fs=document.createElement('fieldset');
 fs.innerHTML='<legend>'+ (p==='then'?'Then photo':'Now photo') +'</legend><div class="fields"><label>Date label<select id="'+p+'-kind"><option value="none">No label</option><option value="year">Year only</option><option value="date">Full date</option><option value="unknown">Date unknown</option></select></label><label>Colour<select id="'+p+'-colour"><option value="auto">Auto contrast</option><option>White</option><option>Black</option><option>Red</option><option>Blue</option><option>Gold</option></select></label><label>Position<select id="'+p+'-align"><option value="right">Top right</option><option value="left">Top left</option></select></label><label id="'+p+'-year-wrap" hidden>Year<input id="'+p+'-year" inputmode="numeric" maxlength="4" placeholder="1954"></label><label id="'+p+'-date-wrap" hidden>Full date<input type="date" id="'+p+'-date"></label></div>';
 $('dates').append(fs);
 $(p+'-kind').addEventListener('change',()=>dateInputs(p));
 fs.addEventListener('input',()=>setView('print'));
 $(p+'-input').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  cancelAssist(true);
  const seq=++loadSeq[p], url=URL.createObjectURL(f), im=new Image();
  say('Opening '+(p==='then'?'Then':'Now')+' photo…');
  try{
   await new Promise((ok,no)=>{im.onload=ok;im.onerror=no;im.src=url});
   if(seq!==loadSeq[p])return;
   cancelAssist(true);pics[p]={im,name:f.name,blob:f};nowPose=pose();$(p+'-file').textContent=f.name;
   syncPose();switchFolder('align');say('');
  }catch{if(seq===loadSeq[p])say('Couldn’t open that photo. Try a JPEG or PNG.');}
  finally{URL.revokeObjectURL(url)}
 });
}
function dateInputs(p){for(const k of ['date','year'])$(p+'-'+k+'-wrap').hidden=$(p+'-kind').value!==k;}
function buttons(id,value){for(const b of $(id).querySelectorAll('button[data-value]'))b.setAttribute('aria-pressed',b.dataset.value===value);}
let folder='align';
function switchFolder(next){
 if(assist&&next!=='align')return false;
 folder=next;view=next==='finish'&&both()?'print':'align';stopPointers();renderSoon();return true;
}
function setView(v){if(v==='print'&&assist)return;view=v==='print'&&both()?'print':'align';stopPointers();renderSoon();}
function syncPose(){const t=nowPose;$('zoom').value=t.z*100;$('angle').value=t.a;$('zoom-val').textContent=Math.round(t.z*100)+'%';$('angle-val').textContent=t.a.toFixed(1)+'°';}
function updatePose(fn){if(!both()||assist)return;fn(nowPose);syncPose();renderSoon();}
function register(id,fn){$(id).addEventListener('click',e=>{const b=e.target.closest('button[data-value]');if(b)fn(b.dataset.value)})}
register('overlay',v=>{mode=v;buttons('overlay',v);if(view!=='align')setView('align');renderSoon()});
register('layout',v=>{layout=v;buttons('layout',v);setView('print');});
const folderTabs=[...document.querySelectorAll('[data-folder]')];
for(const [i,tab] of folderTabs.entries()){
 tab.onclick=()=>switchFolder(tab.dataset.folder);
 tab.onkeydown=e=>{
  const j=({ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:folderTabs.length-1})[e.key];
  if(j===undefined)return;e.preventDefault();
  const other=folderTabs[(j+folderTabs.length)%folderTabs.length];
  if(switchFolder(other.dataset.folder))other.focus();
 };
}
$('opacity').oninput=()=>{$('pct').textContent=$('opacity').value+'%';if(view!=='align')setView('align');renderSoon();};
$('zoom').oninput=()=>updatePose(t=>t.z=+$('zoom').value/100);
$('angle').oninput=()=>updatePose(t=>t.a=angle(+$('angle').value));
$('reset').onclick=()=>updatePose(t=>Object.assign(t,pose()));
$('turn-ccw').onclick=()=>updatePose(t=>t.a=angle(t.a-.2));$('turn-cw').onclick=()=>updatePose(t=>t.a=angle(t.a+.2));
for(const b of document.querySelectorAll('[data-nudge]'))b.onclick=()=>updatePose(t=>{
 const [dx,dy]=b.dataset.nudge.split(',').map(Number), [w,h]=resolution(false);
 t.x+=2*dx/w;t.y+=2*dy/h;
});
$('note').oninput=()=>setView('print');$('note-align').oninput=()=>setView('print');

function resolution(full){
 const base=pics.then||pics.now;if(!base)return [1,1];
 const [w,h]=dims(base.im), [nw,nh]=pics.now?dims(pics.now.im):[w,h];
 const detail=Math.max(1,Math.min(nw/w,nh/h)*nowPose.z);
 const k=full?Math.min(detail,2700/Math.max(w,h),Math.sqrt(3300000/(w*h))):Math.min(1,1200/Math.max(w,h));
 return [Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k))];
}
function outlined(pic,colour){
 if(!pic.outlines){
  const [iw,ih]=dims(pic.im), k=Math.min(1,768/Math.max(iw,ih));
  const w=Math.max(1,Math.round(iw*k)),h=Math.max(1,Math.round(ih*k)), c=art(w,h);
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(pic.im,0,0,w,h);
  const im=ctx.getImageData(0,0,w,h);
  im.data.set(edgePixels(im.data,w,h));
  ctx.putImageData(im,0,0);
  const black=art(w,h), bx=black.getContext('2d');bx.drawImage(c,0,0);
  bx.globalCompositeOperation='source-in';bx.fillStyle='#000';bx.fillRect(0,0,w,h);
  pic.outlines={white:c,black};
 }
 return pic.outlines[colour];
}
function paint(ctx,p,x,y,w,h,alpha=1,style='photo'){
 const pic=pics[p];if(!pic)return;
 const image=style==='photo'?pic.im:outlined(pic,style),t=p==='then'?lockedThen:nowPose;
 const [iw,ih]=dims(pic.im), fit=Math.min(w/iw,h/ih)*t.z;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
 ctx.translate(x+w*(.5+t.x),y+h*(.5+t.y));ctx.rotate(t.a*Math.PI/180);
 ctx.globalAlpha=alpha;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(image,-iw*fit/2,-ih*fit/2,iw*fit,ih*fit);ctx.restore();
}
function dateOf(p,strict){
 const state=Object.fromEntries(['kind','year','date','colour','align'].map(k=>[k,$(p+'-'+k).value.toLowerCase()]));
 let caption='';try{caption=labelText(state,p==='then'?'Then':'Now')}catch(e){if(strict)throw e;}
 return {...state,caption};
}
function compose(full){
 const [w,h]=resolution(full),stack=layout==='stack',g=Math.max(3,Math.round(Math.min(w,h)*.016));
 const width=stack?w+2*g:2*w+3*g, photoH=stack?2*h+3*g:h+2*g;
 const canvas=art(1,1), ctx=canvas.getContext('2d'), note=$('note').value.trim();
 const noteOpts=note?sizeNote(ctx,note,width-2*g,Math.min(w,h)):null;
 const labels=[dateOf('then',full),dateOf('now',full)];
 canvas.width=width;canvas.height=photoH+(noteOpts?noteOpts.height+g:0);
 ctx.fillStyle='#050504';ctx.fillRect(0,0,width,canvas.height);
 const slots=[[g,g],stack?[g,h+2*g]:[w+2*g,g]];
 panes.forEach((p,i)=>{const [x,y]=slots[i], d=labels[i];paint(ctx,p,x,y,w,h);drawDate(ctx,d.caption,d.colour,d.align,x,y,w,h)});
 if(noteOpts)drawNote(ctx,noteOpts,g,photoH,width-2*g,$('note-align').value);
 return canvas;
}
function resize(w,h){if(cv.width!==w)cv.width=w;if(cv.height!==h)cv.height=h;}
function renderSoon(){if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;render()})}
function render(){
 const ready=!!(pics.then||pics.now), picking=assist?.kind==='points', review=assist?.kind==='review', busy=assist?.kind==='busy';
 $('auto-align').disabled=$('landmarks').disabled=!both()||!!assist;
 $('assist-review').hidden=!assist;
 $('assist-keep').hidden=$('assist-undo').hidden=!review;
 $('assist-cancel').hidden=!(picking||busy);
 $('assist-instruction').textContent=assist?.message||'';
 $('manual-align').hidden=picking||busy||review;
 $('alignment').hidden=folder!=='align';
 $('fine-options').hidden=folder!=='fine';
 $('print-options').hidden=folder!=='finish';
 for(const tab of folderTabs){
  const current=tab.dataset.folder===folder;
  tab.setAttribute('aria-selected',current);tab.tabIndex=current?0:-1;tab.disabled=!!assist&&!current;
 }
 if(folder==='finish'&&both())view='print';
 cv.classList.toggle('pick',picking);
 if(picking){cv.tabIndex=0;cv.setAttribute('aria-label','Photo landmark picker. Use arrow keys to position the crosshair and Enter to mark a point.');}
 else{cv.removeAttribute('tabindex');cv.setAttribute('aria-label','Alignment or print preview');}
 $('empty').hidden=ready;cv.hidden=!ready;$('marks').hidden=!ready||view!=='align';
 $('prepare').disabled=!both()||picking||busy||review||saving;
 $('finder-label').textContent=view==='print'?'Darkroom print':picking?(assist.points.length<2?'Then landmarks':'Now landmarks'):'Alignment view';
 $('view-hint').textContent=view==='print'?'This is what you’ll save. Alignment guides are not included.':picking?'Tap the picture to mark a point.':both()?'Drag, pinch or twist to adjust Now. Then stays fixed.':pics.then?'Then sets the frame. Add a Now photo to align it.':pics.now?'Add a Then photo to set the frame.':'Choose a Then and a Now photo to begin.';
 cv.classList.toggle('alignment',view==='align'&&both());
 for(const b of $('overlay').querySelectorAll('button'))b.disabled=!both();
 $('opacity').disabled=!both();
 for(const b of $('fine-options').querySelectorAll('[data-nudge],#zoom,#angle,#turn-ccw,#turn-cw,#reset'))b.disabled=!both()||!!assist;
 if(!ready)return;
 if(view==='print'){
  const out=compose(false);resize(out.width,out.height);cx.drawImage(out,0,0);out.width=out.height=1;return;
 }
 const [w,h]=resolution(false);resize(w,h);cx.fillStyle='#10110f';cx.fillRect(0,0,w,h);
 if(picking){drawLandmarks(w,h);return;}
 if(both()){
  paint(cx,'then',0,0,w,h);
  paint(cx,'now',0,0,w,h,+$('opacity').value/100,mode);
 }else paint(cx,pics.then?'then':'now',0,0,w,h);
}
const pointers=new Map();let anchor;
function stopPointers(){pointers.clear();anchor=null;}
function pointerLocation(e){const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*cv.width/r.width,y:(e.clientY-r.top)*cv.height/r.height};}
function gesture(){
 const [p,q]=pointers.values();if(!p)return;
 return q?{x:(p.x+q.x)/2,y:(p.y+q.y)/2,d:Math.max(1,Math.hypot(q.x-p.x,q.y-p.y)),a:Math.atan2(q.y-p.y,q.x-p.x)}:{...p,d:0,a:0};
}
function reanchor(){const g=gesture();anchor=g?{g,t:{...nowPose}}:null;}
cv.addEventListener('pointerdown',e=>{
 if(view!=='align'||!both()||pointers.size>=2||e.button!==0||assist)return;
 cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,pointerLocation(e));reanchor();
});
cv.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId)||!anchor)return;
 pointers.set(e.pointerId,pointerLocation(e));
 const g=gesture(),s=anchor.g,t0=anchor.t,w=cv.width,h=cv.height;
 updatePose(t=>{
  if(!s.d){t.x=t0.x+(g.x-s.x)/w;t.y=t0.y+(g.y-s.y)/h;return;}
  const a=g.a-s.a,k=clamp(t0.z*g.d/s.d,.2,8)/t0.z;
  const x=w*(.5+t0.x)-s.x,y=h*(.5+t0.y)-s.y;
  t.z=t0.z*k;t.a=angle(t0.a+a*180/Math.PI);
  t.x=(g.x+k*(x*Math.cos(a)-y*Math.sin(a)))/w-.5;
  t.y=(g.y+k*(x*Math.sin(a)+y*Math.cos(a)))/h-.5;
 });
});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(ev,e=>{if(pointers.delete(e.pointerId))reanchor();});
window.addEventListener('resize',stopPointers);

function sampleImage(path){
 return new Promise((resolve,reject)=>{
  const im=new Image();
  im.onload=()=>resolve(im);
  im.onerror=()=>reject(new Error('Sample photo could not be opened.'));
  im.src=path;
 });
}
$('sample').onclick=async()=>{
 cancelAssist(true);
 const seq={then:++loadSeq.then,now:++loadSeq.now};
 const button=$('sample');
 button.disabled=true;button.textContent='Opening sample photos…';
 try{
  const images=await Promise.all([sampleImage('sample-then.jpg'),sampleImage('sample-now.jpg')]);
  if(panes.some(p=>seq[p]!==loadSeq[p]))return;
  const names=['1980s sample','2017 sample'];
  panes.forEach((p,i)=>{
   pics[p]={im:images[i],name:names[i]};
   $(p+'-file').textContent=names[i];
  });
  cancelAssist(true);nowPose=pose();syncPose();switchFolder('align');say('Sample pair loaded. Try aligning the front steps or the roofline.');
 }catch{
  if(panes.every(p=>seq[p]===loadSeq[p]))say('The sample couldn’t open. Try again or choose your own photos.');
 }finally{
  button.disabled=false;button.textContent='Try a sample pair';
 }
};

async function prepare(){
 if(!both()||saving||assist)return;
 saving=true;renderSoon();say('Preparing your print…');
 try{
  const out=compose(true);
  const blob=await new Promise((ok,no)=>out.toBlob(v=>v?ok(v):no(Error('Couldn’t make the print.')), 'image/png'));
  out.width=out.height=1;
  if(saveURL)URL.revokeObjectURL(saveURL);
  saveFile=new File([blob],'then-and-now.png',{type:'image/png'});
  saveURL=URL.createObjectURL(saveFile);$('export-image').src=saveURL;
  $('save-status').textContent='';const can=!!(navigator.share&&navigator.canShare?.({files:[saveFile]}));
  $('share').hidden=!can;
  $('download').hidden=can;
  $('save-help').textContent=can?'Tap Save Image in the next menu to put your comparison in Photos.':'On iPhone, touch and hold the photo, then choose Save to Photos if offered. You can also download the PNG.';
  $('export').showModal();say('');
 }catch(e){say(e.message||'Couldn’t make the print.');}
 finally{saving=false;renderSoon();}
}
$('prepare').onclick=prepare;
$('share').onclick=async()=>{if(!saveFile)return;try{await navigator.share({files:[saveFile]});$('save-status').textContent='If you tapped Save Image, check Photos for your comparison.';}catch(e){if(e.name!=='AbortError'){$('download').hidden=false;$('save-status').textContent='Sharing didn’t open. You can touch and hold the photo or download it.';}}};
$('download').onclick=()=>{if(!saveURL)return;const a=document.createElement('a');a.href=saveURL;a.download=saveFile.name;document.body.append(a);a.click();a.remove();};
$('close').onclick=()=>$('export').close();
syncPose();renderSoon();


function cancelAssist(restore){
 if(matchJob){matchJob.terminate();matchJob=null;}
 if(restore&&assist?.kind==='review'){
  const prior=assist.prior;
  nowPose=assist.before;mode=prior.mode;
  $('opacity').value=prior.opacity;$('pct').textContent=prior.opacity+'%';
  buttons('overlay',mode);syncPose();
 }
 assist=null;keyTarget=null;renderSoon();
}
function startPoints(){
 if(!both()||assist)return;
 stopPointers();setView('align');keyTarget=null;
 assist={kind:'points',points:[],message:'Then photo: tap a landmark, such as a window corner.'};
 say('');renderSoon();
 requestAnimationFrame(()=>{if(assist?.kind==='points')cv.focus({preventScroll:true});});
}
function drawLandmarks(w,h){
 const points=assist.points, group=points.length<2?'then':'now';
 paint(cx,group,0,0,w,h);
 const shown=group==='then'?points:points.slice(2);
 shown.forEach((p,i)=>drawPin(p.x,p.y,String(i+1)));
 if(keyTarget)drawPin(keyTarget.x,keyTarget.y,'+');
}
function drawPin(x,y,label){
 const r=Math.max(9,cv.width/65);
 cx.save();cx.beginPath();cx.arc(x,y,r,0,2*Math.PI);
 cx.fillStyle='#1b130dec';cx.fill();cx.strokeStyle='#ffbb83';cx.lineWidth=2;cx.stroke();
 cx.font='bold '+Math.round(r*1.25)+'px system-ui';cx.textAlign='center';cx.textBaseline='middle';cx.fillStyle='#fff6e0';cx.fillText(label,x,y);cx.restore();
}
function matchFromPoints(p,q,r,s){
 const x=q.x-p.x,y=q.y-p.y,u=s.x-r.x,v=s.y-r.y,d=x*x+y*y;
 if(d<1e-8)return null;
 const a=(u*x+v*y)/d,b=(v*x-u*y)/d;
 return {a,b,x:r.x-a*p.x+b*p.y,y:r.y-b*p.x-a*p.y};
}
function placeLandmark(point){
 if(assist?.kind!=='points')return;
 const a=assist.points, n=a.length, [w,h]=resolution(false);
 if(n%2&&Math.hypot(a[n-1].x-point.x,a[n-1].y-point.y)<Math.max(w,h)*.035){
  assist.message='Choose a second landmark farther away for a steadier match.';renderSoon();return;
 }
 a.push(point);keyTarget=null;
 if(a.length<4){
  assist.message=['','Then photo: tap a second landmark.','Now photo: tap the same first landmark.','Now photo: tap the same second landmark.'][a.length];renderSoon();return;
 }
 const m=matchFromPoints(a[2],a[3],a[0],a[1]);assist=null;
 if(!m||!previewMatch(m,w,h)){
  startPoints();assist.message='Those points didn’t make a usable match. On the Then photo, choose two landmarks farther apart.';
 }
}
function previewMatch(t,w,h){
 const before={...nowPose}, ctrX=w*(.5+before.x),ctrY=h*(.5+before.y),z=before.z*Math.hypot(t.a,t.b);
 const next={x:(t.a*ctrX-t.b*ctrY+t.x)/w-.5,y:(t.b*ctrX+t.a*ctrY+t.y)/h-.5,z,a:angle(before.a+Math.atan2(t.b,t.a)*180/Math.PI)};
 if(z<.2||z>8||!Object.values(next).every(Number.isFinite)||Math.abs(next.x)>3||Math.abs(next.y)>3)return false;
 const prior={mode,opacity:$('opacity').value};
 nowPose=next;syncPose();view='align';stopPointers();
 $('opacity').value=52;$('pct').textContent='52%';mode='photo';buttons('overlay','photo');
 assist={kind:'review',before,prior,message:'Check the overlay. Keep this alignment or undo it.'};keyTarget=null;say('');renderSoon();return true;
}
$('landmarks').onclick=startPoints;
$('assist-cancel').onclick=()=>{cancelAssist(true);say('Alignment cancelled. Your photos haven’t moved.');};
$('assist-keep').onclick=()=>{cancelAssist(false);say('Alignment kept. Use Fine adjustments for the finishing touches.');};
$('assist-undo').onclick=()=>{cancelAssist(true);say('Previous alignment restored.');};
cv.addEventListener('click',e=>{if(assist?.kind==='points')placeLandmark(pointerLocation(e));});
cv.addEventListener('keydown',e=>{
 if(assist?.kind!=='points')return;
 if(e.key==='Escape'){e.preventDefault();$('assist-cancel').click();return;}
 const p=keyTarget??{x:cv.width/2,y:cv.height/2};
 if(e.key==='Enter'||e.key===' '){e.preventDefault();placeLandmark(p);return;}
 const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d)return;
 e.preventDefault();
 const step=Math.max(2,Math.max(cv.width,cv.height)*(e.shiftKey?.035:.009));
 keyTarget={x:clamp(p.x+step*d[0],0,cv.width),y:clamp(p.y+step*d[1],0,cv.height)};renderSoon();
});
$('auto-align').onclick=()=>{
 if(!both()||assist)return;
 setView('align');stopPointers();say('');
 assist={kind:'busy',message:'Looking for matching shapes…'};renderSoon();
 const [W,H]=resolution(false),scale=Math.min(1,460/Math.max(W,H)),w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale));
 function pixels(p){
  const c=art(w,h),ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#141511';ctx.fillRect(0,0,w,h);paint(ctx,p,0,0,w,h);
  const result=ctx.getImageData(0,0,w,h).data;c.width=c.height=1;return result;
 }
 try{
  const thenPixels=pixels('then'),nowPixels=pixels('now'),job=new Worker('match-worker.js?v=1');matchJob=job;
  const done=match=>{
   if(job!==matchJob)return;
   cancelAssist(false);
   if(match){
    // Same width/height ratio apart from integer rounding at the smaller analysis size.
    const s=(W/w+H/h)/2;
    if(previewMatch({...match,x:match.x*s,y:match.y*s},W,H))return;
   }
   say('No confident match. Nothing moved. Try Match two points.');
  };
  job.onmessage=e=>done(e.data.match);
  job.onerror=()=>done(null);
  // The worker maps its first input to its second: move Now toward Then.
  job.postMessage({thenPixels:nowPixels,nowPixels:thenPixels,w,h},[nowPixels.buffer,thenPixels.buffer]);
 }catch{cancelAssist(false);say('Auto-align couldn’t run here. Try Match two points.');}
};


// Handle fine-tune taps directly on touch browsers that still zoom rapid taps.
// Leave scrolling, multi-touch, keyboard and assistive click activation alone.
{
 const fine=$('fine-options');
 let tap=null;
 const find=(items,id)=>Array.from(items).find(t=>t.identifier===id);
 document.addEventListener('touchstart',e=>{
  tap=null;
  if(e.touches.length!==1)return;
  const button=e.target.closest?.('button');
  if(!button||!fine.contains(button)||button.disabled||fine.hidden)return;
  const t=e.changedTouches[0];
  tap={button,id:t.identifier,x:t.clientX,y:t.clientY};
 },{capture:true,passive:true});
 document.addEventListener('touchmove',e=>{
  if(!tap)return;
  const t=find(e.touches,tap.id);
  if(e.touches.length!==1||!t||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>8)tap=null;
 },{capture:true,passive:true});
 document.addEventListener('touchcancel',()=>{tap=null;},{capture:true,passive:true});
 fine.addEventListener('touchend',e=>{
  const start=tap;tap=null;
  if(!start||e.touches.length||!e.cancelable||start.button.disabled||fine.hidden)return;
  const t=find(e.changedTouches,start.id);
  if(!t||Math.hypot(t.clientX-start.x,t.clientY-start.y)>8||
     !start.button.contains(document.elementFromPoint(t.clientX,t.clientY)))return;
  e.preventDefault();
  start.button.click();
 },{passive:false});
}

/* Editable projects stay on this device; print exports remain separate. */
{
 const fields=['opacity','note','note-align',...panes.flatMap(p=>['kind','colour','align','year','date'].map(k=>p+'-'+k))];
 const btn=(id,label)=>Object.assign(document.createElement('button'),{id,textContent:label,type:'button'});
 const save=btn('project-save','Save project'), open=btn('projects-open','Saved projects');
 const bar=$('prepare').parentElement;bar.append(save);
 open.style.marginInlineStart='auto';
 $('finder-label').parentElement.append(open);
 const dialog=document.createElement('dialog');dialog.id='project-archive';
 dialog.setAttribute('aria-labelledby','archive-heading');
 dialog.innerHTML='<h2 id="archive-heading">Saved projects</h2><p class="helper">Your photos and edits stay in this browser. Nothing is uploaded. Clearing website data can remove saved projects.</p><div id="project-list"></div><p id="project-message" class="helper" role="status"></p>';
 const close=btn('projects-close','Close');dialog.append(close);document.body.append(dialog);
 const msg=s=>$('project-message').textContent=s;
 close.onclick=()=>dialog.close();
 const thumbURLs=new Set();
 function clearProjectRows(){
  $('project-list').replaceChildren();
  for(const url of thumbURLs)URL.revokeObjectURL(url);
  thumbURLs.clear();
 }
 dialog.addEventListener('close',()=>{if(!dialog.open)clearProjectRows();});
 let current=null, isProjectCopy=false, source=null, savedSettings=null, pending=false;
 const getSettings=()=>({pose:{...nowPose},mode,layout,fields:Object.fromEntries(fields.map(id=>[id,$(id).value]))});
 const hasEdits=()=>panes.some(p=>pics[p])&&(!source?.every((p,i)=>p===pics[panes[i]])||JSON.stringify(getSettings())!==savedSettings);
 function db(){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('then-now-darkroom-projects',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'id'});
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
 }
 async function run(mode,action){
  const conn=await db();
  try{return await new Promise((ok,no)=>{
   const tx=conn.transaction('projects',mode);
   tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error||Error('Project transaction interrupted.'));
   const req=action(tx.objectStore('projects'));
  });}finally{conn.close();}
 }
 async function blobFor(pic){
  if(pic.blob)return pic.blob;
  const res=await fetch(pic.im.src);
  if(!res.ok)throw Error('Couldn’t copy the sample.');
  return res.blob();
 }
 function buttonsState(){
  save.disabled=!both()||!!assist||pending;
  open.disabled=pending;
  for(const b of [makeBackup,saveBackup,restoreBackup])b.disabled=pending;
 }
 const oldRender=render;
 render=function(){oldRender();buttonsState();};
 save.onclick=async()=>{
  if(!both()||assist||pending)return;
  pending=true;buttonsState();say('Saving project…');
  const photoPair=panes.map(p=>pics[p]);
  const isCurrent=source?.every((p,i)=>p===photoPair[i]);
  const settings=getSettings();
  const record={...settings,id:isCurrent&&current?current:crypto.randomUUID(),updated:Date.now(),folder,isCopy:!!(isCurrent&&isProjectCopy)};
  try{
   record.photos=await Promise.all(photoPair.map(async p=>({blob:await blobFor(p),name:p.name})));
   await run('readwrite',s=>s.put(record));
   current=record.id;isProjectCopy=record.isCopy;source=photoPair;savedSettings=JSON.stringify(settings);say('Project saved on this device. Find it in Saved projects.');
  }catch{say('Couldn’t save the project on this device. You can still export your print.');}
  finally{pending=false;buttonsState();}
 };
 const label=r=>(r.isCopy?'Copy: ':'')+(r.fields.note.trim().split('\n')[0].slice(0,72)||r.photos.map(p=>p.name).join(' / '));
 async function list(focusId){
  const target=$('project-list');clearProjectRows();msg('Loading projects…');
  try{
   const records=await run('readonly',s=>s.getAll());
   if(!dialog.open)return;
   msg(focusId?'Copy saved. The original is unchanged.':records.length?'':'No saved projects yet. Use Save project in Finish.');
   for(const r of records.sort((a,b)=>b.updated-a.updated)){
    const row=document.createElement('section');row.className='panel';
    const h=document.createElement('h3');h.textContent=label(r);h.style.overflowWrap='anywhere';
    const date=document.createElement('p');date.className='helper';
    date.textContent='Edited '+new Date(r.updated).toLocaleString();
    const actions=document.createElement('div');actions.className='choice';
    const restore=btn('','Open'), copy=btn('','Copy'), remove=btn('','Delete');
    copy.setAttribute('aria-label','Copy '+h.textContent);
    restore.setAttribute('aria-label','Open '+h.textContent);remove.setAttribute('aria-label','Delete '+h.textContent);
    restore.onclick=async()=>{
     if(pending||(hasEdits()&&!window.confirm('Open this project and replace your unsaved work?')))return;
     pending=true;buttonsState();msg('Opening project…');
     const seq=panes.map(p=>++loadSeq[p]);
     try{
      const restored=await Promise.all(r.photos.map(async p=>{
       const url=URL.createObjectURL(p.blob);
       try{return {...p,im:await sampleImage(url)};}finally{URL.revokeObjectURL(url);}
      }));
      if(panes.some((p,i)=>loadSeq[p]!==seq[i])){msg('Another photo was opened. Try again.');return;}
      cancelAssist(true);
      panes.forEach((p,i)=>{pics[p]=restored[i];$(p+'-file').textContent=restored[i].name;});
      for(const id of fields)$(id).value=r.fields[id];
      for(const p of panes)dateInputs(p);
      $('pct').textContent=$('opacity').value+'%';
      nowPose=r.pose;mode=r.mode;layout=r.layout;
      buttons('overlay',mode);buttons('layout',layout);
      current=r.id;isProjectCopy=!!r.isCopy;source=restored;savedSettings=JSON.stringify(getSettings());syncPose();switchFolder(r.folder);dialog.close();
      say('Project opened. Your photos and edits are back.');
     }catch{msg('Couldn’t open this project.');}
     finally{pending=false;buttonsState();}
    };
    copy.onclick=async()=>{
     if(pending)return;
     pending=true;buttonsState();msg('Copying project…');
     try{
      const record={...r,id:crypto.randomUUID(),updated:Date.now(),isCopy:true};
      await run('readwrite',s=>s.add(record));
      if(dialog.open)await list(record.id);
      else say('Copy saved. The original is unchanged.');
     }catch{if(dialog.open)msg('Couldn’t copy the project. The original is unchanged.');}
     finally{pending=false;buttonsState();}
    };
    remove.onclick=async()=>{
     if(pending||!window.confirm('Delete this saved project? Any print in Photos will stay there.'))return;
     pending=true;buttonsState();
     try{
      await run('readwrite',s=>s.delete(r.id));
      if(current===r.id){current=null;source=null;}
      await list();close.focus();
     }catch{msg('Couldn’t delete this project.');}
     finally{pending=false;buttonsState();}
    };
    actions.append(restore,copy,remove);
    const info=document.createElement('div');info.className='project-info';info.append(h,date,actions);
    const mat=document.createElement('div');mat.className='project-thumb';mat.setAttribute('aria-hidden','true');
    const then=r.photos[0]?.blob;
    if(then instanceof Blob&&then.size){
     const im=new Image();im.alt='';im.loading='lazy';im.decoding='async';
     const url=URL.createObjectURL(then);thumbURLs.add(url);
     im.onerror=()=>{im.remove();URL.revokeObjectURL(url);thumbURLs.delete(url);};
     im.src=url;mat.append(im);
    }
    row.classList.add('project-row');row.append(mat,info);target.append(row);
    if(r.id===focusId)restore.focus();
   }
  }catch{msg('Saved projects aren’t available in this browser.');}
 }
 
 const makeBackup=btn('project-backup','Back up projects');
 const saveBackup=btn('project-backup-save','Save backup to Files');
 const restoreBackup=btn('project-restore','Restore backup');
 const backupPicker=Object.assign(document.createElement('input'),{type:'file',id:'project-backup-file',hidden:true});
 const backupTools=document.createElement('div');backupTools.className='choice';
 const backupHint=document.createElement('p');backupHint.className='helper';
 backupHint.textContent='Back up after editing. Keep the file in iCloud Drive to use it on another device. Restoring never replaces a saved project.';
 saveBackup.hidden=true;backupTools.append(makeBackup,saveBackup,restoreBackup);
 dialog.insertBefore(backupTools,$('project-list'));dialog.insertBefore(backupHint,$('project-list'));dialog.append(backupPicker);
 let backupFile=null;
 const magic='TN-DARKROOM-1\n';
 const maxHeader=8*1024*1024;
 const validText=(s,max)=>typeof s==='string'&&s.length<=max;
 const validRecord=r=>r&&validText(r.id,200)&&r.id!==''&&Number.isFinite(r.updated)&&
  Number.isFinite(new Date(r.updated).getTime())&&['align','fine','finish'].includes(r.folder)&&
  ['photo','white','black'].includes(r.mode)&&['side','stack'].includes(r.layout)&&
  r.pose&&['x','y','z','a'].every(k=>Number.isFinite(r.pose[k]))&&r.pose.z>0&&
  r.fields&&fields.every(k=>validText(r.fields[k],1000000))&&
  Array.isArray(r.photos)&&r.photos.length===2;
 const cleanRecord=r=>({id:r.id,updated:r.updated,folder:r.folder,mode:r.mode,layout:r.layout,
  isCopy:!!r.isCopy,pose:Object.fromEntries(['x','y','z','a'].map(k=>[k,r.pose[k]])),
  fields:Object.fromEntries(fields.map(k=>[k,r.fields[k]]))});
 function staged(file){
  backupFile=file;saveBackup.hidden=!file;
 }
 function makeBackupFile(records){
  const payload=[];
  const info=records.map(r=>{
   if(!validRecord(r))throw Error('A saved project could not be read. No backup was created.');
   return {...cleanRecord(r),photos:r.photos.map(p=>{
    if(!(p.blob instanceof Blob)||!p.blob.size||!validText(p.name,2048))throw Error('A saved photo could not be read. No backup was created.');
    payload.push(p.blob);
    return {name:p.name,type:p.blob.type,size:p.blob.size};
   })};
  });
  const header=new TextEncoder().encode(JSON.stringify({records:info}));
  if(header.length>maxHeader)throw Error('There are too many project details for one backup.');
  const len=new ArrayBuffer(4);new DataView(len).setUint32(0,header.length);
  const day=new Date().toISOString().slice(0,10);
  return new File([magic,len,header,...payload], 'Darkroom-backup-'+day+'.darkroom',{type:'application/octet-stream'});
 }
 async function readBackup(file){
  const offset=magic.length+4;
  if(file.size<offset||await file.slice(0,magic.length).text()!==magic){
   throw Error('Choose a Darkroom backup file. No projects were changed.');
  }
  const len=new DataView(await file.slice(magic.length,offset).arrayBuffer()).getUint32(0);
  if(len<1||len>maxHeader||len>file.size-offset)throw Error('This backup is incomplete. No projects were changed.');
  const invalid=()=>Error('This backup is damaged or incomplete. No projects were changed.');
  let data;
  try{data=JSON.parse(await file.slice(offset,offset+len).text());}catch{throw invalid();}
  if(!data||!Array.isArray(data.records)||!data.records.length||data.records.length>20000)throw invalid();
  let pos=offset+len;const ids=new Set();
  const records=data.records.map(r=>{
   if(!validRecord(r)||ids.has(r.id))throw invalid();
   ids.add(r.id);
   const photos=r.photos.map(p=>{
    if(!p||!validText(p.name,2048)||!validText(p.type,128)||!Number.isSafeInteger(p.size)||p.size<1||p.size>file.size-pos)throw invalid();
    const blob=file.slice(pos,pos+p.size,p.type);pos+=p.size;
    return {name:p.name,blob};
   });
   return {...cleanRecord(r),photos};
  });
  if(pos!==file.size)throw invalid();
  for(const r of records)for(const p of r.photos){
   const url=URL.createObjectURL(p.blob);
   try{const image=await sampleImage(url);if(!image.naturalWidth||!image.naturalHeight)throw invalid();}
   catch{throw Error('A photo in this backup couldn’t be opened here. No projects were changed.');}
   finally{URL.revokeObjectURL(url);}
  }
  return records;
 }
 async function addMissing(records){
  const conn=await db();
  try{return await new Promise((ok,no)=>{
   const tx=conn.transaction('projects','readwrite'), store=tx.objectStore('projects');
   let added=0;
   tx.oncomplete=()=>ok(added);
   tx.onabort=()=>no(tx.error||Error('Restore was interrupted. No projects were changed.'));
   for(const record of records){
    const req=store.getKey(record.id);
    req.onsuccess=()=>{if(req.result===undefined){store.add(record);added++;}};
   }
  });}finally{conn.close();}
 }
 function downloadBackup(file){
  const url=URL.createObjectURL(file), link=document.createElement('a');
  link.href=url;link.download=file.name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  msg('Backup download started. Check Files → Downloads before clearing website data.');
 }
 makeBackup.onclick=async()=>{
  if(pending)return;
  staged(null);pending=true;buttonsState();msg('Preparing backup…');
  try{
   const records=await run('readonly',s=>s.getAll());
   if(!records.length){msg('No saved projects to back up yet.');return;}
   const file=makeBackupFile(records);
   staged(file);msg('Backup ready. Tap Save backup to Files and choose a folder.');saveBackup.focus();
  }catch(e){msg(e?.message||'Couldn’t prepare a backup.');}
  finally{pending=false;buttonsState();}
 };
 saveBackup.onclick=async()=>{
  const file=backupFile;if(!file||pending)return;
  const share={files:[file]};
  if(navigator.share&&navigator.canShare?.(share)){
   try{await navigator.share(share);msg('Check Files to make sure the backup is there before clearing website data.');}
   catch(e){if(e?.name!=='AbortError')downloadBackup(file);}
  }else downloadBackup(file);
 };
 restoreBackup.onclick=()=>{if(!pending)backupPicker.click();};
 backupPicker.onchange=async()=>{
  const file=backupPicker.files[0];backupPicker.value='';
  if(!file||pending)return;
  staged(null);pending=true;buttonsState();msg('Checking backup…');
  let records;
  try{
   records=await readBackup(file);
   const added=await addMissing(records);
   if(dialog.open)await list();
   const skipped=records.length-added;
   const result=added+' '+(added===1?'project':'projects')+' restored.'+(skipped?' '+skipped+' already saved and left unchanged.':'');
   if(dialog.open)msg(result);else say(result);
  }catch(e){
   const notice=records?'Couldn’t restore this backup. No existing projects were changed.':e?.message||'Couldn’t read this backup.';
   if(dialog.open)msg(notice);else say(notice);
  }finally{pending=false;buttonsState();}
 };

 dialog.addEventListener('close',()=>{if(!dialog.open)staged(null);});
 open.onclick=()=>{
  dialog.showModal();list();
 };
 buttonsState();
}
