let tasks=[], taskBoardReady=true, reviewId=null;
async function readTaskBoard(){
  try{return {rows:await teamRows('work_tasks'),ready:true};}
  catch(error){
    if(['PGRST205','42P01'].includes(error.code))return {rows:[],ready:false};
    throw error;
  }
}
function memberName(id){return profiles.find(p=>p.id===id)?.name||'Бывший участник';}
function taskButton(label,action){
  const button=el('button',label,'muted');
  button.type='button';
  button.onclick=async()=>{
    button.disabled=true;
    try{await action();}catch(error){say(error.message);}
    finally{button.disabled=false;}
  };
  return button;
}
function startReview(task){
  reviewId=task.id;$('reviewName').textContent=task.title+' · по '+fmt(task.points)+' балл. каждому';
  const labels=task.participants.map(id=>{
    const input=document.createElement('input');input.type='checkbox';input.value=id;input.checked=true;
    const label=el('label','','check');label.append(input,document.createTextNode(memberName(id)));return label;
  });
  $('recipients').replaceChildren(...labels);$('reviewDialog').querySelector('.error').textContent='';$('reviewDialog').showModal();
}
async function advance(task,action,selected=[]){
  if(!demo){
    checked(await db.rpc('act_on_task',{task_id:task.id,action,selected}));
    await refresh();return;
  }
  if(task.reviewed_by)throw Error('Задача уже принята.');
  if(action==='join'&&!task.submitted_by&&!task.participants.includes(me))task.participants.push(me);
  if(action==='submit'&&task.participants.includes(me)&&!task.submitted_by)task.submitted_by=me;
  if(action==='accept'&&admin&&task.submitted_by){task.reviewed_by=me;task.recipients=selected;}
  drawTeam();
}
function taskCard(task){
  const card=el('article','','taskCard');
  card.append(el('h3',task.title),el('strong',fmt(task.points)+' балл. каждому'));
  for(const field of [task.description,task.address])if(field)card.append(el('p',field));
  card.append(el('p','Записались: '+(task.participants.map(memberName).join(', ')||'пока никто')));
  if(task.reviewed_by){
    card.append(el('p','Принял(а): '+memberName(task.reviewed_by)+'. Начислено: '+(task.recipients.map(memberName).join(', ')||'никому')));
  }else if(task.submitted_by){
    card.append(el('p','На приёмке · сдал(а) '+memberName(task.submitted_by)));
    if(admin)card.append(taskButton('Проверить выполнение',()=>startReview(task)));
  }else{
    const joined=task.participants.includes(me);
    card.append(taskButton(joined?'Отметить выполненной':'Взять задачу',()=>advance(task,joined?'submit':'join')));
  }
  if(admin)card.append(deleteTaskButton(task));
  return card;
}
function taskLogCard(task){
  const card=el('article','','taskCard');
  card.append(el('strong',task.title),el('p',task.reviewed_by?'Принята':'Сдана · ожидает приёмки'));
  card.append(el('p','Сдал(а): '+memberName(task.submitted_by)));
  if(task.reviewed_by){
    card.append(el('p','Принял(а): '+memberName(task.reviewed_by)),
      el('p','Получили по '+fmt(task.points)+' балл.: '+(task.recipients.map(memberName).join(', ')||'никто')));
  }
  if(admin)card.append(deleteTaskButton(task));
  return card;
}
function drawTasks(){
  $('migrationInfo').hidden=taskBoardReady;$('openWork').disabled=!taskBoardReady;
  $('openTask').hidden=!admin;$('openTask').disabled=!taskBoardReady;
  const waiting=tasks.filter(t=>t.submitted_by&&!t.reviewed_by);
  $('reviewShortcut').hidden=!admin||!waiting.length;
  $('reviewShortcut').firstElementChild.textContent='На приёмке: '+waiting.length+' · Открыть задачи';
  const stage=t=>t.reviewed_by?2:t.submitted_by?0:1;
  const sorted=tasks.filter(t=>!admin||!t.reviewed_by).sort((a,b)=>stage(a)-stage(b)||b.created_at.localeCompare(a.created_at));
  $('taskList').replaceChildren(...sorted.map(taskCard));
  if(!sorted.length&&taskBoardReady)$('taskList').append(el('p',admin?'Открытых задач пока нет.':'Задач пока нет.'));
  $('logTitle').textContent=admin?'Журнал задач и работ команды':'Мой журнал работы';
  const entries=workLog.filter(w=>admin||w.user_id===me).sort((a,b)=>b.day.localeCompare(a.day));
  const rows=entries.map(w=>{
    const row=el('article','','taskCard');
    row.append(el('strong',memberName(w.user_id)+' · '+fmt(Number(w.hours))+' ч'),el('p',w.day.split('-').reverse().join('.')+' · '+w.kind));
    if(w.addresses)row.append(el('p',w.addresses));
    if(w.details)row.append(el('p',w.details));
    if(admin&&taskBoardReady)row.append(taskButton('Удалить запись',async()=>{
      if(!window.confirm('Удалить запись '+memberName(w.user_id)+' за '+w.day+'? Баллы за эти часы будут вычтены.'))return;
      if(!demo)checked(await db.from('team_work').delete().eq('id',w.id).select('id').single());
      ++epoch;workLog=workLog.filter(entry=>entry.id!==w.id);drawTeam();say('Запись удалена.');
    }));
    return row;
  });
  const journal=[];
  if(admin){
    const submitted=tasks.filter(t=>t.submitted_by).sort((a,b)=>b.created_at.localeCompare(a.created_at));
    journal.push(el('h4','Выполненные задачи'),...(submitted.length?submitted.map(taskLogCard):[el('p','Сданных задач пока нет.')]),el('h4','Записи о работе'));
  }
  journal.push(...(rows.length?rows:[el('p','Записей пока нет.')]));
  $('workEntries').replaceChildren(...journal);
}
function openEntry(dialog,form){
  $(form).reset();delete $(form).dataset.key;$(dialog).querySelector('.error').textContent='';
  if(form==='workForm')$('workDay').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
  $(dialog).showModal();
}
$('openWork').onclick=()=>openEntry('workDialog','workForm');
$('openTask').onclick=()=>openEntry('taskDialog','taskForm');
async function insertEntry(table,row){
  if(demo)return;
  const result=await db.from(table).insert(row);
  if(result.error?.code==='23505'){
    const existing=checked(await db.from(table).select('id').eq('id',row.id).single());
    if(existing.id===row.id)return;
  }
  checked(result);
}
$('workForm').onsubmit=e=>saveForm(e,'workDialog',async()=>{
  const id=e.target.dataset.key ||=crypto.randomUUID();
  const row={id,user_id:me,kind:'Иная работа',day:$('workDay').value,hours:Number($('hours').value),
    addresses:$('workAddresses').value.trim(),details:$('workDetails').value.trim()};
  await insertEntry('team_work',row);
  if(!demo)await refresh();else if(!workLog.some(w=>w.id===id))workLog.push(row);
});
$('taskForm').onsubmit=e=>saveForm(e,'taskDialog',async()=>{
  const title=$('taskName').value.trim();if(!title)throw Error('Введите название задачи.');
  const id=e.target.dataset.key ||=crypto.randomUUID();
  const row={id,title,description:$('taskDesc').value.trim(),address:$('taskAddress').value.trim(),points:Number($('taskPoints').value)};
  await insertEntry('work_tasks',row);
  if(!demo)await refresh();else if(!tasks.some(t=>t.id===id))tasks.push({...row,created_at:new Date().toISOString(),participants:[],recipients:[],submitted_by:null,reviewed_by:null});
});
$('reviewForm').onsubmit=e=>saveForm(e,'reviewDialog',async()=>{
  const task=tasks.find(t=>t.id===reviewId);
  if(!task||task.reviewed_by)throw Error('Задача уже принята или недоступна.');
  const selected=[...$('recipients').querySelectorAll('input:checked')].map(input=>input.value);
  if(!selected.length&&!window.confirm('Принять задачу без начисления баллов?'))throw Error('Выберите получателей.');
  await advance(task,'accept',selected);
});

let deletionTarget=null;
function deleteTaskButton(task){
  return taskButton('Удалить задачу',()=>{
    deletionTarget={id:task.id,submitted_by:task.submitted_by,reviewed_by:task.reviewed_by};
    $('deleteTaskName').textContent=task.title;
    $('deleteTaskImpact').textContent=task.reviewed_by && task.recipients.length
      ? 'У каждого получателя будет вычтено '+fmt(task.points)+' балл.' : 'Баллы за эту задачу никому не начислены.';
    $('deleteTaskDialog').querySelector('.error').textContent='';
    $('deleteTaskDialog').showModal();
  });
}
$('deleteTaskForm').onsubmit=async event=>{
  event.preventDefault();
  const button=event.submitter, dialog=$('deleteTaskDialog'), target=deletionTarget;
  button.disabled=true;
  try{
    if(!admin || !target)throw Error('Для удаления нужны права администратора.');
    if(!demo){
      let query=db.from('work_tasks').delete().eq('id',target.id);
      for(const field of ['submitted_by','reviewed_by']){
        query=target[field]?query.eq(field,target[field]):query.is(field,null);
      }
      const result=await query.select('id');
      if(result.error?.code==='42501')throw Error('Нет разрешения на удаление. Проверьте права администратора и выполните обновлённый task-log.sql.');
      const deleted=checked(result);
      if(!deleted.some(row=>row.id===target.id)){
        await refresh();throw Error('Удаление не подтверждено. Проверьте актуальность task-log.sql и откройте карточку заново.');
      }
    }
    ++epoch;tasks=tasks.filter(t=>t.id!==target.id);dialog.close();drawTeam();say('Задача удалена. Рейтинг пересчитан.');
  }catch(error){dialog.querySelector('.error').textContent=error.message;}
  finally{button.disabled=false;}
};
