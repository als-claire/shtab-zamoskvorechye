let me, admin=false, profiles=[], workLog=[];
const statusNames={candidate:'Кандидат',supporter:'Сторонник'};
const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2});
function selectOption(value,label){
  return new Option(label,value);
}
async function teamRows(table){
  const rows=[];
  for(let offset=0;;offset+=500){
    const batch=checked(await db.from(table).select('*').order('id').range(offset,offset+499));
    rows.push(...batch);
    if(batch.length<500)return rows;
  }
}
function standings(){
  const totals=new Map(profiles.map(p=>[p.id,{...p,homes:0,hundredths:0}]));
  for(const h of houses) if(h.visited) for(const id of new Set(h.visitor_ids||[])){
    const person=totals.get(id);if(person)person.homes++;
  }
  for(const w of workLog){
    const person=totals.get(w.user_id);
    if(person)person.hundredths+=Math.round(Number(w.hours)*100);
  }
  const rows=Array.from(totals.values());
  for(const row of rows)row.points=(row.homes*1500+row.hundredths)/100;
  rows.sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,'ru'));
  rows.forEach((row,i)=>row.rank=i&&rows[i-1].points===row.points?rows[i-1].rank:i+1);
  return rows;
}
function drawTeam(){
  const rows=standings(), mine=rows.find(p=>p.id===me);
  $('ranking').replaceChildren();
  for(const p of rows){
    const tr=el('tr','');
    for(const value of [p.rank,p.name+(p.removed_at?' (вне штаба)':''),statusNames[p.status],p.homes,fmt(p.hundredths/100),fmt(p.points)])tr.append(el('td',value));
    if(p.id===me)tr.className='myRank';
    $('ranking').append(tr);
  }
  if(!mine)return;
  if(demo){
    $('demoPerson').replaceChildren(...profiles.map(p=>selectOption(p.id,p.name)));
    $('demoPerson').value=me;
  }
  $('myName').textContent=mine.name;
  $('myStatus').textContent=statusNames[mine.status]+(admin?' · Администратор':'');
  $('myPoints').textContent=fmt(mine.points)+' очк.';
  $('myPlace').textContent='Место '+mine.rank+' из '+rows.length+' · Домов '+mine.homes+' · Часов '+fmt(mine.hundredths/100);
  const own=workLog.filter(w=>w.user_id===me).sort((a,b)=>b.day.localeCompare(a.day));
  $('history').replaceChildren(...own.map(w=>el('li',w.day.split('-').reverse().join('.')+' · '+w.kind+' · '+fmt(Number(w.hours))+' ч')));
  $('emptyHistory').hidden=own.length>0;
  $('adminPanel').hidden=!admin;
  $('accessPanel').hidden=demo;
  if(!admin)$('accessList').replaceChildren();
  const selected=$('person').value;
  $('person').replaceChildren(...profiles.filter(p=>!p.removed_at).map(p=>selectOption(p.id,p.name)));
  $('person').value=profiles.some(p=>p.id===selected&&!p.removed_at)?selected:me;
  if(!$('roleEdit').matches(':focus'))$('roleEdit').value=profiles.find(p=>p.id===$('person').value)?.status||'supporter';
}
function visitPicker(h){
  const ids=new Set(h.visitor_ids||[]);
  $('picker').replaceChildren();
  for(const p of profiles){
    if(p.removed_at && !ids.has(p.id))continue;
    const input=document.createElement('input');input.type='checkbox';input.value=p.id;input.checked=ids.has(p.id);input.disabled=Boolean(p.removed_at);
    const label=el('label','','check');label.append(input,document.createTextNode(p.name));$('picker').append(label);
  }
  $('legacyNames').textContent=h.visitors?'Ранее записано: '+h.visitors:'';
}
function registerDialog(){
  $('profileName').value='';$('registerStatus').value='supporter';
  $('registerDialog').querySelector('.error').textContent='';$('registerDialog').showModal();
}
function initDemoTeam(){
  me='demo-owner';admin=true;
  profiles=[{id:me,name:'Светлана',status:'candidate'},{id:'demo-peer',name:'Участник демоверсии',status:'supporter'}];
}
$('newDemoProfile').onclick=registerDialog;
$('registerForm').onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;
  try{
    const name=$('profileName').value.trim(),status=$('registerStatus').value;
    if(!name||profiles.some(p=>p.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru')))throw Error('Введите свободное имя профиля.');
    const p={id:demo?crypto.randomUUID():me,name,status};
    if(!demo)checked(await db.from('profiles').insert(p));
    ++epoch;profiles.push(p);if(demo){me=p.id;admin=false;}$('registerDialog').close();
    if(!running)enter();
    render();say('Профиль зарегистрирован.');
  }catch(err){$('registerDialog').querySelector('.error').textContent=err.message;}
  finally{btn.disabled=false;}
};
$('workForm').onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;
  const form=e.target;
  const record={user_id:me,day:$('workDay').value,kind:$('kind').value,hours:Number($('hours').value)};
  const fingerprint=JSON.stringify(record);
  if(form.dataset.fingerprint!==fingerprint){form.dataset.key=crypto.randomUUID();form.dataset.fingerprint=fingerprint;}
  record.id=form.dataset.key;
  try{
    if(!demo){
      const result=await db.from('team_work').insert(record);
      if(result.error?.code==='23505')await refresh();else checked(result);
    }
    ++epoch;if(!workLog.some(w=>w.id===record.id))workLog.push(record);
    delete form.dataset.fingerprint;$('hours').value='';drawTeam();say('Часы записаны.');
  }catch(err){say(err.message);}finally{btn.disabled=false;}
};
$('person').onchange=()=>{$('roleEdit').value=profiles.find(p=>p.id===$('person').value).status;};
$('adminForm').onsubmit=async e=>{
  e.preventDefault();if(!admin)return;
  const id=$('person').value,status=$('roleEdit').value,btn=e.submitter;btn.disabled=true;
  try{if(!demo)checked(await db.from('profiles').update({status}).eq('id',id).select('id').single());
    ++epoch;profiles.find(p=>p.id===id).status=status;drawTeam();say('Статус изменён.');
  }catch(err){say(err.message);}finally{btn.disabled=false;}
};

$('demoPerson').onchange=()=>{
  if(!demo)return;
  me=$('demoPerson').value;admin=me==='demo-owner';render();
};

async function loadAccessList(){
  const list=$('accessList'), message=$('accessMessage');
  list.replaceChildren();message.textContent='';
  try{
    const rows=checked(await db.rpc('manageable_members'));
    for(const member of rows){
      const row=el('div','','fileRow');
      row.append(el('span',member.label+' · '+(member.is_admin?'Администратор':'Участник')));
      if(member.id!==me && !member.protected){
        const actions=el('div','','actions');
        const options=member.is_admin?[['demote','Снять права администратора']]:[['grant','Дать права администратора']];
        options.push(['remove','Удалить из штаба']);
        for(const [operation,title] of options){
          const button=el('button',title,'muted');
          button.type='button';
          button.onclick=async()=>{
            const detail=operation==='grant'?'Участник сможет одобрять заявки, удалять участников и назначать других администраторов.':
              operation==='remove'?'Доступ к данным штаба будет закрыт. История работы сохранится.':'Участник сохранит обычный доступ в штаб.';
            if(!window.confirm(title+' — '+member.label+'?\n'+detail))return;
            for(const b of actions.querySelectorAll('button'))b.disabled=true;
            try{
              checked(await db.rpc('change_member_access',{target:member.id,operation}));
              await refresh();await loadAccessList();message.textContent='Доступ обновлён.';
            }catch(error){message.textContent=error.message;for(const b of actions.querySelectorAll('button'))b.disabled=false;}
          };
          actions.append(button);
        }
        row.append(actions);
      }
      list.append(row);
    }
  }catch(error){message.textContent=error.code==='PGRST202'?'Для управления доступом выполните manage-members.sql в Supabase.':error.message;}
}
$('loadAccess').onclick=loadAccessList;
