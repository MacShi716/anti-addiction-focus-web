(function(){
'use strict';
var K={theme:'fk.theme',settings:'fk.settings',records:'fk.records',switches:'fk.switches',tasks:'fk.tasks'};
var DEFAULT_TIP='先把这一段做完，想刷的等会儿再说。';
var DEFAULT_TAGS=['短视频','游戏'];
var WD=['周日','周一','周二','周三','周四','周五','周六'];
var $=function(id){return document.getElementById(id);};
var CIRC=2*Math.PI*52;
var DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
var LIM={tag:24,note:120,task:60,tip:120,title:60};
var SRC={timer:'倒计时',pomo:'番茄钟',manual:'手动'};

function load(key,fb){try{var v=localStorage.getItem(key);return v==null?fb:JSON.parse(v);}catch(e){return fb;}}
function save(key,v){try{localStorage.setItem(key,JSON.stringify(v));}catch(e){toast('保存失败：浏览器存储不可用');}}
function pad(n){return (n<10?'0':'')+n;}
function dkey(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function today(){return dkey(new Date());}
function fmt(sec){sec=Math.max(0,Math.ceil(sec));var m=Math.floor(sec/60),s=sec%60;return pad(m)+':'+pad(s);}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function clampInt(v,lo,hi,d){v=Math.round(Number(v));return v>=lo&&v<=hi?v:d;}
function isObj(o){return !!o&&typeof o==='object'&&!Array.isArray(o);}

/* ---------- Toast（轻反馈，不挡操作） ---------- */
var toastTimer=null,toastHide=null;
function toast(msg){
  var t=$('toast');clearTimeout(toastTimer);clearTimeout(toastHide);
  t.textContent=msg;t.hidden=false;void t.offsetWidth;t.classList.add('show');
  toastTimer=setTimeout(function(){t.classList.remove('show');t.hidden=true;},2200);
}
function fadeIn(el){el.classList.remove('fade-in');void el.offsetWidth;el.classList.add('fade-in');}

/* ---------- 主题 ---------- */
function applyTheme(t){document.documentElement.setAttribute('data-theme',t);$('themeToggle').setAttribute('aria-checked',t==='dark'?'true':'false');}
applyTheme(document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light');
$('themeToggle').addEventListener('click',function(){
  var next=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';
  applyTheme(next);try{localStorage.setItem(K.theme,next);}catch(e){}
  if(scene3d)scene3d.setTheme(next);
  if(desk3d)desk3d.setTheme(next);
});

/* ---------- 设置 ---------- */
var settings=load(K.settings,null);
if(!isObj(settings))settings={};
settings.task=typeof settings.task==='string'?settings.task.slice(0,LIM.task):'';
settings.tip=typeof settings.tip==='string'?settings.tip.slice(0,LIM.tip):DEFAULT_TIP;
if(!Array.isArray(settings.tags))settings.tags=DEFAULT_TAGS.slice();
settings.tags=settings.tags.filter(function(t){return typeof t==='string'&&t.trim();}).map(function(t){return t.trim().slice(0,LIM.tag);}).filter(function(t,i,a){return a.indexOf(t)===i;}).slice(0,20);
if(typeof settings.sound!=='boolean')settings.sound=true;
if(typeof settings.minutes!=='number'||settings.minutes<1||settings.minutes>180)settings.minutes=25;
if(settings.mode!=='pomo')settings.mode='normal';
if(settings.view!=='ring')settings.view='3d';
var pm=isObj(settings.pomo)?settings.pomo:{};
settings.pomo={focus:clampInt(pm.focus,1,180,25),brk:clampInt(pm.brk,1,60,5),rounds:clampInt(pm.rounds,1,12,4),auto:pm.auto!==false};
function saveSettings(){save(K.settings,settings);}

$('focusTask').value=settings.task;
$('focusTip').value=settings.tip;
$('soundToggle').checked=settings.sound;
function capInput(el,n){if(el.value.length>n)el.value=el.value.slice(0,n);return el.value;}
$('focusTask').addEventListener('input',function(e){settings.task=capInput(e.target,LIM.task);saveSettings();renderBanner();});
$('focusTip').addEventListener('input',function(e){settings.tip=capInput(e.target,LIM.tip);saveSettings();renderBanner();});
$('soundToggle').addEventListener('change',function(e){settings.sound=e.target.checked;saveSettings();});

function renderTags(){
  var ul=$('tagList');ul.innerHTML='';
  settings.tags.forEach(function(tag,i){
    var li=document.createElement('li');var sp=document.createElement('span');sp.textContent=tag;sp.title=tag;li.appendChild(sp);
    var b=document.createElement('button');b.type='button';b.textContent='×';b.setAttribute('aria-label','删除 '+tag);b.className='tag-del';
    b.addEventListener('click',function(){settings.tags.splice(i,1);saveSettings();renderTags();renderBanner();});
    li.appendChild(b);ul.appendChild(li);
  });
}
function addTag(){
  var inp=$('tagInput');var v=inp.value.trim().slice(0,LIM.tag).trim();if(!v){if(inp.value)toast('标签不能只有空格');return;}
  if(settings.tags.indexOf(v)!==-1){toast('已经有「'+v+'」了');return;}
  if(settings.tags.length>=20){toast('最多 20 个');return;}
  settings.tags.push(v);inp.value='';saveSettings();renderTags();renderBanner();
}
$('tagAdd').addEventListener('click',addTag);
$('tagInput').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();addTag();}});

/* ---------- 计时器（普通 / 番茄钟） ---------- */
var baseTitle='专注小工具';
var ring=$('ringFg');ring.style.strokeDasharray=String(CIRC);
var T={state:'idle',total:0,remain:0,endAt:0,tick:null,switches:0};
var ui={exited:false,wantFocusMode:false,confirmCb:null};
var P={phase:'focus',round:1,completed:0,sw0:0};
var pending=null;
var scene3d=null;
var desk3d=null;
var dotsKey='';
function isPomo(){return settings.mode==='pomo';}
function idleTotal(){return (isPomo()?settings.pomo.focus:settings.minutes)*60;}
T.total=idleTotal();T.remain=T.total;

function syncCfg(){
  var pomo=isPomo();
  $('modeNormal').setAttribute('aria-pressed',pomo?'false':'true');$('modeNormal').classList.toggle('active',!pomo);
  $('modePomo').setAttribute('aria-pressed',pomo?'true':'false');$('modePomo').classList.toggle('active',pomo);
  $('normalCfg').hidden=pomo;$('pomoCfg').hidden=!pomo;$('pomoInfo').hidden=!pomo;$('btnSkip').hidden=!pomo;
  $('customMin').value=settings.minutes;
  $('pFocus').value=settings.pomo.focus;$('pBreak').value=settings.pomo.brk;$('pRounds').value=settings.pomo.rounds;$('pAuto').checked=settings.pomo.auto;
  $('tTitle').textContent=pomo?'番茄钟':'倒计时';
}
function setMode(m){
  if(T.state==='running'||T.state==='paused')return;
  if(settings.mode===m)return;
  settings.mode=m;saveSettings();syncCfg();fadeIn(m==='pomo'?$('pomoCfg'):$('normalCfg'));resetQuiet();
  toast(m==='pomo'?'已切到番茄钟':'已切到普通倒计时');
}
$('modeNormal').addEventListener('click',function(){setMode('normal');});
$('modePomo').addEventListener('click',function(){setMode('pomo');});

function setMinutes(m){
  m=Math.round(Number(m));if(!(m>=1&&m<=180)){toast('请输入 1–180 之间的分钟数');$('customMin').value=settings.minutes;hideHint($('customMin'));return false;}
  settings.minutes=m;saveSettings();$('customMin').value=m;
  if(T.state==='idle'||T.state==='done'){T.total=m*60;T.remain=T.total;T.state='idle';hideDone();}
  renderTimer();return true;
}
$('presets').addEventListener('click',function(e){var b=e.target.closest('[data-min]');if(b&&!b.disabled)setMinutes(b.getAttribute('data-min'));});
$('customMin').addEventListener('change',function(e){setMinutes(e.target.value);});

function applyPomoIdle(){
  if(T.state==='idle'||T.state==='done'){P={phase:'focus',round:1,completed:0,sw0:0};T.state='idle';T.total=settings.pomo.focus*60;T.remain=T.total;hideDone();}
  renderTimer();
}
function pomoField(id,key,lo,hi,label){
  var inp=$(id);var v=Math.round(Number(inp.value));
  if(!(v>=lo&&v<=hi)){toast('请输入 '+lo+'–'+hi+' 之间的'+label);inp.value=settings.pomo[key];hideHint(inp);return false;}
  settings.pomo[key]=v;inp.value=v;saveSettings();return true;
}
$('pFocus').addEventListener('change',function(){if(pomoField('pFocus','focus',1,180,'专注分钟数'))applyPomoIdle();});
$('pBreak').addEventListener('change',function(){if(pomoField('pBreak','brk',1,60,'休息分钟数'))applyPomoIdle();});
$('pRounds').addEventListener('change',function(){if(pomoField('pRounds','rounds',1,12,'目标轮数'))applyPomoIdle();});
$('pAuto').addEventListener('change',function(e){settings.pomo.auto=e.target.checked;saveSettings();});
$('pomoPresets').addEventListener('click',function(e){
  var b=e.target.closest('[data-f]');if(!b||b.disabled)return;
  settings.pomo.focus=Number(b.getAttribute('data-f'));settings.pomo.brk=Number(b.getAttribute('data-b'));saveSettings();
  $('pFocus').value=settings.pomo.focus;$('pBreak').value=settings.pomo.brk;applyPomoIdle();
});
function readPomoAll(){
  return pomoField('pFocus','focus',1,180,'专注分钟数')&&pomoField('pBreak','brk',1,60,'休息分钟数')&&pomoField('pRounds','rounds',1,12,'目标轮数');
}

function stageText(){
  if(!isPomo())return '';
  var n=settings.pomo.rounds;
  if(T.state==='done')return n+' 轮全部完成';
  var head='第 '+P.round+'/'+n+' 轮 · ';
  if(T.state==='idle')return head+'待开始';
  var ph=P.phase==='break'?'休息中':'专注中';
  return head+(T.state==='paused'?ph.replace('中','')+'（已暂停）':ph);
}
function renderDots(){
  var n=settings.pomo.rounds;var key=n+':'+P.completed+':'+P.round+':'+T.state;
  if(key===dotsKey)return;dotsKey=key;
  var box=$('pomoDots');box.innerHTML='';
  for(var i=0;i<n;i++){var s=document.createElement('span');s.className='dot'+(i<P.completed?' full':(i===P.round-1&&T.state!=='done'&&T.state!=='idle'&&P.phase==='focus'?' cur':''));box.appendChild(s);}
}
function renderTimer(){
  var pomo=isPomo();
  $('timeLeft').textContent=fmt(T.remain);
  var p=T.total>0?T.remain/T.total:0;ring.style.strokeDashoffset=String(CIRC*(1-p));
  var running=T.state==='running',paused=T.state==='paused';
  var brk=pomo&&P.phase==='break'&&(running||paused);
  var label=T.state==='idle'?'未开始':T.state==='done'?'完成':paused?'已暂停':(brk?'休息中':'专注中');
  $('timerState').textContent=label;
  $('btnStart').disabled=running||paused;
  $('btnPause').disabled=!(running||paused);
  $('btnPause').textContent=paused?'继续':'暂停';
  $('btnSkip').disabled=!(pomo&&(running||paused));
  $('btnReset').disabled=T.state==='idle'&&T.remain===T.total&&P.completed===0;
  $('btnFocusMode').disabled=!canFocusMode();
  var lock=running||paused;
  $('customMin').disabled=lock;$('pFocus').disabled=lock;$('pBreak').disabled=lock;$('pRounds').disabled=lock;$('pAuto').disabled=false;
  $('modeNormal').disabled=lock;$('modePomo').disabled=lock;
  Array.prototype.forEach.call(document.querySelectorAll('#presets .chip'),function(c){
    c.disabled=lock;c.classList.toggle('active',Number(c.getAttribute('data-min'))===settings.minutes);
  });
  Array.prototype.forEach.call(document.querySelectorAll('#pomoPresets .chip'),function(c){
    c.disabled=lock;c.classList.toggle('active',Number(c.getAttribute('data-f'))===settings.pomo.focus&&Number(c.getAttribute('data-b'))===settings.pomo.brk);
  });
  var card=document.querySelector('.timer-card');
  card.classList.toggle('finished',T.state==='done');
  card.classList.toggle('running',running);
  card.classList.toggle('is-break',brk);
  if(pomo){$('pomoStage').textContent=stageText();$('pomoCount').textContent='本次已完成 '+P.completed+' 个番茄';renderDots();}
  var f=fmt(T.remain);
  if(running)document.title=(brk?'休息中 ':'')+f+(brk?'':' 专注中')+' · '+baseTitle;
  else if(paused)document.title='⏸ '+f+' · '+baseTitle;
  else if(T.state==='done')document.title='✓ '+(pomo?'全部完成':'时间到')+' · '+baseTitle;
  else document.title=baseTitle;
  renderBanner();
  syncFocusMode();
  push3d();
}
function loop(){
  T.remain=(T.endAt-Date.now())/1000;
  if(T.remain<=0){T.remain=0;finish();return;}
  renderTimer();
}
function beginPhase(){
  T.total=(isPomo()?(P.phase==='focus'?settings.pomo.focus:settings.pomo.brk):settings.minutes)*60;
  T.remain=T.total;T.endAt=Date.now()+T.remain*1000;T.state='running';P.sw0=T.switches;
  clearInterval(T.tick);T.tick=setInterval(loop,250);renderTimer();
}
function start(){
  if(isPomo()){if(!readPomoAll())return;}
  else{if(!setMinutes(Number($('customMin').value)))return;}
  P={phase:'focus',round:1,completed:0,sw0:0};dotsKey='';
  T.switches=0;$('sessionSwitches').textContent='0';pending=null;hideDone();
  beginPhase();unlockAudio();
  ui.wantFocusMode=true;syncFocusMode();
  toast(isPomo()?'开始第 1 轮专注 '+settings.pomo.focus+' 分钟':'开始专注 '+settings.minutes+' 分钟');
}
function pauseResume(){
  if(T.state==='running'){T.remain=Math.max(0,(T.endAt-Date.now())/1000);clearInterval(T.tick);T.state='paused';toast('已暂停');}
  else if(T.state==='paused'){T.endAt=Date.now()+T.remain*1000;T.state='running';clearInterval(T.tick);T.tick=setInterval(loop,250);toast('已继续');}
  renderTimer();
}
function resetQuiet(){
  clearInterval(T.tick);T.state='idle';P={phase:'focus',round:1,completed:0,sw0:0};dotsKey='';
  T.total=idleTotal();T.remain=T.total;T.switches=0;$('sessionSwitches').textContent='0';pending=null;hideDone();ui.wantFocusMode=false;renderTimer();
}
function reset(){resetQuiet();toast('已重置');}
function finish(){
  if(isPomo()){phaseDone();return;}
  clearInterval(T.tick);T.state='done';T.remain=0;ui.wantFocusMode=false;
  pending={minutes:Math.round(T.total/60),source:'timer',switches:T.switches,note:''};
  renderTimer();showDone();
  if(settings.sound)chime();
}
function phaseDone(){
  clearInterval(T.tick);
  var n=settings.pomo.rounds;
  if(P.phase==='focus'){
    P.completed++;
    if(scene3d)scene3d.bloom();
    var rec={minutes:settings.pomo.focus,source:'pomo',switches:T.switches-P.sw0,note:'番茄 '+P.round+'/'+n};
    if(settings.sound)chime();
    if(settings.pomo.auto){addRecord({minutes:rec.minutes,goal:true,note:rec.note,source:'pomo',switches:rec.switches});}
    else{pending=rec;}
    if(P.round>=n){T.state='done';T.remain=0;ui.wantFocusMode=false;renderTimer();if(!settings.pomo.auto)showDone();toast('全部 '+n+' 轮完成'+(settings.pomo.auto?'，已记入今日':''));return;}
    P.phase='break';beginPhase();
    if(!settings.pomo.auto)showDone();
    toast('完成第 '+P.round+' 个番茄'+(settings.pomo.auto?'，已记入今日':'')+'，休息 '+settings.pomo.brk+' 分钟');
  }else{
    P.round++;P.phase='focus';if(settings.sound)chime();beginPhase();
    toast('休息结束，开始第 '+P.round+'/'+n+' 轮');
  }
}
function skip(){
  if(!isPomo()||(T.state!=='running'&&T.state!=='paused'))return;
  clearInterval(T.tick);var n=settings.pomo.rounds;
  if(P.phase==='focus'){
    if(P.round>=n){T.state='done';T.remain=0;ui.wantFocusMode=false;renderTimer();toast('已跳过，本次结束');return;}
    P.phase='break';beginPhase();toast('已跳过专注，休息 '+settings.pomo.brk+' 分钟');
  }else{
    P.round++;P.phase='focus';beginPhase();toast('已跳过休息，开始第 '+P.round+'/'+n+' 轮');
  }
}
function showDone(){
  if(!pending)return;
  $('doneMin').textContent=String(pending.minutes);$('doneNote').value='';$('doneGoal').checked=true;$('donePanel').hidden=false;fadeIn($('donePanel').querySelector('.modal-card'));
  if(typeof syncFocusMode==='function')syncFocusMode();
  $('btnDoneExit').focus();
}
function hideDone(){$('donePanel').hidden=true;if(typeof syncFocusMode==='function')syncFocusMode();}
function dismissDone(msg){
  pending=null;hideDone();if(!isPomo())resetQuiet();toast(msg);
}
$('btnStart').addEventListener('click',start);
$('btnPause').addEventListener('click',pauseResume);
$('btnSkip').addEventListener('click',skip);
$('btnReset').addEventListener('click',reset);
$('btnDismiss').addEventListener('click',function(){dismissDone('这段不记');});
$('btnDoneExit').addEventListener('click',function(){dismissDone('已退出记录弹窗，这段未记入');});
$('btnLog').addEventListener('click',function(){
  if(!pending)return;
  addRecord({minutes:pending.minutes,goal:$('doneGoal').checked,note:$('doneNote').value.trim()||pending.note||'',source:pending.source,switches:pending.switches});
  pending=null;hideDone();
  if(!isPomo())resetQuiet();
  toast('已记入今日');
});

/* ---------- 提示音（Web Audio 合成） ---------- */
var actx=null;
function getCtx(){if(!actx){var C=window.AudioContext||window.webkitAudioContext;if(!C)return null;try{actx=new C();}catch(e){return null;}}return actx;}
function unlockAudio(){if(!settings.sound)return;var c=getCtx();if(c&&c.state==='suspended'){c.resume().catch(function(){});}}
function chime(){
  var c=getCtx();if(!c)return;
  try{
    if(c.state==='suspended')c.resume().catch(function(){});
    var now=c.currentTime;[660,880,660].forEach(function(f,i){
      var o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.value=f;
      var t0=now+i*0.35;g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(0.12,t0+0.04);g.gain.exponentialRampToValueAtTime(0.0001,t0+0.6);
      o.connect(g);g.connect(c.destination);o.start(t0);o.stop(t0+0.65);
    });
  }catch(e){}
}

/* ---------- 防分心横幅 & 切屏 ---------- */
function counting(){return T.state==='running'&&(!isPomo()||P.phase==='focus');}
function renderBanner(){
  var on=(T.state==='running'||T.state==='paused')&&(!isPomo()||P.phase==='focus')&&!ui.exited;
  $('focusBanner').hidden=!on;if(!on)return;
  $('bannerTask').textContent=settings.task.trim()||'（未填写）';
  $('bannerTip').textContent=settings.tip.trim();
  $('bannerTags').textContent=settings.tags.length?settings.tags.join('、'):'（无）';
}
var switchesByDay=load(K.switches,{});if(!isObj(switchesByDay))switchesByDay={};
var wasHidden=false;
document.addEventListener('visibilitychange',function(){
  if(document.hidden){if(counting())wasHidden=true;return;}
  if(wasHidden){
    wasHidden=false;
    if(!counting())return;
    T.switches++;$('sessionSwitches').textContent=String(T.switches);
    var d=today();switchesByDay[d]=(switchesByDay[d]||0)+1;save(K.switches,switchesByDay);renderAll();
    loop();
    toast('回来了。本次第 '+T.switches+' 次切出去'+(settings.task.trim()?'，接着「'+settings.task.trim()+'」':''));
  }
});

/* ---------- 记录 ---------- */
var records=load(K.records,[]);if(!Array.isArray(records))records=[];
function normRec(r){
  if(!isObj(r)||typeof r.id!=='string'||!r.id||typeof r.date!=='string'||!DATE_RE.test(r.date)||typeof r.minutes!=='number'||!isFinite(r.minutes))return null;
  return {id:r.id.slice(0,40),date:r.date,time:typeof r.time==='string'?r.time.slice(0,5):'',ts:Number(r.ts)||0,minutes:Math.min(1440,Math.max(1,Math.round(r.minutes))),goal:!!r.goal,note:String(r.note==null?'':r.note).slice(0,LIM.note),source:SRC[r.source]?r.source:'manual',switches:Math.max(0,Math.round(Number(r.switches)||0))};
}
records=records.map(normRec).filter(Boolean);
function addRecord(o){
  var now=new Date();
  records.unshift({id:uid(),date:today(),time:pad(now.getHours())+':'+pad(now.getMinutes()),ts:now.getTime(),minutes:Math.max(1,Math.round(o.minutes)),goal:!!o.goal,note:String(o.note||'').slice(0,LIM.note),source:o.source,switches:o.switches||0});
  save(K.records,records);renderAll();
}

/* ---------- 今日核心任务 ---------- */
var tasksByDay=load(K.tasks,{});if(!isObj(tasksByDay))tasksByDay={};
function validTask(t){return isObj(t)&&typeof t.id==='string'&&!!t.id&&typeof t.title==='string'&&t.title.trim().length>0;}
Object.keys(tasksByDay).forEach(function(k){
  if(!DATE_RE.test(k)||!Array.isArray(tasksByDay[k])){delete tasksByDay[k];return;}
  tasksByDay[k]=tasksByDay[k].filter(validTask).slice(0,3).map(function(t){return {id:t.id.slice(0,40),title:t.title.trim().slice(0,LIM.title),done:!!t.done};});
});
function saveTasks(){save(K.tasks,tasksByDay);}
function todayTasks(){return tasksByDay[today()]||[];}
function renderTaskMeta(){
  var list=todayTasks();var full=list.length>=3;
  $('taskAdd').disabled=full;
  $('taskLimit').textContent=full?'已满 3 件。先完成或删除一件，才能再添加。':'今日 '+list.length+'/3';
  $('taskEmpty').hidden=list.length>0;
}
function renderTasks(){
  var ul=$('taskList');ul.innerHTML='';
  todayTasks().forEach(function(t){
    var li=document.createElement('li');li.className='task'+(t.done?' is-done':'');li.setAttribute('data-id',t.id);
    var lab=document.createElement('label');lab.className='task-main';
    var cb=document.createElement('input');cb.type='checkbox';cb.checked=t.done;cb.className='task-cb';cb.setAttribute('aria-label','完成：'+t.title);
    var sp=document.createElement('span');sp.className='task-title';sp.textContent=t.title;
    lab.appendChild(cb);lab.appendChild(sp);li.appendChild(lab);
    cb.addEventListener('change',function(){
      t.done=cb.checked;li.classList.toggle('is-done',t.done);
      if(t.done){li.classList.remove('pop');void li.offsetWidth;li.classList.add('pop');}
      saveTasks();renderStats();toast(t.done?'已完成：'+t.title:'已取消完成');
    });
    var foc=document.createElement('button');foc.type='button';foc.className='btn small task-focus';foc.textContent='设为当前专注';
    foc.addEventListener('click',function(){
      settings.task=t.title;saveSettings();$('focusTask').value=t.title;renderBanner();toast('当前专注：'+t.title);
    });
    var del=document.createElement('button');del.type='button';del.className='btn small task-del';del.textContent='删除';
    del.addEventListener('click',function(){
      var d=today();tasksByDay[d]=todayTasks().filter(function(x){return x.id!==t.id;});saveTasks();renderTasks();renderStats();toast('已删除任务');
    });
    li.appendChild(foc);li.appendChild(del);ul.appendChild(li);
  });
  renderTaskMeta();
}
function addTask(){
  var inp=$('taskInput');var v=inp.value.trim();
  if(todayTasks().length>=3){toast('今天最多 3 件核心任务，先完成或删除一件');return;}
  if(!v){toast('先写下任务');return;}
  var d=today();if(!tasksByDay[d])tasksByDay[d]=[];
  tasksByDay[d].push({id:uid(),title:v.slice(0,LIM.title),done:false});inp.value='';
  saveTasks();renderTasks();renderStats();toast('已添加任务');
}
$('taskForm').addEventListener('submit',function(e){e.preventDefault();addTask();});
$('taskInput').addEventListener('keydown',function(e){if(e.key==='Enter'&&todayTasks().length>=3){e.preventDefault();toast('今天最多 3 件核心任务，先完成或删除一件');}});

/* ---------- 统计 / 历史 / 7 天 ---------- */
function renderStats(){
  var d=today();var td=records.filter(function(r){return r.date===d;});
  $('statCount').textContent=String(td.length);
  $('statMinutes').textContent=String(td.reduce(function(a,r){return a+r.minutes;},0));
  $('statPomo').textContent=String(td.filter(function(r){return r.source==='pomo';}).length);
  var tl=todayTasks();$('statTasks').textContent=tl.filter(function(t){return t.done;}).length+'/'+tl.length;
  $('statSwitches').textContent=String(switchesByDay[d]||0);
  $('statChecked').textContent=td.length?'已打卡':'未打卡';
}
function renderHistory(){
  var ul=$('historyList');ul.innerHTML='';
  var list=records.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,60);
  $('historyEmpty').hidden=list.length>0;
  list.forEach(function(r){
    var li=document.createElement('li');li.setAttribute('data-id',r.id);
    var main=document.createElement('div');main.className='h-main';
    var top=document.createElement('div');
    top.appendChild(document.createTextNode(r.date+' '+(r.time||'')+' · '+r.minutes+' 分钟 · '+(SRC[r.source]||'手动')+' '));
    var bd=document.createElement('span');bd.className='badge'+(r.goal?'':' no');bd.textContent=r.goal?'无短视频/游戏':'未达成';top.appendChild(bd);
    main.appendChild(top);
    if(r.note){var n=document.createElement('div');n.className='h-note';n.textContent=r.note;main.appendChild(n);}
    li.appendChild(main);
    var del=document.createElement('button');del.type='button';del.className='h-del';del.textContent='删除';
    del.addEventListener('click',function(){records=records.filter(function(x){return x.id!==r.id;});save(K.records,records);renderAll();toast('已删除一条');});
    li.appendChild(del);ul.appendChild(li);
  });
}

var selectedDay=today();
var NS='http://www.w3.org/2000/svg';
function svgEl(name,attrs){var e=document.createElementNS(NS,name);Object.keys(attrs||{}).forEach(function(k){e.setAttribute(k,attrs[k]);});return e;}
function level(m){return m<=0?0:m<30?1:m<90?2:3;}
function weekData(){
  var out=[];var now=new Date();now.setHours(12,0,0,0);
  for(var i=6;i>=0;i--){
    var d=new Date(now.getTime());d.setDate(d.getDate()-i);var k=dkey(d);
    var recs=records.filter(function(r){return r.date===k;});
    out.push({date:k,label:k.slice(5),wd:WD[d.getDay()],minutes:recs.reduce(function(a,r){return a+r.minutes;},0),count:recs.length,recs:recs});
  }
  return out;
}
var weekCache=[];
function renderWeek(){
  weekCache=weekData();
  if(!weekCache.some(function(d){return d.date===selectedDay;}))selectedDay=today();
  var svg=$('weekChart');svg.innerHTML='';
  var max=Math.max(60,Math.max.apply(null,weekCache.map(function(d){return d.minutes;})));
  svg.appendChild(svgEl('line',{x1:6,x2:344,y1:130,y2:130,class:'axis'}));
  weekCache.forEach(function(d,i){
    var cx=25+i*50;var h=d.minutes>0?Math.max(4,Math.round(d.minutes/max*88)):0;
    var g=svgEl('g',{class:'bar-g','data-date':d.date,tabindex:'0',role:'button','aria-label':d.label+' '+d.wd+' '+d.minutes+' 分钟 '+d.count+' 次专注'});
    var t=svgEl('title',{});t.textContent=d.label+' '+d.wd+'：'+d.minutes+' 分钟，'+d.count+' 次专注';g.appendChild(t);
    g.appendChild(svgEl('rect',{x:cx-24,y:0,width:48,height:170,class:'hit'}));
    g.appendChild(svgEl('rect',{x:cx-15,y:130-(h||2),width:30,height:h||2,rx:4,class:'bar'+(h?'':' zero')}));
    var v=svgEl('text',{x:cx,y:130-(h||2)-6,'text-anchor':'middle',class:'svg-v'});v.textContent=String(d.minutes);g.appendChild(v);
    var l=svgEl('text',{x:cx,y:150,'text-anchor':'middle',class:'svg-l'+(d.date===today()?' today':'')});l.textContent=d.label;g.appendChild(l);
    var w=svgEl('text',{x:cx,y:165,'text-anchor':'middle',class:'svg-w'});w.textContent=d.date===today()?'今天':d.wd;g.appendChild(w);
    g.addEventListener('click',function(){selectDay(d.date);});
    g.addEventListener('mouseenter',function(){selectDay(d.date);});
    g.addEventListener('focus',function(){selectDay(d.date);});
    g.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();selectDay(d.date);}});
    svg.appendChild(g);
  });
  var row=$('heatRow');row.innerHTML='';
  weekCache.forEach(function(d){
    var b=document.createElement('button');b.type='button';b.className='heat h'+level(d.minutes);b.setAttribute('data-date',d.date);
    b.title=d.label+' '+d.wd+'：'+d.minutes+' 分钟，'+d.count+' 次专注';
    var a=document.createElement('span');a.className='hd';a.textContent=d.label;
    var c=document.createElement('span');c.className='hm';c.textContent=d.minutes+' 分';
    b.appendChild(a);b.appendChild(c);
    b.addEventListener('click',function(){selectDay(d.date);});
    b.addEventListener('mouseenter',function(){selectDay(d.date);});
    row.appendChild(b);
  });
  updateSelection();
}
function updateSelection(){
  Array.prototype.forEach.call(document.querySelectorAll('[data-date]'),function(e){
    var on=e.getAttribute('data-date')===selectedDay;e.classList.toggle('sel',on);
    if(e.tagName==='BUTTON')e.setAttribute('aria-pressed',on?'true':'false');
  });
  var d=weekCache.filter(function(x){return x.date===selectedDay;})[0];if(!d)return;
  var box=$('dayDetail');box.innerHTML='';
  var h=document.createElement('div');h.className='dd-head';
  var sw=switchesByDay[d.date]||0;
  h.textContent=d.label+'（'+(d.date===today()?'今天':d.wd)+'）：共 '+d.minutes+' 分钟 · '+d.count+' 次专注'+(sw?' · 切屏 '+sw+' 次':'');
  box.appendChild(h);
  if(!d.recs.length){var e=document.createElement('div');e.className='muted';e.textContent='这天没有记录。';box.appendChild(e);}
  else{
    var ul=document.createElement('ul');ul.className='dd-list';
    d.recs.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0);}).forEach(function(r){
      var li=document.createElement('li');li.textContent=(r.time||'')+' · '+r.minutes+' 分钟 · '+(SRC[r.source]||'手动')+' · '+(r.goal?'无短视频/游戏':'未达成')+(r.note?' · '+r.note:'');ul.appendChild(li);
    });
    box.appendChild(ul);
  }
}
function selectDay(date){if(selectedDay===date)return;selectedDay=date;updateSelection();}
function renderAll(){renderStats();renderHistory();renderWeek();renderDesk();}

$('manualForm').addEventListener('submit',function(e){
  e.preventDefault();var m=Math.round(Number($('mMin').value));
  if(!(m>=1&&m<=600)){toast('请输入 1–600 之间的分钟数');$('mMin').value=lastMMin;hideHint($('mMin'));return;}
  lastMMin=m;
  addRecord({minutes:m,goal:$('mGoal').checked,note:$('mNote').value.trim(),source:'manual'});
  $('mNote').value='';toast('打卡成功');
});

/* ---------- 导出 / 导入 / 清空 ---------- */
$('btnExport').addEventListener('click',function(){
  var data={app:'focus-kit',version:3,prefs:{view:settings.view},exportedAt:new Date().toISOString(),records:records,switches:switchesByDay,tasks:tasksByDay};
  var blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='专注记录_'+today()+'.json';
  document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},0);
  toast('已导出 JSON');
});
function parseImport(text){
  var d=JSON.parse(text);var out={records:null,tasks:null,switches:null,prefs:null};
  if(Array.isArray(d)){out.records=d;}
  else if(isObj(d)){
    if(d.app!==undefined&&d.app!=='focus-kit')throw new Error('app');
    if(d.records!==undefined){if(!Array.isArray(d.records))throw new Error('records');out.records=d.records;}
    if(d.tasks!==undefined){if(!isObj(d.tasks))throw new Error('tasks');out.tasks=d.tasks;}
    if(d.switches!==undefined){if(!isObj(d.switches))throw new Error('switches');out.switches=d.switches;}
    if(isObj(d.prefs))out.prefs=d.prefs;
    if(out.records===null&&out.tasks===null)throw new Error('empty');
  }else throw new Error('type');
  return out;
}
$('importFile').addEventListener('change',function(e){
  var f=e.target.files&&e.target.files[0];if(!f)return;
  if(f.size>2*1024*1024){toast('导入失败：文件太大');e.target.value='';return;}
  var rd=new FileReader();
  rd.onload=function(){
    try{
      var imp=parseImport(String(rd.result));
      var ids={};records.forEach(function(r){ids[r.id]=1;});var added=0,tAdded=0;
      (imp.records||[]).map(normRec).filter(Boolean).forEach(function(r){if(!ids[r.id]){records.push(r);ids[r.id]=1;added++;}});
      if(imp.switches){Object.keys(imp.switches).forEach(function(k){var v=Number(imp.switches[k]);if(DATE_RE.test(k)&&isFinite(v))switchesByDay[k]=Math.max(switchesByDay[k]||0,v);});save(K.switches,switchesByDay);}
      if(imp.tasks){
        Object.keys(imp.tasks).forEach(function(k){
          if(!DATE_RE.test(k)||!Array.isArray(imp.tasks[k]))return;
          var cur=tasksByDay[k]||[];var tid={};cur.forEach(function(t){tid[t.id]=1;});
          imp.tasks[k].filter(validTask).forEach(function(t){
            if(cur.length>=3||tid[t.id])return;
            cur.push({id:t.id.slice(0,40),title:t.title.trim().slice(0,LIM.title),done:!!t.done});tid[t.id]=1;tAdded++;
          });
          if(cur.length)tasksByDay[k]=cur;
        });
        saveTasks();
      }
      if(imp.prefs&&(imp.prefs.view==='3d'||imp.prefs.view==='ring')&&imp.prefs.view!==settings.view){settings.view=imp.prefs.view;saveSettings();syncView();}
      save(K.records,records);renderAll();renderTasks();toast('导入完成，新增 '+added+' 条记录、'+tAdded+' 个任务');
    }catch(err){toast('导入失败：文件格式不对');}
    e.target.value='';
  };
  rd.onerror=function(){toast('读取文件失败');e.target.value='';};
  rd.readAsText(f);
});
$('btnClear').addEventListener('click',function(){
  if(!records.length&&!Object.keys(switchesByDay).length&&!Object.keys(tasksByDay).length){toast('没有可清空的记录');return;}
  openConfirm('确定清空全部打卡记录、切屏统计和核心任务吗？',function(){
    openConfirm('再确认一次：清空后无法恢复（可先导出 JSON 备份）。',function(){
      records=[];switchesByDay={};tasksByDay={};save(K.records,records);save(K.switches,switchesByDay);saveTasks();renderAll();renderTasks();toast('已清空');
    });
  });
});

/* ---------- 数字范围即时提示 ---------- */
var lastMMin=30;
function hintFor(inp){
  var lab=inp.closest('label')||inp.parentNode;var h=lab.nextElementSibling;
  if(!h||!h.classList.contains('range-hint')){h=document.createElement('p');h.className='range-hint';h.setAttribute('role','status');h.hidden=true;lab.parentNode.insertBefore(h,lab.nextSibling);}
  return h;
}
function hideHint(inp){var h=hintFor(inp);h.hidden=true;inp.removeAttribute('aria-invalid');}
function rangeGuard(id,lo,hi,noun){
  var inp=$(id);
  inp.addEventListener('input',function(){
    var raw=inp.value,v=Number(raw);
    var bad=raw===''?inp.validity.badInput:!(v>=lo&&v<=hi);
    var h=hintFor(inp);
    if(bad){h.textContent='请输入 '+lo+'–'+hi+' 之间的'+noun;h.hidden=false;inp.setAttribute('aria-invalid','true');}
    else{h.hidden=true;inp.removeAttribute('aria-invalid');}
  });
  inp.addEventListener('keydown',function(e){if(e.key==='Enter'&&id!=='mMin'){e.preventDefault();inp.blur();}});
}
rangeGuard('customMin',1,180,'分钟数');rangeGuard('pFocus',1,180,'专注分钟数');rangeGuard('pBreak',1,60,'休息分钟数');rangeGuard('pRounds',1,12,'目标轮数');rangeGuard('mMin',1,600,'分钟数');
$('mMin').addEventListener('change',function(){
  var inp=$('mMin');var v=Math.round(Number(inp.value));
  if(!(v>=1&&v<=600)){toast('请输入 1–600 之间的分钟数');inp.value=lastMMin;hideHint(inp);return;}
  inp.value=v;lastMMin=v;hideHint(inp);
});
['customMin','pFocus','pBreak','pRounds'].forEach(function(id){$(id).addEventListener('change',function(){var v=Number($(id).value);if(v>=1)hideHint($(id));});});

/* 跨天刷新 */
var lastDay=today();setInterval(function(){if(today()!==lastDay){lastDay=today();selectedDay=today();renderAll();renderTasks();}},60000);

/* ---------- 3D 专注景物 ---------- */
function ensureScene(){
  if(scene3d||!window.Focus3D)return;
  try{scene3d=window.Focus3D.create($('focusCanvas'),{theme:document.documentElement.getAttribute('data-theme'),badge:$('staticBadge'),onReset:function(){markCam('all');}});}catch(e){scene3d=null;}
}
function markCam(name){Array.prototype.forEach.call(document.querySelectorAll('.cam-btn'),function(b){var on=b.getAttribute('data-cam')===name;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on?'true':'false');});}
function syncView(){
  var v3=settings.view==='3d';
  var card=document.querySelector('.timer-card');card.classList.toggle('view-3d',v3);card.classList.toggle('view-ring',!v3);
  $('view3d').classList.toggle('active',v3);$('view3d').setAttribute('aria-pressed',v3?'true':'false');
  $('viewRing').classList.toggle('active',!v3);$('viewRing').setAttribute('aria-pressed',v3?'false':'true');
  $('scene3d').hidden=!v3;$('sceneCtl').hidden=!v3;
  if(v3)ensureScene();
  if(scene3d){scene3d.setActive(v3);push3d();}
}
function setView(v){if(settings.view===v)return;settings.view=v;saveSettings();syncView();fadeIn(v==='3d'?$('scene3d'):document.querySelector('.ring-wrap'));toast(v==='3d'?'已切到 3D 专注景物':'已切到纯环视图');}
function push3d(){
  if(!scene3d)return;
  var pomo=isPomo(),act=T.state==='running'||T.state==='paused';
  var p=T.state==='idle'?0:T.state==='done'?1:(T.total>0?1-T.remain/T.total:0);
  var brk=pomo&&P.phase==='break'&&act;
  var g=T.state==='idle'?0:T.state==='done'?1:(brk?1:p);
  scene3d.update({progress:p,growth:g,phase:T.state==='done'?'done':act?(brk?'break':'focus'):'idle',running:T.state==='running',active:act});
}
$('view3d').addEventListener('click',function(){setView('3d');});
$('viewRing').addEventListener('click',function(){setView('ring');});
Array.prototype.forEach.call(document.querySelectorAll('.cam-btn'),function(b){b.addEventListener('click',function(){var n=b.getAttribute('data-cam');if(scene3d)scene3d.focusView(n);markCam(n);});});
$('camReset').addEventListener('click',function(){if(scene3d)scene3d.resetView();markCam('all');toast('视角已重置');});
$('focusCanvas').addEventListener('pointerdown',function(){markCam('');});

/* ---------- 3D 专注书桌馆 ---------- */
function deskStats(){
  var keys=[],now=Date.now();for(var i=6;i>=0;i--)keys.push(dkey(new Date(now-i*864e5)));
  var mins=0,pomo=0,count=0,plain=0;
  records.forEach(function(r){if(keys.indexOf(r.date)<0)return;var m=Math.max(0,+r.minutes||0);mins+=m;count++;if(r.source==='pomo')pomo++;else plain+=m;});
  var items=pomo+Math.floor(plain/25);
  return {keys:keys,minutes:mins,pomo:pomo,count:count,items:items,plants:Math.ceil(items/2),books:Math.floor(items/2),range:keys[0].slice(5)+' ~ '+keys[6].slice(5)};
}
function renderDesk(){
  var d=deskStats();
  var sub=$('deskSub');if(sub)sub.textContent='本周 '+d.minutes+' 分钟 · 完成 '+d.pomo+' 轮番茄 · 桌面已生长 '+d.plants+' 株植物 / 叠 '+d.books+' 本书'+(d.items>16?'（共 '+d.items+' 件，桌面摆 16 件）':'');
  if(desk3d)desk3d.setData(d);
}
function initDesk(){
  if(desk3d||!window.Focus3D||!window.Focus3D.createDesk)return;
  try{desk3d=window.Focus3D.createDesk($('deskCanvas'),{theme:document.documentElement.getAttribute('data-theme'),badge:$('deskBadge'),onReset:function(){toast('书桌视角已重置');}});}catch(e){desk3d=null;}
  renderDesk();
}
function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
function exportCard(){
  if(!desk3d){toast('3D 书桌还没准备好');return;}
  var d=deskStats(),dark=document.documentElement.getAttribute('data-theme')==='dark';
  var C=dark?{bg:'#171b23',panel:'#232936',line:'#39414f',text:'#eef1f5',muted:'#b9c0cc',accent:'#7cc4ad'}:{bg:'#f6f3ec',panel:'#ffffff',line:'#ddd6c8',text:'#1f2328',muted:'#595d66',accent:'#2f5f53'};
  var W=1200,H=750,c=document.createElement('canvas');c.width=W;c.height=H;var g=c.getContext('2d');
  var F='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",sans-serif';
  g.fillStyle=C.bg;g.fillRect(0,0,W,H);
  g.fillStyle=C.text;g.font='700 40px '+F;g.textBaseline='middle';g.fillText('专注书桌馆 · 本周成就',48,56);
  g.fillStyle=C.muted;g.font='500 26px '+F;g.textAlign='right';g.fillText(d.range,W-48,58);g.textAlign='left';
  var img=desk3d.snapshot(1104,480);
  g.save();rr(g,48,104,1104,480,22);g.clip();g.drawImage(img,48,104,1104,480);g.restore();
  g.strokeStyle=C.line;g.lineWidth=3;rr(g,48,104,1104,480,22);g.stroke();
  var cells=[['本周专注',d.minutes+' 分钟'],['完成番茄',d.pomo+' 轮'],['专注次数',d.count+' 次'],['桌面藏品',d.plants+' 株植物 · '+d.books+' 本书']];
  var cw=(1104-3*16)/4;
  cells.forEach(function(k,i){var x=48+i*(cw+16),y=604;g.fillStyle=C.panel;rr(g,x,y,cw,110,16);g.fill();g.strokeStyle=C.line;g.lineWidth=2;g.stroke();
    g.fillStyle=C.muted;g.font='500 22px '+F;g.fillText(k[0],x+22,y+32);g.fillStyle=i===3?C.text:C.accent;g.font=(i===3?'700 26px ':'700 34px ')+F;g.fillText(k[1],x+22,y+76,cw-40);});
  var name='focus-desk-'+today()+'.png';
  var done=function(url,rev){var a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();if(rev)setTimeout(function(){URL.revokeObjectURL(url);},4000);toast('已导出高清成就卡片 PNG');};
  if(c.toBlob)c.toBlob(function(b){if(b)done(URL.createObjectURL(b),true);else done(c.toDataURL('image/png'),false);},'image/png');else done(c.toDataURL('image/png'),false);
}
$('deskReset').addEventListener('click',function(){if(desk3d)desk3d.resetView();toast('书桌视角已重置');});
$('deskExport').addEventListener('click',exportCard);

/* ---------- 退出 / 专注模式 / 弹窗 / Esc ---------- */
function canFocusMode(){return (T.state==='running'||T.state==='paused')&&(!isPomo()||P.phase==='focus');}
function syncFocusMode(){
  var on=ui.wantFocusMode&&canFocusMode()&&!ui.exited&&$('donePanel').hidden&&$('confirmPanel').hidden;
  $('focusMode').hidden=!on;
  document.body.classList.toggle('in-focus-mode',on);
  if($('btnFocusMode'))$('btnFocusMode').disabled=!canFocusMode();
  if(!on)return;
  $('fmTask').textContent=settings.task.trim()||'（未填写）';
  $('fmTip').textContent=settings.tip.trim();
  $('fmTags').textContent=settings.tags.length?settings.tags.join('、'):'（无）';
  $('fmTime').textContent=fmt(T.remain);
  $('fmState').textContent=$('timerState').textContent;
  $('fmPause').textContent=T.state==='paused'?'继续':'暂停';
  $('fmSwitches').textContent=String(T.switches);
}
function enterFocusMode(){
  if(!canFocusMode()){toast('请先开始专注，再进入专注模式');return;}
  ui.wantFocusMode=true;syncFocusMode();renderBanner();
  if(!$('focusMode').hidden)$('btnFocusExit').focus();
  toast('已进入专注模式');
}
function exitFocusMode(){
  if(!ui.wantFocusMode&&$('focusMode').hidden)return;
  ui.wantFocusMode=false;syncFocusMode();
  toast('已退出专注模式，计时仍在继续');
}
function exitCurrentFocus(){
  if(!canFocusMode()){toast('当前没有进行中的专注');return;}
  resetQuiet();
  toast('已退出当前专注，计时已停止');
}
function tryCloseTab(){try{window.close();}catch(e){}}
function showExited(){
  ui.exited=true;ui.wantFocusMode=false;
  closeConfirm(false,true);
  document.body.classList.add('is-exited');
  $('exitedScreen').hidden=false;
  syncFocusMode();renderBanner();
  $('btnReenter').focus();
  toast('已退出。浏览器未能关闭标签页，可重新进入');
}
function reenterApp(){
  ui.exited=false;
  document.body.classList.remove('is-exited');
  $('exitedScreen').hidden=true;
  renderTimer();renderBanner();
  if(pending)showDone();
  $('btnExit').focus();
  toast('已重新进入，本地打卡数据仍在');
}
function exitApp(){
  if(ui.exited){
    tryCloseTab();
    toast('仍无法关闭标签页，可点「重新进入」');
    return;
  }
  tryCloseTab();
  if(window.closed)return;
  showExited();
}
function openConfirm(msg,onOk){
  ui.confirmCb=onOk;
  $('confirmMsg').textContent=msg;
  $('confirmPanel').hidden=false;
  syncFocusMode();
  $('btnConfirmExit').focus();
}
function closeConfirm(ok,silent){
  var cb=ui.confirmCb;ui.confirmCb=null;
  $('confirmPanel').hidden=true;
  syncFocusMode();
  if(ok&&cb){cb();return;}
  if(!silent)toast('已退出确认弹窗');
}
function topOverlay(){
  if(!$('exitedScreen').hidden)return 'exited';
  if(!$('confirmPanel').hidden)return 'confirm';
  if(!$('donePanel').hidden)return 'done';
  if(!$('focusMode').hidden)return 'focus';
  return 'page';
}
function handleEsc(e){
  if(e.key!=='Escape'||e.isComposing)return;
  e.preventDefault();
  var layer=topOverlay();
  if(layer==='confirm'){closeConfirm(false);return;}
  if(layer==='done'){dismissDone('已退出记录弹窗，这段未记入');return;}
  if(layer==='focus'){exitFocusMode();return;}
  if(layer==='exited'){toast('当前已退出，可点「重新进入」');return;}
  if(canFocusMode()){exitCurrentFocus();return;}
  var tag=e.target&&e.target.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
  exitApp();
}
$('btnExit').addEventListener('click',exitApp);
$('btnExitedExit').addEventListener('click',exitApp);
$('btnReenter').addEventListener('click',reenterApp);
$('btnFocusMode').addEventListener('click',enterFocusMode);
$('btnBannerFocus').addEventListener('click',enterFocusMode);
$('btnBannerExit').addEventListener('click',exitCurrentFocus);
$('btnFocusExit').addEventListener('click',exitFocusMode);
$('btnFocusExitBottom').addEventListener('click',exitFocusMode);
$('fmPause').addEventListener('click',pauseResume);
$('btnConfirmExit').addEventListener('click',function(){closeConfirm(false);});
$('btnConfirmCancel').addEventListener('click',function(){closeConfirm(false);});
$('btnConfirmOk').addEventListener('click',function(){closeConfirm(true);});
Array.prototype.forEach.call(document.querySelectorAll('[data-close]'),function(el){
  el.addEventListener('click',function(){
    var k=el.getAttribute('data-close');
    if(k==='confirm')closeConfirm(false);
    else if(k==='done')dismissDone('已退出记录弹窗，这段未记入');
  });
});
document.addEventListener('keydown',handleEsc);

syncCfg();renderTags();renderTimer();renderAll();renderTasks();syncView();initDesk();
})();
