// Boss cube — a massive black cube with a 1-in-10,000 chance per broken block
// to crash into the middle of the terrain. Loaded as a plain script (not a
// module) so it works on file:// pages right next to index.html; all game
// machinery is handed over once through BOSS.attach().
// Life cycle: idle -> count (3s countdown while the field shrinks away) ->
// drop (falls from the top; thump, dirt and a shockwave on impact) -> fight
// (500 HP, no name, no health bar — the destroy stages show the damage) ->
// dead (shatters into debris, +5000 points and a permanent +10% points boost
// that stacks every defeat) -> idle. No boss, no fight music, no problem.
(function(){
'use strict';
const HP=500,SIZE=6.6,COUNT_MS=3000,DROP_MS=850,RING_MS=900,SHAKE_MS=700,SHATTER_MS=1100;
const DIRT_COUNT=46,DEBRIS_COUNT=90;
// Left, right, top — the same flat shading as every cube, in boss black.
const BODY=['#171a1f','#0d0f12','#252a32'];
let api=null,phase='idle',hp=HP,stacks=0,t0=0,deathAt=0,nextHit=0,lastTick=0,rings=null,shakeT=0;
function startCountdown(now){
  phase='count';t0=now;hp=HP;lastTick=4;
  api.shrinkCubes(now);
}
function land(now){
  phase='fight';nextHit=0;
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
// Terrain chunks kicked up by the impact (value 11 -> dirt colors in index).
function dirt(now){
  const {w,h}=api.dims(),bx=w/2,by=h/2;
  for(let i=0;i<DIRT_COUNT;i++){
    const a=api.random(0,Math.PI*2),r=api.random(40,150);
    api.pushPiece({x:bx+api.random(-34,34),y:by+api.random(-16,16),value:11,
      dx:Math.cos(a)*r,dy:Math.sin(a)*r*api.tilt(),z:api.random(6,90),
      arc:api.random(8,18),size:api.random(.16,.4),born:now,life:api.random(400,700)});
  }
}
// The boss body bursting apart (value 12 -> boss colors in index).
function debris(now){
  const {w,h}=api.dims(),bx=w/2,by=h/2;
  for(let i=0;i<DEBRIS_COUNT;i++){
    const a=i/DEBRIS_COUNT*Math.PI*2+api.random(-.25,.25),r=api.random(60,200);
    api.pushPiece({x:bx+api.random(-56,56),y:by+api.random(-26,26),value:12,
      dx:Math.cos(a)*r,dy:Math.sin(a)*r*api.tilt(),z:api.random(10,150),
      arc:api.random(8,22),size:api.random(.14,.34),born:now,life:api.random(450,850)});
  }
}
// The legendary cube's aura, rebuilt in boss black: rotating radial glow with
// the same 16-point star flare, plus orbiting dark motes with cross-sparks.
let glowSprite=null;
function glow(){
  if(glowSprite) return glowSprite;
  glowSprite=document.createElement('canvas');
  glowSprite.width=glowSprite.height=340;
  const g=glowSprite.getContext('2d');
  g.translate(170,170);
  const glow=g.createRadialGradient(0,0,0,0,0,168);
  glow.addColorStop(0,'rgba(8,10,13,.92)');
  glow.addColorStop(.4,'rgba(8,10,13,.55)');
  glow.addColorStop(1,'rgba(8,10,13,0)');
  g.fillStyle=glow;
  g.fillRect(-170,-170,340,340);
  const light=g.createRadialGradient(0,0,20,0,0,160);
  light.addColorStop(0,'#1d222b');light.addColorStop(.5,'rgba(20,24,30,.5)');light.addColorStop(1,'rgba(16,19,24,0)');
  g.fillStyle=light;g.beginPath();
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,r=i%2?118:160;
    g.moveTo(0,0);
    for(const d of [-.092,.092]) g.lineTo(r*Math.cos(a+d),r*Math.sin(a+d));
    g.closePath();
  }
  g.fill();
  return glowSprite;
}
function aura(now,x,y,t){
  const ctx=api.ctx,clock=now*.001;
  ctx.save();
  ctx.globalAlpha=t;
  ctx.translate(Math.round(x),Math.round(y));
  ctx.rotate(clock*.18);
  ctx.drawImage(glow(),-165,-165,330,330);
  ctx.restore();
  for(let i=0;i<16;i++){
    const f=(clock*.52+i*.618)%1,a=i*2.4+clock*.24;
    const r=104+14*Math.sin(i*83);
    const px=Math.round(x+r*Math.cos(a)),py=Math.round(y+r*.62*Math.sin(a)+10-30*f);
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
function countdown(now,w,h){
  const left=t0+COUNT_MS-now;
  if(left<=0) return;
  const ctx=api.ctx;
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
  aura(now,bx,by-z,.25+.6*near);
  const polys=api.faces(bx,by-z,SIZE,SIZE);
  polys.forEach((face,i)=>api.polygon(face,BODY[i],ctx));
}
function body(now,bx,by){
  const ctx=api.ctx;
  api.polygon(api.footprint(bx,by,SIZE*1.03),'#4f944c',ctx);
  aura(now,bx,by,1);
  const polys=api.faces(bx,by,SIZE,SIZE);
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
    const rx=q*300,ry=rx*api.tilt()*.8;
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
  // Called once per broken block; 1 in 10,000 wakes the boss.
  roll(now){if(!api||phase!=='idle'||Math.random()>=1/10000)return;startCountdown(now);},
  // Hit test against the boss body; consumes the contact when it lands.
  tapHit(x,y,time,now,force,reach){
    if(phase!=='fight'||!api) return false;
    const {w,h}=api.dims(),bx=w/2,by=h/2;
    if(Math.abs(x-bx)>SIZE*13+reach||Math.abs(y-by)>SIZE*13+reach) return false;
    const hit=api.faces(bx,by,SIZE,SIZE).some(face=>{
      const [a,b]=api.span(face,y+.5);
      return (a<=x&&x<b)||(reach>0&&api.near(face,x+.5,y+.5,reach));
    });
    if(!hit) return false;
    if(!force&&now<nextHit) return true;
    nextHit=now+api.hitCooldown();
    hp-=api.damage();
    if(hp<=0){die(now);return true;}
    api.sfx('click');
    api.schedule();
    return true;
  },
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
    const {w,h}=api.dims(),bx=w/2,by=h/2;
    drawRings(now,bx,by);
    if(phase==='count') countdown(now,w,h);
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
  groundBlock(){return phase==='fight'&&api?{x:api.dims().w/2,y:api.dims().h/2,size:SIZE}:null;},
  pointsMult(){return 1+stacks*.1;},
  boostText(){return stacks>0?'+'+(stacks*10)+'%':null;},
  stacks(){return stacks;},
  setStacks(n){stacks=n||0;},
  force(now){if(api&&phase!=='count')startCountdown(now);} // hidden test hook
};
})();
