'use strict';
const $ = id => document.getElementById(id);
const configured = Boolean(window.SH_TAB?.url && window.SH_TAB?.publishableKey);
let db, houses = [], signatures = null, signatureGoal = null, files = [], active, map, pins, timer;
let demo = false, running = false, epoch = 0, tilesFailed = false;
const say = value => { $('message').textContent = value; };
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}
function route() {
  let page=location.hash.slice(1);
  if(!['map','materials','profile','rating'].includes(page))page='map';
  for(const [key,prefix] of [['map','map'],['materials','files'],['profile','profile'],['rating','rating']]){
    $(prefix+'Page').hidden=page!==key;
    if(page===key)$(prefix+'Tab').setAttribute('aria-current','page');
    else $(prefix+'Tab').removeAttribute('aria-current');
  }
  if(page==='map' && map)requestAnimationFrame(()=>map.invalidateSize());
}
async function refresh() {
  const token = ++epoch;
  if(running && !checked(await db.from('members').select('id').eq('id',me).maybeSingle())){
    running=false;clearInterval(timer);$('workspace').hidden=true;
    try{await db.auth.signOut({scope:'local'});}finally{location.reload();}
    return;
  }
  const entries = [];
  for (let offset = 0;; offset += 500) {
    const page = checked(await db.from('houses').select('*').order('id').range(offset,offset+499));
    entries.push(...page);
    if (page.length < 500) break;
  }
  const stat = checked(await db.from('progress').select('signatures,signature_goal').eq('id',1).single());
  const objects = [];
  for (let offset = 0;; offset += 100) {
    const page = checked(await db.storage.from('materials').list('',{limit:100,offset,sortBy:{column:'created_at',order:'desc'}}));
    objects.push(...page.filter(x=>x.id));
    if(page.length<100) break;
  }
  const [people,work,rights]=await Promise.all([teamRows('profiles'),teamRows('team_work'),teamRows('team_admins')]);
  if(token !== epoch) return;
  profiles=people; workLog=work; admin=rights.some(p=>p.id===me);
  houses = entries; signatures = stat.signatures; signatureGoal = stat.signature_goal;
  files = objects.map(x=>({path:x.name,name:decodeName(x.name),date:x.created_at}));
  render();
}
function decodeName(path) {
  try {
    const encoded = path.split('--')[1].split('.')[0].replaceAll('_','/').replaceAll('-','+');
    return new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
  } catch { return path; }
}
function enter() {
  running = true;
  $('gate').hidden=true; $('workspace').hidden=false; $('leave').hidden=false;
  $('mode').textContent=demo?'Округ № 2 · Демоверсия · Изменения до закрытия страницы':'Округ № 2 · Кабинет штаба';
  $('demoAccounts').hidden=!demo;
  $('workDay').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
  say(''); route();
  if(!map) map=makeDistrictMap($('map'),houses,openHouse);
  render();
  if(!demo) timer=setInterval(()=>{if(running && !document.hidden) refresh().catch(()=>say('Не удалось обновить общие данные. Проверьте соединение и доступ.'));},15000);
}
function mapStatus(){
  const unresolved=houses.filter(h=>h.lat==null).length;
  $('mapInfo').textContent=['Метки домов доступны и без загрузки уличной подложки.', unresolved?'Адресов без подтверждённой точки: '+unresolved+'. Они доступны в списке.':''].filter(Boolean).join(' ');
}
function drawDonut(key, count, goal) {
  const ring = $(key + 'Ring');
  const known = count != null && goal > 0;
  const percent = known ? Math.min(100, 100 * count / goal) : 0;
  ring.classList.toggle('has-data', known);
  ring.style.setProperty('--share', percent + '%');
  ring.firstElementChild.textContent = known ? Math.round(percent) + '%' : '—';
  $(key + 'Left').textContent = known
    ? 'Из ' + goal + ' · осталось ' + Math.max(0, goal - count)
    : goal > 0 ? 'Из ' + goal + ' · количество уточняется' : 'Цель уточняется';
}
function render(){
  drawTeam();
  $('visits').textContent=houses.some(h=>h.visited || h.version>0)?houses.filter(h=>h.visited).length:'—';
  $('signs').textContent=signatures??'—';
  drawDonut('visits', houses.filter(h=>h.visited).length, houses.length);
  drawDonut('signs', signatures, signatureGoal);
  const query=$('query').value.toLocaleLowerCase('ru').trim();
  const status=$('filter').value;
  const filtered=houses.filter(h=>h.address.toLocaleLowerCase('ru').includes(query) && (status==='all'||h.visited===(status==='done')));
  $('list').replaceChildren(); map?.setHouses(filtered);
  for(const h of filtered){
    const row=el('button',h.address,'row');row.append(el('small',h.visited?'✓ Посетили':'Ещё не были'));
    row.onclick=()=>openHouse(h);$('list').append(row);
  }
  if(!filtered.length) $('list').append(el('p','Подходящих адресов нет.'));
  mapStatus();
  $('files').replaceChildren();
  if(!files.length) $('files').append(el('p','Здесь появятся загруженные материалы.'));
  for(const f of files){
    const row=el('div','','fileRow'), label=el('div',f.name);
    label.append(el('small',' · '+new Date(f.date).toLocaleDateString('ru-RU')));
    const open=el('button','Открыть','muted');
    open.onclick=async()=>{
      const tab=window.open('about:blank','_blank'); if(!tab){say('Разрешите открыть вкладку.');return;}
      tab.opener=null;
      try{tab.location=demo?f.url:checked(await db.storage.from('materials').createSignedUrl(f.path,90)).signedUrl;}
      catch{tab.close();say('Не удалось открыть материал.');}
    };
    row.append(label,open);$('files').append(row);
  }
}
function openHouse(h){
  active={...h};$('houseTitle').textContent=h.address;$('visited').checked=h.visited;$('note').value=h.note;
  $('visitDetails').hidden = !h.visited;
  $('visitDate').value = h.visit_date || '';
  visitPicker(h);
  $('coords').textContent=h.lat==null?'Координаты уточняются.':'Отметка на карте округа';
  if(map&&h.lat!=null)map.panTo([h.lat,h.lng]);
  $('card').querySelector('.error').textContent='';$('card').showModal();
}
$('visited').onchange = () => {
  const visited = $('visited').checked;
  $('visitDetails').hidden = !visited;
  if (visited && !active.visited && !$('visitDate').value) {
    $('visitDate').value = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());
  }
};
async function saveForm(event,dialog,work){
  event.preventDefault();const button=event.submitter;button.disabled=true;
  const error=$(dialog).querySelector('.error');error.textContent='';
  try{await work();$(dialog).close();render();say(demo?'Изменено в демоверсии.':'Сохранено.');}
  catch(e){error.textContent=e.message||'Не удалось сохранить.';}
  finally{button.disabled=false;}
}
$('houseForm').onsubmit=e=>saveForm(e,'card',async()=>{
  const edited={visited:$('visited').checked,note:$('note').value,version:active.version+1};
  edited.visit_date = edited.visited ? $('visitDate').value || null : null;
  edited.visitor_ids = edited.visited ? [...$('picker').querySelectorAll('input:checked')].map(input=>input.value) : [];
  if(edited.visited && !edited.visitor_ids.length && !active.visited)throw Error('Выберите хотя бы одного участника обхода.');
  if(!edited.visited)edited.visitors='';
  if(!demo){
    const rows=checked(await db.from('houses').update(edited).eq('id',active.id).eq('version',active.version).select('id'));
    if(!rows.length){await refresh();throw Error('Карточка изменилась. Откройте её заново и проверьте заметку.');}
  }
  ++epoch; Object.assign(houses.find(x=>x.id===active.id),edited);
});
$('editCount').onclick=()=>{$('goal').value=signatureGoal??'';$('countDialog').dataset.previousGoal=signatureGoal??'';$('quantity').value=signatures??'';$('countDialog').dataset.previous=signatures??'';$('countDialog').querySelector('.error').textContent='';$('countDialog').showModal();};
$('countForm').onsubmit=e=>saveForm(e,'countDialog',async()=>{
  const goal=$('goal').value===''?null:Number($('goal').value);
  const value=$('quantity').value===''?null:Number($('quantity').value);
  if(!demo){
    const previous=$('countDialog').dataset.previous;
    let q=db.from('progress').update({signatures:value,signature_goal:goal}).eq('id',1);
    const oldGoal=$('countDialog').dataset.previousGoal;
    q=oldGoal===''?q.is('signature_goal',null):q.eq('signature_goal',Number(oldGoal));
    q=previous===''?q.is('signatures',null):q.eq('signatures',Number(previous));
    if(!checked(await q.select('id')).length){await refresh();throw Error('Число уже изменилось. Откройте счётчик заново.');}
  }
  ++epoch; signatures=value; signatureGoal=goal;
});
$('file').onchange=async e=>{
  const input=e.target, f=input.files[0];if(!f)return;
  input.disabled=true;
  try{
    const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];
    if(!ext||f.size>20*1024*1024)throw Error('Выберите PDF или изображение до 20 МБ.');
    if(demo)files.unshift({name:f.name,url:URL.createObjectURL(f),date:new Date()});
    else{
      const data=new TextEncoder().encode(f.name);
      const encoded=btoa(String.fromCharCode(...data)).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
      const path=crypto.randomUUID()+'--'+encoded+'.'+ext;
      checked(await db.storage.from('materials').upload(path,f,{contentType:f.type,upsert:false}));
      await refresh();
    }
    render();say(demo?'Файл открыт для просмотра в демоверсии.':'Материал загружен.');
  }catch(err){say(err.message);}finally{input.value='';input.disabled=false;}
};
async function connectBackend(){if(!db){const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');db=createClient(window.SH_TAB.url,window.SH_TAB.publishableKey,{auth:{persistSession:false,detectSessionInUrl:false}});}}
$('intro').textContent=configured?'Войдите в штаб или подайте заявку на регистрацию.':'Можно посмотреть карту и попробовать работу с адресами в демоверсии.';
$('login').hidden=!configured;$('demo').hidden=configured;
$('demo').onclick=()=>{demo=true;initDemoTeam();houses=(window.DISTRICT||[]).map(([address,lat,lng],id)=>({address,lat,lng,id,version:0,note:'',visited:false}));enter();};
$('login').onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;
  try{
    await connectBackend();
    const user=checked(await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value})).user;
    me=user.id;
    $('password').value='';const member=checked(await db.from('members').select('id').eq('id',me).maybeSingle());
    if(!member){say('Аккаунт пока не получил доступ. После одобрения войдите снова.');await db.auth.signOut({scope:'local'});return;}
    await refresh();
    if(profiles.some(p=>p.id===me))enter();
    else {registerDialog();$('profileName').value=user.user_metadata?.display_name||'';$('registerStatus').value=user.user_metadata?.requested_status==='candidate'?'candidate':'supporter';}
  }catch{say('Не удалось войти. Проверьте соединение, пароль и доступ к штабу.');}
  finally{btn.disabled=false;}
};
$('leave').onclick=async()=>{running=false;clearInterval(timer);++epoch;try{if(db)await db.auth.signOut({scope:'local'});}finally{location.reload();}};
for(const b of document.querySelectorAll('[data-close]')) b.onclick=()=>b.closest('dialog').close();
$('query').oninput=render;$('filter').onchange=render;window.addEventListener('hashchange',route);

if(configured){
  function showRegistration(open){
    $('login').hidden=open;$('signup').hidden=!open;$('showSignup').hidden=open;
    $('gate').querySelector('h1').textContent=open?'Регистрация в штабе':'Вход в штаб';
    $('intro').hidden=open;say('');
  }
  $('showSignup').hidden=false;
  $('showSignup').onclick=()=>showRegistration(true);
  $('backLogin').onclick=()=>showRegistration(false);
  $('signup').onsubmit=async e=>{
    e.preventDefault();const button=e.submitter;button.disabled=true;
    const form=e.target,data=new FormData(form);
    try{
      const name=data.get('name').trim();if(!name)throw Error('Введите имя.');
      await connectBackend();
      const email=data.get('email').trim();
      const result=checked(await db.auth.signUp({email,password:data.get('password'),options:{
        emailRedirectTo:location.origin+location.pathname,
        data:{signup_source:'team_site',display_name:name,requested_status:data.get('status')}
      }}));
      if(result.session)await db.auth.signOut({scope:'local'});
      form.reset();showRegistration(false);$('email').value=email;
      say('Проверьте почту и подтвердите адрес. После одобрения заявки войдите в штаб.');
    }catch(error){say(error.message);}finally{button.disabled=false;}
  };
  if(location.hash.includes('access_token=')){
    history.replaceState(null,'',location.pathname+location.search);
    say('Почта подтверждена. После одобрения заявки войдите в штаб.');
  }
  async function listRequests(){
    const box=$('requests');box.replaceChildren();
    try{
      const rows=checked(await db.rpc('pending_signups'));
      if(!rows.length)box.textContent='Новых подтверждённых заявок нет.';
      for(const row of rows){
        const line=el('div','','fileRow');
        line.append(el('span',row.name+' · '+row.email+' · '+statusNames[row.requested_status]));
        const accept=el('button','Одобрить');
        accept.onclick=async()=>{
          accept.disabled=true;
          try{checked(await db.rpc('approve_signup',{applicant:row.id}));await listRequests();say('Доступ открыт. Участник может войти.');}
          catch(error){say(error.message);accept.disabled=false;}
        };
        line.append(accept);box.append(line);
      }
    }catch(error){box.textContent='Не удалось загрузить заявки. Проверьте, выполнен ли signup.sql.';}
  }
  $('checkRequests').onclick=listRequests;
}
