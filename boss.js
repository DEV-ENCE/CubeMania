// Boss cube — a massive black cube with a 1-in-10,000 chance per broken block
// to crash into the middle of the terrain. Loaded as a plain script (not a
// module) so it works on file:// pages right next to index.html; all game
// machinery is handed over once through BOSS.attach().
// Life cycle: idle -> count (3s countdown while the field shrinks away) ->
// drop (falls from the top; thump, dirt and a shockwave on impact) -> fight
// (1000 HP, no name, no health bar — the destroy stages show the damage) ->
// dead (shatters into debris, +5000 points and a permanent +10% points boost
// that stacks every defeat) -> idle. No boss, no fight music, no problem.
(function(){
'use strict';
const HP=1000,SIZE=4.4,COUNT_MS=3000,DROP_MS=850,RING_MS=900,SHAKE_MS=700,SHATTER_MS=1100;
const DIRT_COUNT=46,DEBRIS_COUNT=90;
// Left, right, top — the same flat shading as every cube, in boss black.
const BODY=['#171a1f','#0d0f12','#252a32'];
let api=null,phase='idle',hp=HP,stacks=0,dry=0,t0=0,deathAt=0,nextHit=0,lastTick=0,rings=null,shakeT=0,jigAt=0,under=false;
// Jell-o: every landed hit sends a subtle side-stretch through the massive
// body — it widens a touch, squashes down and wobbles back on the same
// damped spring the cubes use, just firmer for something this size.
function spring(now){
  if(!jigAt) return 0;
  const t=(now-jigAt)/1000;
  if(t>=.7) return 0;
  return .045*Math.exp(-t*7)*Math.cos(t*26);
}
function startCountdown(now){
  phase='count';t0=now;hp=HP;lastTick=4;
  api.shrinkCubes(now);
}
function land(now){
  phase='fight';nextHit=0;under=false;
  api.sfx('thump');
  api.bossMusic(true);
  rings={born:now};shakeT=now;
  api.setDirty(); // repaint the ground, now flattened under the boss
  dirt(now);
}
function die(now){
  phase='dead';deathAt=now;stacks++;
  api.sfx('shatter');
  api.bossMusic(false);
  api.awardBoss(now);
  debris(now);
  api.respawnCubes(now);
  api.schedule();
}
// The boss anchors to the middle of the terrain, sitting low enough that its
// top face and glow stay clear of the points counter at the top of the screen.
function spot(){
  const d=api.dims();
  return {x:d.w/2,y:d.h*.58};
}
// Terrain chunks kicked up by the impact (value 11 -> dirt colors in index).
function dirt(now){
  const {x:bx,y:by}=spot();
  for(let i=0;i<DIRT_COUNT;i++){
    const a=api.random(0,Math.PI*2),r=api.random(SIZE*9,SIZE*34);
    api.pushPiece({x:bx+api.random(-SIZE*7.7,SIZE*7.7),y:by+api.random(-SIZE*3.6,SIZE*3.6),value:11,
      dx:Math.cos(a)*r,dy:Math.sin(a)*r*api.tilt(),z:api.random(6,90),
      arc:api.random(8,18),size:api.random(.16,.4),born:now,life:api.random(400,700)});
  }
}
// The boss body bursting apart (value 12 -> boss colors in index).
function debris(now){
  const {x:bx,y:by}=spot();
  for(let i=0;i<DEBRIS_COUNT;i++){
    const a=i/DEBRIS_COUNT*Math.PI*2+api.random(-.25,.25),r=api.random(SIZE*13,SIZE*45);
    api.pushPiece({x:bx+api.random(-SIZE*12.7,SIZE*12.7),y:by+api.random(-SIZE*6,SIZE*6),value:12,
      dx:Math.cos(a)*r,dy:Math.sin(a)*r*api.tilt(),z:api.random(10,150),
      arc:api.random(8,22),size:api.random(.14,.34),born:now,life:api.random(450,850)});
  }
}
// The legendary cube's aura, rebuilt in boss black: a soft radial glow plus
// orbiting dark motes with cross-sparks — no star flare, just the shadow dome.
let glowSprite=null;
function glow(){
  if(glowSprite) return glowSprite;
  glowSprite=document.createElement('canvas');
  glowSprite.width=glowSprite.height=340;
  const g=glowSprite.getContext('2d');
  g.translate(170,170);
  const glow=g.createRadialGradient(0,0,0,0,0,168);
  glow.addColorStop(0,'rgba(8,10,13,.95)');
  glow.addColorStop(.45,'rgba(8,10,13,.6)');
  glow.addColorStop(1,'rgba(8,10,13,0)');
  g.fillStyle=glow;
  g.fillRect(-170,-170,340,340);
  return glowSprite;
}
// Middle of the cube as drawn: the center of the box around all face points.
// (x,y) in faces() is not the middle of the cube, so the aura can't use it.
function center(polys){
  const pts=polys.flat();
  const xs=pts.map(p=>p.x??p[0]),ys=pts.map(p=>p.y??p[1]);
  return {x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2};
}
function aura(now,polys,t){
  const {x,y}=center(polys);
  const ctx=api.ctx,clock=now*.001;
  const r=Math.round(SIZE*24*1.3);
  ctx.save();
  ctx.globalAlpha=t;
  ctx.translate(Math.round(x),Math.round(y));
  ctx.drawImage(glow(),-r,-r,2*r,2*r);
  ctx.restore();
  for(let i=0;i<16;i++){
    const f=(clock*.52+i*.618)%1,a=i*2.4+clock*.24;
    const rr=SIZE*23+SIZE*2*Math.sin(i*83);
    const px=Math.round(x+rr*Math.cos(a)),py=Math.round(y+rr*Math.sin(a)+SIZE*(2.5-5*f));
    const pulse=Math.sin(f*Math.PI);
    ctx.globalAlpha=t*Math.min(1,pulse*1.8);
    ctx.fillStyle='#101318';
    const arm=pulse>.76&&i%2===0?2:0;
    if(arm){ctx.fillRect(px-arm,py,5,1);ctx.fillRect(px,py-arm,1,5);}
    ctx.fillStyle=i%3===0?'#454c57':'#c9d2dd';
    ctx.fillRect(px,py,arm?1:2,arm?1:2);
  }
  ctx.globalAlpha=1;
}
function countdown(now){
  const left=t0+COUNT_MS-now;
  if(left<=0) return;
  const ctx=api.ctx,{w,h}=api.dims();
  ctx.font='16px '+api.FONT;
  ctx.textAlign='center';ctx.textBaseline='top';
  ctx.fillStyle='#fff';
  ctx.fillText(String(Math.ceil(left/1000)),Math.round(w/2),Math.round(h*.38));
}
function drop(now,bx,by){
  const t=api.clamp((now-t0)/DROP_MS),z=api.dims().h*(1-t*t);
  const near=1-z/api.dims().h,ctx=api.ctx;
  // The landing spot darkens and sharpens as the boss closes in.
  ctx.globalAlpha=.3+.45*near;
  api.polygon(api.footprint(bx+z*.06,by,SIZE*(.7+.3*near)),'#4f944c',ctx);
  ctx.globalAlpha=1;
  const polys=api.faces(bx,by-z,SIZE,SIZE);
  aura(now,polys,.25+.6*near);
  polys.forEach((face,i)=>api.polygon(face,BODY[i],ctx));
}
function body(now,bx,by){
  const j=spring(now),w=SIZE*(1+j),ht=SIZE*(1-j*.7),ctx=api.ctx;
  api.polygon(api.footprint(bx,by,w*1.03),'#4f944c',ctx);
  const polys=api.faces(bx,by,w,ht);
  aura(now,polys,1);
  polys.forEach((face,i)=>api.polygon(face,BODY[i],ctx));
  if(hp<HP) api.drawCracks(polys,Math.min(9,Math.floor((1-hp/HP)*10)),ctx);
}
function drawRings(now,bx,by){
  if(!rings) return;
  const t=(now-rings.born)/RING_MS;
  if(t>=1){rings=null;return;}
  const ctx=api.ctx;
  ctx.lineWidth=2;
  for(const o of [0,.14]){
    const q=t-o;
    if(q<=0||q>=1) continue;
    const rx=q*SIZE*56,ry=rx*api.tilt()*.8;
    ctx.globalAlpha=(1-q)*.65;
    ctx.strokeStyle='#f2efe4';
    ctx.beginPath();
    ctx.ellipse(bx,by,rx,ry,0,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
}
window.BOSS={
  attach(a){api=a;},
  // Called once per broken block; 1 in 10,000 wakes the boss — exactly the
  // designed rarity while the spell is young. A dry spell doubles the odds
  // every 2,500 fruitless breaks, so no unlucky streak can starve the boss
  // forever: most spells end inside ~10k blocks and none realistically past
  // ~15k, while a lucky early roll still happens exactly as before.
  roll(now){
    if(!api||phase!=='idle') return;
    dry++;
    if(Math.random()>=Math.pow(2,Math.floor(dry/2500))/10000) return;
    dry=0;startCountdown(now);
  },
  // Hit test against the boss body; consumes the contact when it lands. The
  // radius makes the cursor bigger: with one live, the whole reach square
  // reaches the body for presses and drag samples alike — but the body is
  // touched once per coverage episode (the square arriving on it), the same
  // single hit one crossing of the small cursor gives, so a sweeping square
  // can't grind it down by lingering. A press always lands.
  tapHit(x,y,time,now,force,reach){
    if(phase!=='fight'||!api) return false;
    const {x:bx,y:by}=spot();
    if(Math.abs(x-bx)>SIZE*13+reach||Math.abs(y-by)>SIZE*13+reach){if(under)under=false;return false;}
    const hit=api.faces(bx,by,SIZE,SIZE).some(face=>{
      const [a,b]=api.span(face,y+.5);
      return (a<=x&&x<b)||(reach>0&&api.near(face,x+.5,y+.5,reach));
    });
    if(!hit){if(under)under=false;return false;}
    if(under&&!force) return true; // already touched this episode
    if(!force&&now<nextHit) return true;
    under=true;
    nextHit=now+api.hitCooldown();
    hp-=api.damage();
    jigAt=now;
    if(hp<=0){die(now);return true;}
    api.sfx('click');
    api.schedule();
    return true;
  },
  // The gesture ended: the next press or sweep starts a fresh episode.
  clearContact(){under=false;},
  update(dt,now){
    if(!api||phase==='idle') return;
    if(phase==='count'){
      const left=t0+COUNT_MS-now;
      if(left>0){
        const tick=Math.ceil(left/1000);
        if(tick!==lastTick){lastTick=tick;api.sfx('countdown');}
      }else{phase='drop';t0=now;}
    }else if(phase==='drop'){
      if(now-t0>=DROP_MS) land(now);
    }else if(phase==='dead'&&now-deathAt>=SHATTER_MS){phase='idle';}
  },
  draw(now){
    if(!api||phase==='idle'||phase==='dead') return;
    const {x:bx,y:by}=spot();
    drawRings(now,bx,by);
    if(phase==='count') countdown(now);
    else if(phase==='drop') drop(now,bx,by);
    else if(phase==='fight') body(now,bx,by);
  },
  // Screen shake while the impact rumbles through the terrain.
  shake(now){
    if(!shakeT||now-shakeT>=SHAKE_MS) return null;
    const amp=4.5*(1-(now-shakeT)/SHAKE_MS);
    return {x:api.random(-amp,amp),y:api.random(-amp,amp)};
  },
  quiet(now){return phase==='idle'&&!rings&&(!shakeT||now-shakeT>=SHAKE_MS);},
  active(){return phase!=='idle'&&phase!=='dead';},
  fighting(){return phase==='fight';},
  saveSafe(){return phase==='idle';},
  groundBlock(){return phase==='fight'&&api?{...spot(),size:SIZE}:null;},
  spot(){return api?spot():null;},
  pointsMult(){return 1+stacks*.1;},
  boostText(){return stacks>0?'+'+(stacks*10)+'%':null;},
  stacks(){return stacks;},
  setStacks(n){stacks=n||0;},
  dry(){return dry;},
  setDry(n){dry=Math.max(0,Math.floor(+n||0));},
  force(now){if(api&&phase!=='count')startCountdown(now);} // hidden test hook
};
})();