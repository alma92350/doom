/* ===== weapons.js — weapon stats, firing & viewmodel rendering =====
   Weapon IDs (DOOM-style slots):
     1 Fist        2 Pistol      3 Shotgun
     4 Chaingun    5 Rocket L.   6 Plasma Gun
     7 Chainsaw (alternate for slot 1)
*/

const WEAPONS = {
  1: { id:1, slot:1, name:"Fist",            ammo:null,      use:0, damage:14, rate:0.42, range:1.7,
       type:"melee",      sound:"punch",    spread:0,    pellets:1 },
  2: { id:2, slot:2, name:"Pistol",          ammo:"bullets", use:1, damage:11, rate:0.30, range:22,
       type:"hitscan",    sound:"pistol",   spread:0.03, pellets:1 },
  3: { id:3, slot:3, name:"Shotgun",         ammo:"shells",  use:1, damage:8,  rate:0.85, range:20,
       type:"hitscan",    sound:"shotgun",  spread:0.17, pellets:7 },
  4: { id:4, slot:4, name:"Chaingun",        ammo:"bullets", use:1, damage:10, rate:0.10, range:22,
       type:"hitscan",    sound:"chaingun", spread:0.06, pellets:1 },
  5: { id:5, slot:5, name:"Rocket Launcher", ammo:"rockets", use:1, damage:90, rate:0.85, range:32,
       type:"projectile", projectile:"rocket", projSpeed:9, splash:2.4, sound:"rocket", spread:0, pellets:1 },
  6: { id:6, slot:6, name:"Plasma Gun",      ammo:"cells",   use:1, damage:24, rate:0.11, range:28,
       type:"projectile", projectile:"plasma_blue", projSpeed:15, splash:0, sound:"plasma", spread:0.02, pellets:1 },
  7: { id:7, slot:1, name:"Chainsaw",        ammo:null,      use:0, damage:11, rate:0.11, range:1.9,
       type:"melee",      sound:"chainsaw", spread:0,    pellets:1 },
};

// order used by the ARMS HUD (slots 2..6 shown as 2..6)
const ARMS_ORDER = [2,3,4,5,6];

/* ===== Viewmodel — each weapon drawn procedurally over the 3D scene ===== */
const ViewModel = (() => {
  function muzzle(ctx, x, y, r, on) {
    if (!on) return;
    ctx.save();
    ctx.fillStyle = "#ffcc33"; ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.arc(x, y, r * 1.8, 0, 7); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = "#fff6c0";
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.restore();
  }

  const drawers = {
    1(ctx, cx, by, flash) { // fist
      ctx.fillStyle = "#caa07a"; ctx.fillRect(cx + 30, by - 60, 54, 60);
      ctx.fillStyle = "#b8906a"; for (let i=0;i<4;i++) ctx.fillRect(cx + 34 + i*12, by - 66, 10, 16);
      if (flash) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.strokeRect(cx + 28, by - 68, 60, 68); }
    },
    2(ctx, cx, by, flash) { // pistol
      ctx.fillStyle = "#2a2a2a"; ctx.fillRect(cx + 8, by - 72, 28, 72);
      ctx.fillStyle = "#3a3a3a"; ctx.fillRect(cx + 2, by - 98, 18, 30);
      ctx.fillStyle = "#1a1a1a"; ctx.fillRect(cx + 4, by - 104, 14, 8);
      muzzle(ctx, cx + 11, by - 104, 9, flash);
    },
    3(ctx, cx, by, flash) { // shotgun
      ctx.fillStyle = "#4a3a1a"; ctx.fillRect(cx - 6, by - 52, 46, 52);
      ctx.fillStyle = "#222"; ctx.fillRect(cx - 50, by - 122, 24, 112);
      ctx.fillStyle = "#333"; ctx.fillRect(cx - 48, by - 62, 64, 16);
      muzzle(ctx, cx - 38, by - 122, 16, flash);
    },
    4(ctx, cx, by, flash, t) { // chaingun
      ctx.fillStyle = "#222"; ctx.fillRect(cx - 32, by - 62, 64, 62);
      const spin = flash ? Math.floor(t*30)%2 : 0;
      ctx.fillStyle = "#444"; for (let i=0;i<4;i++) ctx.fillRect(cx - 26 + i*14 + spin, by - 112, 11, 56);
      ctx.fillStyle = "#1a1a1a"; ctx.fillRect(cx - 30, by - 62, 60, 8);
      muzzle(ctx, cx, by - 114, 13, flash);
    },
    5(ctx, cx, by, flash) { // rocket launcher
      ctx.fillStyle = "#3a3a3a"; ctx.fillRect(cx - 44, by - 72, 96, 42);
      ctx.fillStyle = "#555"; ctx.beginPath(); ctx.arc(cx - 44, by - 51, 23, 0, 7); ctx.fill();
      ctx.fillStyle = "#1a1a1a"; ctx.fillRect(cx - 60, by - 64, 18, 26);
      muzzle(ctx, cx - 53, by - 51, 18, flash);
    },
    6(ctx, cx, by, flash) { // plasma gun
      ctx.fillStyle = "#1a3a4a"; ctx.fillRect(cx - 32, by - 66, 68, 66);
      ctx.fillStyle = "#2a6a8a"; ctx.fillRect(cx - 24, by - 102, 32, 42);
      ctx.fillStyle = flash ? "#aef" : "#39c0ff";
      ctx.beginPath(); ctx.arc(cx - 8, by - 102, flash ? 16 : 9, 0, 7); ctx.fill();
    },
    7(ctx, cx, by, flash, t) { // chainsaw
      ctx.fillStyle = "#aa7a18"; ctx.fillRect(cx - 8, by - 62, 52, 62);
      ctx.fillStyle = "#888"; ctx.fillRect(cx - 74, by - 52, 68, 26);
      ctx.fillStyle = "#ccc";
      const off = Math.floor((t||0) * 50) % 8;
      for (let x = -74 + off; x < -8; x += 8) ctx.fillRect(cx + x, by - 56, 4, 4);
      if (flash) { ctx.fillStyle = "#fff"; for (let i=0;i<6;i++) ctx.fillRect(cx - 74 + Math.random()*68, by - 52 + Math.random()*26, 3, 3); }
    },
  };

  function draw(ctx, W, H, opts) {
    const cx = W / 2 + opts.bob;
    const by = H - opts.recoil * 28;
    const fn = drawers[opts.id] || drawers[2];
    fn(ctx, cx, by, opts.flash, opts.time);
  }
  return { draw };
})();
