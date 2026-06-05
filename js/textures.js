/* ===== textures.js — procedurally generated wall textures & sprites =====
   Everything is drawn to offscreen canvases so the game needs no image assets.
   Wall textures are 64x64. We expose getColumn() for the raycaster to sample
   a vertical strip of a texture quickly via cached ImageData. */

const TEX_SIZE = 64;

const Textures = (() => {
  const cache = {}; // name -> {canvas, data(Uint8ClampedArray)}

  function make(name, drawFn) {
    const c = document.createElement("canvas");
    c.width = TEX_SIZE; c.height = TEX_SIZE;
    const g = c.getContext("2d");
    drawFn(g);
    const data = g.getImageData(0, 0, TEX_SIZE, TEX_SIZE).data;
    cache[name] = { canvas: c, data };
  }

  function rng(seed) { let s = seed; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; }

  // brick-like texture
  function brick(g, base, mortar, r) {
    g.fillStyle = mortar; g.fillRect(0, 0, 64, 64);
    const bh = 16, bw = 32;
    for (let y = 0; y < 64; y += bh) {
      const off = ((y / bh) % 2) * (bw / 2);
      for (let x = -bw; x < 64; x += bw) {
        const px = x + off + 1, py = y + 1, w = bw - 2, h = bh - 2;
        const shade = 0.85 + r() * 0.3;
        g.fillStyle = tint(base, shade);
        g.fillRect(px, py, w, h);
        // speckle
        for (let i = 0; i < 8; i++) {
          g.fillStyle = tint(base, 0.7 + r() * 0.5);
          g.fillRect(px + (r() * w) | 0, py + (r() * h) | 0, 2, 2);
        }
      }
    }
  }

  function tint(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let R = ((n >> 16) & 255) * f, G = ((n >> 8) & 255) * f, B = (n & 255) * f;
    R = Math.min(255, R) | 0; G = Math.min(255, G) | 0; B = Math.min(255, B) | 0;
    return `rgb(${R},${G},${B})`;
  }

  // ---- build wall textures ----
  let r;
  r = rng(7); make("brick",  g => brick(g, "#8a3b2e", "#3a2018", r));
  r = rng(11); make("stone",  g => brick(g, "#6f6f6f", "#2a2a2a", r));
  r = rng(3); make("metal",  g => {
    g.fillStyle = "#454a52"; g.fillRect(0,0,64,64);
    for (let i=0;i<64;i+=4){ g.fillStyle = tint("#454a52", 0.9+ (i%8?0.15:-0.1)); g.fillRect(0,i,64,2);}
    g.strokeStyle = "#21252b"; g.lineWidth = 2;
    g.strokeRect(2,2,60,60);
    // rivets
    g.fillStyle = "#777d86";
    [[8,8],[56,8],[8,56],[56,56],[32,32]].forEach(([x,y])=>{ g.beginPath(); g.arc(x,y,3,0,7); g.fill(); });
  });
  r = rng(19); make("techbase", g => {
    g.fillStyle = "#234d4a"; g.fillRect(0,0,64,64);
    g.fillStyle = "#1a3a38";
    for (let y=0;y<64;y+=16) for(let x=0;x<64;x+=16){ g.fillRect(x+1,y+1,14,14); }
    g.fillStyle = "#39d0c0";
    for (let i=0;i<10;i++){ g.fillRect((r()*64)|0,(r()*64)|0,2,2); }
    g.strokeStyle="#0f2422"; g.lineWidth=1;
    for (let y=0;y<=64;y+=16){g.beginPath();g.moveTo(0,y);g.lineTo(64,y);g.stroke();}
    for (let x=0;x<=64;x+=16){g.beginPath();g.moveTo(x,0);g.lineTo(x,64);g.stroke();}
  });
  r = rng(23); make("hell", g => {
    g.fillStyle = "#5a1414"; g.fillRect(0,0,64,64);
    for (let i=0;i<400;i++){ g.fillStyle = tint("#5a1414", 0.5+r()*0.9); g.fillRect((r()*64)|0,(r()*64)|0,2,2);}
    // faces / cracks
    g.strokeStyle="#1a0505"; g.lineWidth=2;
    for(let i=0;i<6;i++){ g.beginPath(); let x=r()*64,y=0; g.moveTo(x,y); for(let s=0;s<6;s++){x+=(r()-0.5)*20;y+=11;g.lineTo(x,y);} g.stroke(); }
  });
  r = rng(29); make("door", g => {
    g.fillStyle = "#7a5a18"; g.fillRect(0,0,64,64);
    g.fillStyle = "#5a4010"; g.fillRect(4,4,56,56);
    g.fillStyle = "#9a7a28";
    g.fillRect(8,8,48,22); g.fillRect(8,34,48,22);
    g.strokeStyle="#3a2808"; g.lineWidth=2; g.strokeRect(8,8,48,22); g.strokeRect(8,34,48,22);
    // handle
    g.fillStyle="#ccc"; g.fillRect(48,30,6,6);
  });
  r = rng(31); make("doorlocked", g => {
    cache.metal && g.drawImage(cache.metal.canvas,0,0);
    g.fillStyle = "#cc1111"; g.fillRect(24,20,16,24);
    g.fillStyle = "#ff5555"; g.fillRect(28,16,8,10);
  });
  r = rng(37); make("exit", g => {
    g.fillStyle="#1a3a1a"; g.fillRect(0,0,64,64);
    g.fillStyle="#33cc33"; g.font="bold 16px monospace"; g.textAlign="center";
    g.fillText("EXIT",32,28); g.fillText("►►►",32,48);
    g.strokeStyle="#0a5a0a"; g.lineWidth=3; g.strokeRect(3,3,58,58);
  });
  r = rng(41); make("switch", g => {
    cache.metal && g.drawImage(cache.metal.canvas,0,0);
    g.fillStyle="#222"; g.fillRect(22,18,20,28);
    g.fillStyle="#ff3030"; g.fillRect(26,22,12,10);  // lever up
    g.strokeStyle="#000"; g.strokeRect(22,18,20,28);
  });

  // map a tile id (number) -> texture name
  const WALL_TEX = {
    1: "brick", 2: "stone", 3: "metal", 4: "techbase",
    5: "hell", 6: "door", 7: "doorlocked", 8: "exit", 9: "switch",
  };

  function texFor(id) { return cache[WALL_TEX[id] || "stone"]; }
  function get(name) { return cache[name]; }

  return { make, get, texFor, cache, TEX_SIZE, tint };
})();


/* ===== Sprites — drawn programmatically, returned as canvases =====
   Enemies have a few animation frames. Items are single frames. */
const Sprites = (() => {
  const cache = {};

  function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  // ---------- ENEMIES ----------
  function drawImp(frame) {
    const c = canvas(48, 64), g = c.getContext("2d");
    const sway = frame === 1 ? 2 : (frame === 2 ? -2 : 0);
    // body
    g.fillStyle = "#7a4a2a";
    g.fillRect(14, 22, 20, 28);
    // head
    g.fillStyle = "#8a5a35";
    g.beginPath(); g.arc(24, 16, 11, 0, 7); g.fill();
    // horns
    g.strokeStyle = "#3a2010"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(16,9); g.lineTo(10,2); g.moveTo(32,9); g.lineTo(38,2); g.stroke();
    // eyes
    g.fillStyle = "#ffdd00";
    g.fillRect(19,14,4,4); g.fillRect(27,14,4,4);
    // mouth
    g.fillStyle="#400"; g.fillRect(20,22,8,3);
    // arms
    g.fillStyle = "#6a3a22";
    g.fillRect(8, 26 + sway, 6, 18);
    g.fillRect(34, 26 - sway, 6, 18);
    // legs
    g.fillStyle = "#5a3018";
    g.fillRect(16, 50, 7, 12 + (frame===1?2:0));
    g.fillRect(26, 50, 7, 12 + (frame===2?2:0));
    return c;
  }
  function drawImpAttack() {
    const c = drawImp(0), g = c.getContext("2d");
    // fireball in hand
    g.fillStyle = "#ff6a00"; g.beginPath(); g.arc(8,30,6,0,7); g.fill();
    g.fillStyle = "#ffd000"; g.beginPath(); g.arc(8,30,3,0,7); g.fill();
    return c;
  }

  function drawSoldier(frame) {
    const c = canvas(48, 64), g = c.getContext("2d");
    const sway = frame === 1 ? 2 : (frame === 2 ? -2 : 0);
    g.fillStyle = "#3a5a3a"; g.fillRect(14, 22, 20, 28); // torso (military green)
    g.fillStyle = "#caa07a"; g.beginPath(); g.arc(24, 15, 9, 0, 7); g.fill(); // head
    g.fillStyle = "#2a3a2a"; g.fillRect(15, 8, 18, 6); // helmet
    g.fillStyle = "#000"; g.fillRect(20,14,3,3); g.fillRect(27,14,3,3);
    g.fillStyle = "#2a4a2a"; g.fillRect(8, 26+sway, 6, 16); g.fillRect(34, 26-sway, 6, 16);
    // gun
    g.fillStyle = "#222"; g.fillRect(2, 30, 12, 4);
    g.fillStyle = "#1a2a1a"; g.fillRect(16, 50, 8, 12+(frame===1?2:0)); g.fillRect(25, 50, 8, 12+(frame===2?2:0));
    return c;
  }
  function drawSoldierAttack() {
    const c = drawSoldier(0), g = c.getContext("2d");
    g.fillStyle = "#ffdd44"; g.beginPath(); g.arc(2,32,5,0,7); g.fill(); // muzzle flash
    return c;
  }

  function drawDemon(frame) { // pinky
    const c = canvas(64, 56), g = c.getContext("2d");
    const sway = frame === 1 ? 3 : (frame === 2 ? -3 : 0);
    g.fillStyle = "#c98aa0"; // pink
    g.fillRect(14, 18, 36, 28);
    g.beginPath(); g.arc(20, 24, 14, 0, 7); g.fill(); // big head
    g.fillStyle = "#fff"; // teeth/jaw
    g.fillRect(6, 28, 16, 10);
    g.fillStyle = "#400";
    for (let i=0;i<5;i++){ g.fillStyle="#fff"; g.fillRect(7+i*3, 28, 2, 5);}
    g.fillStyle = "#ff3030"; g.fillRect(14,18,4,4); g.fillRect(24,18,4,4); // eyes
    g.fillStyle = "#a86a82";
    g.fillRect(20, 46, 9, 10+(frame===1?2:0)); g.fillRect(36, 46, 9, 10+(frame===2?2:0)); // legs
    return c;
  }
  function drawDemonAttack() {
    const c = drawDemon(0), g = c.getContext("2d");
    g.fillStyle = "#700"; g.fillRect(2, 26, 22, 14); // open jaw
    g.fillStyle = "#fff"; for(let i=0;i<6;i++) g.fillRect(3+i*3,26,2,6);
    return c;
  }

  function drawBaron(frame) { // boss
    const c = canvas(72, 96), g = c.getContext("2d");
    const sway = frame === 1 ? 3 : (frame === 2 ? -3 : 0);
    g.fillStyle = "#9a9a6a"; // greenish flesh
    g.fillRect(20, 34, 32, 42);
    g.beginPath(); g.arc(36, 24, 16, 0, 7); g.fill();
    g.strokeStyle = "#d8d8a8"; g.lineWidth = 5; // big horns
    g.beginPath(); g.moveTo(24,14); g.lineTo(12,0); g.moveTo(48,14); g.lineTo(60,0); g.stroke();
    g.fillStyle = "#ff2020"; g.fillRect(28,20,6,6); g.fillRect(40,20,6,6);
    g.fillStyle = "#400"; g.fillRect(30,32,12,4);
    g.fillStyle = "#7a7a4a"; // arms
    g.fillRect(10, 40+sway, 9, 28); g.fillRect(53, 40-sway, 9, 28);
    g.fillStyle = "#6a6a3a"; // legs
    g.fillRect(24, 76, 11, 18+(frame===1?3:0)); g.fillRect(40, 76, 11, 18+(frame===2?3:0));
    // hooves
    g.fillStyle="#222"; g.fillRect(24,92,11,4); g.fillRect(40,92,11,4);
    return c;
  }
  function drawBaronAttack() {
    const c = drawBaron(0), g = c.getContext("2d");
    g.fillStyle="#0f0"; g.beginPath(); g.arc(10,44,8,0,7); g.fill(); // green plasma
    g.fillStyle="#afa"; g.beginPath(); g.arc(10,44,4,0,7); g.fill();
    return c;
  }

  // corpse (shared, tinted)
  function drawCorpse(color) {
    const c = canvas(64, 32), g = c.getContext("2d");
    g.fillStyle = color; g.fillRect(8, 16, 48, 14);
    g.fillStyle = "#700"; // blood pool
    g.beginPath(); g.ellipse(32, 28, 28, 5, 0, 0, 7); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(14, 18, 8, 0, 7); g.fill();
    return c;
  }

  // ---------- PROJECTILES ----------
  function drawFireball() {
    const c = canvas(24,24), g=c.getContext("2d");
    g.fillStyle="#ff6a00"; g.beginPath(); g.arc(12,12,10,0,7); g.fill();
    g.fillStyle="#ffd000"; g.beginPath(); g.arc(12,12,6,0,7); g.fill();
    g.fillStyle="#fff8c0"; g.beginPath(); g.arc(12,12,3,0,7); g.fill();
    return c;
  }
  function drawPlasmaBall(color) {
    const c = canvas(20,20), g=c.getContext("2d");
    g.fillStyle=color; g.beginPath(); g.arc(10,10,9,0,7); g.fill();
    g.fillStyle="#fff"; g.beginPath(); g.arc(10,10,4,0,7); g.fill();
    return c;
  }
  function drawRocketProj() {
    const c = canvas(28,16), g=c.getContext("2d");
    g.fillStyle="#444"; g.fillRect(6,5,16,6);
    g.fillStyle="#a00"; g.beginPath(); g.moveTo(22,4); g.lineTo(28,8); g.lineTo(22,12); g.fill();
    g.fillStyle="#ff8800"; g.beginPath(); g.arc(5,8,5,0,7); g.fill(); // exhaust
    g.fillStyle="#ffdd66"; g.beginPath(); g.arc(3,8,3,0,7); g.fill();
    return c;
  }

  // ---------- ITEMS ----------
  function drawMedkit() {
    const c = canvas(32,32), g=c.getContext("2d");
    g.fillStyle="#eee"; g.fillRect(4,8,24,20);
    g.strokeStyle="#999"; g.strokeRect(4,8,24,20);
    g.fillStyle="#d00"; g.fillRect(13,12,6,12); g.fillRect(10,15,12,6);
    return c;
  }
  function drawStimpack() {
    const c = canvas(24,24), g=c.getContext("2d");
    g.fillStyle="#ddd"; g.fillRect(8,4,8,16);
    g.fillStyle="#d00"; g.fillRect(8,4,8,4);
    g.fillStyle="#aaa"; g.fillRect(10,2,4,4);
    return c;
  }
  function drawArmor(color) {
    const c = canvas(32,32), g=c.getContext("2d");
    g.fillStyle=color; g.beginPath(); g.moveTo(16,4); g.lineTo(28,10); g.lineTo(24,28); g.lineTo(16,30); g.lineTo(8,28); g.lineTo(4,10); g.closePath(); g.fill();
    g.strokeStyle="#fff"; g.lineWidth=1; g.stroke();
    g.fillStyle="#fff8"; g.fillRect(14,8,4,16);
    return c;
  }
  function drawAmmoClip() {
    const c = canvas(24,20), g=c.getContext("2d");
    g.fillStyle="#b8860b"; g.fillRect(4,6,16,10);
    g.fillStyle="#daa520"; for(let i=0;i<4;i++) g.fillRect(5+i*4,4,3,4);
    return c;
  }
  function drawShells() {
    const c = canvas(24,20), g=c.getContext("2d");
    for(let i=0;i<4;i++){ g.fillStyle="#c00"; g.fillRect(4+i*5,6,4,10); g.fillStyle="#fc0"; g.fillRect(4+i*5,6,4,3);}
    return c;
  }
  function drawRockets() {
    const c = canvas(28,24), g=c.getContext("2d");
    g.fillStyle="#2a2a2a"; g.fillRect(4,8,20,8);
    g.fillStyle="#a00"; g.beginPath(); g.moveTo(24,8); g.lineTo(28,12); g.lineTo(24,16); g.fill();
    return c;
  }
  function drawCell() {
    const c = canvas(24,24), g=c.getContext("2d");
    g.fillStyle="#005a8a"; g.fillRect(4,4,16,16);
    g.fillStyle="#39d0ff"; g.fillRect(7,7,10,10);
    g.fillStyle="#fff"; g.fillRect(10,4,4,2);
    return c;
  }
  function drawWeaponPickup(color, label) {
    const c = canvas(48,24), g=c.getContext("2d");
    g.fillStyle=color; g.fillRect(4,8,40,8);
    g.fillStyle="#222"; g.fillRect(8,16,6,4);
    g.fillStyle="#000"; g.font="bold 8px monospace"; g.fillText(label, 6, 7);
    return c;
  }
  function drawKey(color) {
    const c = canvas(24,24), g=c.getContext("2d");
    g.fillStyle=color; g.beginPath(); g.arc(8,8,5,0,7); g.fill();
    g.fillRect(7,8,2,12); g.fillRect(7,18,6,2); g.fillRect(7,14,4,2);
    return c;
  }
  function drawBarrel() {
    const c = canvas(32,48), g=c.getContext("2d");
    g.fillStyle="#3a5a2a"; g.fillRect(6,6,20,38);
    g.strokeStyle="#1a2a10"; g.lineWidth=2; g.strokeRect(6,6,20,38);
    g.fillStyle="#2a4a1a"; g.fillRect(6,14,20,3); g.fillRect(6,32,20,3);
    g.fillStyle="#cc0"; g.font="bold 7px monospace"; g.fillText("EXPL",7,28);
    return c;
  }

  function buildAll() {
    cache.imp = [drawImp(0), drawImp(1), drawImp(2)];
    cache.impAttack = drawImpAttack();
    cache.soldier = [drawSoldier(0), drawSoldier(1), drawSoldier(2)];
    cache.soldierAttack = drawSoldierAttack();
    cache.demon = [drawDemon(0), drawDemon(1), drawDemon(2)];
    cache.demonAttack = drawDemonAttack();
    cache.baron = [drawBaron(0), drawBaron(1), drawBaron(2)];
    cache.baronAttack = drawBaronAttack();

    cache.corpse_imp = drawCorpse("#5a3018");
    cache.corpse_soldier = drawCorpse("#2a4a2a");
    cache.corpse_demon = drawCorpse("#a86a82");
    cache.corpse_baron = drawCorpse("#6a6a3a");

    cache.fireball = drawFireball();
    cache.plasma_green = drawPlasmaBall("#33ff44");
    cache.plasma_blue = drawPlasmaBall("#39c0ff");
    cache.rocket = drawRocketProj();

    cache.medkit = drawMedkit();
    cache.stimpack = drawStimpack();
    cache.armor_green = drawArmor("#2a8a2a");
    cache.armor_blue = drawArmor("#2a4aff");
    cache.ammo_clip = drawAmmoClip();
    cache.ammo_shells = drawShells();
    cache.ammo_rockets = drawRockets();
    cache.ammo_cell = drawCell();
    cache.w_shotgun = drawWeaponPickup("#7a5a18", "SG");
    cache.w_chaingun = drawWeaponPickup("#444", "CG");
    cache.w_rocket = drawWeaponPickup("#5a5a5a", "RL");
    cache.w_plasma = drawWeaponPickup("#2a6a8a", "PG");
    cache.w_chainsaw = drawWeaponPickup("#aa7a18", "CS");
    cache.key_red = drawKey("#e02020");
    cache.key_blue = drawKey("#2040e0");
    cache.key_yellow = drawKey("#e0d020");
    cache.barrel = drawBarrel();
  }

  return { buildAll, cache };
})();
