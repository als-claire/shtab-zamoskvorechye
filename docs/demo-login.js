// This sign-in preview runs only in an unconfigured demo.
if (!configured) {
  const normalize = value => value.trim().toLowerCase();
  const digest = async value => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
  };
  const accounts = new Map([['als_claire',{id:'demo-owner',hash:'f86b4233953f21492f56bce8af53c9ddb266e15cdae99a6200cc7e1c72a82804'}]]);
  demo=true;
  initDemoTeam();
  houses=(window.DISTRICT||[]).map(([address,lat,lng],id)=>({address,lat,lng,id,version:0,note:'',visited:false}));
  const gate=$('gate');
  gate.innerHTML=`
    <p class="eyebrow">Замоскворечье · Округ № 2</p>
    <h1 id="gateTitle">Вход в штаб</h1>
    <div class="authTabs"><button id="chooseLogin" type="button">Вход</button><button id="chooseRegister" type="button">Регистрация</button></div>
    <form id="enterDemo"><label>Логин<input name="login" autocomplete="username" required></label>
    <label>Пароль<input name="password" type="password" autocomplete="current-password" required></label><button>Войти</button></form>
    <form id="joinDemo" hidden><label>Имя в штабе<input name="name" maxlength="80" required></label>
    <label>Логин<input name="login" maxlength="80" autocomplete="username" required></label>
    <label>Пароль<input name="password" type="password" autocomplete="new-password" minlength="6" required></label>
    <label>Статус<select name="status"><option value="supporter">Сторонник</option><option value="candidate">Кандидат</option></select></label>
    <button>Зарегистрироваться</button></form>
    <p id="authError" role="status"></p><small>Демоверсия · Новые аккаунты действуют до перезагрузки. Используйте тестовый пароль.</small>`;
  function choose(register) {
    $('enterDemo').hidden=register;
    $('joinDemo').hidden=!register;
    $('gateTitle').textContent=register?'Регистрация в штабе':'Вход в штаб';
    $('chooseLogin').setAttribute('aria-pressed',String(!register));
    $('chooseRegister').setAttribute('aria-pressed',String(register));
    $('authError').textContent='';
  }
  function logout() {
    running=false;me=null;admin=false;active=null;
    $('workspace').hidden=true;$('leave').hidden=true;gate.hidden=false;
    $('enterDemo').reset();$('joinDemo').reset();$('workForm').reset();
    delete $('workForm').dataset.fingerprint;
    say('');choose(false);
  }
  $('chooseLogin').onclick=()=>choose(false);
  $('chooseRegister').onclick=()=>choose(true);
  $('leave').onclick=logout;
  async function submit(event,register) {
    event.preventDefault();
    const form=event.target, data=new FormData(form), login=normalize(data.get('login'));
    const button=event.submitter;button.disabled=true;
    try {
      if(!login)throw Error('Введите логин.');
      const hash=await digest(data.get('password'));
      let account=accounts.get(login);
      if(register){
        const name=data.get('name').trim();
        if(account)throw Error('Этот логин уже занят.');
        if(!name||profiles.some(p=>normalize(p.name)===normalize(name)))throw Error('Введите свободное имя в штабе.');
        account={id:crypto.randomUUID(),hash};
        profiles.push({id:account.id,name,status:data.get('status')});
        accounts.set(login,account);
      }else if(!account||account.hash!==hash)throw Error('Проверьте логин и пароль.');
      me=account.id;admin=me==='demo-owner';form.reset();location.hash='profile';enter();
      $('demoAccounts').hidden=true;
    }catch(error){$('authError').textContent=error.message;}finally{button.disabled=false;}
  }
  $('enterDemo').onsubmit=e=>submit(e,false);
  $('joinDemo').onsubmit=e=>submit(e,true);
  logout();
}
