import * as THREE from './vendor/three/three.module.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const lobby=$('#lobby'),hud=$('#hud'),canvas=$('#game');
let W=0,H=0,DPR=1,playing=false,last=0,t=0,storm=90,stormRadius=68,alive=19,health=100,shield=50,ammo=30,reserve=120,score=0,selectedSkin='cyan',reloading=false,reloadTimer=0,sprintHeld=false;
const keys={},touchMove={x:0,y:0},view={x:0,y:0};
const world={bots:[],bullets:[],grenades:[],particles:[]};
let player={x:0,z:14,y:0,vy:0,a:0,vx:0,vz:0,sprint:false,slide:false};
const weapons=[{name:'VX-7',rate:110,damage:22,spread:.025,mag:30,reserve:120},{name:'PULSAR',rate:180,damage:14,spread:.04,mag:24,reserve:96},{name:'KRAIT',rate:420,damage:55,spread:.012,mag:8,reserve:40},{name:'ORION SG',rate:650,damage:12,spread:.12,mag:6,reserve:36}]; let weapon=0,magazines=weapons.map(w=>w.mag),reserves=weapons.map(w=>w.reserve);
let renderer,scene,camera,threeReady=false,worldMeshes=new Map(),stormMesh;

function initThree(){
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  scene=new THREE.Scene();scene.background=new THREE.Color('#77a8d5');scene.fog=new THREE.FogExp2('#8db9c8',.006);
  camera=new THREE.PerspectiveCamera(70,1,.1,260);camera.rotation.order='YXZ';
  scene.add(new THREE.HemisphereLight('#d9efff','#586b43',2));
  const sun=new THREE.DirectionalLight('#fff4cf',2.8);sun.position.set(-35,60,25);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-90;sun.shadow.camera.right=90;sun.shadow.camera.top=90;sun.shadow.camera.bottom=-90;scene.add(sun);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(210,210,40,40),new THREE.MeshStandardMaterial({color:'#66864b',roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  const ringMat=new THREE.MeshBasicMaterial({color:'#76dfff',transparent:true,opacity:.14,side:THREE.DoubleSide,depthWrite:false});stormMesh=new THREE.Mesh(new THREE.CylinderGeometry(68,68,18,48,1,true),ringMat);stormMesh.position.y=9;scene.add(stormMesh);
  const buildings=[[-28,-15,12,18],[-16,-12,9,14],[24,-18,15,22],[38,-30,11,16],[18,-44,18,12],[-42,-38,14,20],[5,-55,10,26],[-55,10,13,18],[58,10,16,14]];
  buildings.forEach((b,i)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(b[2],b[3],b[2]*.8),new THREE.MeshStandardMaterial({color:i%2?'#40586a':'#34495b',roughness:.78}));m.position.set(b[0],b[3]/2,b[1]);m.castShadow=m.receiveShadow=true;scene.add(m);for(let wy=3;wy<b[3]-2;wy+=4)for(let wx=-b[2]*.32;wx<b[2]*.32;wx+=4){const w=new THREE.Mesh(new THREE.PlaneGeometry(1.8,1.4),new THREE.MeshStandardMaterial({color:'#bdd9c6',emissive:'#496b5a',emissiveIntensity:.15}));w.position.set(b[0]+wx,wy,b[1]+b[2]*.41);scene.add(w)}});
  for(let i=0;i<26;i++){let x=((i*37)%170)-85,z=((i*61)%170)-85;if(Math.hypot(x,z)<16)continue;const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.35,.55,3.2,7),new THREE.MeshStandardMaterial({color:'#6f5035'}));trunk.position.set(x,1.6,z);trunk.castShadow=true;scene.add(trunk);const crown=new THREE.Mesh(new THREE.ConeGeometry(2.2,5,8),new THREE.MeshStandardMaterial({color:i%2?'#4f753e':'#3f6843'}));crown.position.set(x,5,z);crown.castShadow=true;scene.add(crown)}
  threeReady=true;resize();
}

function resize(){DPR=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;canvas.width=W*DPR;canvas.height=H*DPR;if(renderer){renderer.setSize(W,H,false);camera.aspect=W/H;camera.updateProjectionMatrix()}}addEventListener('resize',resize);initThree();

let queueTimer;
$('#playBtn').onclick=()=>{clearInterval(queueTimer);$('#queue').classList.remove('hidden');let n=5;$('#countdown').textContent=n;queueTimer=setInterval(()=>{n--;$('#countdown').textContent=n;if(n<=0){clearInterval(queueTimer);startGame()}},600)};
$('#againBtn').onclick=()=>{playing=false;$('#queue').classList.add('hidden');$('#result').classList.remove('active');lobby.classList.remove('hidden');lobby.classList.add('active');hud.classList.add('hidden');canvas.style.display='none'};
$('#lockerBtn').onclick=()=>$('#locker').classList.remove('hidden'); $('.close').onclick=()=>$('#locker').classList.add('hidden');
$$('.skin').forEach(b=>b.onclick=()=>{ $$('.skin').forEach(x=>x.classList.remove('active'));b.classList.add('active');selectedSkin=b.dataset.skin});
$('#modeCard').onclick=()=>weapon=(weapon+1)%weapons.length;

addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='Digit1')selectWeapon(0);if(e.code==='Digit2')selectWeapon(1);if(e.code==='Digit3')selectWeapon(2);if(e.code==='Digit4')selectWeapon(3);if(e.code==='KeyR')reloadWeapon();if(e.code==='Space'&&player.y===0)player.vy=4.5});addEventListener('keyup',e=>keys[e.code]=false);
$$('.weapon-slot').forEach(b=>b.onclick=()=>selectWeapon(Number(b.dataset.slot)));
canvas.addEventListener('mousedown',e=>{if(playing)shoot()});

function setupStick(){const stick=$('#moveStick'),knob=$('#moveKnob');let active=false;function pos(e){let r=stick.getBoundingRect?.()||stick.getBoundingClientRect();let p=e.touches?e.touches[0]:e;let dx=p.clientX-(r.left+r.width/2),dy=p.clientY-(r.top+r.height/2);let len=Math.hypot(dx,dy)||1,m=Math.min(40,len);dx=dx/len*m;dy=dy/len*m;knob.style.transform=`translate(${dx}px,${dy}px)`;touchMove.x=dx/40;touchMove.y=dy/40}stick.onpointerdown=e=>{active=true;stick.setPointerCapture(e.pointerId);pos(e)};stick.onpointermove=e=>{if(active)pos(e)};stick.onpointerup=()=>{active=false;touchMove.x=touchMove.y=0;knob.style.transform=''}}
setupStick();
let looking=false,lastLX=0,lastLY=0;const look=$('#lookZone');look.onpointerdown=e=>{looking=true;lastLX=e.clientX;lastLY=e.clientY;look.setPointerCapture(e.pointerId)};look.onpointermove=e=>{if(!looking)return;view.x+=(e.clientX-lastLX)*.005;view.y=Math.max(-.55,Math.min(.55,view.y-(e.clientY-lastLY)*.004));lastLX=e.clientX;lastLY=e.clientY};look.onpointerup=()=>looking=false;
look.onpointercancel=()=>looking=false;
let fireHold=false;$('#fireBtn').onpointerdown=e=>{e.preventDefault();fireHold=true};$('#fireBtn').onpointerup=()=>fireHold=false;$('#fireBtn').onpointercancel=()=>fireHold=false;$('#aimBtn').onpointerdown=e=>{e.preventDefault();view.y+=.08};
$('#sprintBtn').onpointerdown=e=>{e.preventDefault();sprintHeld=true};$('#sprintBtn').onpointerup=()=>sprintHeld=false;$('#sprintBtn').onpointercancel=()=>sprintHeld=false;
$('#slideBtn').onpointerdown=()=>{player.slide=true;setTimeout(()=>player.slide=false,700)};
$('#jumpBtn').onpointerdown=()=>{if(player.y===0)player.vy=4.5};
$('#grenadeBtn').onpointerdown=throwGrenade;

function startGame(){lobby.classList.remove('active');lobby.classList.add('hidden');hud.classList.remove('hidden');canvas.style.display='block';$('#result').classList.remove('active');playing=true;health=100;shield=50;alive=19;score=0;storm=90;stormRadius=68;weapon=0;reloading=false;reloadTimer=0;magazines=weapons.map(w=>w.mag);reserves=weapons.map(w=>w.reserve);ammo=magazines[weapon];reserve=reserves[weapon];world.bots=[];world.bullets=[];world.grenades=[];world.particles=[];player={x:0,z:14,y:0,vy:0,a:0,vx:0,vz:0,sprint:false,slide:false};for(let i=0;i<18;i++){let ang=Math.random()*Math.PI*2,r=35+Math.random()*70;world.bots.push({x:Math.cos(ang)*r,z:Math.sin(ang)*r,hp:60+Math.random()*40,a:Math.random()*6.28,cool:Math.random()*2,alive:true,hit:0})}syncAmmo();updateWeaponUI();last=performance.now();requestAnimationFrame(loop)}

function syncAmmo(){magazines[weapon]=ammo;reserves[weapon]=reserve;$('#ammo').textContent=ammo;$('#reserve').textContent=reserve}
function selectWeapon(index){if(index<0||index>=weapons.length||index===weapon)return;syncAmmo();weapon=index;ammo=magazines[weapon];reserve=reserves[weapon];reloading=false;reloadTimer=0;syncAmmo();updateWeaponUI()}
function updateWeaponUI(){const w=weapons[weapon];$('#weaponName').textContent=w.name;$$('.weapon-slot').forEach((b,i)=>b.classList.toggle('active',i===weapon))}
function reloadWeapon(){if(!playing||reloading||ammo>=weapons[weapon].mag||reserve<=0)return;reloading=true;reloadTimer=1.05}
let lastShot=0;function shoot(){let now=performance.now(),w=weapons[weapon];if(reloading||now-lastShot<w.rate)return;if(ammo<=0){reloadWeapon();return}lastShot=now;ammo--;syncAmmo();if(ammo===0)reloadWeapon();let a=player.a+view.x+(Math.random()-0.5)*w.spread;world.bullets.push({x:player.x,z:player.z,a,life:.5,enemy:false,speed:70,damage:w.damage});}
function throwGrenade(){world.grenades.push({x:player.x,z:player.z,vx:Math.cos(player.a+view.x)*14,vz:Math.sin(player.a+view.x)*14,life:2.2})}
function loop(now){if(!playing)return;let dt=Math.min((now-last)/1000,.033);last=now;t+=dt;update(dt);draw();requestAnimationFrame(loop)}
function update(dt){if(fireHold)shoot();if(reloading){reloadTimer-=dt;if(reloadTimer<=0){let loaded=Math.min(weapons[weapon].mag-ammo,reserve);ammo+=loaded;reserve-=loaded;reloading=false;syncAmmo()}}let mx=(keys.KeyD?1:0)-(keys.KeyA?1:0)+touchMove.x,mz=(keys.KeyW?1:0)-(keys.KeyS?1:0)-touchMove.y;let inputLen=Math.hypot(mx,mz);if(inputLen>1){mx/=inputLen;mz/=inputLen}player.sprint=!!(keys.ShiftLeft||keys.ShiftRight||sprintHeld);let speed=(player.sprint?12:7)*(player.slide?.65:1);let a=player.a+view.x;player.vx+=(Math.cos(a)*mx+Math.cos(a+Math.PI/2)*mz)*speed*dt*8;player.vz+=(Math.sin(a)*mx+Math.sin(a+Math.PI/2)*mz)*speed*dt*8;player.vx*=.82;player.vz*=.82;player.x+=player.vx*dt;player.z+=player.vz*dt;if(player.y>0||player.vy>0){player.vy-=2.2*dt;player.y=Math.max(0,player.y+player.vy*dt);if(player.y===0)player.vy=0}
 let distFromCenter=Math.hypot(player.x,player.z);if(distFromCenter>stormRadius){takeDamage(dt*14);if(health<=0)return endMatch(false)}
 for(let b of world.bots){if(!b.alive)continue;let dx=player.x-b.x,dz=player.z-b.z,d=Math.hypot(dx,dz);b.a=Math.atan2(dz,dx);if(d>20){b.x+=Math.cos(b.a)*dt*2.5;b.z+=Math.sin(b.a)*dt*2.5}else if(d<9){b.x-=Math.cos(b.a)*dt*1.5;b.z-=Math.sin(b.a)*dt*1.5}b.cool-=dt;if(d<46&&b.cool<=0){b.cool=1.1+Math.random()*1.2;let aim=Math.atan2(player.z-b.z,player.x-b.x)+(Math.random()-.5)*.11;world.bullets.push({x:b.x,z:b.z,a:aim,life:2.2,enemy:true,speed:22,damage:7+Math.random()*5})}b.hit=Math.max(0,b.hit-dt)}
 for(let bl of world.bullets){bl.x+=Math.cos(bl.a)*bl.speed*dt;bl.z+=Math.sin(bl.a)*bl.speed*dt;bl.life-=dt;if(bl.enemy&&Math.hypot(bl.x-player.x,bl.z-player.z)<1.25){takeDamage(bl.damage);bl.life=0;if(health<=0)return endMatch(false)}else if(!bl.enemy)for(let b of world.bots){if(b.alive&&Math.hypot(bl.x-b.x,bl.z-b.z)<2.2){b.hp-=bl.damage;b.hit=.12;bl.life=0;hitmarker();if(b.hp<=0){b.alive=false;alive--;score++;feed(`◆ ${weapons[weapon].name}  K.O.  BOT-${Math.floor(10+Math.random()*89)}`);if(alive<=1)return endMatch(true)}break}}}
 for(let g of world.grenades){g.life-=dt;g.x+=g.vx*dt;g.z+=g.vz*dt;g.vx*=.98;g.vz*=.98;if(g.life<=0){explode(g);g.life=-99}}world.bullets=world.bullets.filter(b=>b.life>0);world.grenades=world.grenades.filter(g=>g.life>-1);world.particles=world.particles.filter(p=>(p.life-=dt)>0);
 storm-=dt;if(storm<=0){stormRadius=Math.max(24,stormRadius-11);storm=45;feed(`STURMZONE VERKLEINERT · ${stormRadius}m`)}let seconds=Math.max(0,Math.ceil(storm)),minutes=Math.floor(seconds/60);$('#stormTimer').textContent=`${String(minutes).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;if(storm<15)$('#stormTimer').parentElement.classList.add('hot');else $('.storm').classList.remove('hot');
 $('#healthText').textContent=Math.ceil(health);$('#healthFill').style.width=Math.max(0,health)+'%';$('#shieldText').textContent=Math.ceil(shield);$('#shieldFill').style.width=Math.max(0,shield*2)+'%';$('#alive').textContent=alive;
}
function takeDamage(amount){let absorbed=Math.min(shield,amount);shield=Math.max(0,shield-absorbed);health=Math.max(0,health-(amount-absorbed));hurt()}
function hurt(){hud.animate([{filter:'none'},{filter:'sepia(1) saturate(3) hue-rotate(300deg)'},{filter:'none'}],{duration:180})}
function hitmarker(){let h=$('#hitmarker');h.style.opacity=1;setTimeout(()=>h.style.opacity=0,90)}
function feed(s){let f=$('#killfeed');let d=document.createElement('div');d.className='kill';d.textContent=s;f.prepend(d);setTimeout(()=>d.remove(),3500)}
function explode(g){world.particles.push({x:g.x,z:g.z,life:.6});for(let b of world.bots){if(b.alive&&Math.hypot(g.x-b.x,g.z-b.z)<9){b.hp-=70;b.hit=.2;if(b.hp<=0){b.alive=false;alive--;score++;feed('● Grenade  K.O.  BOT-'+Math.floor(10+Math.random()*89));if(alive<=1)return endMatch(true)}}}}

function makeBotMesh(){
  const group=new THREE.Group();const skinMat=new THREE.MeshStandardMaterial({color:selectedSkin==='orange'?'#cf7a32':selectedSkin==='violet'?'#8263a6':'#55c9ca',roughness:.7});
  const body=new THREE.Mesh(new THREE.CapsuleGeometry(.55,1.05,4,8),new THREE.MeshStandardMaterial({color:'#506d82',roughness:.75}));body.position.y=1.35;body.castShadow=true;group.add(body);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.38,12,8),new THREE.MeshStandardMaterial({color:'#d1a072'}));head.position.y=2.35;head.castShadow=true;group.add(head);
  const armor=new THREE.Mesh(new THREE.BoxGeometry(.78,.25,.4),skinMat);armor.position.set(0,1.85,.05);group.add(armor);
  return group;
}

function syncWorldMeshes(){
  if(!threeReady)return;
  const active=new Set();
  for(let i=0;i<world.bots.length;i++){const b=world.bots[i];if(!b.alive)continue;let key='bot-'+i;active.add(key);let m=worldMeshes.get(key);if(!m){m=makeBotMesh();scene.add(m);worldMeshes.set(key,m)}m.visible=true;m.position.set(b.x,0,b.z);m.rotation.y=b.a+Math.PI/2;if(b.hit>0)m.children.forEach(c=>{if(c.material)c.material.emissive?.set('#ffffff')});else m.children.forEach(c=>{if(c.material)c.material.emissive?.set('#000000')});}
  for(let i=0;i<world.bullets.length;i++){const bl=world.bullets[i],key='bullet-'+i;active.add(key);let m=worldMeshes.get(key);if(!m){m=new THREE.Mesh(new THREE.SphereGeometry(.09,8,6),new THREE.MeshBasicMaterial({color:bl.enemy?'#ff6c55':'#fff6a5'}));scene.add(m);worldMeshes.set(key,m)}m.position.set(bl.x,.7,bl.z)}
  for(let i=0;i<world.grenades.length;i++){const g=world.grenades[i],key='grenade-'+i;active.add(key);let m=worldMeshes.get(key);if(!m){m=new THREE.Mesh(new THREE.SphereGeometry(.22,10,8),new THREE.MeshStandardMaterial({color:'#baf03a',roughness:.5,metalness:.3}));scene.add(m);worldMeshes.set(key,m)}m.position.set(g.x,.25,g.z)}
  for(let [key,m] of worldMeshes){if(!active.has(key)){scene.remove(m);worldMeshes.delete(key)}}
}

function draw(){
  if(!threeReady)return;
  syncWorldMeshes();
  const angle=player.a+view.x;
  camera.position.set(player.x,player.slide?1.05:2.05+player.y,camera.position.z);
  camera.position.x=player.x;camera.position.z=player.z;
  camera.rotation.set(view.y,angle,0,'YXZ');
  if(stormMesh){stormMesh.geometry.dispose();stormMesh.geometry=new THREE.CylinderGeometry(stormRadius,stormRadius,18,48,1,true);stormMesh.position.set(0,9,0)}
  renderer.render(scene,camera);
}
function endMatch(win){playing=false;hud.classList.add('hidden');canvas.style.display='none';$('#resultTitle').textContent=win?'SIEG!':'AUSGESCHIEDEN';$('#resultRank').textContent=win?'#1':`#${20-alive}`;$('#resultText').textContent=`${score} Eliminierungen · ${alive} Überlebende verbleibend`;$('#result').classList.add('active')}
