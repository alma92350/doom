/* ===== entities.js — enemy/item definitions, spawning, and AI ===== */

const ENEMY_TYPES = {
  soldier: {
    hp: 30, speed: 1.6, radius: 0.3, scale: 0.85, vOff: 0,
    sprite: "soldier", attackSprite: "soldierAttack", corpse: "corpse_soldier",
    ranged: true, hitscan: true, damage: 8, attackRange: 12, attackCooldown: 1.1,
    points: 100, sight: "sight", attack: "attack", death: "monsterDeath",
    pain: 0.25, drop: "ammo_clip",
  },
  imp: {
    hp: 60, speed: 1.7, radius: 0.3, scale: 0.95, vOff: 0,
    sprite: "imp", attackSprite: "impAttack", corpse: "corpse_imp",
    ranged: true, projectile: "fireball", damage: 14, attackRange: 14, attackCooldown: 1.4,
    projSpeed: 5, points: 150, sight: "sight", attack: "attack", death: "monsterDeath",
    pain: 0.2,
  },
  demon: {
    hp: 110, speed: 3.0, radius: 0.4, scale: 1.0, vOff: 8,
    sprite: "demon", attackSprite: "demonAttack", corpse: "corpse_demon",
    melee: true, damage: 18, attackRange: 1.3, attackCooldown: 1.0,
    points: 250, sight: "sight", attack: "attack", death: "monsterDeath",
    pain: 0.12,
  },
  baron: {
    hp: 500, speed: 1.8, radius: 0.5, scale: 1.5, vOff: -4,
    sprite: "baron", attackSprite: "baronAttack", corpse: "corpse_baron",
    ranged: true, projectile: "plasma_green", damage: 30, attackRange: 18, attackCooldown: 1.5,
    projSpeed: 6, points: 1000, sight: "sight", attack: "attack", death: "monsterDeath",
    pain: 0.05, boss: true,
  },
};

const ITEM_TYPES = {
  medkit:      { sprite: "medkit",      scale: 0.5, msg: "Picked up a medikit",        sound: "health",   apply: p => addHealth(p, 25) },
  stimpack:    { sprite: "stimpack",    scale: 0.4, msg: "Picked up a stimpack",        sound: "health",   apply: p => addHealth(p, 10) },
  armor_green: { sprite: "armor_green", scale: 0.5, msg: "Picked up green armor",        sound: "pickup",   apply: p => addArmor(p, 50, 100) },
  armor_blue:  { sprite: "armor_blue",  scale: 0.5, msg: "Picked up MEGA armor!",        sound: "pickup",   apply: p => addArmor(p, 100, 200) },
  ammo_clip:   { sprite: "ammo_clip",   scale: 0.4, msg: "Picked up a clip",             sound: "pickup",   apply: p => addAmmo(p, "bullets", 10) },
  ammo_shells: { sprite: "ammo_shells", scale: 0.4, msg: "Picked up shotgun shells",     sound: "pickup",   apply: p => addAmmo(p, "shells", 8) },
  ammo_rockets:{ sprite: "ammo_rockets",scale: 0.45,msg: "Picked up rockets",            sound: "pickup",   apply: p => addAmmo(p, "rockets", 5) },
  ammo_cell:   { sprite: "ammo_cell",   scale: 0.4, msg: "Picked up an energy cell",     sound: "pickup",   apply: p => addAmmo(p, "cells", 20) },
  w_shotgun:   { sprite: "w_shotgun",   scale: 0.6, msg: "You got the SHOTGUN!",         sound: "weaponup", apply: p => giveWeapon(p, 3) },
  w_chaingun:  { sprite: "w_chaingun",  scale: 0.6, msg: "You got the CHAINGUN!",        sound: "weaponup", apply: p => giveWeapon(p, 4) },
  w_rocket:    { sprite: "w_rocket",    scale: 0.6, msg: "You got the ROCKET LAUNCHER!", sound: "weaponup", apply: p => giveWeapon(p, 5) },
  w_plasma:    { sprite: "w_plasma",    scale: 0.6, msg: "You got the PLASMA GUN!",      sound: "weaponup", apply: p => giveWeapon(p, 6) },
  w_chainsaw:  { sprite: "w_chainsaw",  scale: 0.6, msg: "You got the CHAINSAW!",        sound: "weaponup", apply: p => giveWeapon(p, 7) },
  key_red:     { sprite: "key_red",     scale: 0.4, msg: "Picked up the RED keycard",    sound: "pickup",   apply: p => { p.keys.red = true; } },
  key_blue:    { sprite: "key_blue",    scale: 0.4, msg: "Picked up the BLUE keycard",   sound: "pickup",   apply: p => { p.keys.blue = true; } },
  key_yellow:  { sprite: "key_yellow",  scale: 0.4, msg: "Picked up the YELLOW keycard", sound: "pickup",   apply: p => { p.keys.yellow = true; } },
};

// ---- helper mutators (operate on player object from game.js) ----
function addHealth(p, amt) {
  if (p.health >= 100) return false;
  p.health = Math.min(100, p.health + amt);
  return true;
}
function addArmor(p, amt, max) {
  if (p.armor >= max) return false;
  p.armor = Math.min(max, p.armor + amt);
  return true;
}
function addAmmo(p, kind, amt) {
  if (p.ammo[kind] >= p.maxAmmo[kind]) return false;
  p.ammo[kind] = Math.min(p.maxAmmo[kind], p.ammo[kind] + amt);
  return true;
}
function giveWeapon(p, idx) {
  const already = p.weapons[idx];
  p.weapons[idx] = true;
  // grant some ammo with the weapon
  const give = { 3: ["shells", 8], 4: ["bullets", 20], 5: ["rockets", 2], 6: ["cells", 40] };
  if (give[idx]) addAmmo(p, give[idx][0], give[idx][1]);
  if (!already && idx !== 7) p.pendingWeapon = idx; // auto-switch on first pickup
  return true;
}

// ---- spawn an entity record from a map "thing" ----
let _eid = 0;
function spawnEntity(thing) {
  const base = {
    id: _eid++, x: thing.x, y: thing.y, t: thing.t,
    dead: false, remove: false,
  };
  if (ENEMY_TYPES[thing.t]) {
    const d = ENEMY_TYPES[thing.t];
    return Object.assign(base, {
      kind: "enemy", def: d, hp: d.hp, maxHp: d.hp,
      state: "idle",        // idle | chase | attack | pain | dead
      frame: 0, frameTimer: 0, animTimer: 0,
      cooldown: 0, painTimer: 0, attackWind: 0, deadTimer: 0,
      vx: 0, vy: 0, awake: false, dist: 0, screenX: 0,
    });
  }
  if (thing.t === "barrel") {
    return Object.assign(base, { kind: "barrel", hp: 20, scale: 0.7, sprite: "barrel", vOff: 4 });
  }
  if (ITEM_TYPES[thing.t]) {
    return Object.assign(base, { kind: "item", def: ITEM_TYPES[thing.t], bob: Math.random() * 6 });
  }
  if (thing.t === "secret") {
    return Object.assign(base, { kind: "secret_marker", taken: false });
  }
  return null;
}

/* ===== Enemy AI =====
   Operates on the global Game context passed in. Uses line-of-sight,
   simple chase pathing, and ranged/melee attacks. */
function updateEnemy(e, g, dt) {
  const d = e.def;
  e.animTimer += dt;

  if (e.state === "dead") {
    e.deadTimer += dt;
    return;
  }

  const px = g.player.x, py = g.player.y;
  const dx = px - e.x, dy = py - e.y;
  const distToPlayer = Math.hypot(dx, dy);
  e.dist = distToPlayer;

  // pain stun
  if (e.painTimer > 0) {
    e.painTimer -= dt;
    return;
  }

  const canSee = hasLineOfSight(e.x, e.y, px, py, g.map);

  // wake up when seeing player or when hurt
  if (!e.awake && canSee && distToPlayer < 16) {
    e.awake = true;
    Sound.play(d.sight);
  }
  if (!e.awake) { e.state = "idle"; return; }

  e.cooldown -= dt;

  // attack windup -> fire
  if (e.attackWind > 0) {
    e.attackWind -= dt;
    e.state = "attack";
    if (e.attackWind <= 0) {
      performAttack(e, g);
    }
    return;
  }

  const inRange = distToPlayer <= d.attackRange;
  const meleeReady = d.melee && distToPlayer <= d.attackRange;

  if (canSee && e.cooldown <= 0 && (d.ranged ? inRange : meleeReady)) {
    // begin attack
    e.attackWind = 0.35;
    e.state = "attack";
    e.cooldown = d.attackCooldown + Math.random() * 0.4;
    Sound.play(d.attack);
    return;
  }

  // chase: move toward player (with crude wall avoidance)
  e.state = "chase";
  const ang = Math.atan2(dy, dx);
  let step = d.speed * dt * (g.difficulty >= 2 ? 1.15 : 1);
  // melee keeps distance only when adjacent
  if (d.melee && distToPlayer <= d.attackRange * 0.9) step = 0;

  if (step > 0) {
    moveEnemy(e, Math.cos(ang) * step, Math.sin(ang) * step, g);
    // animation cycle
    e.frameTimer += dt;
    if (e.frameTimer > 0.18) {
      e.frameTimer = 0;
      e.frame = (e.frame + 1) % 3;
    }
  }
}

function performAttack(e, g) {
  const d = e.def;
  if (!hasLineOfSight(e.x, e.y, g.player.x, g.player.y, g.map)) { e.state = "chase"; return; }
  if (d.melee) {
    const dist = Math.hypot(g.player.x - e.x, g.player.y - e.y);
    if (dist <= d.attackRange) g.hurtPlayer(d.damage, e);
  } else if (d.hitscan) {
    // soldiers: instant hit with slight chance to miss at range
    const dist = Math.hypot(g.player.x - e.x, g.player.y - e.y);
    const acc = Math.max(0.3, 1 - dist / 25);
    if (Math.random() < acc) g.hurtPlayer(d.damage, e);
  } else if (d.projectile) {
    g.spawnProjectile(e.x, e.y, g.player.x, g.player.y, d.projectile, d.projSpeed, d.damage, false);
  }
  e.state = "chase";
}

function moveEnemy(e, mx, my, g) {
  const r = e.def.radius;
  if (!collides(e.x + mx, e.y, r, g) && !enemyBlocked(e, e.x + mx, e.y, g)) e.x += mx;
  if (!collides(e.x, e.y + my, r, g) && !enemyBlocked(e, e.x, e.y + my, g)) e.y += my;
}

// keep enemies from stacking
function enemyBlocked(self, nx, ny, g) {
  for (const o of g.entities) {
    if (o === self || o.kind !== "enemy" || o.state === "dead") continue;
    if (Math.hypot(o.x - nx, o.y - ny) < 0.6) return true;
  }
  return false;
}

// collision against walls / doors
function collides(x, y, r, g) {
  for (const [ox, oy] of [[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,-r],[r,-r],[-r,r]]) {
    const cx = (x + ox) | 0, cy = (y + oy) | 0;
    if (cx < 0 || cy < 0 || cy >= g.map.length || cx >= g.map[0].length) return true;
    const tile = g.map[cy][cx];
    if (tile === 0) continue;
    if (isDoorTile(tile)) {
      const door = g.doorAt(cx, cy);
      if (door && door.open >= 0.9) continue; // open enough to pass
      return true;
    }
    return true;
  }
  return false;
}

// Bresenham-ish line of sight across the grid
function hasLineOfSight(x0, y0, x1, y1, map) {
  const dx = x1 - x0, dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.ceil(dist * 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = (x0 + dx * t) | 0, cy = (y0 + dy * t) | 0;
    if (cy < 0 || cx < 0 || cy >= map.length || cx >= map[0].length) return false;
    const tile = map[cy][cx];
    if (tile !== 0 && !isDoorTile(tile)) return false; // doors don't block sight here
  }
  return true;
}
