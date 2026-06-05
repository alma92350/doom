/* ===== game.js — engine: raycaster, player, combat, loop, UI ===== */
(() => {
"use strict";

// ---------- DOM ----------
const screen = document.getElementById("screen");
const ctx = screen.getContext("2d");
const W = screen.width, H = screen.height;
const minimap = document.getElementById("minimap");
const mctx = minimap.getContext("2d");
const faceCanvas = document.getElementById("face");
const fctx = faceCanvas.getContext("2d");

const el = id => document.getElementById(id);
const ui = {
  ammo: el("ammo-val"), health: el("health-val"), armor: el("armor-val"),
  arms: el("arms-grid"), level: el("level-name"), kills: el("kills-stat"),
  secrets: el("secrets-stat"), fps: el("fps-stat"), messages: el("messages"),
  flash: el("flash"), crosshair: el("crosshair"),
  menu: el("menu"), pause: el("pause"), death: el("death"),
  inter: el("intermission"), victory: el("victory"),
  helpPanel: el("help-panel"),
};

// ---------- constants ----------
const FOV = 0.66;          // camera plane half-width (≈66°)
const MAX_VIEW = 22;       // fog distance
const MOVE_SPEED = 3.2;
const RUN_MULT = 1.7;
const TURN_SPEED = 2.6;
const PLAYER_RADIUS = 0.25;

// ---------- game state ----------
const Game = {
  state: "menu",     // menu | playing | paused | dead | intermission | victory
  difficulty: 1,
  levelIndex: 0,
  map: null, mapMeta: null,
  player: null,
  entities: [],
  doors: [],         // {x,y,open(0..1),target,timer,locked}
  projectiles: [],   // stored in entities with kind 'projectile'
  effects: [],       // explosions / blood
  zbuffer: new Float32Array(W),
  time: 0,
  totalKills: 0, killCount: 0, totalSecrets: 0, secretCount: 0,
  totalScore: 0, levelScore: 0,
  startTime: 0,
  bigMap: false,
  hurtPlayer, spawnProjectile, doorAt, // exposed for entities.js AI
};

// ---------- input ----------
const keys = {};
let mouseLocked = false;
let firing = false;

window.addEventListener("keydown", e => {
  keys[e.code] = true;
  if (Game.state === "playing") {
    if (e.code === "Tab") { e.preventDefault(); toggleBigMap(); }
    if (e.code.startsWith("Digit")) selectWeapon(+e.code.slice(5));
    if (e.code === "Space" || e.code === "KeyE") tryUse();
    if (e.code === "KeyM") toggleMute();
    if (e.code === "KeyP" || e.code === "Escape") pauseGame();
  } else if (e.code === "Escape" && Game.state === "paused") {
    resumeGame();
  }
});
window.addEventListener("keyup", e => { keys[e.code] = false; });

screen.addEventListener("click", () => {
  if (Game.state === "playing" && !mouseLocked) screen.requestPointerLock();
});
document.addEventListener("pointerlockchange", () => {
  mouseLocked = document.pointerLockElement === screen;
});
document.addEventListener("mousemove", e => {
  if (mouseLocked && Game.state === "playing")
    Game.player.angle += e.movementX * 0.0022;
});
document.addEventListener("mousedown", e => { if (e.button === 0) firing = true; });
document.addEventListener("mouseup", e => { if (e.button === 0) firing = false; });

// menu / overlay buttons
document.querySelectorAll("[data-act]").forEach(b => {
  b.addEventListener("click", () => handleAction(b.dataset.act));
});
document.querySelectorAll("[data-diff]").forEach(b => {
  b.addEventListener("click", () => {
    Game.difficulty = +b.dataset.diff;
    document.querySelectorAll("[data-diff]").forEach(x => x.classList.remove("active"));
    b.classList.add("active");
  });
});

function handleAction(act) {
  Sound.init(); Sound.resume();
  switch (act) {
    case "start": startGame(); break;
    case "help": ui.helpPanel.classList.remove("hidden"); break;
    case "back": ui.helpPanel.classList.add("hidden"); break;
    case "resume": resumeGame(); break;
    case "restart": startLevel(Game.levelIndex); break;
    case "next": nextLevel(); break;
    case "quit": quitToMenu(); break;
  }
}

// ---------- player factory ----------
function newPlayer() {
  return {
    x: 2.5, y: 2.5, angle: 0,
    health: 100, armor: 0,
    ammo: { bullets: 50, shells: 0, rockets: 0, cells: 0 },
    maxAmmo: { bullets: 200, shells: 50, rockets: 50, cells: 300 },
    weapons: { 1: true, 2: true, 3: false, 4: false, 5: false, 6: false, 7: false },
    currentWeapon: 2, pendingWeapon: null,
    keys: { red: false, blue: false, yellow: false },
    fireTimer: 0, recoil: 0, bob: 0, bobPhase: 0,
    flashTimer: 0, hurtTimer: 0, dead: false,
    faceState: "normal", faceTimer: 0, faceDir: 0,
  };
}

// ---------- level setup ----------
function startGame() {
  Game.totalScore = 0;
  startLevel(0);
}

function startLevel(idx) {
  Game.levelIndex = idx;
  const m = MAPS[idx];
  Game.mapMeta = m;
  // deep copy grid so doors etc. can be tracked separately
  Game.map = m.grid.map(row => row.slice());
  Game.player = newPlayer();
  Game.entities = [];
  Game.effects = [];
  Game.doors = [];
  Game.killCount = 0; Game.totalKills = 0;
  Game.secretCount = 0; Game.totalSecrets = 0;
  Game.levelScore = 0;
  Game.bigMap = false;
  minimap.classList.remove("big");

  // build doors from grid
  for (let y = 0; y < Game.map.length; y++)
    for (let x = 0; x < Game.map[0].length; x++) {
      const t = Game.map[y][x];
      if (isDoorTile(t)) {
        const vertical = isSolidTile(Game.map[y][x-1]) && isSolidTile(Game.map[y][x+1]);
        Game.doors.push({ x, y, open: 0, target: 0, timer: 0, locked: t === 7, vertical });
      }
    }

  // spawn things
  for (const thing of m.things) {
    if (thing.t === "player") {
      Game.player.x = thing.x; Game.player.y = thing.y; Game.player.angle = thing.dir || 0;
      continue;
    }
    const e = spawnEntity(thing);
    if (!e) continue;
    if (e.kind === "enemy") {
      // difficulty scaling
      if (Game.difficulty === 0 && Math.random() < 0.25) continue; // fewer foes
      if (Game.difficulty >= 2) e.hp = e.maxHp = Math.round(e.maxHp * 1.15);
      Game.totalKills++;
    }
    if (e.kind === "secret_marker") Game.totalSecrets++;
    Game.entities.push(e);
  }

  ui.level.textContent = m.name;
  showMessage(m.name, "#ffb000");
  setState("playing");
  Sound.startMusic();
  updateHUD();
  Game.startTime = performance.now();
}

function nextLevel() {
  Game.totalScore += Game.levelScore;
  if (Game.levelIndex + 1 >= MAPS.length) {
    setState("victory");
    el("victory-stats").textContent =
      `Total Score: ${Game.totalScore}   —   Skill: ${["Too Young","Hurt Me Plenty","Ultra-Violence","Nightmare"][Game.difficulty]}`;
    Sound.stopMusic();
  } else {
    startLevel(Game.levelIndex + 1);
  }
}

function quitToMenu() { setState("menu"); Sound.stopMusic(); if (mouseLocked) document.exitPointerLock(); }

function setState(s) {
  Game.state = s;
  ui.menu.classList.toggle("hidden", s !== "menu");
  ui.pause.classList.toggle("hidden", s !== "paused");
  ui.death.classList.toggle("hidden", s !== "dead");
  ui.inter.classList.toggle("hidden", s !== "intermission");
  ui.victory.classList.toggle("hidden", s !== "victory");
  ui.crosshair.classList.toggle("show", s === "playing");
}

function pauseGame() {
  if (Game.state !== "playing") return;
  setState("paused");
  if (mouseLocked) document.exitPointerLock();
}
function resumeGame() { if (Game.state === "paused") { setState("playing"); screen.requestPointerLock(); } }

function toggleMute() {
  const m = Sound.toggleMute();
  showMessage(m ? "Sound OFF" : "Sound ON", "#aaa");
}
function toggleBigMap() { Game.bigMap = !Game.bigMap; minimap.classList.toggle("big", Game.bigMap); }

// ---------- messages ----------
function showMessage(text, color) {
  const d = document.createElement("div");
  d.className = "msg";
  d.style.color = color || "#fff";
  d.textContent = text;
  ui.messages.appendChild(d);
  setTimeout(() => d.classList.add("fade"), 2600);
  setTimeout(() => d.remove(), 3200);
  while (ui.messages.children.length > 5) ui.messages.firstChild.remove();
}

// ---------- doors ----------
function doorAt(x, y) {
  for (const d of Game.doors) if (d.x === x && d.y === y) return d;
  return null;
}

function tryUse() {
  const p = Game.player;
  // check the cell directly in front of the player
  const fx = p.x + Math.cos(p.angle) * 0.9;
  const fy = p.y + Math.sin(p.angle) * 0.9;
  const cx = fx | 0, cy = fy | 0;
  const tile = Game.map[cy] && Game.map[cy][cx];
  if (tile === undefined) return;

  if (isDoorTile(tile)) {
    const d = doorAt(cx, cy);
    if (!d) return;
    if (d.locked && !p.keys.red) {
      showMessage("You need the RED keycard!", "#f55");
      Sound.play("nothing");
      return;
    }
    d.target = d.target > 0.5 ? 0 : 1;
    d.timer = 0;
    Sound.play("door");
  } else if (tile === 8) {           // exit switch
    Sound.play("levelup");
    completeLevel();
  } else if (tile === 9) {           // generic switch (opens all unlocked doors)
    Sound.play("switch");
    Game.doors.forEach(d => { if (!d.locked) { d.target = 1; d.timer = 0; } });
    showMessage("A door opens somewhere...", "#ffb000");
  } else {
    Sound.play("nothing");
  }
}

function updateDoors(dt) {
  for (const d of Game.doors) {
    if (d.open !== d.target) {
      const dir = d.target > d.open ? 1 : -1;
      // don't close on top of player/enemy
      if (dir < 0 && entityInCell(d.x, d.y)) { d.target = 1; continue; }
      d.open += dir * dt * 1.8;
      d.open = Math.max(0, Math.min(1, d.open));
    } else if (d.target === 1) {
      // auto-close after a while
      d.timer += dt;
      if (d.timer > 6 && !entityInCell(d.x, d.y)) { d.target = 0; d.timer = 0; Sound.play("door"); }
    }
  }
}
function entityInCell(cx, cy) {
  const p = Game.player;
  if ((p.x | 0) === cx && (p.y | 0) === cy) return true;
  for (const e of Game.entities)
    if (e.kind === "enemy" && e.state !== "dead" && (e.x | 0) === cx && (e.y | 0) === cy) return true;
  return false;
}

function completeLevel() {
  const t = ((performance.now() - Game.startTime) / 1000) | 0;
  const kp = Game.totalKills ? Math.round(100 * Game.killCount / Game.totalKills) : 100;
  const sp = Game.totalSecrets ? Math.round(100 * Game.secretCount / Game.totalSecrets) : 100;
  Game.levelScore += kp * 10 + sp * 20 + Math.max(0, 1000 - t * 5);
  el("inter-stats").innerHTML =
    `Kills: ${Game.killCount}/${Game.totalKills} (${kp}%)<br>` +
    `Secrets: ${Game.secretCount}/${Game.totalSecrets} (${sp}%)<br>` +
    `Time: ${(t/60|0)}:${("0"+(t%60)).slice(-2)}<br>` +
    `Level Score: ${Game.levelScore}`;
  setState("intermission");
  Sound.stopMusic();
  if (mouseLocked) document.exitPointerLock();
}

// ---------- weapon selection ----------
function selectWeapon(n) {
  const p = Game.player;
  if (n === 1) {                // toggle fist / chainsaw
    if (p.currentWeapon === 1 && p.weapons[7]) p.pendingWeapon = 7;
    else if (p.currentWeapon === 7) p.pendingWeapon = 1;
    else p.pendingWeapon = p.weapons[7] ? 7 : 1;
  } else if (WEAPONS[n] && p.weapons[n]) {
    p.pendingWeapon = n;
  }
}

// ---------- firing ----------
function tryFire(dt) {
  const p = Game.player;
  if (p.fireTimer > 0) return;
  const w = WEAPONS[p.currentWeapon];
  if (w.ammo && p.ammo[w.ammo] < w.use) {
    // auto-switch to a weapon with ammo (pistol/fist)
    if (p.ammo.bullets >= 1 && p.weapons[2]) p.pendingWeapon = 2;
    else p.pendingWeapon = 1;
    Sound.play("nothing");
    p.fireTimer = 0.25;
    return;
  }
  if (w.ammo) p.ammo[w.ammo] -= w.use;
  p.fireTimer = w.rate;
  p.recoil = 1; p.flashTimer = 0.06;
  p.faceState = "attack"; p.faceTimer = 0.2;
  Sound.play(w.sound);

  if (w.type === "melee") {
    fireHitscan(w, 1);
  } else if (w.type === "hitscan") {
    for (let i = 0; i < w.pellets; i++) fireHitscan(w, 1);
  } else if (w.type === "projectile") {
    const a = p.angle + (Math.random() - 0.5) * w.spread;
    const tx = p.x + Math.cos(a) * 30, ty = p.y + Math.sin(a) * 30;
    spawnProjectile(p.x + Math.cos(p.angle) * 0.4, p.y + Math.sin(p.angle) * 0.4,
      tx, ty, w.projectile, w.projSpeed, w.damage, true, w.splash);
  }
  updateHUD();
}

// hitscan: march a ray, hit first wall or entity
function fireHitscan(w, dmgMult) {
  const p = Game.player;
  const a = p.angle + (Math.random() - 0.5) * w.spread;
  const dx = Math.cos(a), dy = Math.sin(a);
  const stepN = 200;
  const stepLen = w.range / stepN;
  for (let i = 1; i <= stepN; i++) {
    const t = i * stepLen;
    const rx = p.x + dx * t, ry = p.y + dy * t;
    const cx = rx | 0, cy = ry | 0;
    if (cy < 0 || cx < 0 || cy >= Game.map.length || cx >= Game.map[0].length) return;
    const tile = Game.map[cy][cx];
    if (tile !== 0) {
      if (isDoorTile(tile)) { const d = doorAt(cx, cy); if (d && d.open > 0.8) continue; }
      // wall hit — spark
      spawnEffect(rx, ry, "spark");
      return;
    }
    // entity hit?
    for (const e of Game.entities) {
      if ((e.kind !== "enemy" && e.kind !== "barrel") || e.state === "dead" || e.remove) continue;
      const rad = e.kind === "barrel" ? 0.4 : e.def.radius + 0.15;
      if (Math.hypot(e.x - rx, e.y - ry) < rad) {
        damageEntity(e, w.damage * dmgMult);
        spawnEffect(rx, ry, "blood");
        return;
      }
    }
  }
}

// ---------- projectiles ----------
function spawnProjectile(x, y, tx, ty, sprite, speed, damage, friendly, splash) {
  const a = Math.atan2(ty - y, tx - x);
  Game.entities.push({
    id: -1, kind: "projectile", x, y,
    vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
    sprite, damage, friendly: !!friendly, splash: splash || 0,
    scale: 0.4, vOff: 0, life: 5, remove: false,
  });
}

function updateProjectiles(dt) {
  for (const e of Game.entities) {
    if (e.kind !== "projectile" || e.remove) continue;
    e.life -= dt;
    if (e.life <= 0) { e.remove = true; continue; }
    const nx = e.x + e.vx * dt, ny = e.y + e.vy * dt;
    const cx = nx | 0, cy = ny | 0;
    let hitWall = false;
    if (cy < 0 || cx < 0 || cy >= Game.map.length || cx >= Game.map[0].length) hitWall = true;
    else {
      const tile = Game.map[cy][cx];
      if (tile !== 0) {
        if (isDoorTile(tile)) { const d = doorAt(cx, cy); if (!(d && d.open > 0.8)) hitWall = true; }
        else hitWall = true;
      }
    }
    if (hitWall) { detonate(e); continue; }
    // hit target?
    if (e.friendly) {
      for (const o of Game.entities) {
        if ((o.kind !== "enemy" && o.kind !== "barrel") || o.state === "dead" || o.remove) continue;
        const rad = o.kind === "barrel" ? 0.45 : o.def.radius + 0.2;
        if (Math.hypot(o.x - nx, o.y - ny) < rad) { detonate(e, o); break; }
      }
    } else {
      if (Math.hypot(Game.player.x - nx, Game.player.y - ny) < PLAYER_RADIUS + 0.2) { detonate(e); break; }
    }
    if (!e.remove) { e.x = nx; e.y = ny; }
  }
}

function detonate(e, directTarget) {
  e.remove = true;
  if (e.splash > 0) {
    Sound.play("explosion");
    spawnEffect(e.x, e.y, "explosion");
    // splash all entities + player
    for (const o of Game.entities) {
      if ((o.kind !== "enemy" && o.kind !== "barrel") || o.state === "dead" || o.remove) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d < e.splash) damageEntity(o, e.damage * (1 - d / e.splash));
    }
    const pd = Math.hypot(Game.player.x - e.x, Game.player.y - e.y);
    if (pd < e.splash) hurtPlayer(e.damage * 0.5 * (1 - pd / e.splash), null);
  } else {
    if (directTarget) damageEntity(directTarget, e.damage);
    else if (!e.friendly) hurtPlayer(e.damage, null);
    spawnEffect(e.x, e.y, e.friendly ? "spark" : "blood");
  }
}

// ---------- damage ----------
function damageEntity(e, amount) {
  if (e.kind === "barrel") {
    e.hp -= amount;
    if (e.hp <= 0 && !e.remove) {
      e.remove = true;
      Sound.play("explosion");
      spawnEffect(e.x, e.y, "explosion");
      // barrel splash
      for (const o of Game.entities) {
        if (o === e || o.remove) continue;
        if ((o.kind === "enemy" && o.state !== "dead") || o.kind === "barrel") {
          const d = Math.hypot(o.x - e.x, o.y - e.y);
          if (d < 2.5) damageEntity(o, 60 * (1 - d / 2.5));
        }
      }
      const pd = Math.hypot(Game.player.x - e.x, Game.player.y - e.y);
      if (pd < 2.5) hurtPlayer(60 * (1 - pd / 2.5), null);
    }
    return;
  }
  if (e.kind !== "enemy" || e.state === "dead") return;
  e.hp -= amount;
  e.awake = true;
  if (e.hp <= 0) {
    killEnemy(e);
  } else if (Math.random() < e.def.pain) {
    e.state = "pain"; e.painTimer = 0.18; Sound.play("hurt");
  }
}

function killEnemy(e) {
  e.state = "dead"; e.dead = true; e.deadTimer = 0;
  e.sprite = e.def.corpse;
  Sound.play(e.def.death);
  Game.killCount++;
  Game.levelScore += e.def.points;
  Game.player.faceState = "evil"; Game.player.faceTimer = 0.6;
  if (e.def.drop && Math.random() < 0.5) {
    const item = spawnEntity({ t: e.def.drop, x: e.x, y: e.y });
    if (item) Game.entities.push(item);
  }
  if (e.def.boss) {
    showMessage("The Baron of Hell is slain!", "#ffb000");
    Sound.play("secret");
  }
}

function hurtPlayer(amount, source) {
  const p = Game.player;
  if (p.dead) return;
  amount = Math.round(amount);
  // armor absorbs 1/3
  if (p.armor > 0) {
    const absorbed = Math.min(p.armor, Math.round(amount / 3));
    p.armor -= absorbed; amount -= absorbed;
  }
  p.health -= amount;
  p.hurtTimer = 0.3;
  p.faceState = "hurt"; p.faceTimer = 0.4;
  if (source) p.faceDir = Math.sign(angleDiff(Math.atan2(source.y - p.y, source.x - p.x), p.angle));
  flashScreen("rgba(180,0,0,0.45)");
  Sound.play("hurt");
  if (p.health <= 0) playerDeath();
  updateHUD();
}

function playerDeath() {
  const p = Game.player;
  p.health = 0; p.dead = true;
  p.faceState = "dead";
  Sound.play("death");
  Sound.stopMusic();
  const t = ((performance.now() - Game.startTime) / 1000) | 0;
  el("death-stats").innerHTML =
    `You fell on ${Game.mapMeta.name}<br>Kills: ${Game.killCount}/${Game.totalKills}<br>Score: ${Game.totalScore + Game.levelScore}`;
  setTimeout(() => { if (Game.state === "playing") { setState("dead"); if (mouseLocked) document.exitPointerLock(); } }, 1200);
}

// ---------- effects ----------
function spawnEffect(x, y, type) {
  const cfg = {
    explosion: { life: 0.5, maxR: 1.2, color: "#ff8800" },
    blood:     { life: 0.3, maxR: 0.3, color: "#aa0000" },
    spark:     { life: 0.2, maxR: 0.2, color: "#ffdd66" },
  }[type];
  Game.effects.push({ x, y, type, t: 0, ...cfg });
}
function updateEffects(dt) {
  for (const f of Game.effects) f.t += dt;
  Game.effects = Game.effects.filter(f => f.t < f.life);
}

// ---------- pickups ----------
function checkPickups() {
  const p = Game.player;
  for (const e of Game.entities) {
    if (e.remove) continue;
    if (e.kind === "item") {
      if (Math.hypot(e.x - p.x, e.y - p.y) < 0.5) {
        const got = e.def.apply(p);
        if (got !== false) {
          e.remove = true;
          showMessage(e.def.msg, "#ffd86a");
          Sound.play(e.def.sound);
          p.faceState = "happy"; p.faceTimer = 0.3;
          flashScreen("rgba(180,160,40,0.18)");
          if (p.pendingWeapon) {}  // handled in update
          updateHUD();
        }
      }
    } else if (e.kind === "secret_marker" && !e.taken) {
      if (Math.hypot(e.x - p.x, e.y - p.y) < 0.6) {
        e.taken = true; e.remove = true;
        Game.secretCount++;
        showMessage("A secret is revealed!", "#33ff88");
        Sound.play("secret");
        updateHUD();
      }
    }
  }
}

// ---------- player movement ----------
function updatePlayer(dt) {
  const p = Game.player;
  if (p.dead) { p.recoil = Math.max(0, p.recoil - dt * 3); return; }

  // weapon switch (with a tiny delay feel)
  if (p.pendingWeapon && p.fireTimer <= 0) { p.currentWeapon = p.pendingWeapon; p.pendingWeapon = null; updateHUD(); }

  const run = keys.ShiftLeft || keys.ShiftRight ? RUN_MULT : 1;
  const speed = MOVE_SPEED * run * dt;
  let mx = 0, my = 0;
  const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  if (keys.KeyW || keys.ArrowUp)    { mx += cos; my += sin; }
  if (keys.KeyS || keys.ArrowDown)  { mx -= cos; my -= sin; }
  if (keys.KeyA)                    { mx += sin; my -= cos; }
  if (keys.KeyD)                    { mx -= sin; my += cos; }
  if (keys.ArrowLeft)  p.angle -= TURN_SPEED * dt;
  if (keys.ArrowRight) p.angle += TURN_SPEED * dt;

  const len = Math.hypot(mx, my);
  if (len > 0) {
    mx = mx / len * speed; my = my / len * speed;
    movePlayer(mx, my);
    p.bobPhase += dt * 9 * run;
  } else {
    p.bobPhase += dt * 2;
  }
  p.bob = Math.sin(p.bobPhase) * (len > 0 ? 6 : 1.5);

  // firing
  if ((firing || keys.ControlLeft || keys.ControlRight)) tryFire(dt);

  p.fireTimer = Math.max(0, p.fireTimer - dt);
  p.recoil = Math.max(0, p.recoil - dt * 5);
  p.flashTimer = Math.max(0, p.flashTimer - dt);
  p.hurtTimer = Math.max(0, p.hurtTimer - dt);
  if (p.faceTimer > 0) { p.faceTimer -= dt; if (p.faceTimer <= 0 && p.faceState !== "dead") p.faceState = "normal"; }

  checkPickups();
}

function movePlayer(mx, my) {
  const p = Game.player;
  if (!blocked(p.x + mx, p.y, PLAYER_RADIUS)) p.x += mx;
  if (!blocked(p.x, p.y + my, PLAYER_RADIUS)) p.y += my;
}

function blocked(x, y, r) {
  for (const [ox, oy] of [[r,0],[-r,0],[0,r],[0,-r]]) {
    const cx = (x + ox) | 0, cy = (y + oy) | 0;
    if (cx < 0 || cy < 0 || cy >= Game.map.length || cx >= Game.map[0].length) return true;
    const tile = Game.map[cy][cx];
    if (tile === 0) continue;
    if (isDoorTile(tile)) { const d = doorAt(cx, cy); if (d && d.open >= 0.85) continue; return true; }
    return true;
  }
  // block on live enemies (so you can't walk through them)
  for (const e of Game.entities) {
    if (e.kind === "enemy" && e.state !== "dead" && Math.hypot(e.x - x, e.y - y) < e.def.radius + r) return true;
    if (e.kind === "barrel" && !e.remove && Math.hypot(e.x - x, e.y - y) < 0.4 + r) return true;
  }
  return false;
}

// ---------- raycasting renderer ----------
function render() {
  const p = Game.player;
  const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
  const planeX = -dirY * FOV, planeY = dirX * FOV;
  const meta = Game.mapMeta;

  // ceiling & floor (gradient)
  const horizon = H / 2;
  let g = ctx.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, shade(meta.ceil, 0.5)); g.addColorStop(1, shade(meta.ceil, 1));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizon);
  g = ctx.createLinearGradient(0, horizon, 0, H);
  g.addColorStop(0, shade(meta.floor, 1)); g.addColorStop(1, shade(meta.floor, 0.55));
  ctx.fillStyle = g; ctx.fillRect(0, horizon, W, horizon);

  // walls
  for (let x = 0; x < W; x++) {
    const cameraX = 2 * x / W - 1;
    const rayX = dirX + planeX * cameraX;
    const rayY = dirY + planeY * cameraX;
    castColumn(x, p.x, p.y, rayX, rayY);
  }

  // sprites
  renderSprites(p, dirX, dirY, planeX, planeY);

  // effects (billboarded simple)
  renderEffects(p, dirX, dirY, planeX, planeY);

  // weapon viewmodel
  if (!p.dead) {
    ViewModel.draw(ctx, W, H, {
      id: p.currentWeapon, bob: p.bob * 1.5, recoil: p.recoil,
      flash: p.flashTimer > 0, time: Game.time,
    });
  }

  // death tint
  if (p.dead) { ctx.fillStyle = "rgba(120,0,0,0.4)"; ctx.fillRect(0, 0, W, H); }
}

function castColumn(x, px, py, rayX, rayY) {
  let mapX = px | 0, mapY = py | 0;
  const deltaX = Math.abs(1 / rayX), deltaY = Math.abs(1 / rayY);
  let stepX, stepY, sideX, sideY;
  if (rayX < 0) { stepX = -1; sideX = (px - mapX) * deltaX; }
  else { stepX = 1; sideX = (mapX + 1 - px) * deltaX; }
  if (rayY < 0) { stepY = -1; sideY = (py - mapY) * deltaY; }
  else { stepY = 1; sideY = (mapY + 1 - py) * deltaY; }

  let side = 0;
  let wallHit = null, doorHit = null;
  let guard = 0;
  while (guard++ < 64) {
    if (sideX < sideY) { sideX += deltaX; mapX += stepX; side = 0; }
    else { sideY += deltaY; mapY += stepY; side = 1; }
    if (mapY < 0 || mapX < 0 || mapY >= Game.map.length || mapX >= Game.map[0].length) break;
    const tile = Game.map[mapY][mapX];
    if (tile === 0) continue;

    const perp = side === 0 ? (sideX - deltaX) : (sideY - deltaY);
    let wx = side === 0 ? py + perp * rayY : px + perp * rayX;
    wx -= Math.floor(wx);

    if (isDoorTile(tile)) {
      const d = doorAt(mapX, mapY);
      const open = d ? d.open : 0;
      if (open > 0.985) continue;             // fully open: ray passes through
      if (!doorHit) doorHit = { perp, wx, side, tex: tile === 7 ? "doorlocked" : "door", open };
      continue;                                // keep going to find wall behind
    }
    // solid wall
    wallHit = { perp, wx, side, tile };
    break;
  }

  const horizon = H / 2;
  // draw far wall first
  if (wallHit) drawSlice(x, wallHit, texNameFor(wallHit.tile), horizon, 1, 0);
  // overlay door (retracting upward) on top
  if (doorHit) {
    drawSlice(x, doorHit, doorHit.tex, horizon, 1 - doorHit.open, 0);
    // store nearer depth for sprite occlusion if it actually covers
  }

  // z-buffer = nearest opaque surface
  Game.zbuffer[x] = doorHit && (1 - doorHit.open) > 0.05 ? doorHit.perp : (wallHit ? wallHit.perp : 1e6);
}

function texNameFor(tile) {
  const map = { 1:"brick",2:"stone",3:"metal",4:"techbase",5:"hell",8:"exit",9:"switch" };
  return map[tile] || "stone";
}

// draws a vertical wall slice; topFrac (0..1) limits how much of the column from the TOP is drawn
function drawSlice(x, hit, texName, horizon, topFrac, yShift) {
  const perp = Math.max(0.05, hit.perp);
  const lineH = H / perp;
  let drawStart = -lineH / 2 + horizon;
  const tex = Textures.get(texName) || Textures.get("stone");
  let texX = (hit.wx * Textures.TEX_SIZE) | 0;
  // flip texX based on side for visual consistency
  if (hit.side === 0) texX = Textures.TEX_SIZE - texX - 1;

  const visibleH = lineH * topFrac;
  try {
    ctx.drawImage(tex.canvas, texX, 0, 1, Math.max(1, Math.floor(Textures.TEX_SIZE * topFrac)),
      x, drawStart, 1, Math.max(1, visibleH));
  } catch (e) {}

  // distance + side shading
  let dark = Math.min(0.78, perp / MAX_VIEW);
  if (hit.side === 1) dark = Math.min(0.85, dark + 0.18);
  if (dark > 0.02) {
    ctx.fillStyle = `rgba(0,0,0,${dark})`;
    ctx.fillRect(x, drawStart, 1, visibleH);
  }
}

// ---------- sprite rendering ----------
function renderSprites(p, dirX, dirY, planeX, planeY) {
  // gather visible sprites
  const list = [];
  for (const e of Game.entities) {
    if (e.remove) continue;
    let img, scale, vOff;
    if (e.kind === "enemy") {
      img = spriteFrameFor(e); scale = e.def.scale; vOff = e.def.vOff || 0;
    } else if (e.kind === "barrel") {
      img = Sprites.cache.barrel; scale = e.scale; vOff = e.vOff;
    } else if (e.kind === "item") {
      img = Sprites.cache[e.def.sprite]; scale = e.def.scale; vOff = 0;
    } else if (e.kind === "projectile") {
      img = Sprites.cache[e.sprite] || Sprites.cache.fireball; scale = e.scale; vOff = 0;
    } else continue;
    if (!img) continue;
    e._dist = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    list.push({ e, img, scale, vOff });
  }
  list.sort((a, b) => b.e._dist - a.e._dist);

  const invDet = 1 / (planeX * dirY - dirX * planeY);
  for (const s of list) {
    const e = s.e;
    const spx = e.x - p.x, spy = e.y - p.y;
    const tx = invDet * (dirY * spx - dirX * spy);
    const ty = invDet * (-planeY * spx + planeX * spy);  // depth
    if (ty <= 0.2) continue;
    const screenX = (W / 2) * (1 + tx / ty);
    const baseH = H / ty;
    const sh = baseH * s.scale;
    const sw = sh * (s.img.width / s.img.height);
    const floorY = H / 2 + baseH / 2;            // floor line for this depth
    const drawEndY = floorY + (s.vOff / ty);
    const drawStartY = drawEndY - sh;
    const startX = Math.floor(screenX - sw / 2);
    const endX = Math.floor(screenX + sw / 2);

    // per-column draw with z-test
    for (let col = startX; col < endX; col++) {
      if (col < 0 || col >= W) continue;
      if (ty >= Game.zbuffer[col]) continue;
      const texCol = Math.floor((col - startX) / sw * s.img.width);
      try {
        ctx.drawImage(s.img, texCol, 0, 1, s.img.height, col, drawStartY, 1, sh);
      } catch (err) {}
    }
  }
}

function spriteFrameFor(e) {
  const d = e.def;
  if (e.state === "dead") return Sprites.cache[d.corpse];
  if (e.state === "attack" || e.attackWind > 0) return Sprites.cache[d.attackSprite];
  if (e.state === "pain") return Sprites.cache[d.sprite][0];
  const frames = Sprites.cache[d.sprite];
  return frames[e.frame % frames.length];
}

function renderEffects(p, dirX, dirY, planeX, planeY) {
  const invDet = 1 / (planeX * dirY - dirX * planeY);
  for (const f of Game.effects) {
    const spx = f.x - p.x, spy = f.y - p.y;
    const tx = invDet * (dirY * spx - dirX * spy);
    const ty = invDet * (-planeY * spx + planeX * spy);
    if (ty <= 0.2) continue;
    const screenX = (W / 2) * (1 + tx / ty);
    const prog = f.t / f.life;
    const r = (f.maxR / ty) * H * (0.4 + prog);
    const cy = H / 2 + (H / ty) * 0.15;
    if (screenX < -r || screenX > W + r) continue;
    if (ty >= Game.zbuffer[Math.max(0, Math.min(W - 1, screenX | 0))]) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - prog);
    if (f.type === "explosion") {
      const grd = ctx.createRadialGradient(screenX, cy, 0, screenX, cy, r);
      grd.addColorStop(0, "#fff6c0"); grd.addColorStop(0.4, "#ff8800"); grd.addColorStop(1, "rgba(120,0,0,0)");
      ctx.fillStyle = grd;
    } else {
      ctx.fillStyle = f.color;
    }
    ctx.beginPath(); ctx.arc(screenX, cy, r, 0, 7); ctx.fill();
    ctx.restore();
  }
}

function shade(hex, f) { return Textures.tint(hex, f); }

// ---------- minimap ----------
function renderMinimap() {
  const m = Game.map, rows = m.length, cols = m[0].length;
  const cw = minimap.width / cols, ch = minimap.height / rows;
  mctx.clearRect(0, 0, minimap.width, minimap.height);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const t = m[y][x];
    if (t === 0) { mctx.fillStyle = "#0a0a0a"; }
    else if (isDoorTile(t)) {
      const d = doorAt(x, y);
      mctx.fillStyle = d && d.open > 0.5 ? "#0a3a0a" : (t === 7 ? "#aa2222" : "#aa8822");
    }
    else if (t === 8) mctx.fillStyle = "#33cc33";
    else if (t === 9) mctx.fillStyle = "#cc6633";
    else mctx.fillStyle = "#444";
    mctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
  }
  // entities
  for (const e of Game.entities) {
    if (e.remove) continue;
    if (e.kind === "enemy" && e.state !== "dead") mctx.fillStyle = "#ff3030";
    else if (e.kind === "item") mctx.fillStyle = "#33aaff";
    else if (e.kind === "barrel") mctx.fillStyle = "#33aa33";
    else continue;
    mctx.fillRect(e.x * cw - 1, e.y * ch - 1, 3, 3);
  }
  // player
  const p = Game.player;
  mctx.fillStyle = "#ffffff";
  mctx.beginPath(); mctx.arc(p.x * cw, p.y * ch, 3, 0, 7); mctx.fill();
  mctx.strokeStyle = "#ffff00"; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(p.x * cw, p.y * ch);
  mctx.lineTo((p.x + Math.cos(p.angle)) * cw, (p.y + Math.sin(p.angle)) * ch); mctx.stroke();
}

// ---------- HUD ----------
function updateHUD() {
  const p = Game.player;
  const w = WEAPONS[p.currentWeapon];
  ui.ammo.textContent = w.ammo ? p.ammo[w.ammo] : "∞";
  ui.health.innerHTML = `${Math.max(0, p.health)}<span class="pct">%</span>`;
  ui.armor.innerHTML = `${p.armor}<span class="pct">%</span>`;
  ui.kills.textContent = `KILLS ${Game.killCount}/${Game.totalKills}`;
  ui.secrets.textContent = `SECRETS ${Game.secretCount}/${Game.totalSecrets}`;
  // arms
  if (ui.arms.children.length === 0)
    ARMS_ORDER.forEach(n => { const d = document.createElement("div"); d.className = "arm-num"; d.textContent = n; ui.arms.appendChild(d); });
  ARMS_ORDER.forEach((n, i) => {
    const d = ui.arms.children[i];
    d.classList.toggle("have", !!p.weapons[n]);
    d.classList.toggle("active", p.currentWeapon === n);
  });
}

// DOOM-style animated face
function drawFace() {
  const p = Game.player; if (!p) return;
  fctx.clearRect(0, 0, 64, 64);
  const hp = p.health;
  // skin
  fctx.fillStyle = "#caa07a"; fctx.fillRect(12, 8, 40, 48);
  // hair
  fctx.fillStyle = "#5a3a1a"; fctx.fillRect(10, 6, 44, 10);
  // eyes (look direction)
  const look = p.faceDir || 0;
  fctx.fillStyle = "#fff"; fctx.fillRect(20, 24, 9, 7); fctx.fillRect(35, 24, 9, 7);
  fctx.fillStyle = "#000";
  fctx.fillRect(23 + look * 2, 26, 3, 3); fctx.fillRect(38 + look * 2, 26, 3, 3);
  // brow by state
  fctx.fillStyle = "#3a2a14";
  if (p.faceState === "evil" || p.faceState === "attack") { fctx.fillRect(20, 22, 9, 3); fctx.fillRect(35, 22, 9, 3); }
  // mouth by health/state
  if (p.faceState === "dead" || hp <= 0) {
    fctx.fillStyle = "#700"; fctx.fillRect(14, 10, 36, 40); // bloody
    fctx.fillStyle = "#000"; fctx.fillRect(22, 40, 20, 4);
    fctx.fillStyle = "#fff"; fctx.fillRect(20, 24, 6, 6); fctx.fillRect(38, 24, 6, 6);
    fctx.fillStyle = "#a00"; fctx.fillRect(22, 25, 3, 3); fctx.fillRect(40, 25, 3, 3);
  } else if (p.faceState === "hurt") {
    fctx.fillStyle = "#a00"; fctx.fillRect(22, 42, 20, 6); // grimace
  } else if (p.faceState === "happy" || p.faceState === "evil") {
    fctx.fillStyle = "#400"; fctx.fillRect(22, 42, 20, 4);
    fctx.fillStyle = "#fff"; fctx.fillRect(24, 43, 16, 2);
  } else {
    fctx.fillStyle = "#400"; fctx.fillRect(24, 44, 16, 3);
  }
  // blood by damage
  if (hp < 70 && hp > 0) { fctx.fillStyle = "rgba(160,0,0,0.4)"; fctx.fillRect(12, 8, 40, (1 - hp / 100) * 48); }
}

// ---------- flash ----------
let flashTO = null;
function flashScreen(color) {
  ui.flash.style.background = color;
  ui.flash.style.opacity = "1";
  clearTimeout(flashTO);
  flashTO = setTimeout(() => { ui.flash.style.opacity = "0"; }, 60);
}

// ---------- helpers ----------
function angleDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2*Math.PI; while (d < -Math.PI) d += 2*Math.PI; return d; }

// ---------- main loop ----------
let last = performance.now();
let fpsAccum = 0, fpsFrames = 0, fpsTimer = 0;

function loop(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;   // clamp
  Game.time += dt;

  if (Game.state === "playing") {
    Game.entities = Game.entities.filter(e => !e.remove);
    updatePlayer(dt);
    updateDoors(dt);
    for (const e of Game.entities) if (e.kind === "enemy") updateEnemy(e, Game, dt);
    updateProjectiles(dt);
    updateEffects(dt);
    render();
    renderMinimap();
    drawFace();

    // fps
    fpsTimer += dt; fpsFrames++;
    if (fpsTimer >= 0.5) { ui.fps.textContent = "FPS " + Math.round(fpsFrames / fpsTimer); fpsFrames = 0; fpsTimer = 0; }
  } else if (Game.state === "dead") {
    render(); renderMinimap(); drawFace();
  }

  requestAnimationFrame(loop);
}

// ---------- boot ----------
Sprites.buildAll();
setState("menu");
requestAnimationFrame(loop);

})();
