/* ===== audio.js — procedural sound effects & music via Web Audio API ===== */
const Sound = (() => {
  let ctx = null;
  let master = null;
  let muted = false;
  let musicGain = null;
  let musicTimer = null;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.18;
    musicGain.connect(master);
  }

  function resume() { if (ctx && ctx.state === "suspended") ctx.resume(); }

  // white noise buffer (cached)
  let noiseBuf = null;
  function noise() {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate * 1;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  function env(node, t, attack, dur, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);
    g.connect(master);
    return g;
  }

  // ---- individual SFX ----
  function tone(freq, type, dur, peak, slideTo, t0) {
    if (!ctx || muted) return;
    const t = t0 || ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env(o, t, 0.005, dur, peak);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noiseHit(dur, peak, filterFreq, slide) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise();
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(filterFreq, t);
    if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(60, filterFreq * 0.2), t + dur);
    src.connect(f);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  const sfx = {
    pistol() { noiseHit(0.12, 0.5, 1800, true); tone(330, "square", 0.08, 0.15, 90); },
    shotgun() { noiseHit(0.3, 0.7, 1400, true); tone(160, "sawtooth", 0.18, 0.25, 50); },
    chaingun() { noiseHit(0.07, 0.4, 2200, true); tone(300, "square", 0.05, 0.12, 120); },
    plasma() { tone(880, "sawtooth", 0.15, 0.25, 220); tone(440, "square", 0.12, 0.12, 110); },
    rocket() { noiseHit(0.4, 0.6, 900, true); tone(120, "sawtooth", 0.4, 0.3, 40); },
    explosion() { noiseHit(0.7, 0.9, 800, true); tone(70, "sawtooth", 0.6, 0.4, 30); },
    punch() { noiseHit(0.08, 0.4, 600, true); },
    chainsaw() { tone(220, "sawtooth", 0.12, 0.15, 200); noiseHit(0.1, 0.2, 1200); },
    hurt() { tone(200, "square", 0.18, 0.3, 120); noiseHit(0.12, 0.25, 900); },
    death() { tone(180, "sawtooth", 0.6, 0.35, 50); noiseHit(0.5, 0.4, 700, true); },
    monsterDeath() { tone(140, "sawtooth", 0.5, 0.3, 40); noiseHit(0.4, 0.35, 600, true); },
    sight() { tone(90, "sawtooth", 0.35, 0.3, 220); },
    attack() { tone(260, "square", 0.15, 0.2, 110); },
    pickup() { tone(660, "square", 0.08, 0.2); tone(990, "square", 0.1, 0.2, null, ctx && ctx.currentTime + 0.07); },
    weaponup() { tone(440, "square", 0.1, 0.25); tone(660, "square", 0.1, 0.25, null, ctx && ctx.currentTime + 0.09); tone(880, "square", 0.12, 0.25, null, ctx && ctx.currentTime + 0.18); },
    health() { tone(520, "sine", 0.12, 0.25); tone(780, "sine", 0.14, 0.2, null, ctx && ctx.currentTime + 0.1); },
    door() { noiseHit(0.5, 0.25, 500, false); tone(110, "sawtooth", 0.5, 0.12, 80); },
    switch() { tone(300, "square", 0.1, 0.25, 600); },
    nothing() { tone(160, "square", 0.08, 0.15); },
    secret() { [523,659,784,1046].forEach((f,i)=>tone(f,"square",0.15,0.2,null,ctx&&ctx.currentTime+i*0.1)); },
    levelup() { [392,523,659,784,1046].forEach((f,i)=>tone(f,"square",0.2,0.22,null,ctx&&ctx.currentTime+i*0.12)); },
  };

  function play(name) {
    if (!ctx || muted) return;
    resume();
    if (sfx[name]) sfx[name]();
  }

  // ---- simple procedural "music": a brooding bass arpeggio ----
  const bassline = [55, 55, 65.4, 55, 73.4, 65.4, 55, 49];
  let step = 0;
  function startMusic() {
    if (!ctx || musicTimer) return;
    step = 0;
    const beat = 0.22;
    musicTimer = setInterval(() => {
      if (muted) return;
      const t = ctx.currentTime;
      const f = bassline[step % bassline.length];
      // bass note
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.5, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + beat * 1.6);
      o.connect(g); g.connect(musicGain);
      o.start(t); o.stop(t + beat * 1.7);
      // hi-hat-ish tick on offbeats
      if (step % 2 === 1) {
        const s = ctx.createBufferSource();
        s.buffer = noise();
        const hf = ctx.createBiquadFilter();
        hf.type = "highpass"; hf.frequency.value = 7000;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.15, t);
        hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        s.connect(hf); hf.connect(hg); hg.connect(musicGain);
        s.start(t); s.stop(t + 0.06);
      }
      step++;
    }, beat * 1000);
  }
  function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }
  function isMuted() { return muted; }

  return { init, resume, play, startMusic, stopMusic, toggleMute, isMuted };
})();
