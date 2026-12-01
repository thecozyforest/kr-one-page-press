"use strict";

const $ = id => document.getElementById(id);
let statusTimeout;
const say = message => {
 clearTimeout(statusTimeout); $('status').textContent = message;
 if(message) statusTimeout = setTimeout(() => { $('status').textContent = ''; }, 6500);
};
const esc = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function dl(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}

const id=()=>globalThis.crypto?.randomUUID?.()||'p'+Date.now().toString(36)+Math.random().toString(36).slice(2);
const empty=()=>({id:id(),title:'',author:'',body:'',photo:'',caption:'',layout:'prose'});
const demos=[
{title:'종이비행장의 바람',author:'연필',body:'운동장 모서리에는 바람이 먼저 도착한다. 나는 종이비행기를 던지기 전에 나무 끝을 살폈다.\n\n첫 비행은 세 걸음 만에 끝났다. 코를 조금 접고 나니 두 번째 비행기는 친구의 발치까지 날아갔다.'},
{title:'대출대 옆 작은 의자',author:'들풀',body:'의자 아래에는 늘 반쯤 열린 책이 있었다. 누군가 잠깐 돌아올 자리를 비워 둔 것 같아, 오늘은 그 옆에 조용히 앉았다.'},
{title:'열두 시의 연습실',author:'구름',body:'합주를 마치고 아무도 먼저 일어나지 않았다. 마지막 음이 사라진 뒤에야 서로 다른 악기가 같은 박자로 숨을 쉬었다는 걸 알았다.'}
];
let draft=empty();
let pages=[];
let bookTitle='우리 반 문집';
let mode='writer', sel=null, photoRequest=0, sessionGeneration=0, draftRequest=0, importRequest=0;
let photoLoading=false;
const photoLimit=()=>window.BOOK_ROOM?.mode==='student'?160000:650000;
const demoCover={prose:'산문',poem:'시',photo:'사진 에세이'};
function sheet(p,n){
 const design=Object.hasOwn(demoCover,p.layout)?p.layout:'prose';
 const emptyPage=!p.title.trim()&&!p.body.trim()&&!p.photo;
 const title=emptyPage?'한 쪽의 시작':p.title||'제목 없는 글';
 const content=emptyPage?'<div class="illustration"><img src="'+esc($('woodcut').src)+'" alt=""></div><p class="empty-line">첫 문장을 쓰면 이 지면에 담깁니다.</p>':'<p class="body-copy">'+esc(p.body)+'</p>';
 const picture=p.photo?'<figure><img alt="'+esc(p.caption||'원고 사진')+'" src="'+esc(p.photo)+'">'+(p.caption?'<figcaption>'+esc(p.caption)+'</figcaption>':'')+'</figure>':'';
 return '<article class="print-sheet layout-'+design+'"><div class="paper-name"><span>한 쪽 문집</span><span>'+demoCover[design]+'</span></div><h2>'+esc(title)+'</h2>'+(!emptyPage?'<div class="byline">'+esc(p.author||'무기명')+'</div>':'')+(design==='photo'?picture+content:content+picture)+'<div class="folio">'+String(n).padStart(2,'0')+'</div></article>';
}
function lines(p){return p.body.split(/\r?\n/).reduce((n,l)=>n+Math.max(1,Math.ceil([...l].length/38)),0);}
function check(p){if(!p.title.trim()||!p.body.trim())return '제목과 본문을 모두 적어 주세요.';if(lines(p)>(p.photo?23:31))return '한 쪽에 들어가도록 줄바꿈이나 글 분량을 줄여 주세요.';return '';}
function preview(){let max=draft.photo?23:31;$('preview').innerHTML=sheet(draft,1);$('fit').textContent='본문 '+draft.body.length+' / 720자 · 예상 '+lines(draft)+'줄 / '+max+'줄';$('removePhoto').hidden=!draft.photo;$('caption').disabled=!draft.photo;}
function form(){for(const k of ['title','author','body','caption','layout'])$(k).value=draft[k];$('photoFile').value='';preview();}
for(const k of ['title','author','body','caption','layout'])$(k).oninput=()=>{draft[k]=$(k).value;preview();};
$('layout').addEventListener('change',()=>{draft.layout=$('layout').value;preview();if(draft.layout==='photo')$('photoBox').open=true;});
function draftOK(){const err=check(draft);if(err){say(err);return false;}return true;}
function switchTo(m){mode=m;const w=m==='writer';$('writePane').hidden=!w;$('bindPane').hidden=w;$('tabWrite').setAttribute('aria-pressed',String(w));$('tabBind').setAttribute('aria-pressed',String(!w));say('');if(!w)renderBind();}
$('tabWrite').onclick=()=>switchTo('writer');$('tabBind').onclick=()=>switchTo('teacher');
function replaceDraft(p){if((draft.title||draft.body||draft.photo)&&!confirm('현재 원고를 바꿀까요? 보관할 원고는 먼저 내려받으세요.'))return;photoRequest++;photoLoading=false;draftRequest++;draft={...empty(),...p};form();say('원고를 열었습니다.');}
$('blank').onclick=()=>replaceDraft({});$('example').onclick=()=>replaceDraft(demos[0]);
$('removePhoto').onclick=()=>{photoRequest++;photoLoading=false;draft.photo='';draft.caption='';form();say('사진을 뺐습니다.');};
// Decode the selected raster and export new pixels only, including when an old JSON page is imported.
async function cleanPhoto(blob) {
 const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const png=[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
 const jpeg=bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
 const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF' && String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 if(!png&&!jpeg&&!webp)throw Error('사진 형식');
 const url=URL.createObjectURL(blob);
 try{
  const im=new Image();im.src=url;await im.decode();
  if(!im.naturalWidth||!im.naturalHeight)throw Error('사진 크기');
  const canvas=document.createElement('canvas');
  for(const edge of [840,720,580,460,360]) {
   const scale=Math.min(1,edge/Math.max(im.naturalWidth,im.naturalHeight));
   canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(im,0,0,canvas.width,canvas.height);
   const pic=canvas.toDataURL('image/jpeg',.72);
   if(pic.startsWith('data:image/jpeg;base64,')&&pic.length<=photoLimit())return pic;
  }
  throw Error('사진 용량');
 }finally{URL.revokeObjectURL(url);}
}
$('photoFile').onchange=async e=>{
 const ticket=++photoRequest, input=e.target, file=input.files[0];input.value='';
 photoLoading=false;if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024){say('20MB 이하의 JPG, PNG 또는 WebP 사진을 골라 주세요.');return;}
 photoLoading=true;try{
  const pic=await cleanPhoto(file);if(ticket!==photoRequest)return;
  draft.photo=pic;preview();say('사진의 부가정보를 제거해 넣었습니다. 사진 설명을 적어 주세요.');
 }catch{if(ticket===photoRequest)say('사진을 읽을 수 없습니다. 작은 이미지로 다시 골라 주세요.');}
 finally{if(ticket===photoRequest)photoLoading=false;}
};
function put(p){const at=pages.findIndex(q=>q.id===p.id);if(at<0)pages.push({...p});else pages[at]={...p};}
$('exportPage').onclick=()=>{if(draftOK()){dl('문집_한쪽원고.json',{format:'korean-class-page-v1',page:draft});say('학생 원고 파일을 내려받았습니다.');}};
$('bookTitle').value=bookTitle;$('bookTitle').oninput=()=>{bookTitle=$('bookTitle').value;};
$('addHere').onclick=()=>{if(!draftOK())return;put(draft);sel=draft.id;renderBind();say('내 원고를 편집실에 담았습니다.');};
$('demoSet').onclick=()=>{demos.forEach((p,i)=>{const d={...empty(),...p,id:'demo-page-'+i};put(d);});sel='demo-page-0';renderBind();say('연습 원고 세 편을 담았습니다.');};
function renderBind(){if(!pages.some(p=>p.id===sel))sel=pages[0]?.id||null;$('cnt').textContent='목차 · '+pages.length+'편';$('contents').innerHTML=pages.map((p,i)=>'<li><strong>'+esc(p.title)+'</strong><span class="miniactions"><button type="button" class="secondary" data-i="'+i+'" data-a="see" aria-pressed="'+(sel===p.id)+'">교정본 보기</button><button class="secondary" data-i="'+i+'" data-a="up" '+(i===0?'disabled':'')+'>앞으로</button><button class="secondary" data-i="'+i+'" data-a="down" '+(i===pages.length-1?'disabled':'')+'>뒤로</button><button class="secondary" data-i="'+i+'" data-a="remove">빼기</button></span></li>').join('')||'<li>아직 담은 원고가 없습니다.</li>';const i=pages.findIndex(p=>p.id===sel);$('teacherPreview').innerHTML=i>=0?sheet(pages[i],i+1):sheet(empty(),1);$('printBook').disabled=!pages.length;$('saveBook').disabled=!pages.length;}
$('contents').onclick=e=>{const btn=e.target.closest('button[data-i]');if(!btn)return;const i=Number(btn.dataset.i),p=pages[i];if(!p)return;const a=btn.dataset.a;if(a==='see')sel=p.id;else if(a==='remove'){if(!confirm('이 원고를 문집에서 뺄까요?'))return;pages.splice(i,1);}else {const j=i+(a==='up'?-1:1);if(j<0||j>=pages.length)return;[pages[i],pages[j]]=[pages[j],pages[i]];}renderBind();};
async function validatePage(v,allowUnfinished=false){
 if(!v||typeof v!=='object')throw Error('형식');
 const p={};
 for(const [k,max] of Object.entries({id:100,title:48,author:20,body:720,photo:650000,caption:75})){
  if(typeof v[k]!=='string'||v[k].length>max)throw Error('필드');p[k]=v[k];
 }
 if(!/^[A-Za-z0-9_-]+$/.test(p.id)||(!allowUnfinished&&check(p)))throw Error('원고');
 p.layout=['prose','poem','photo'].includes(v.layout)?v.layout:'prose';
 if(p.photo){
  const m=/^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(p.photo);
  if(!m)throw Error('사진 형식');
  const binary=atob(m[2]);const octets=Uint8Array.from(binary,c=>c.charCodeAt(0));
  p.photo=await cleanPhoto(new Blob([octets],{type:'image/'+m[1]}));
 }else{p.caption='';}
 return p;
}
async function validateVolume(v){
 if(!v||!Array.isArray(v.pages)||v.pages.length>1500||typeof v.title!=='string'||v.title.length>65)throw Error('문집 형식');
 const list=[];
 for(const page of v.pages)list.push(await validatePage(page));
 return list;
}
$('openDraft').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 const ticket=++draftRequest;
 try{
  if(file.size>1024*1024)throw Error();const input=JSON.parse(await file.text());
  if(input.format!=='korean-class-page-v1')throw Error();
  const result=await validatePage(input.page);if(ticket===draftRequest)replaceDraft(result);
 }catch{if(ticket===draftRequest)say('이 편집실에서 내려받은 학생 원고 JSON을 선택하세요.');}
};
$('imports').onchange=async e=>{
 const ticket=++importRequest, files=Array.from(e.target.files);e.target.value='';
 let success=0,bad=0,firstBook='';const incoming=[];
 for(const f of files){
  if(ticket!==importRequest)return;
  try{
   if(f.size>64*1024*1024)throw Error();const v=JSON.parse(await f.text());let batch;
   if(v.format==='korean-class-page-v1')batch=[await validatePage(v.page)];
   else if(v.format==='korean-class-book-v1'){
    batch=await validateVolume(v);if(!batch.length)throw Error();if(!firstBook)firstBook=v.title;
   }else throw Error();
   incoming.push(...batch);success++;
  }catch{bad++;}
 }
 if(ticket!==importRequest)return;
 if(!pages.length&&firstBook){bookTitle=firstBook;$('bookTitle').value=bookTitle;}
 incoming.forEach(put);if(incoming.length)sel=incoming[0].id;renderBind();say('파일 '+success+'개 반영 · 읽지 못한 파일 '+bad+'개. 현재 문집 '+pages.length+'편.');
};
$('saveBook').onclick=()=>dl('문집_합본.json',{format:'korean-class-book-v1',title:bookTitle,pages});
function blankSession(){
 sessionGeneration++;photoRequest++;photoLoading=false;draftRequest++;importRequest++;draft=empty();pages=[];sel=null;bookTitle='우리 반 문집';$('bookTitle').value=bookTitle;
 $('openDraft').value='';$('imports').value='';$('paper').replaceChildren();form();renderBind();switchTo('writer');
}
$('clearSession').onclick=()=>{
 if(!confirm('화면에 있는 원고와 문집을 모두 비울까요? 필요한 결과물은 먼저 파일로 보관하세요.'))return;
 blankSession();say('화면의 원고와 문집을 비웠습니다.');
};
function paper() {
 const role=document.body.dataset.bookMode;
 if(role&&!['student','teacher'].includes(role)) { $('paper').replaceChildren();return; }
 if(mode==='writer') { $('paper').innerHTML=sheet(draft,1);return; }
 const cuts=[];
 for(let first=0;first<pages.length;first+=14) {
  const rows=pages.slice(first,first+14).map((p,j)=>'<li>'+esc(p.title)+' · '+esc(p.author||'무기명')+' · '+(first+j+1)+'쪽</li>').join('');
  cuts.push('<div class="cover"><h1>'+esc(bookTitle.trim()||'우리 반 문집')+'</h1><h2>'+(first?'차례 (계속)':'차례')+'</h2><ol start="'+(first+1)+'">'+rows+'</ol></div>');
 }
 $('paper').innerHTML=cuts.join('')+pages.map((p,i)=>sheet(p,i+1)).join('');
}
$('proof').onclick=()=>{if(draftOK()){paper();window.print();}};$('printBook').onclick=()=>{if(pages.length){paper();window.print();}};window.addEventListener('beforeprint',paper);form();renderBind();

document.querySelector('.brand').onclick=e=>{e.preventDefault();switchTo('writer');$('title').focus();};
