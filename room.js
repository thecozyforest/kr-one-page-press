/* Class collection is active only in the Apps Script web app. */
(() => {
  'use strict';
  const entry = window.BOOK_ROOM;
  if (!entry) {
    $('launchOnline').hidden = false;
    return;
  }
  const googleScript = window.google?.script;
  const rpc = (name, ...args) => new Promise((resolve, reject) => {
    if (!googleScript?.run) { reject(Error('제출 서버를 연결하지 못했습니다.')); return; }
    googleScript.run.withSuccessHandler(resolve).withFailureHandler(reject)[name](...args);
  });
  let teacher = null, studentInfo = null, busy = false, changingOrder = false, timer = null, studentSending = false;
  let studentSubmissionId = id();

  function setMode(role) {
    document.body.dataset.bookMode = role;
    $('tabs').hidden = true;
    $('clearSession').hidden = true;
    $('roomHome').hidden = role !== 'home';
    $('unavailableRoom').hidden = role !== 'unavailable';
    $('submitReceipt').hidden = role !== 'receipt';
    $('writePane').hidden = role !== 'student';
    $('bindPane').hidden = role !== 'teacher';
    $('teacherPanel').hidden = role !== 'teacher';
    $('teacherSync').hidden = role !== 'teacher';
    $('localWriterTools').hidden = true;
    $('onlineWriterTools').hidden = role !== 'student';
    $('demoSet').hidden = true;
    $('example').hidden = true;
    $('footerNote').textContent = role === 'student' ? '선생님은 필명 또는 무기명으로 받은 글을 우리 반 문집에 엮습니다.' :
      role === 'teacher' ? '오래 보관할 문집은 PDF 또는 문집 파일로 내려받으세요.' : '';
    document.querySelector('footer').hidden = !['teacher','student'].includes(role);
    document.querySelector('.brand').onclick = e => { e.preventDefault(); window.scrollTo(0,0); };
  }
  function unavailable(message, retry) {
    setMode('unavailable'); $('unavailableText').textContent = message;
    $('retryRoom').hidden = !retry; $('retryRoom').onclick = retry || null;
  }
  function message(error, otherwise) {
    const detail = typeof error?.message === 'string' ? error.message.replace(/^.*?Exception:\s*/,'').trim() : '';
    return detail && detail.length < 160 && /[가-힣]/.test(detail) ? detail : otherwise;
  }
  function dateLabel(value) {
    const d=new Date(value);
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',timeZone:'Asia/Seoul'}) : '';
  }
  async function copyLink(field, name) {
    const node=$(field), value=node.value;
    try {
      await navigator.clipboard.writeText(value); say(name+'를 복사했습니다.');
    } catch {
      node.focus(); node.select();
      try { if(document.execCommand('copy')) {say(name+'를 복사했습니다.');return;} } catch {}
      say('링크를 선택했습니다. 복사 메뉴를 눌러 주세요.');
    }
  }
  $('copyStudentLink').onclick=()=>copyLink('studentLink','학생 제출 링크');
  $('copyTeacherLink').onclick=()=>copyLink('teacherLink','교사용 관리 링크');
  function setBusy(flag) {
    busy = flag;
    ['refreshRoom','toggleAccept','deleteRoom'].forEach(k=>$(k).disabled=flag);
    $('printBook').disabled=flag||(!pages.length&&!teacher?.accepting);
    $('saveBook').disabled=changingOrder||!pages.length;
    $('contents').querySelectorAll('[data-to]').forEach(node => node.disabled=flag);
    $('contents').querySelectorAll('[data-a=up], [data-a=down]').forEach(b=>{
      const i=Number(b.dataset.i);
      b.disabled=flag || (b.dataset.a==='up' ? i===0 : i===pages.length-1);
    });
  }
  function teacherDisplay() {
    mode='teacher';
    setMode('teacher');
    $('bindHeading').textContent=teacher.title;
    $('bindHelp').textContent=teacher.className+' · 제출된 순서대로 차례에 담겨요. 순서를 정하고 문집을 인쇄하세요.';
    $('studentLink').value=teacher.studentUrl;
    $('teacherLink').value=teacher.teacherUrl;
    $('roomState').textContent=teacher.accepting?'접수 중':'접수 마감';
    $('roomState').classList.toggle('closed',!teacher.accepting);
    $('toggleAccept').textContent='제출 마감';
    $('toggleAccept').hidden=!teacher.accepting;
    const until=dateLabel(teacher.expiresAt);
    $('manageExpiry').textContent=(until?'만료일은 '+until+'입니다. ':'')+'만료되면 제출함을 열 수 없고 원고는 이후 정기 정리 때 삭제됩니다. 먼저 마감하거나 삭제할 수도 있습니다.';
    bookTitle=teacher.title; $('bookTitle').value=bookTitle;
    $('bookTitle').closest('label').hidden=true;
    $('imports').closest('label').hidden=true; $('addHere').hidden=true;
    renderBind();
    $('cnt').textContent='제출 원고 · '+pages.length+'편';
    const list=$('contents');
    if(!pages.length) {
      list.replaceChildren();
      const emptyRow=document.createElement('li'); emptyRow.textContent='아직 도착한 원고가 없습니다.';list.append(emptyRow);
      $('teacherPreview').replaceChildren();
      const hint=document.createElement('p');hint.className='waiting-page';hint.textContent='첫 원고가 도착하면 이곳에서 지면을 확인할 수 있습니다.';
      $('teacherPreview').append(hint);
    } else {
      Array.from(list.children).forEach((li,i)=>{
        li.querySelector('[data-a=remove]')?.remove();
        const by=document.createElement('span');by.className='toc-by';by.textContent=(pages[i].author||'무기명')+' · '+demoCover[pages[i].layout];
        li.querySelector('strong').after(by);
        const move=document.createElement('select');move.dataset.to=i;
        move.setAttribute('aria-label',pages[i].title+' 차례 지정');
        for(let pos=0;pos<pages.length;pos++){
          const option=document.createElement('option');option.value=String(pos);option.textContent=(pos+1)+'번째';
          move.append(option);
        }
        move.value=String(i);
        const label=document.createElement('label');label.className='jump-position';label.append('차례 ',move);
        li.querySelector('.miniactions').append(label);
      });
    }
    if ($('printBook').parentElement !== $('teacherSync')) $('teacherSync').prepend($('printBook'),$('saveBook'));
    setBusy(busy);
  }
  function applySnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.pages) || !snapshot.room || !snapshot.key || !Number.isInteger(snapshot.version)) throw Error('제출함을 확인할 수 없습니다.');
    teacher=snapshot;pages=snapshot.pages;teacherDisplay();
  }
  const keys=()=>pages.map(p=>p.id);
  const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
  function updatedText(){return '원고 '+pages.length+'편 · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+' 확인';}
  async function readLatest(force=false) {
    const r=await rpc('getBookRoom',teacher.room,teacher.key,force?-1:teacher.version);
    if(!r?.unchanged)applySnapshot(r);
    return r;
  }
  async function refresh(silent=false) {
    if(busy||!teacher)return;
    setBusy(true);
    try { await readLatest(); $('syncStatus').textContent=updatedText(); }
    catch(e){$('syncStatus').textContent=message(e,'새 원고를 확인하지 못했습니다. 다시 새로고침해 주세요.');}
    finally {setBusy(false);}
  }
  function startPolling(){
    if(timer)clearInterval(timer);
    timer=setInterval(()=>{if(!document.hidden&&teacher?.accepting)refresh(true);},30000);
  }
  async function startTeacher(room,key,ready) {
    try{
      const snapshot=ready||await rpc('getBookRoom',room,key,-1);
      applySnapshot(snapshot);
      $('syncStatus').textContent=ready?'제출함을 열었습니다. 교사용 관리 링크도 따로 보관하세요.':updatedText();
      startPolling();
    } catch(e){unavailable(message(e,'제출함을 열 수 없습니다. 교사용 관리 링크와 보관 기간을 확인해 주세요.'),()=>startTeacher(room,key));}
  }
  async function resumeTeacher() {
    unavailable('교사용 관리 링크를 확인하고 있습니다…');
    let key=entry.key;
    if(!key) {
      let hash=window.location.hash;
      if(googleScript?.url?.getLocation){
        try {hash=await new Promise(resolve=>googleScript.url.getLocation(loc=>resolve(loc?.hash||'')));} catch {}
      }
      key=new URLSearchParams(String(hash).replace(/^#/, '')).get('key');
    }
    if (!key){unavailable('교사용 키가 없습니다. 따로 보관한 교사용 관리 링크 전체를 다시 열어 주세요.');return;}
    await startTeacher(entry.room,key);
  }
  async function createRoom(e) {
    e.preventDefault();
    const className=$('className').value.trim(),title=$('collectionTitle').value.trim();
    if(!className||!title){$('createNote').textContent='반 이름과 문집 제목을 입력해 주세요.';return;}
    if($('createRoom').disabled)return;
    $('createRoom').disabled=true;$('createNote').textContent='제출 링크를 만들고 있습니다…';
    try {
      const snapshot=await rpc('createBookRoom',className,title);
      await startTeacher(snapshot.room,snapshot.key,snapshot);
      if(teacher && googleScript.history?.replace){
        try{
          const url=new URL(snapshot.teacherUrl);
          googleScript.history.replace(null,Object.fromEntries(url.searchParams),url.hash.slice(1));
        }catch{}
      }
    }catch(err){$('createNote').textContent=message(err,'제출함을 만들지 못했습니다. 연결 상태를 확인한 뒤 다시 시도하세요.');}
    finally{$('createRoom').disabled=false;}
  }

  async function movePage(i,step) {
    if(!teacher||busy||i+step<0||i+step>=pages.length)return;
    const before=keys(), desired=before.slice();
    const moved=desired.splice(i,1)[0];desired.splice(i+step,0,moved);
    changingOrder=true;setBusy(true);$('syncStatus').textContent='차례를 저장하고 있습니다…';
    try {
      let result=await rpc('setBookOrder',teacher.room,teacher.key,teacher.version,desired);
      if(!result?.ok) {
        await readLatest(true);
        const latest=keys(), originalSet=new Set(before);
        if(!same(latest.filter(x=>originalSet.has(x)),before)){
          $('syncStatus').textContent='다른 편집자가 차례를 바꿨습니다. 새 차례를 확인하고 다시 옮겨 주세요.';return;
        }
        desired.push(...latest.filter(x=>!originalSet.has(x)));
        result=await rpc('setBookOrder',teacher.room,teacher.key,teacher.version,desired);
        if(!result?.ok){await readLatest(true);$('syncStatus').textContent='새 원고가 도착했습니다. 차례를 확인하고 다시 옮겨 주세요.';return;}
      }
      const byId=new Map(pages.map(p=>[p.id,p]));
      pages=desired.map(k=>byId.get(k));teacher.pages=pages;teacher.version=result.version;
      sel=moved;teacherDisplay();$('syncStatus').textContent='문집 차례를 저장했습니다.';
    } catch(err){$('syncStatus').textContent=message(err,'차례 저장을 확인하지 못했습니다. 새로고침한 뒤 다시 시도하세요.');}
    finally{changingOrder=false;setBusy(false);}
  }
  function printableDocument() {
    paper();
    const styles=[];
    for(const source of document.styleSheets){
      try{styles.push(Array.from(source.cssRules,rule=>rule.cssText).join('\n'));}
      catch{if(source.ownerNode?.tagName==='STYLE')styles.push(source.ownerNode.textContent);}
    }
    const doc=document.implementation.createHTMLDocument('문집 인쇄');
    doc.documentElement.lang='ko';
    const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');
    const ref=doc.createElement('meta');ref.name='referrer';ref.content='no-referrer';
    const style=doc.createElement('style');
    style.textContent=styles.join('\n')+'\n@media screen{body{background:#e7e2d6;padding:16px}#paper{display:block;margin:auto;max-width:800px}#paper .cover,#paper .print-sheet{background:#fffdf5;padding:36px;margin:18px 0}.print-again{position:sticky;top:8px;background:white;z-index:2}}@media print{.print-again{display:none!important}}';
    doc.head.prepend(charset,ref);doc.head.append(style);
    const again=doc.createElement('button');again.id='printAgain';again.className='print-again';again.textContent='인쇄 · PDF';
    doc.body.append(again,doc.importNode($('paper'),true));
    return URL.createObjectURL(new Blob(['<!doctype html>\n',doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));
  }
  const originalPrint=$('printBook').onclick;
  $('printBook').onclick=async()=>{
    if(!teacher){originalPrint();return;}
    if(busy)return;
    const win=window.open('about:blank','_blank');
    if(!win){
      $('syncStatus').textContent='인쇄 창을 열 수 없습니다. 이 사이트의 팝업을 허용하고 다시 눌러 주세요.';return;
    }
    setBusy(true);
    let url;
    try {
      win.opener=null;
      win.document.title='문집 인쇄 준비';
      win.document.body.textContent='반 제출함에서 최신 원고와 차례를 확인하고 있습니다…';
      $('syncStatus').textContent='인쇄할 최신 원고와 차례를 확인하고 있습니다…';
      await readLatest();
      if(win.closed){$('syncStatus').textContent='인쇄 창을 닫았습니다.';return;}
      if(!pages.length){
        win.close();$('syncStatus').textContent='아직 제출된 원고가 없습니다. 첫 원고가 도착하면 인쇄할 수 있습니다.';return;
      }
      url=printableDocument();
      win.location.replace(url);
    } catch(e){
      if(url)URL.revokeObjectURL(url);
      if(!win.closed)win.close();
      $('syncStatus').textContent='최신 원고를 확인해 인쇄할 수 없습니다. 화면의 원고는 그대로입니다. 연결을 확인한 뒤 다시 눌러 주세요.';
      return;
    } finally {setBusy(false);}
    const stopAt=Date.now()+30000;
    const ready=setInterval(async()=>{
      if(win.closed||Date.now()>stopAt){clearInterval(ready);URL.revokeObjectURL(url);return;}
      try{
        const d=win.document;
        if(win.location.href!==url || d.readyState!=='complete' || !d.getElementById('printAgain'))return;
        clearInterval(ready);
        d.getElementById('printAgain').onclick=()=>win.print();
        await Promise.all(Array.from(d.images,img=>img.decode().catch(()=>{})));
        if(d.fonts)await d.fonts.ready;
        if(!win.closed){win.focus();win.print();}
      } catch {}
    },100);
    window.setTimeout(()=>URL.revokeObjectURL(url),180000);
    $('syncStatus').textContent='최신 원고 '+pages.length+'편과 표지·차례를 인쇄 창에 담았습니다.';
  };
  $('contents').onchange=e=>{
    const select=e.target.closest('select[data-to]');if(!teacher||!select)return;
    const current=Number(select.dataset.to),target=Number(select.value);
    select.value=String(current);
    if(current!==target)movePage(current,target-current);
  };
  const localContents=$('contents').onclick;
  $('contents').onclick=e=>{
    if(!teacher){localContents(e);return;}
    const b=e.target.closest('button[data-a]');if(!b)return;
    const i=Number(b.dataset.i), item=pages[i];if(!item)return;
    if(b.dataset.a==='see'){sel=item.id;teacherDisplay();return;}
    if(b.dataset.a==='up'||b.dataset.a==='down')movePage(i,b.dataset.a==='up'?-1:1);
  };
  $('refreshRoom').onclick=()=>refresh();
  $('toggleAccept').onclick=async()=>{
    if(busy||!teacher||!teacher.accepting||!confirm('지금 원고 제출을 마감할까요? 마감한 뒤에도 받은 원고로 문집을 엮을 수 있습니다.'))return;
    setBusy(true);
    try{
      await rpc('closeBookRoom',teacher.room,teacher.key);
      await readLatest(true);$('syncStatus').textContent='원고 제출을 마감했습니다.';
    }catch(e){$('syncStatus').textContent=message(e,'마감을 확인하지 못했습니다. 새로고침해 주세요.');}
    finally{setBusy(false);}
  };
  $('deleteRoom').onclick=async()=>{
    if(busy||!teacher||!confirm('서버의 제출함과 원고를 모두 삭제할까요? 필요한 문집을 먼저 저장하세요. 삭제한 원고는 복구할 수 없습니다.'))return;
    setBusy(true);
    try {
      await rpc('deleteBookRoom',teacher.room,teacher.key);
      clearInterval(timer);teacher=null;blankSession();$('studentLink').value='';$('teacherLink').value='';
      unavailable('제출함과 원고를 삭제했습니다.');
    }catch(e){$('syncStatus').textContent=message(e,'삭제 여부를 확인하지 못했습니다. 다시 확인해 주세요.');}
    finally{setBusy(false);}
  };
  async function startStudent() {
    try{
      const info=await rpc('getBookInfo',entry.room);
      if(!info?.accepting){unavailable('이 반의 원고 제출이 마감되었습니다. 필요한 경우 선생님에게 문의해 주세요.');return;}
      studentInfo=info;mode='writer';setMode('student');
      $('writerHeading').textContent=info.title;
      $('writerHelp').textContent=info.className+' · 한 쪽을 완성한 뒤 선생님께 제출하세요.';
      $('submitNote').textContent='필명은 선택입니다. 원고는 비공개로 제출되며 선생님이 문집에 싣습니다. 제출함은 개설 30일 후 만료되며 원고는 이후 자동 삭제됩니다.';
    }catch(e){unavailable(message(e,'제출함을 열 수 없습니다. 학생용 링크와 보관 기간을 확인해 주세요.'),startStudent);}
  }
  function lockStudentForm(locked) {
    const form=$('writePane').querySelector('.manuscript');
    form.querySelectorAll('button,input,select,textarea').forEach(control=>{
      if(locked){control.dataset.oldDisabled=String(control.disabled);control.disabled=true;}
      else if(control.dataset.oldDisabled!==undefined){control.disabled=control.dataset.oldDisabled==='true';delete control.dataset.oldDisabled;}
    });
  }
  $('submitPage').onclick=async()=>{
    if(studentSending||!studentInfo)return;
    if(photoLoading){$('submitNote').textContent='사진을 준비하고 있습니다. 잠시 뒤 제출해 주세요.';return;}
    const error=check(draft);
    if(error){$('submitNote').textContent=error;$(draft.title.trim()?'body':'title').focus();return;}
    studentSending=true;lockStudentForm(true);
    $('submitNote').textContent='원고를 제출하고 있습니다…';
    const page={...draft,id:studentSubmissionId};
    try{
      const result=await rpc('submitBookPage',entry.room,page);
      if(!result?.ok)throw Error('제출을 확인하지 못했습니다. 같은 화면에서 다시 시도하세요.');
      const title=page.title, group=studentInfo.className;
      photoRequest++;draftRequest++;photoLoading=false;draft=empty();form();$('paper').replaceChildren();
      studentInfo=null;setMode('receipt');
      $('receiptTitle').textContent=title;$('receiptClass').textContent=group+' 제출함에 도착했습니다.';
      $('submitReceipt').focus();
    }catch(err){$('submitNote').textContent=message(err,'제출을 확인하지 못했습니다. 입력한 원고는 그대로 있으니 이 화면에서 다시 시도해 주세요.');}
    finally{studentSending=false;lockStudentForm(false);}
  };
  $('createRoomForm').onsubmit=createRoom;
  for(const [field,target,placeholder] of [['className','homeCoverClass','함께 엮은 글'],['collectionTitle','homeCoverTitle','우리 반 문집']]){
    $(field).oninput=()=>$(target).textContent=$(field).value.trim()||placeholder;
  }
  window.addEventListener('pagehide',()=>{clearInterval(timer);studentInfo=null;studentSubmissionId='';$('receiptTitle').textContent='';$('receiptClass').textContent='';});
  if(entry.mode==='home')setMode('home');
  else if(entry.mode==='student'&&entry.room){unavailable('반 제출함을 확인하고 있습니다…');startStudent();}
  else if(entry.mode==='teacher'&&entry.room){resumeTeacher();}
  else unavailable('올바른 제출함 링크를 열어 주세요.');
})();
