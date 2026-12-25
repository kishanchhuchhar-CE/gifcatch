const $=s=>document.querySelector(s);
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const store=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const cfg=()=>load('cfg',{gkey:'',akey:'',model:'gemini-3.5-flash-lite'});
let crop=null,run=0;
const say=t=>$('#status').textContent=t;

function tab(name){
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==name);
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===name));
  if(name==='mine')showMine();
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));

const c=cfg();$('#gkey').value=c.gkey;$('#akey').value=c.akey;$('#model').value=c.model;
$('#saveset').onclick=()=>{store('cfg',{gkey:$('#gkey').value.trim(),akey:$('#akey').value.trim(),model:$('#model').value.trim()});tab('find');say('Settings saved.')};

const toImage=src=>new Promise((ok,no)=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>ok(i);i.onerror=no;i.src=src});
function draw(img,x,y,w,h,max){
  const k=Math.min(1,max/Math.max(w,h)),cv=document.createElement('canvas');
  cv.width=Math.round(w*k)||1;cv.height=Math.round(h*k)||1;
  cv.getContext('2d').drawImage(img,x,y,w,h,0,0,cv.width,cv.height);return cv;
}
// Picture fingerprint (difference hash) to mark close matches
function hash(img){
  const cv=document.createElement('canvas');cv.width=9;cv.height=8;
  const g=cv.getContext('2d');g.drawImage(img,0,0,9,8);
  const d=g.getImageData(0,0,9,8).data,bits=[];
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const l=i=>d[i]*.3+d[i+1]*.59+d[i+2]*.11,i=(y*9+x)*4;bits.push(l(i)>l(i+4));
  }
  return bits;
}
const distance=(a,b)=>a.reduce((n,v,i)=>n+(v!==b[i]),0);

async function get(url,opt={}){
  try{return await fetch(url,{...opt,signal:AbortSignal.timeout(30000)})}
  catch(e){throw new Error(e.name==='TimeoutError'?'Too slow, stopped after 30 seconds. Try again.':'No connection. Check your internet.')}
}
async function askAI(dataUrl){
  const {akey,model}=cfg();
  const prompt='This is a phone screenshot. Find the ONE GIF or meme picture the user wants: if there is a GIF inside a comment or chat, choose that, otherwise the main meme. Ignore app buttons. Reply as JSON: {"box":[ymin,xmin,ymax,xmax] scaled 0-1000, "queries":[5 short GIPHY search phrases, best first, using visible text, scene, action, emotion, and show name if written]}. Do not identify people by their face.';
  const r=await get(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':akey},
    body:JSON.stringify({contents:[{parts:[{text:prompt},{inline_data:{mime_type:'image/jpeg',data:dataUrl.split(',')[1]}}]}],
      generationConfig:{responseMimeType:'application/json'}})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error('AI error: '+(j.error?.message||r.status));
  const text=j.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('');
  if(!text)throw new Error('AI gave no answer. Try another screenshot.');
  return JSON.parse(text);
}

async function giphy(path,params){
  const u=new URL('https://api.giphy.com/v1/gifs'+path);
  u.search=new URLSearchParams({api_key:cfg().gkey,...params});
  const r=await get(u);
  if(!r.ok)throw new Error(r.status===429?'GIPHY hourly limit reached. Try later.':'GIPHY error '+r.status+'. Check your key.');
  return (await r.json()).data;
}

function preview(src,name){
  const o=document.createElement('div');o.id='preview';
  const i=new Image();i.src=src;
  const t=document.createElement('p');t.textContent=name||'';
  const x=document.createElement('button');x.textContent='Close';
  o.append(i,t,x);o.onclick=e=>{if(e.target!==i)o.remove()};document.body.append(o);
}
function label(d,id){
  const name=load('names',{})[id];
  let n=d.querySelector('.name');
  if(!n){n=document.createElement('div');n.className='name';d.querySelector('img').after(n)}
  n.textContent=name||'';
}
function chooser(d,id,ideas){
  d.querySelector('.pick')?.remove();
  const box=document.createElement('div');box.className='pick';
  const set=v=>{v=v.trim();if(!v)return;store('names',{...load('names',{}),[id]:v});label(d,id);box.remove()};
  box.append('Choose a name:');
  for(const v of [...new Set(ideas.filter(Boolean))]){const b=document.createElement('button');b.textContent=v;b.onclick=()=>set(v);box.append(b)}
  const inp=document.createElement('input');inp.type='text';inp.placeholder='Or type your own';
  const ok=document.createElement('button');ok.textContent='OK';ok.onclick=()=>set(inp.value);
  box.append(inp,ok);d.append(box);
}
function card(src,label,action,badge){
  const d=document.createElement('div');d.className='card';
  const i=new Image();i.src=src;i.onclick=()=>preview(src,d.querySelector('.name')?.textContent);d.append(i);
  if(badge){const s=document.createElement('span');s.className='badge';s.textContent=badge;d.append(s)}
  const b=document.createElement('button');b.textContent=label;b.onclick=()=>action(b,d);d.append(b);return d;
}

async function search(q){
  const mine=++run,want=crop&&hash(await toImage(crop));
  document.querySelectorAll('#chips button').forEach(b=>b.classList.toggle('on',b.textContent===q));
  say('Searching GIPHY...');$('#results').innerHTML='';
  try{
    const data=await giphy('/search',{q,limit:24});
    if(mine!==run)return;
    say(data.length?'Tap Save on your GIF. Not there? Try another word above.':'Nothing for these words. Try another.');
    for(const g of data){
      const el=card(g.images.fixed_width.url,'Save',b=>{
        const ids=load('ids',[]);if(!ids.includes(g.id))store('ids',[g.id,...ids]);b.textContent='Saved ✓';
        const title=(g.title||'').replace(/\s*(GIF|Sticker)( by .*)?$/i,'').trim();
        chooser(b.parentElement,g.id,[title,q]);
      });
      $('#results').append(el);
      // Mark close matches. GIPHY's order is left unchanged, as its rules require.
      const still=g.images.fixed_width_still?.url;
      if(want&&still)toImage(still).then(img=>{
        if(distance(want,hash(img))<=14){const s=document.createElement('span');s.className='badge';s.textContent='Looks like it';el.append(s)}
      }).catch(()=>{});
    }
  }catch(e){say(e.message)}
}

async function handle(blob){
  tab('find');
  const {gkey,akey}=cfg();
  $('#results').innerHTML='';$('#chips').innerHTML='';$('#keep').hidden=true;$('#crop').hidden=true;crop=null;
  const url=URL.createObjectURL(blob);
  try{
    const img=await toImage(url);
    const full=draw(img,0,0,img.width,img.height,1024).toDataURL('image/jpeg',.85);
    if(!gkey||!akey){tab('set');return}
    let sec=0;say('Reading your screenshot...');
    const timer=setInterval(()=>say(`Reading your screenshot... ${++sec}s`),1000);
    const ai=await askAI(full).finally(()=>clearInterval(timer));
    let [y1,x1,y2,x2]=(ai.box||[0,0,1000,1000]).map(n=>Math.min(1000,Math.max(0,Number(n)||0)));
    if(y2-y1<20||x2-x1<20)[y1,x1,y2,x2]=[0,0,1000,1000];
    crop=draw(img,x1/1000*img.width,y1/1000*img.height,(x2-x1)/1000*img.width,(y2-y1)/1000*img.height,600).toDataURL('image/jpeg',.85);
    $('#crop').src=crop;$('#crop').hidden=false;$('#keep').hidden=false;$('#keep').textContent='Not here? Save the picture';
    for(const q of ai.queries||[]){const b=document.createElement('button');b.textContent=q;b.onclick=()=>search(q);$('#chips').append(b)}
    if(ai.queries?.length)await search(ai.queries[0]);
  }catch(e){say(e.message)}finally{URL.revokeObjectURL(url)}
}
$('#file').onchange=e=>{const f=e.target.files[0];if(f)handle(f);e.target.value=''};
$('#keep').onclick=()=>{
  try{store('pics',[crop,...load('pics',[])]);$('#keep').textContent='Picture saved ✓'}
  catch{say('Storage is full. Delete some pictures.')}
};

async function showMine(){
  const gifs=$('#gifs'),pics=$('#pics');gifs.innerHTML='';pics.innerHTML='';
  load('pics',[]).forEach(p=>pics.append(card(p,'Delete',(b,d)=>{store('pics',load('pics',[]).filter(x=>x!==p));d.remove()})));
  const ids=load('ids',[]);
  if(!ids.length){gifs.textContent='No GIFs saved yet.';return}
  try{
    // Only IDs are stored; GIFs load fresh from GIPHY
    const data=[];
    for(let i=0;i<ids.length;i+=50)data.push(...await giphy('',{ids:ids.slice(i,i+50).join(',')}));
    gifs.innerHTML='';
    for(const g of data){
      const d=card(g.images.fixed_width.url,'Copy link',async b=>{await navigator.clipboard.writeText(g.url);b.textContent='Copied ✓'});
      const x=document.createElement('button');x.textContent='Remove';x.onclick=()=>{store('ids',load('ids',[]).filter(i=>i!==g.id));d.remove()};
      const rn=document.createElement('button');rn.textContent='Rename';
      rn.onclick=()=>chooser(d,g.id,[(g.title||'').replace(/\s*(GIF|Sticker)( by .*)?$/i,'').trim()]);
      d.append(rn,x);label(d,g.id);gifs.append(d);
    }
  }catch(e){gifs.textContent=e.message}
}

// Screenshot received from Android Share menu
async function takeShared(){
  if(!location.search.includes('shared'))return;
  history.replaceState(null,'',location.pathname);
  const box=await caches.open('shared'),res=await box.match('file');
  if(!res)return;
  await box.delete('file');handle(await res.blob());
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
takeShared();
