// Random events — every common and rare event in the game lives in this one
// file. Loaded as a plain script (not a module) so it works on file:// pages
// right next to index.html; the game hands over its machinery once through
// EVT.attach().
// Events STACK: nothing ever cancels anything else. The scheduler (quiet
// wait -> 5s countdown -> on) keeps dealing common events on its timer, and
// every rare roll simply adds another instance on top — each running event
// keeps its own boost, label row and timer until it runs out on its own.
// Boosts combine: X boosts multiply, +% boosts add, and the one-hit and
// gold-only flags hold while any instance in the stack carries them. Labels
// stack above whatever is already in the bottom-left corner, so a screen
// full of overlapping chaos still reads cleanly — and no event ever shows
// twice: one instance of each, rare or common, never a repeat.
// The rare ones are rolled against broken cubes — LEGENDARY RUSH 1/2,250,
// ONE HIT 1/3,000, CUBE STREAK 1/2,750, EVENTS MANIA 1/3,500 and SPEED DEMON
// 1/4,000 — each keeping the exact same announce, countdown and timer
// behavior as every common event.
(function(){
'use strict';
// Random event times, in milliseconds.
const EVENT_GAP=[20000,45000], COUNTDOWN_MS=5000, EVENT_MS=[20000,120000];
// AUTO BREAK lands one mining contact per tick — staged exactly like real
// hits, so cracks deepen cube by cube across the field, never instantly.
const AUTO_MS=100;
// The most events that may run at once; beyond this the timer just re-rolls.
const STACK_MAX=8;
// Boss fights pull boosts in fast: waits collapse to this short gap while the
// boss is around, so the player keeps getting help against its health.
const BOSS_GAP=[6000,9000];
// The common events, dealt by the timer. The strength event sits last so
// saves from before it existed restore with their old index still pointing
// at the same boost — AUTO BREAK joins after it for the same reason.
const COMMON=[
  {key:'points',name:'POINTS X',min:2,max:5,step:1,unit:''},
  {key:'radius',name:'INCREASED RADIUS +',min:10,max:300,step:5,unit:'%'},
  {key:'spawn',name:'SPAWN RATE +',min:10,max:100,step:5,unit:'%'},
  {key:'luck',name:'CUBE LUCK +',min:5,max:50,step:5,unit:'%'},
  {key:'strength',name:'BREAKING STRENGTH X',min:2,max:10,step:1,unit:''},
  {key:'auto',name:'AUTO BREAK',auto:true} // mines the field all by itself
];
// The rare events, rolled against broken cubes — one chance in `chance` per
// cube broken, stacking right on top of whatever is already running. No
// event ever runs twice, rare or common: a repeat is simply skipped.
const RARE=[
  {id:'rush',name:'LEGENDARY RUSH',chance:2250}, // only legendary cubes spawn
  {id:'onehit',name:'ONE HIT',chance:3000},      // every cube breaks on one hit
  {id:'streak',name:'CUBE STREAK',chance:2750},  // +0.5X points per cube broken
  {id:'mania',name:'EVENTS MANIA',chance:3500},  // every common event at once
  {id:'speed',name:'SPEED DEMON',chance:4000}    // one hit + 250% spawn + 2X points
];
COMMON.forEach((e,i)=>e.uid=i);
RARE.forEach((e,i)=>e.uid=COMMON.length+i);
const REGISTRY=COMMON.concat(RARE); // pending countdowns use the flat index
const calm={points:1,radius:0,spawn:0,luck:0,strength:1};
const random=(a,b)=>a+Math.random()*(b-a);
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>t*t*(3-2*t);
const step=(min,max,by)=>min+by*Math.floor(Math.random()*((max-min)/by+1));
let api=null,boost={...calm},active=[],timer={phase:'wait',left:gap()},lastAuto=0,lastDraw=0;
const sprites=new Map(); // streak indicator text, cached per multiplier
function bossOn(){return !!(window.BOSS&&BOSS.active&&BOSS.active());}
function gap(){return random(...(bossOn()?BOSS_GAP:EVENT_GAP));}
// Re-aggregate the whole stack into one boost set every time the membership
// changes: X boosts multiply across events, +% boosts add up, and flags hold
// while any instance carries them.
function recompute(){
  const b={...calm};
  const fold=(k,v)=>{
    if(v==null) return;
    if(k==='points'||k==='strength') b[k]*=v;
    else b[k]+=v;
  };
  for(const e of active){
    if(e.key&&!e.auto) fold(e.key,e.value);
    if(e.mania) for(const c of COMMON) if(!c.auto) fold(c.key,e.boosts[c.key]);
    if(e.rare==='speed'){b.points*=2;b.spawn+=250;}
  }
  boost=b;
}
// Flip an event on by registry index: commons roll their own value into the
// label, the rares raise their flag or combination of effects. The instance
// joins the stack — whatever was already running just keeps running — and
// one event never runs twice: the same one appearing again would only
// confuse the corner and add up to nothing.
function activate(uid){
  const e=REGISTRY[uid];
  if(!e||active.length>=STACK_MAX||active.some(x=>x.uid===uid)) return null;
  const inst={uid,rare:e.id||null,left:random(...EVENT_MS),total:0,bounceAt:0,label:e.name,row:null};
  inst.total=inst.left;
  if(e.auto) inst.auto=true;
  else if(e.key){ // a common boost: its value stamped into the label
    const value=step(e.min,e.max,e.step);
    inst.key=e.key;inst.value=value;inst.label=e.name+value+e.unit;
  }else if(e.id==='rush') inst.rush=true;
  else if(e.id==='onehit') inst.oneHit=true;
  else if(e.id==='speed') inst.oneHit=true;
  else if(e.id==='streak'){inst.streak=true;inst.count=0;}
  else{ // mania: every common event at once, each with its own rolled value
    inst.mania=true;inst.auto=true;
    inst.boosts={};
    for(const c of COMMON) if(!c.auto) inst.boosts[c.key]=step(c.min,c.max,c.step);
  }
  active.push(inst);
  recompute();
  api.sfx('event');
  return inst;
}
function update(dt,now){
  if(!api) return;
  if(!api.loader()){ // the event clock starts once the loading screen is gone
    const had=active.length;
    for(let i=active.length-1;i>=0;i--){
      const e=active[i];
      e.left-=dt;
      if(e.left<=0) active.splice(i,1); // only this event ends; the rest go on
    }
    if(active.length!==had) recompute();
    if(timer.phase==='wait'){
      timer.left-=dt;
      if(bossOn()&&timer.left>BOSS_GAP[1]) timer.left=random(...BOSS_GAP);
      if(timer.left<=0) timer={phase:'count',left:COUNTDOWN_MS,pending:-1};
    }else{
      timer.left-=dt;
      if(timer.left>0){
        const tick=Math.ceil(timer.left/1000);
        if(tick!==timer.tick){timer.tick=tick;api.sfx('countdown');}
      }else{
        // A pending rare takes its turn; otherwise deal a common that is not
        // already running, so the stack never repeats an event. With every
        // common already live, the timer just waits and tries again later.
        if(timer.pending>=0) activate(timer.pending);
        else{
          const fresh=COMMON.map((c,i)=>i).filter(i=>!active.some(x=>x.uid===i));
          if(fresh.length) activate(fresh[Math.floor(Math.random()*fresh.length)]);
        }
        timer={phase:'wait',left:gap()};
      }
    }
  }
  // AUTO BREAK: one staged contact per tick while any stacked event carries
  // it — paused through the boss sequence, the field is its stage then.
  if(!bossOn()&&now-lastAuto>=AUTO_MS&&active.some(e=>e.auto)){
    lastAuto=now;
    api.autoBreak(now);
  }
}
// Called for every broken cube: while the streak runs each cube adds 0.5X to
// its multiplier (and bounces the indicator), and the rare events roll —
// 1 in N per cube, stacking right on top of whatever is already running.
function broken(now){
  if(!api) return;
  const st=active.find(e=>e.streak);
  if(st){st.count++;st.bounceAt=now;}
  if(EVT.muted||timer.phase!=='wait') return;
  for(const r of RARE){
    if(active.some(e=>e.uid===r.uid)) continue; // already running — never doubled
    if(Math.random()<1/r.chance){timer={phase:'count',left:COUNTDOWN_MS,pending:r.uid};break;}
  }
  // (activate() re-checks the same rule, so no path can ever double an event.)
}
// The full points multiplier: every POINTS-style boost in the stack, the
// streak's 0.5X per cube already broken, and the boss's permanent stacks.
function mult(){
  const st=active.find(e=>e.streak);
  return boost.points*(st?st.count*.5:1)
    *(window.BOSS&&BOSS.pointsMult?BOSS.pointsMult():1);
}
function score(base){return base*mult();}
// The streak lives at the counter's bottom-left corner: it tilts left and
// right around its middle — leaning, never sliding — and on every 0.5X the
// broken cubes add, it bounces by expanding and shrinking, never hopping.
function drawStreak(now){
  const st=active.find(e=>e.streak);
  if(!st) return;
  const alpha=api.counterAlpha(),box=api.counterBox();
  if(alpha<=0||!box) return;
  const mult=st.count*.5,text=(mult%1?mult.toFixed(1):String(Math.round(mult)))+'X';
  const ctx=api.ctx;
  ctx.font='8px '+api.FONT;
  const w=Math.ceil(ctx.measureText(text).width)+2,h=11;
  let sprite=sprites.get(text);
  if(!sprite){
    sprite=document.createElement('canvas');sprite.width=w;sprite.height=h;
    const g=sprite.getContext('2d');
    g.font='8px '+api.FONT;g.textAlign='left';g.textBaseline='top';
    g.fillStyle='#fff';g.fillText(text,1,1);
    sprites.set(text,sprite);
  }
  const u=clamp((now-st.bounceAt)/260); // expand, then shrink back
  const s=1+.45*Math.sin(Math.PI*u);
  const x=box.x-box.width/2-3,y=30;
  ctx.save();
  ctx.globalAlpha=alpha;
  ctx.imageSmoothingEnabled=false;
  ctx.translate(Math.round(x+w/2),Math.round(y+h/2));
  ctx.rotate(Math.sin(now*.0035)*.12);
  ctx.drawImage(sprite,Math.round(-w*s/2),Math.round(-h*s/2),Math.round(w*s),Math.round(h*s));
  ctx.restore();
  ctx.globalAlpha=1;
}
function draw(now){
  if(!api||api.loader()) return;
  const {w,h}=api.dims(),ctx=api.ctx,dt=Math.min(50,now-(lastDraw||now));
  lastDraw=now;
  ctx.textAlign='center';ctx.textBaseline='top';
  if(timer.phase==='count'){
    ctx.font='8px '+api.FONT;ctx.fillStyle='#fff';
    ctx.fillText(String(Math.ceil(timer.left/1000)),Math.round(w/2),Math.round(h/2-4));
  }
  ctx.font='8px '+api.FONT;ctx.textAlign='left';ctx.fillStyle='#fff';
  active.forEach((e,i)=>{
    // Rows ease toward their slot: the oldest event owns the bottom-left
    // corner, newer ones stack above it, and gaps close smoothly when one
    // runs out. Each label pops in at the center and glides to its row.
    if(e.row==null) e.row=i;
    else e.row+=(i-e.row)*Math.min(1,dt*.012);
    const age=e.total-e.left,pop=clamp(age/300),move=smooth(clamp((age-1600)/500));
    const ly=h-26-22*e.row;
    const x=Math.round((w-ctx.measureText(e.label).width)/2*(1-move)+8*move);
    const y=Math.round(((h-8)/2-4*(1-pop))*(1-move)+ly*move);
    ctx.globalAlpha=move?1:pop;
    ctx.fillText(e.label,x,y);
    ctx.globalAlpha=1;
    if(move===1){
      const t=Math.ceil(e.left/1000);
      ctx.fillText(Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),8,Math.round(h-15-22*e.row));
    }
  });
  drawStreak(now);
}
// Rebuild one stacked instance from its packed numbers. `rest` carries the
// extras: a common's rolled value, the streak's cube count, mania's boost set.
function restore(uid,left,total,rest){
  const e=REGISTRY[uid];
  if(!e||!(left>=0&&total>0)||active.length>=STACK_MAX||active.some(x=>x.uid===uid)) return false;
  const inst={uid,rare:e.id||null,left,total,bounceAt:0,label:e.name,row:null};
  if(e.auto) inst.auto=true;
  else if(e.key){
    const value=Math.round(rest);
    if(!(value>0)) return false;
    inst.key=e.key;inst.value=value;inst.label=e.name+value+e.unit;
  }else if(e.id==='rush') inst.rush=true;
  else if(e.id==='onehit'||e.id==='speed') inst.oneHit=true;
  else if(e.id==='streak'){
    const count=Math.round(Array.isArray(rest)?rest[0]:(rest??-1));
    if(!(count>=0)) return false;
    inst.streak=true;inst.count=count;
  }else{ // mania
    const b=Array.isArray(rest)?rest:[];
    const boosts={points:b[0],radius:b[1],spawn:b[2],luck:b[3],strength:b[4]};
    if(!(boosts.points>0&&boosts.radius>=0&&boosts.spawn>=0&&boosts.luck>=0&&boosts.strength>0)) return false;
    inst.mania=true;inst.auto=true;inst.boosts=boosts;
  }
  active.push(inst);
  return true;
}
// The save field, owned entirely by this file: the scheduler's timer first,
// then every stacked instance, joined by ';'. Every older encoding — single
// event strings and the original numeric phases — still restores.
function pack(){
  const parts=[];
  if(timer.phase==='wait') parts.push('W.'+Math.max(0,Math.round(timer.left)));
  else parts.push('N.'+Math.max(0,Math.round(timer.left))+'.'+(timer.pending==null?-1:timer.pending));
  for(const e of active){
    const l=Math.max(0,Math.round(e.left)),t=Math.max(0,Math.round(e.total));
    if(e.mania) parts.push('R.mania.'+l+'.'+t+'.'+e.boosts.points+'.'+e.boosts.radius
      +'.'+e.boosts.spawn+'.'+e.boosts.luck+'.'+e.boosts.strength);
    else if(e.rare==='streak') parts.push('R.streak.'+l+'.'+t+'.'+e.count);
    else if(e.rare) parts.push('R.'+e.rare+'.'+l+'.'+t);
    else if(e.auto) parts.push('A.'+l+'.'+t);
    else parts.push('E.'+e.uid+'.'+e.value+'.'+l+'.'+t);
  }
  return parts.join(';');
}
function loadEvent(str){
  active=[];timer={phase:'wait',left:gap()};recompute();
  if(typeof str!=='string'||!str) return false;
  let ok=false;
  str.split(';').forEach((part,i)=>{
    const p=part.split('.'),n=p.map(Number);
    try{
      if(i===0&&p[0]==='W'&&n[1]>=0){timer={phase:'wait',left:n[1]};ok=true;return;}
      if(i===0&&p[0]==='N'&&n[1]>=0&&n[2]>=-1&&n[2]<REGISTRY.length){
        timer={phase:'count',left:n[1],pending:n[2]};ok=true;return;
      }
      if(p[0]==='A'&&n[1]>=0&&n[2]>0){if(restore(COMMON.length-1,n[1],n[2]))ok=true;return;}
      if(p[0]==='E'&&n[1]>=0&&n[1]<COMMON.length&&n[2]>0&&n[3]>=0&&n[4]>0){
        if(restore(n[1],n[3],n[4],n[2]))ok=true;return;
      }
      if(p[0]==='R'&&n[2]>=0&&n[3]>0){
        const e=RARE.find(r=>r.id===p[1]);
        if(e&&restore(e.uid,n[2],n[3],n.slice(4)))ok=true;
        return;
      }
      // Legacy single-event field: phase.k.v.left.total, all numbers.
      if(i===0&&p.every(s=>/^-?\d+$/.test(s))&&p.length===5){
        const [phase,k,v,left]=n;
        if(phase===0&&left>=0){timer={phase:'wait',left};ok=true;}
        else if(phase===1&&left>=0){timer={phase:'count',left,pending:-1};ok=true;}
        else if(phase===2&&k>=0&&k<COMMON.length&&v>0&&left>=0&&n[4]>0){
          if(restore(k,left,n[4],v))ok=true;
        }
      }
    }catch(err){}
  });
  recompute();
  return ok;
}
const EVT={
  muted:false, // the regression tests quiet the rare rolls to stay deterministic
  attach(a){api=a;},
  update(dt,now){update(dt,now);},
  draw(now){draw(now);},
  // Keeps frames ticking through an event's pop-in and glide to the corner.
  busy(){return active.some(e=>e.total-e.left<2000);},
  boost(key){return boost[key];},
  oneHit(){return active.some(e=>e.oneHit);},
  legendaryOnly(){return active.some(e=>e.rush);},
  mult,score,broken,pack,loadEvent,
  force(uid){if(api&&REGISTRY[uid]) activate(uid);}, // hidden test hook
  reset(){active=[];timer={phase:'wait',left:gap()};recompute();} // hidden test hook
};
window.EVT=EVT;
})();
