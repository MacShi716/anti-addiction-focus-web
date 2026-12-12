(function(){
'use strict';
var K={theme:'fk.theme',settings:'fk.settings',records:'fk.records',switches:'fk.switches'};
var DEFAULT_TIP='先把这一段做完，想刷的等会儿再说。';
var DEFAULT_TAGS=['短视频','游戏'];
var $=function(id){return document.getElementById(id);};
var CIRC=2*Math.PI*52;

function load(key,fb){try{var v=localStorage.getItem(key);return v==null?fb:JSON.parse(v);}catch(e){return fb;}}
function save(key,v){try{localStorage.setItem(key,JSON.stringify(v));}catch(e){toast('保存失败：浏览器存储不可用');}}
function pad(n){return (n<10?'0':'')+n;}
function today(){var d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function fmt(sec){sec=Math.max(0,Math.ceil(sec));var m=Math.floor(sec/60),s=sec%60;return pad(m)+':'+pad(s);}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}

var toastTimer=null;
function toast(msg){var t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.hidden=true;},2600);}

/* ---------- 主题 ---------- */
function applyTheme(t){document.documentElement.setAttribute('data-theme',t);var b=$('themeToggle');b.setAttribute('aria-checked',t==='dark'?'true':'false');}
applyTheme(document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light');
$('themeToggle').addEventListener('click',function(){
  var next=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';
  applyTheme(next);try{localStorage.setItem(K.theme,next);}catch(e){}
});

/* ---------- 设置（事项/提示语/标签/声音） ---------- */
var settings=load(K.settings,null);
if(!settings||typeof settings!=='object')settings={};
if(typeof settings.task!=='string')settings.task='';
if(typeof settings.tip!=='string')settings.tip=DEFAULT_TIP;
if(!Array.isArray(settings.tags))settings.tags=DEFAULT_TAGS.slice();
if(typeof settings.sound!=='boolean')settings.sound=true;
if(typeof settings.minutes!=='number'||settings.minutes<1||settings.minutes>180)settings.minutes=25;
function saveSettings(){save(K.settings,settings);}

$('focusTask').value=settings.task;
$('focusTip').value=settings.tip;
$('soundToggle').checked=settings.sound;
$('focusTask').addEventListener('input',function(e){settings.task=e.target.value;saveSettings();renderBanner();});
$('focusTip').addEventListener('input',function(e){settings.tip=e.target.value;saveSettings();renderBanner();});
$('soundToggle').addEventListener('change',function(e){settings.sound=e.target.checked;saveSettings();});

function renderTags(){
  var ul=$('tagList');ul.innerHTML='';
  settings.tags.forEach(function(tag,i){
    var li=document.createElement('li');var sp=document.createElement('span');sp.textContent=tag;li.appendChild(sp);
    var b=document.createElement('button');b.type='button';b.textContent='×';b.setAttribute('aria-label','删除 '+tag);b.className='tag-del';
    b.addEventListener('click',function(){settings.tags.splice(i,1);saveSettings();renderTags();renderBanner();});
    li.appendChild(b);ul.appendChild(li);
  });
}
function addTag(){
  var inp=$('tagInput');var v=inp.value.trim();if(!v)return;
  if(settings.tags.indexOf(v)!==-1){toast('已经有「'+v+'」了');return;}
  if(settings.tags.length>=20){toast('最多 20 个');return;}
  settings.tags.push(v);inp.value='';saveSettings();renderTags();renderBanner();
}
$('tagAdd').addEventListener('click',addTag);
$('tagInput').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();addTag();}});

/* ---------- 倒计时 ---------- */
var T={state:'idle',total:settings.minutes*60,remain:settings.minutes*60,endAt:0,tick:null,switches:0};
var baseTitle='专注小工具';
var ring=$('ringFg');ring.style.strokeDasharray=String(CIRC);

function setMinutes(m){
  m=Math.round(Number(m));if(!(m>=1&&m<=180)){toast('请输入 1–180 之间的分钟数');$('customMin').value=settings.minutes;return false;}
  settings.minutes=m;saveSettings();$('customMin').value=m;
  if(T.state==='idle'||T.state==='done'){T.total=m*60;T.remain=T.total;T.state='idle';hideDone();}
  renderTimer();return true;
}
$('presets').addEventListener('click',function(e){var b=e.target.closest('[data-min]');if(b&&!b.disabled)setMinutes(b.getAttribute('data-min'));});
$('customMin').value=settings.minutes;
$('customMin').addEventListener('change',function(e){setMinutes(e.target.value);});

function renderTimer(){
  $('timeLeft').textContent=fmt(T.remain);
  var p=T.total>0?T.remain/T.total:0;ring.style.strokeDashoffset=String(CIRC*(1-p));
  var labels={idle:'未开始',running:'专注中',paused:'已暂停',done:'完成'};
  $('timerState').textContent=labels[T.state];
  var running=T.state==='running',paused=T.state==='paused';
  $('btnStart').disabled=running||paused;
  $('btnPause').disabled=!(running||paused);
  $('btnPause').textContent=paused?'继续':'暂停';
  $('btnReset').disabled=T.state==='idle'&&T.remain===T.total;
  $('customMin').disabled=running||paused;
  Array.prototype.forEach.call(document.querySelectorAll('#presets .chip'),function(c){
    c.disabled=running||paused;c.classList.toggle('active',Number(c.getAttribute('data-min'))===settings.minutes);
  });
  document.querySelector('.timer-card').classList.toggle('finished',T.state==='done');
  if(running)document.title=fmt(T.remain)+' 专注中 · '+baseTitle;
  else if(paused)document.title='⏸ '+fmt(T.remain)+' · '+baseTitle;
  else if(T.state==='done')document.title='✓ 时间到 · '+baseTitle;
  else document.title=baseTitle;
  renderBanner();
}
function loop(){
  T.remain=(T.endAt-Date.now())/1000;
  if(T.remain<=0){T.remain=0;finish();return;}
  renderTimer();
}
function start(){
  var m=Number($('customMin').value);if(!setMinutes(m))return;
  T.total=settings.minutes*60;T.remain=T.total;T.switches=0;$('sessionSwitches').textContent='0';
  T.endAt=Date.now()+T.remain*1000;T.state='running';hideDone();
  clearInterval(T.tick);T.tick=setInterval(loop,250);renderTimer();
  unlockAudio();
}
function pauseResume(){
  if(T.state==='running'){T.remain=Math.max(0,(T.endAt-Date.now())/1000);clearInterval(T.tick);T.state='paused';}
  else if(T.state==='paused'){T.endAt=Date.now()+T.remain*1000;T.state='running';clearInterval(T.tick);T.tick=setInterval(loop,250);}
  renderTimer();
}
function reset(){clearInterval(T.tick);T.state='idle';T.total=settings.minutes*60;T.remain=T.total;T.switches=0;$('sessionSwitches').textContent='0';hideDone();renderTimer();}
function finish(){
  clearInterval(T.tick);T.state='done';T.remain=0;renderTimer();
  $('doneMin').textContent=String(Math.round(T.total/60));$('doneNote').value='';$('doneGoal').checked=true;$('donePanel').hidden=false;
  if(settings.sound)chime();
}
function hideDone(){$('donePanel').hidden=true;}
$('btnStart').addEventListener('click',start);
$('btnPause').addEventListener('click',pauseResume);
$('btnReset').addEventListener('click',reset);
$('btnDismiss').addEventListener('click',function(){reset();});
$('btnLog').addEventListener('click',function(){
  addRecord({minutes:Math.round(T.total/60),goal:$('doneGoal').checked,note:$('doneNote').value.trim(),source:'timer',switches:T.switches});
  toast('已记入今日');reset();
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
function renderBanner(){
  var on=T.state==='running'||T.state==='paused';
  $('focusBanner').hidden=!on;if(!on)return;
  $('bannerTask').textContent=settings.task.trim()||'（未填写）';
  $('bannerTip').textContent=settings.tip.trim();
  $('bannerTags').textContent=settings.tags.length?settings.tags.join('、'):'（无）';
}
var switchesByDay=load(K.switches,{});if(!switchesByDay||typeof switchesByDay!=='object'||Array.isArray(switchesByDay))switchesByDay={};
var wasHidden=false;
document.addEventListener('visibilitychange',function(){
  if(T.state!=='running')return;
  if(document.hidden){wasHidden=true;return;}
  if(wasHidden){
    wasHidden=false;T.switches++;$('sessionSwitches').textContent=String(T.switches);
    var d=today();switchesByDay[d]=(switchesByDay[d]||0)+1;save(K.switches,switchesByDay);renderStats();
    if(T.state==='running')loop();
    toast('回来了。本次第 '+T.switches+' 次切出去'+(settings.task.trim()?'，接着「'+settings.task.trim()+'」':''));
  }
});

/* ---------- 记录 ---------- */
var records=load(K.records,[]);if(!Array.isArray(records))records=[];
function validRec(r){return r&&typeof r==='object'&&typeof r.id==='string'&&typeof r.date==='string'&&typeof r.minutes==='number'&&isFinite(r.minutes);}
records=records.filter(validRec);
function addRecord(o){
  var now=new Date();
  records.unshift({id:uid(),date:today(),time:pad(now.getHours())+':'+pad(now.getMinutes()),ts:now.getTime(),minutes:Math.max(1,Math.round(o.minutes)),goal:!!o.goal,note:String(o.note||'').slice(0,60),source:o.source,switches:o.switches||0});
  save(K.records,records);renderAll();
}
function renderStats(){
  var d=today();var td=records.filter(function(r){return r.date===d;});
  $('statCount').textContent=String(td.length);
  $('statMinutes').textContent=String(td.reduce(function(a,r){return a+r.minutes;},0));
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
    top.appendChild(document.createTextNode(r.date+' '+(r.time||'')+' · '+r.minutes+' 分钟 · '+(r.source==='timer'?'倒计时':'手动')+' '));
    var bd=document.createElement('span');bd.className='badge'+(r.goal?'':' no');bd.textContent=r.goal?'无短视频/游戏':'未达成';top.appendChild(bd);
    main.appendChild(top);
    if(r.note){var n=document.createElement('div');n.className='h-note';n.textContent=r.note;main.appendChild(n);}
    li.appendChild(main);
    var del=document.createElement('button');del.type='button';del.className='h-del';del.textContent='删除';
    del.addEventListener('click',function(){records=records.filter(function(x){return x.id!==r.id;});save(K.records,records);renderAll();toast('已删除一条');});
    li.appendChild(del);ul.appendChild(li);
  });
}
function renderAll(){renderStats();renderHistory();}

$('manualForm').addEventListener('submit',function(e){
  e.preventDefault();var m=Math.round(Number($('mMin').value));
  if(!(m>=1&&m<=720)){toast('分钟数要在 1–720 之间');return;}
  addRecord({minutes:m,goal:$('mGoal').checked,note:$('mNote').value.trim(),source:'manual'});
  $('mNote').value='';toast('打卡成功');
});

$('btnExport').addEventListener('click',function(){
  var data={app:'focus-kit',version:1,exportedAt:new Date().toISOString(),records:records,switches:switchesByDay};
  var blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='专注记录_'+today()+'.json';
  document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},0);
});
$('importFile').addEventListener('change',function(e){
  var f=e.target.files&&e.target.files[0];if(!f)return;
  var rd=new FileReader();
  rd.onload=function(){
    try{
      var d=JSON.parse(String(rd.result));var arr=Array.isArray(d)?d:d&&d.records;
      if(!Array.isArray(arr))throw new Error('bad');
      var ids={};records.forEach(function(r){ids[r.id]=1;});var added=0;
      arr.filter(validRec).forEach(function(r){if(!ids[r.id]){records.push(r);ids[r.id]=1;added++;}});
      if(d&&d.switches&&typeof d.switches==='object'&&!Array.isArray(d.switches)){Object.keys(d.switches).forEach(function(k){var v=Number(d.switches[k]);if(isFinite(v))switchesByDay[k]=Math.max(switchesByDay[k]||0,v);});save(K.switches,switchesByDay);}
      save(K.records,records);renderAll();toast('导入完成，新增 '+added+' 条');
    }catch(err){toast('导入失败：文件格式不对');}
    e.target.value='';
  };
  rd.onerror=function(){toast('读取文件失败');e.target.value='';};
  rd.readAsText(f);
});
$('btnClear').addEventListener('click',function(){
  if(!records.length&&!Object.keys(switchesByDay).length){toast('没有可清空的记录');return;}
  if(!window.confirm('确定清空全部打卡记录和切屏统计吗？'))return;
  if(!window.confirm('再确认一次：清空后无法恢复（可先导出 JSON 备份）。'))return;
  records=[];switchesByDay={};save(K.records,records);save(K.switches,switchesByDay);renderAll();toast('已清空');
});

/* 跨天刷新统计 */
var lastDay=today();setInterval(function(){if(today()!==lastDay){lastDay=today();renderStats();}},60000);

renderTags();renderTimer();renderAll();
})();
