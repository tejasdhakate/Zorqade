// Built-in playable HTML5 games bundled with Zorqade.
// Stored as self-contained HTML strings so they run cleanly in a sandboxed iframe
// whether opened locally via file:// or hosted on any web server.

window.ZORQADE_BUILTIN_GAMES = [
  {
    id: "builtin-neon-snake",
    title: "Neon Snake",
    category: "Arcade",
    description:
      "Guide the glowing snake across the grid, eat energy orbs to grow longer, and chain combos as the speed ramps up. Don't hit the walls or your own tail!",
    controls: "Use Arrow Keys or WASD to move. Press Space to pause/resume or R to restart.",
    tags: ["classic", "retro", "arcade", "high-score"],
    emoji: "🐍",
    gradient: "linear-gradient(135deg, #2b185e 0%, #0f6e8c 100%)",
    uploaderName: "Zorqade",
    uploaderId: "system",
    sourceType: "html",
    plays: 142,
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 6,
    htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Neon Snake</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#070912;color:#f3f6ff;font-family:system-ui,-apple-system,sans-serif;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;gap:12px}
  .hud{display:flex;gap:24px;align-items:center;font-weight:700;font-size:15px}
  .hud span b{color:#00e5ff}
  .wrap{position:relative;border:2px solid rgba(124,92,255,.55);border-radius:14px;overflow:hidden;box-shadow:0 0 36px rgba(0,229,255,.18)}
  canvas{display:block;background:#0b1020}
  .overlay{position:absolute;inset:0;background:rgba(7,9,18,.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:16px}
  .overlay.hidden{display:none}
  .overlay h1{font-size:28px;color:#00e5ff;letter-spacing:.02em}
  .overlay p{color:#9ca8c8;font-size:14px}
  button{background:linear-gradient(135deg,#7c5cff,#00c8ff);color:#fff;border:0;border-radius:10px;padding:10px 22px;font-weight:700;font-size:15px;cursor:pointer}
  button:hover{filter:brightness(1.1)}
  .touch{display:none;gap:6px;margin-top:4px}
  @media (hover:none) and (pointer:coarse){.touch{display:grid;grid-template-columns:repeat(3,48px);grid-template-rows:repeat(2,42px)}}
  .touch button{padding:0;font-size:18px;background:#1a223b;border:1px solid rgba(255,255,255,.16)}
</style>
</head>
<body>
  <div class="hud">
    <span>Score: <b id="score">0</b></span>
    <span>Best: <b id="best">0</b></span>
    <span>Speed: <b id="speed">1x</b></span>
  </div>
  <div class="wrap">
    <canvas id="c" width="440" height="440"></canvas>
    <div id="ov" class="overlay">
      <h1 id="ov-title">NEON SNAKE</h1>
      <p id="ov-msg">Arrow keys or WASD to move. Eat cyan orbs to grow!</p>
      <button id="start-btn">Play Game</button>
    </div>
  </div>
  <div class="touch">
    <div></div><button data-d="0,-1">▲</button><div></div>
    <button data-d="-1,0">◀</button><button data-d="0,1">▼</button><button data-d="1,0">▶</button>
  </div>
<script>
const canvas=document.getElementById('c'),ctx=canvas.getContext('2d');
const GRID=20,TILE=canvas.width/GRID;
const scoreEl=document.getElementById('score'),bestEl=document.getElementById('best'),speedEl=document.getElementById('speed');
const ov=document.getElementById('ov'),ovTitle=document.getElementById('ov-title'),ovMsg=document.getElementById('ov-msg'),startBtn=document.getElementById('start-btn');
let snake,dir,nextDir,food,score=0,best=0,timer,paused=false,running=false;

function spawnFood(){
  let p;
  do{p={x:Math.floor(Math.random()*GRID),y:Math.floor(Math.random()*GRID)}}
  while(snake.some(s=>s.x===p.x&&s.y===p.y));
  return p;
}
function reset(){
  snake=[{x:10,y:10},{x:9,y:10},{x:8,y:10}];
  dir={x:1,y:0};nextDir={x:1,y:0};
  score=0;paused=false;running=true;
  food=spawnFood();
  updateHud();
  ov.classList.add('hidden');
  clearInterval(timer);
  timer=setInterval(tick,115);
  draw();
}
function updateHud(){
  scoreEl.textContent=score;
  bestEl.textContent=best;
  const lvl=Math.min(5,1+Math.floor(score/50));
  speedEl.textContent=lvl+'x';
}
function tick(){
  if(paused||!running)return;
  dir=nextDir;
  const head={x:snake[0].x+dir.x,y:snake[0].y+dir.y};
  if(head.x<0||head.x>=GRID||head.y<0||head.y>=GRID||snake.some(s=>s.x===head.x&&s.y===head.y)){
    running=false;clearInterval(timer);
    ovTitle.textContent='GAME OVER';
    ovMsg.textContent='Final Score: '+score+' — Ready for another run?';
    startBtn.textContent='Play Again';
    ov.classList.remove('hidden');
    return;
  }
  snake.unshift(head);
  if(head.x===food.x&&head.y===food.y){
    score+=10;if(score>best)best=score;
    food=spawnFood();
    updateHud();
    const delay=Math.max(55,115-Math.floor(score/30)*8);
    clearInterval(timer);timer=setInterval(tick,delay);
  }else snake.pop();
  draw();
}
function draw(){
  ctx.fillStyle='#0b1020';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle='rgba(255,255,255,0.035)';ctx.lineWidth=1;
  for(let i=1;i<GRID;i++){
    ctx.beginPath();ctx.moveTo(i*TILE,0);ctx.lineTo(i*TILE,canvas.height);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,i*TILE);ctx.lineTo(canvas.width,i*TILE);ctx.stroke();
  }
  ctx.shadowColor='#00e5ff';ctx.shadowBlur=16;ctx.fillStyle='#00e5ff';
  ctx.beginPath();ctx.arc(food.x*TILE+TILE/2,food.y*TILE+TILE/2,TILE*0.36,0,Math.PI*2);ctx.fill();
  snake.forEach((s,i)=>{
    ctx.shadowColor=i===0?'#b59eff':'#7c5cff';ctx.shadowBlur=i===0?14:6;
    ctx.fillStyle=i===0?'#b8a3ff':'#7c5cff';
    ctx.beginPath();ctx.roundRect(s.x*TILE+2,s.y*TILE+2,TILE-4,TILE-4,5);ctx.fill();
  });
  ctx.shadowBlur=0;
}
function setDir(x,y){if(dir.x===-x&&dir.y===-y)return;nextDir={x,y};}
window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();
  if(k==='arrowup'||k==='w')setDir(0,-1);
  if(k==='arrowdown'||k==='s')setDir(0,1);
  if(k==='arrowleft'||k==='a')setDir(-1,0);
  if(k==='arrowright'||k==='d')setDir(1,0);
  if(k===' '&&running){paused=!paused;ovTitle.textContent='PAUSED';ovMsg.textContent='Press Space to continue';startBtn.textContent='Resume';ov.classList.toggle('hidden',!paused);}
  if(k==='r')reset();
});
document.querySelectorAll('.touch button').forEach(b=>b.addEventListener('click',()=>{
  const [x,y]=b.dataset.d.split(',').map(Number);setDir(x,y);
}));
startBtn.addEventListener('click',()=>{if(paused){paused=false;ov.classList.add('hidden');}else reset();});
snake=[{x:10,y:10},{x:9,y:10},{x:8,y:10}];food={x:15,y:10};draw();
</script>
</body>
</html>`
  },
  {
    id: "builtin-brick-breaker",
    title: "Prism Brick Breaker",
    category: "Action",
    description:
      "Smash through glowing neon brick walls with crisp paddle physics. Aim with the edges of your paddle to angle the ball and clear every level.",
    controls: "Move the paddle with your Mouse or Left/Right Arrow keys. Click or press Space to launch.",
    tags: ["breakout", "action", "levels", "arcade"],
    emoji: "🧱",
    gradient: "linear-gradient(135deg, #5e1758 0%, #c84b31 100%)",
    uploaderName: "Zorqade",
    uploaderId: "system",
    sourceType: "html",
    plays: 98,
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 4,
    htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Prism Brick Breaker</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#090814;color:#f5f5ff;font-family:system-ui,sans-serif;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;overflow:hidden}
  .hud{display:flex;gap:22px;font-weight:700;font-size:15px}
  .hud b{color:#ff7b9c}
  .wrap{position:relative;border:2px solid rgba(255,123,156,.45);border-radius:14px;overflow:hidden;box-shadow:0 0 36px rgba(255,84,112,.18)}
  canvas{display:block;background:#0e0c1f}
  .ov{position:absolute;inset:0;background:rgba(9,8,20,.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:16px}
  .ov.hidden{display:none}
  .ov h1{color:#ff7b9c;font-size:28px}
  .ov p{color:#a8a4c5;font-size:14px}
  button{background:linear-gradient(135deg,#ff5470,#7c5cff);color:#fff;border:0;border-radius:10px;padding:10px 22px;font-weight:700;cursor:pointer;font-size:15px}
</style>
</head>
<body>
  <div class="hud">
    <span>Score: <b id="sc">0</b></span>
    <span>Level: <b id="lv">1</b></span>
    <span>Lives: <b id="li">3</b></span>
  </div>
  <div class="wrap">
    <canvas id="c" width="600" height="420"></canvas>
    <div id="ov" class="ov">
      <h1 id="ot">PRISM BREAKER</h1>
      <p id="om">Move with Mouse or Arrow keys. Smash every glowing brick!</p>
      <button id="btn">Start Game</button>
    </div>
  </div>
<script>
const c=document.getElementById('c'),x=c.getContext('2d');
const sc=document.getElementById('sc'),lv=document.getElementById('lv'),li=document.getElementById('li');
const ov=document.getElementById('ov'),ot=document.getElementById('ot'),om=document.getElementById('om'),btn=document.getElementById('btn');
const colors=['#ff5470','#ff9f43','#ffd166','#2dd4a0','#00d4ff','#9b7bff'];
let paddle,ball,bricks=[],score=0,level=1,lives=3,running=false,keys={};

function buildBricks(){
  bricks=[];const rows=4+Math.min(2,level-1),cols=8,bw=64,bh=20,gap=8,ox=16,oy=46;
  for(let r=0;r<rows;r++)for(let col=0;col<cols;col++){
    bricks.push({x:ox+col*(bw+gap),y:oy+r*(bh+gap),w:bw,h:bh,alive:true,color:colors[r%colors.length]});
  }
}
function resetBall(){
  ball={x:c.width/2,y:c.height-48,r:8,dx:3.6*(Math.random()>.5?1:-1),dy:-4.1};
}
function startGame(){
  score=0;level=1;lives=3;running=true;
  paddle={w:104,h:13,x:c.width/2-52,y:c.height-28};
  buildBricks();resetBall();updateHud();
  ov.classList.add('hidden');
}
function updateHud(){sc.textContent=score;lv.textContent=level;li.textContent=lives;}
function loop(){
  requestAnimationFrame(loop);
  x.fillStyle='#0e0c1f';x.fillRect(0,0,c.width,c.height);
  if(running){
    if(keys.ArrowLeft||keys.a)paddle.x-=7;
    if(keys.ArrowRight||keys.d)paddle.x+=7;
    paddle.x=Math.max(0,Math.min(c.width-paddle.w,paddle.x));
    ball.x+=ball.dx;ball.y+=ball.dy;
    if(ball.x<ball.r||ball.x>c.width-ball.r)ball.dx*=-1;
    if(ball.y<ball.r)ball.dy*=-1;
    if(ball.y+ball.r>=paddle.y&&ball.y-ball.r<=paddle.y+paddle.h&&ball.x>=paddle.x&&ball.x<=paddle.x+paddle.w&&ball.dy>0){
      const hit=(ball.x-(paddle.x+paddle.w/2))/(paddle.w/2);
      const speed=Math.min(7.5,Math.hypot(ball.dx,ball.dy)+0.08);
      ball.dx=hit*speed*0.92;ball.dy=-Math.sqrt(Math.max(4,speed*speed-ball.dx*ball.dx));
    }
    let aliveCount=0;
    for(const b of bricks){
      if(!b.alive)continue;aliveCount++;
      if(ball.x+ball.r>b.x&&ball.x-ball.r<b.x+b.w&&ball.y+ball.r>b.y&&ball.y-ball.r<b.y+b.h){
        b.alive=false;ball.dy*=-1;score+=15;updateHud();break;
      }
    }
    if(aliveCount===0){level++;updateHud();buildBricks();resetBall();}
    if(ball.y>c.height+12){
      lives--;updateHud();
      if(lives<=0){running=false;ot.textContent='GAME OVER';om.textContent='Score: '+score+' — Level '+level;btn.textContent='Play Again';ov.classList.remove('hidden');}
      else resetBall();
    }
  }
  bricks.forEach(b=>{if(!b.alive)return;x.fillStyle=b.color;x.shadowColor=b.color;x.shadowBlur=8;x.beginPath();x.roundRect(b.x,b.y,b.w,b.h,5);x.fill();});
  x.shadowBlur=0;
  if(paddle){x.fillStyle='#ffffff';x.beginPath();x.roundRect(paddle.x,paddle.y,paddle.w,paddle.h,6);x.fill();}
  if(ball){x.fillStyle='#00e5ff';x.shadowColor='#00e5ff';x.shadowBlur=12;x.beginPath();x.arc(ball.x,ball.y,ball.r,0,Math.PI*2);x.fill();x.shadowBlur=0;}
}
c.addEventListener('mousemove',e=>{if(!paddle)return;const r=c.getBoundingClientRect();paddle.x=(e.clientX-r.left)*(c.width/r.width)-paddle.w/2;});
window.addEventListener('keydown',e=>{keys[e.key]=true;if(['ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();});
window.addEventListener('keyup',e=>keys[e.key]=false);
btn.addEventListener('click',startGame);
paddle={w:104,h:13,x:c.width/2-52,y:c.height-28};buildBricks();resetBall();loop();
</script>
</body>
</html>`
  },
  {
    id: "builtin-star-defender",
    title: "Star Defender",
    category: "Action",
    description:
      "Pilot your interceptor through endless asteroid and drone waves. Fire twin plasma bolts, dodge incoming hulls, and rack up a galactic high score.",
    controls: "Arrow Keys or A/D to steer. Auto-fire is enabled, or hold Space for rapid pulse.",
    tags: ["space", "shooter", "waves", "sci-fi"],
    emoji: "🚀",
    gradient: "linear-gradient(135deg, #0b1437 0%, #3a2376 60%, #0d6efd 100%)",
    uploaderName: "Zorqade",
    uploaderId: "system",
    sourceType: "html",
    plays: 176,
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 2,
    htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Star Defender</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#04060d;color:#eef3ff;font-family:system-ui,sans-serif;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;overflow:hidden}
  .hud{display:flex;gap:24px;font-weight:700;font-size:15px}
  .hud b{color:#2dd4a0}
  .wrap{position:relative;border:2px solid rgba(45,212,160,.4);border-radius:14px;overflow:hidden;box-shadow:0 0 36px rgba(0,180,255,.16)}
  canvas{display:block;background:#050914}
  .ov{position:absolute;inset:0;background:rgba(4,6,13,.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:16px}
  .ov.hidden{display:none}
  .ov h1{color:#2dd4a0;font-size:28px;letter-spacing:.04em}
  .ov p{color:#9caac7;font-size:14px}
  button{background:linear-gradient(135deg,#2dd4a0,#00b4ff);color:#06121b;border:0;border-radius:10px;padding:10px 24px;font-weight:800;cursor:pointer;font-size:15px}
</style>
</head>
<body>
  <div class="hud">
    <span>Score: <b id="sc">0</b></span>
    <span>Wave: <b id="wv">1</b></span>
    <span>Shield: <b id="sh">3</b></span>
  </div>
  <div class="wrap">
    <canvas id="c" width="540" height="440"></canvas>
    <div id="ov" class="ov">
      <h1 id="ot">STAR DEFENDER</h1>
      <p id="om">Move with Arrow Keys or A/D. Hold Space to fire plasma bolts.</p>
      <button id="btn">Launch Ship</button>
    </div>
  </div>
<script>
const c=document.getElementById('c'),ctx=c.getContext('2d');
const sc=document.getElementById('sc'),wv=document.getElementById('wv'),sh=document.getElementById('sh');
const ov=document.getElementById('ov'),ot=document.getElementById('ot'),om=document.getElementById('om'),btn=document.getElementById('btn');
const stars=Array.from({length:60},()=>({x:Math.random()*c.width,y:Math.random()*c.height,s:1+Math.random()*2,v:0.6+Math.random()*1.6}));
let player,bullets=[],enemies=[],particles=[],score=0,wave=1,shield=3,running=false,keys={},shotCd=0,spawnCd=0;

function start(){
  player={x:c.width/2,y:c.height-48,w:34,h:28};
  bullets=[];enemies=[];particles=[];
  score=0;wave=1;shield=3;shotCd=0;spawnCd=20;running=true;
  hud();ov.classList.add('hidden');
}
function hud(){sc.textContent=score;wv.textContent=wave;sh.textContent=shield;}
function burst(x,y,col){
  for(let i=0;i<10;i++){
    const a=Math.random()*Math.PI*2,sp=1+Math.random()*3;
    particles.push({x,y,dx:Math.cos(a)*sp,dy:Math.sin(a)*sp,life:22,col});
  }
}
function loop(){
  requestAnimationFrame(loop);
  ctx.fillStyle='#050914';ctx.fillRect(0,0,c.width,c.height);
  stars.forEach(s=>{s.y+=s.v;if(s.y>c.height){s.y=0;s.x=Math.random()*c.width;}ctx.fillStyle='rgba(255,255,255,0.6)';ctx.fillRect(s.x,s.y,s.s,s.s);});
  if(running){
    if(keys.ArrowLeft||keys.a)player.x-=5.5;
    if(keys.ArrowRight||keys.d)player.x+=5.5;
    player.x=Math.max(20,Math.min(c.width-20,player.x));
    shotCd--;
    if((keys[' ']||true)&&shotCd<=0){
      bullets.push({x:player.x-9,y:player.y-14},{x:player.x+9,y:player.y-14});
      shotCd=keys[' ']?9:16;
    }
    spawnCd--;
    if(spawnCd<=0){
      const r=14+Math.random()*10;
      enemies.push({x:r+Math.random()*(c.width-r*2),y:-r,r,v:1.5+Math.random()*1.2+wave*0.25,hp:wave>2?2:1});
      spawnCd=Math.max(18,52-wave*4);
    }
    bullets.forEach(b=>b.y-=8);bullets=bullets.filter(b=>b.y>-10);
    enemies.forEach(e=>e.y+=e.v);
    for(let i=enemies.length-1;i>=0;i--){
      const e=enemies[i];
      for(let j=bullets.length-1;j>=0;j--){
        const b=bullets[j];
        if(Math.hypot(e.x-b.x,e.y-b.y)<e.r+4){
          bullets.splice(j,1);e.hp--;
          if(e.hp<=0){burst(e.x,e.y,'#ff7b9c');enemies.splice(i,1);score+=25;wave=1+Math.floor(score/250);hud();}
          break;
        }
      }
      if(enemies[i]&&Math.hypot(e.x-player.x,e.y-player.y)<e.r+14){
        burst(e.x,e.y,'#ffd166');enemies.splice(i,1);shield--;hud();
        if(shield<=0){running=false;ot.textContent='SHIP DESTROYED';om.textContent='Score: '+score+' — Wave '+wave;btn.textContent='Play Again';ov.classList.remove('hidden');}
      }else if(enemies[i]&&e.y>c.height+e.r){enemies.splice(i,1);}
    }
  }
  bullets.forEach(b=>{ctx.fillStyle='#00e5ff';ctx.fillRect(b.x-2,b.y-8,4,12);});
  enemies.forEach(e=>{ctx.fillStyle='#ff5470';ctx.beginPath();ctx.arc(e.x,e.y,e.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ffb3c1';ctx.lineWidth=2;ctx.stroke();});
  particles.forEach(p=>{p.x+=p.dx;p.y+=p.dy;p.life--;ctx.globalAlpha=Math.max(0,p.life/22);ctx.fillStyle=p.col;ctx.fillRect(p.x,p.y,3,3);});ctx.globalAlpha=1;particles=particles.filter(p=>p.life>0);
  if(player){
    ctx.fillStyle='#2dd4a0';
    ctx.beginPath();ctx.moveTo(player.x,player.y-18);ctx.lineTo(player.x+16,player.y+12);ctx.lineTo(player.x,player.y+6);ctx.lineTo(player.x-16,player.y+12);ctx.closePath();ctx.fill();
  }
}
window.addEventListener('keydown',e=>{keys[e.key]=true;if(['ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();});
window.addEventListener('keyup',e=>keys[e.key]=false);
btn.addEventListener('click',start);
player={x:c.width/2,y:c.height-48};loop();
</script>
</body>
</html>`
  }
];
