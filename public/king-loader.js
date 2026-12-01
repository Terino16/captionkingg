/* KingLoader — King loading screen (cream ground; pink & blue hop between letters).
   Usage: KingLoader.mount();  window.addEventListener('load', () => KingLoader.hide());
*/
(function (root) {
  "use strict";

  var STYLE_ID = "king-loader-style";

  /* Packed, centered wordmark. Rest gap between letters is 22px. */
  var BASE = 560;
  var K_CX = 192, I_CX = 347, N_CX = 518, G_CX = 787;
  var DOT_Y = 302;
  var MIN_GAP = 6;
  var LETTERS = [
    { id: "K", cx: K_CX, half: 105, h: 308 },
    { id: "I", cx: I_CX, half: 28,  h: 200 },
    { id: "N", cx: N_CX, half: 121, h: 328 },
    { id: "G", cx: G_CX, half: 126, h: 218 }
  ];

  /* Pink and blue hop between the four letters. Exactly one pink, one blue,
     two black at any assignment. The i-dot always matches the I stem. */
  var PINK = "#F299BF";
  var BLUE = "#73C1E7";
  var BLACK = "#000000";
  var LETTER_IDS = ["K", "I", "N", "G"];
  var END_ASSIGN = { K: "black", I: "blue", N: "pink", G: "black" };
  var COLOR_SETTLE = 320;
  var POSE_SETTLE = 700;

  var CSS = [
    "#king-loader-overlay,.kl-host-fill{",
    "  position:fixed;inset:0;z-index:2147483646;",
    "  background:#f4f0e6;display:flex;align-items:center;justify-content:center;",
    "  opacity:1;transition:opacity .45s ease;",
    "}",
    ".kl-host{position:relative;background:#f4f0e6;}",
    ".kl-host .kl-stage{position:relative;}",
    "#king-loader-overlay.kl-leaving,.kl-host-fill.kl-leaving,.kl-host.kl-leaving .kl-stage{",
    "  opacity:0;pointer-events:none;",
    "}",
    ".kl-stage{",
    "  display:flex;align-items:center;justify-content:center;",
    "  width:min(920px,88vw);",
    "  background:#f4f0e6;",
    "}",
    ".kl-word{width:100%;overflow:visible;line-height:0;}",
    ".kl-word svg{width:100%;height:auto;display:block;overflow:visible;}"
  ].join("");

  /* viewBox is padded equally above the N stem and below the baseline so
     the rest pose sits on the optical centre of the frame. */
  var SVG = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 180 1000 432" fill="#000" aria-hidden="true">',
    '<g transform="translate(' + K_CX + ' ' + BASE + ')">',
    '  <g class="kl-letter" data-letter="K">',
    '    <rect x="-105" y="-250" width="56" height="250"/>',
    '    <rect x="-7" y="-308" width="112" height="56"/>',
    '    <polygon points="-55,-181 -55,-125 13,-252 13,-308"/>',
    '    <rect x="-7" y="-56" width="112" height="56"/>',
    '    <polygon points="-55,-125 -55,-69 13,0 13,-56"/>',
    "  </g>",
    "</g>",
    '<g transform="translate(' + I_CX + ' ' + BASE + ')">',
    '  <g class="kl-letter" data-letter="I">',
    '    <rect x="-28" y="-200" width="56" height="200"/>',
    "  </g>",
    "</g>",
    '<g class="kl-idot-pos" transform="translate(' + I_CX + ' ' + DOT_Y + ')">',
    '  <g class="kl-idot">',
    '    <circle cx="0" cy="0" r="26"/>',
    "  </g>",
    "</g>",
    '<g transform="translate(' + N_CX + ' ' + BASE + ')">',
    '  <g class="kl-letter" data-letter="N">',
    '    <rect x="-121" y="-202" width="56" height="202"/>',
    '    <rect x="65" y="-328" width="56" height="328"/>',
    '    <polygon points="-73,-202 -73,-146 75,0 75,-56"/>',
    "  </g>",
    "</g>",
    '<g transform="translate(' + G_CX + ' ' + BASE + ')">',
    '  <g class="kl-letter" data-letter="G">',
    '    <rect x="-126" y="-218" width="252" height="62"/>',
    '    <rect x="-126" y="-218" width="62" height="218"/>',
    '    <rect x="-126" y="-62" width="252" height="62"/>',
    '    <rect x="64" y="-218" width="62" height="84"/>',
    '    <rect x="-14" y="-118" width="140" height="62"/>',
    "  </g>",
    "</g>",
    "</svg>"
  ].join("");

  function lerp(a, b, t) { return a + (b - a) * t; }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function range(rng, lo, hi) { return lo + rng() * (hi - lo); }

  function pick(rng, items) { return items[Math.floor(rng() * items.length) % items.length]; }

  function sampleKeys(keys, t, dims) {
    if (t <= 0) return keys[0];
    if (t >= 1) return keys[keys.length - 1];
    for (var i = 0; i < keys.length - 1; i++) {
      var a = keys[i], b = keys[i + 1];
      if (t <= b.t) {
        var u = (t - a.t) / (b.t - a.t);
        u = a.t === 0 ? easeOutCubic(u) : easeInOut(u);
        var out = {};
        for (var j = 0; j < dims.length; j++) {
          var k = dims[j];
          out[k] = lerp(a[k], b[k], u);
        }
        return out;
      }
    }
    return keys[keys.length - 1];
  }

  /* —— colour hops: pink and blue move between letters —— */

  function hexToRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    function ch(x) {
      var s = Math.round(x).toString(16);
      return s.length === 1 ? "0" + s : s;
    }
    return "#" + ch(r) + ch(g) + ch(b);
  }

  function lerpHex(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(lerp(A.r, B.r, t), lerp(A.g, B.g, t), lerp(A.b, B.b, t));
  }

  function nameToHex(name) {
    return name === "pink" ? PINK : name === "blue" ? BLUE : BLACK;
  }

  function endColors() {
    return { K: BLACK, I: BLUE, N: PINK, G: BLACK, dot: BLUE };
  }

  function assignColors(pinkOn, blueOn) {
    var out = {}, i, id;
    for (i = 0; i < LETTER_IDS.length; i++) {
      id = LETTER_IDS[i];
      out[id] = id === pinkOn ? PINK : id === blueOn ? BLUE : BLACK;
    }
    out.dot = out.I;
    return out;
  }

  function buildColorHops(seed) {
    var rng = mulberry32((seed ^ 0xC01001) >>> 0);
    var pinkOn = "K";
    var blueOn = "G";
    var hops = [{ t: 0, pinkOn: pinkOn, blueOn: blueOn, fade: 0 }];
    var t = range(rng, 380, 820);
    var lastWhich = "";
    while (t < 180000) {
      var fade = range(rng, 200, 350);
      var which = rng() < 0.5 ? "pink" : "blue";
      if (which === lastWhich && rng() < 0.45) which = which === "pink" ? "blue" : "pink";
      var from = which === "pink" ? pinkOn : blueOn;
      var other = which === "pink" ? blueOn : pinkOn;
      var choices = [];
      for (var i = 0; i < LETTER_IDS.length; i++) {
        var id = LETTER_IDS[i];
        if (id !== from && id !== other) choices.push(id);
      }
      var dest = pick(rng, choices);
      if (which === "pink") pinkOn = dest;
      else blueOn = dest;
      hops.push({ t: t, pinkOn: pinkOn, blueOn: blueOn, fade: fade });
      lastWhich = which;
      t += fade + range(rng, 420, 1100);
    }
    return hops;
  }

  function colorsFromHops(hops, now) {
    var i, hop, prev;
    for (i = hops.length - 1; i >= 0; i--) {
      if (hops[i].t <= now) {
        hop = hops[i];
        prev = i > 0 ? hops[i - 1] : hop;
        break;
      }
    }
    if (!hop) hop = hops[0];
    var to = assignColors(hop.pinkOn, hop.blueOn);
    if (!hop.fade || now >= hop.t + hop.fade) {
      to.pinkOn = hop.pinkOn;
      to.blueOn = hop.blueOn;
      to.fading = false;
      return to;
    }
    var from = assignColors(prev.pinkOn, prev.blueOn);
    var u = easeInOut((now - hop.t) / hop.fade);
    var out = { pinkOn: hop.pinkOn, blueOn: hop.blueOn, fading: true };
    for (i = 0; i < LETTER_IDS.length; i++) {
      var id = LETTER_IDS[i];
      out[id] = lerpHex(from[id], to[id], u);
    }
    out.dot = out.I;
    return out;
  }

  function lerpColorMap(from, to, u) {
    var out = {}, i, id;
    for (i = 0; i < LETTER_IDS.length; i++) {
      id = LETTER_IDS[i];
      out[id] = lerpHex(from[id], to[id], u);
    }
    out.dot = out.I;
    return out;
  }

  function lerpPoseTowardRest(from, u) {
    function mix(p) {
      return {
        sx: lerp(p.sx, 1, u),
        sy: lerp(p.sy, 1, u),
        ty: lerp(p.ty || 0, 0, u)
      };
    }
    return {
      K: mix(from.K),
      I: mix(from.I),
      N: mix(from.N),
      G: mix(from.G),
      dot: mix(from.dot)
    };
  }

  function makeBeat(rng, kind, isDot, maxSy) {
    var dur = isDot ? range(rng, 520, 1200) : range(rng, 640, 1480);
    var p1 = range(rng, 0.26, 0.36);
    var p2 = range(rng, 0.48, 0.62);
    var p3 = range(rng, 0.76, 0.88);
    var sx1 = 1, sy1 = 1, ty1 = 0;
    var sx2 = 1, sy2 = 1, ty2 = 0;

    if (kind === "tall") {
      sy1 = range(rng, 1.16, maxSy);
      sx1 = range(rng, 0.78, 0.92);
      sy2 = range(rng, 0.78, 0.90);
      sx2 = range(rng, 1.10, 1.26);
    } else if (kind === "wide") {
      sy1 = range(rng, 0.74, 0.88);
      sx1 = range(rng, 1.12, 1.30);
      sy2 = range(rng, 1.08, 1.20);
      sx2 = range(rng, 0.84, 0.96);
    } else if (kind === "tallOnly") {
      sy1 = range(rng, 1.14, maxSy);
      sx1 = range(rng, 0.90, 1.02);
      sy2 = range(rng, 0.90, 1.02);
      sx2 = range(rng, 0.96, 1.06);
    } else if (kind === "wideOnly") {
      sy1 = range(rng, 0.88, 1.02);
      sx1 = range(rng, 1.12, 1.28);
      sy2 = range(rng, 0.96, 1.06);
      sx2 = range(rng, 0.92, 1.04);
    } else {
      sy1 = range(rng, 0.90, 1.12);
      sx1 = range(rng, 0.90, 1.12);
      sy2 = range(rng, 0.96, 1.06);
      sx2 = range(rng, 0.96, 1.06);
    }

    if (isDot) {
      ty1 = range(rng, -100, -36);
      ty2 = range(rng, 6, 20);
      if (kind === "wide" || kind === "wideOnly") {
        sx1 = range(rng, 1.16, 1.36);
        sy1 = range(rng, 0.62, 0.84);
        ty1 = range(rng, -70, -20);
      } else if (kind === "tall" || kind === "tallOnly") {
        sx1 = range(rng, 0.78, 0.95);
        sy1 = range(rng, 1.10, 1.30);
      }
    }

    var keys = [
      { t: 0,  sx: 1, sy: 1, ty: 0 },
      { t: p1, sx: sx1, sy: sy1, ty: ty1 },
      { t: p2, sx: sx2, sy: sy2, ty: ty2 },
      { t: p3, sx: 1 + (sx2 - 1) * 0.2, sy: 1 + (sy2 - 1) * 0.2, ty: ty2 * 0.15 },
      { t: 1,  sx: 1, sy: 1, ty: 0 }
    ];
    return { start: 0, duration: dur, keys: keys };
  }

  function makeActor(seed, opts) {
    var rng = mulberry32(seed);
    var beats = [];
    var cursor = range(rng, opts.delayMin, opts.delayMax);
    var kinds = opts.kinds;

    function ensure(until) {
      while (cursor < until + 2500) {
        var beat = makeBeat(rng, pick(rng, kinds), !!opts.dot, opts.maxSy);
        beat.start = cursor;
        beats.push(beat);
        cursor += beat.duration + range(rng, opts.restMin, opts.restMax);
      }
    }

    return {
      ensure: ensure,
      sample: function (now) {
        ensure(now);
        var rest = { sx: 1, sy: 1, ty: 0 };
        for (var i = 0; i < beats.length; i++) {
          var b = beats[i];
          if (now < b.start) return rest;
          if (now <= b.start + b.duration) {
            return sampleKeys(b.keys, (now - b.start) / b.duration, ["sx", "sy", "ty"]);
          }
        }
        return rest;
      }
    };
  }

  function readSeed() {
    try {
      var q = new URLSearchParams(root.location.search).get("seed");
      if (q !== null && q !== "") {
        var n = parseInt(q, 10);
        if (!isNaN(n)) return n >>> 0;
      }
    } catch (e) {}
    return (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  }

  function prefersReduced() {
    return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement("style");
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function buildStage() {
    var stage = document.createElement("div");
    stage.className = "kl-stage";
    stage.setAttribute("role", "status");
    stage.setAttribute("aria-live", "polite");
    stage.setAttribute("aria-label", "Loading");

    var word = document.createElement("div");
    word.className = "kl-word";
    word.innerHTML = SVG;

    stage.appendChild(word);
    return stage;
  }

  var state = {
    root: null,
    overlay: false,
    raf: 0,
    start: 0,
    paused: false,
    reduced: false,
    letters: [],
    idot: null,
    idotPos: null,
    leaving: false,
    actors: null,
    hops: null,
    seed: 0,
    lastPose: null,
    lastNow: 0,
    settleAt: null,
    settleFrom: null,
    hideTimer: 0
  };

  var KINDS_LETTER = ["tall", "wide", "tall", "wide", "tallOnly", "wideOnly", "soft"];
  var KINDS_DOT = ["tall", "wide", "tallOnly", "wideOnly", "soft", "tall"];

  function buildActors(seed) {
    state.seed = seed >>> 0;
    state.hops = buildColorHops(state.seed);
    state.settleAt = null;
    state.settleFrom = null;
    state.actors = {
      K: makeActor(state.seed + 0x4B0001, {
        delayMin: 0, delayMax: 420, restMin: 40, restMax: 720,
        maxSy: 1.36, kinds: KINDS_LETTER
      }),
      I: makeActor(state.seed + 0x490002, {
        delayMin: 180, delayMax: 980, restMin: 80, restMax: 900,
        maxSy: 1.34, kinds: KINDS_LETTER
      }),
      N: makeActor(state.seed + 0x4E0003, {
        delayMin: 40, delayMax: 760, restMin: 60, restMax: 820,
        maxSy: 1.26, kinds: KINDS_LETTER
      }),
      G: makeActor(state.seed + 0x470004, {
        delayMin: 260, delayMax: 1100, restMin: 50, restMax: 860,
        maxSy: 1.34, kinds: KINDS_LETTER
      }),
      dot: makeActor(state.seed + 0x440005, {
        delayMin: 80, delayMax: 900, restMin: 100, restMax: 1000,
        maxSy: 1.30, kinds: KINDS_DOT, dot: true
      })
    };
  }

  function resolveHorizontal(pose) {
    var i, iter, a, b, aRight, bLeft, gap, need, wa, wb;
    for (iter = 0; iter < 8; iter++) {
      var changed = false;
      for (i = 0; i < 3; i++) {
        a = LETTERS[i];
        b = LETTERS[i + 1];
        var pa = pose[a.id], pb = pose[b.id];
        aRight = a.cx + a.half * pa.sx;
        bLeft = b.cx - b.half * pb.sx;
        if (a.id === "I" || b.id === "I") {
          var dHalf = 26 * pose.dot.sx;
          if (a.id === "I") aRight = Math.max(aRight, I_CX + dHalf);
          if (b.id === "I") bLeft = Math.min(bLeft, I_CX - dHalf);
        }
        gap = bLeft - aRight;
        if (gap < MIN_GAP) {
          need = MIN_GAP - gap;
          wa = a.half;
          wb = b.half;
          if (a.id === "I") wa = Math.max(wa, 26 * pose.dot.sx / Math.max(pa.sx, 0.001));
          if (b.id === "I") wb = Math.max(wb, 26 * pose.dot.sx / Math.max(pb.sx, 0.001));
          pa.sx -= (need * wa / (wa + wb)) / a.half;
          pb.sx -= (need * wb / (wa + wb)) / b.half;
          if (pa.sx < 0.72) pa.sx = 0.72;
          if (pb.sx < 0.72) pb.sx = 0.72;
          changed = true;
        }
      }
      if (!changed) break;
    }
    return pose;
  }

  function clampDot(pose) {
    var stemTop = BASE - 200 * pose.I.sy;
    var r = 26 * pose.dot.sy;
    var minGap = 10;
    var maxBottom = stemTop - minGap;
    var maxCy = maxBottom - r;
    var cy = DOT_Y + pose.dot.ty;
    if (cy > maxCy) pose.dot.ty = maxCy - DOT_Y;
    return pose;
  }

  function poseAt(now) {
    var pose = {
      K: state.actors.K.sample(now),
      I: state.actors.I.sample(now),
      N: state.actors.N.sample(now),
      G: state.actors.G.sample(now),
      dot: state.actors.dot.sample(now)
    };
    resolveHorizontal(pose);
    clampDot(pose);
    pose.colors = colorsFromHops(state.hops, now);
    return pose;
  }

  function applyPose(pose) {
    var i, id, el, colors = pose.colors || endColors();
    for (i = 0; i < state.letters.length; i++) {
      id = state.letters[i].id;
      el = state.letters[i].el;
      el.setAttribute("transform", "scale(" + pose[id].sx + " " + pose[id].sy + ")");
      el.setAttribute("fill", colors[id]);
    }
    if (state.idot && state.idotPos) {
      state.idotPos.setAttribute("transform", "translate(" + I_CX + " " + (DOT_Y + pose.dot.ty) + ")");
      state.idot.setAttribute("transform", "scale(" + pose.dot.sx + " " + pose.dot.sy + ")");
      state.idot.setAttribute("fill", colors.dot);
    }
  }

  function restPose(colors) {
    return {
      K: { sx: 1, sy: 1, ty: 0 },
      I: { sx: 1, sy: 1, ty: 0 },
      N: { sx: 1, sy: 1, ty: 0 },
      G: { sx: 1, sy: 1, ty: 0 },
      dot: { sx: 1, sy: 1, ty: 0 },
      colors: colors || endColors()
    };
  }

  function ensureSettleFrom(at) {
    if (state.settleFrom) return state.settleFrom;
    if (!state.actors) buildActors(state.seed || readSeed());
    var snap = poseAt(at);
    state.settleFrom = { pose: snap, colors: snap.colors };
    return state.settleFrom;
  }

  function settledPose(now) {
    var from = ensureSettleFrom(state.settleAt);
    var uC = Math.min(1, Math.max(0, (now - state.settleAt) / COLOR_SETTLE));
    var uP = Math.min(1, Math.max(0, (now - state.settleAt) / POSE_SETTLE));
    uC = easeInOut(uC);
    uP = easeInOut(uP);
    var pose = lerpPoseTowardRest(from.pose, uP);
    pose.colors = lerpColorMap(from.colors, endColors(), uC);
    pose.settled = uC >= 1;
    return pose;
  }

  function paint(now) {
    state.lastNow = now;
    if (state.reduced) {
      var rest = restPose();
      applyPose(rest);
      state.lastPose = rest;
      return;
    }
    if (!state.actors) buildActors(state.seed || readSeed());
    var pose;
    if (state.settleAt != null && now >= state.settleAt) {
      pose = settledPose(now);
    } else {
      pose = poseAt(now);
    }
    applyPose(pose);
    state.lastPose = pose;
  }

  function tick(ts) {
    if (state.paused || !state.root) return;
    if (!state.start) state.start = ts;
    paint(ts - state.start);
    state.raf = root.requestAnimationFrame(tick);
  }

  function startLoop() {
    stopLoop();
    state.paused = false;
    state.start = 0;
    if (state.reduced) {
      paint(0);
      return;
    }
    state.raf = root.requestAnimationFrame(tick);
  }

  function stopLoop() {
    state.paused = true;
    if (state.raf) {
      root.cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
  }

  function cacheNodes(stage) {
    var svg = stage.querySelector("svg");
    state.letters = [];
    ["K", "I", "N", "G"].forEach(function (id) {
      var el = svg.querySelector('.kl-letter[data-letter="' + id + '"]');
      state.letters.push({ id: id, el: el });
    });
    state.idot = svg.querySelector(".kl-idot");
    state.idotPos = svg.querySelector(".kl-idot-pos");
  }

  function cleanupDom() {
    if (state.root && state.root.parentNode) {
      if (state.overlay) {
        state.root.parentNode.removeChild(state.root);
      } else {
        state.root.innerHTML = "";
        state.root.classList.remove("kl-leaving");
      }
    }
    state.root = null;
    state.overlay = false;
    state.letters = [];
    state.idot = null;
    state.idotPos = null;
    state.leaving = false;
    state.actors = null;
    state.hops = null;
    state.lastPose = null;
    state.lastNow = 0;
    state.settleAt = null;
    state.settleFrom = null;
    if (state.hideTimer) {
      clearTimeout(state.hideTimer);
      state.hideTimer = 0;
    }
  }

  var KingLoader = {
    mount: function (el, seed) {
      if (typeof document === "undefined") return this;
      if (state.root && !state.leaving) return this;
      if (state.root && state.leaving) {
        stopLoop();
        cleanupDom();
      }

      injectStyle();
      state.reduced = prefersReduced();
      state.leaving = false;
      buildActors(seed != null ? seed : readSeed());

      var stage = buildStage();
      cacheNodes(stage);

      if (el && el.nodeType === 1) {
        el.classList.add("kl-host");
        el.setAttribute("aria-busy", "true");
        el.innerHTML = "";
        el.appendChild(stage);
        state.root = el;
        state.overlay = false;
      } else {
        var overlay = document.createElement("div");
        overlay.id = "king-loader-overlay";
        overlay.setAttribute("aria-busy", "true");
        overlay.appendChild(stage);
        document.body.appendChild(overlay);
        state.root = overlay;
        state.overlay = true;
      }

      startLoop();
      return this;
    },

    /* Transition colours to the end state (I blue, N pink, K and G black)
       and ease the letters back to rest. Does not fade or remove the overlay. */
    settle: function () {
      if (!state.root) return this;
      if (state.reduced) {
        var rest = restPose();
        applyPose(rest);
        state.lastPose = rest;
        return this;
      }
      if (state.settleAt != null) return this;
      if (!state.actors) buildActors(state.seed || readSeed());
      var now = state.lastNow || 0;
      state.settleAt = now;
      state.settleFrom = null;
      ensureSettleFrom(now);
      if (state.paused) paint(now);
      return this;
    },

    /* Begin settling at this animation-clock time (ms). Used by previews
       so the last second can show the end state without calling hide(). */
    settleAt: function (ms) {
      state.settleAt = Math.max(0, ms);
      state.settleFrom = null;
      return this;
    },

    hide: function () {
      if (!state.root || state.leaving) return this;
      var node = state.root;
      if (!state.overlay) node.setAttribute("aria-busy", "false");
      var done = function () {
        stopLoop();
        cleanupDom();
      };
      var fadeOut = function () {
        if (!state.root) return;
        state.leaving = true;
        node.classList.add("kl-leaving");
        state.hideTimer = setTimeout(done, 480);
      };
      if (prefersReduced() || state.reduced) {
        fadeOut();
        if (prefersReduced()) {
          clearTimeout(state.hideTimer);
          done();
        }
        return this;
      }
      this.settle();
      var wait = Math.max(COLOR_SETTLE, POSE_SETTLE) + 40;
      state.hideTimer = setTimeout(fadeOut, wait);
      return this;
    },

    /* Deterministic frame for recording previews. Time is milliseconds. */
    seek: function (ms) {
      if (!state.root) this.mount();
      stopLoop();
      state.reduced = false;
      paint(Math.max(0, ms));
      return this;
    }
  };

  root.KingLoader = KingLoader;
  root.__seek = function (seconds) { KingLoader.seek(seconds * 1000); };
  root.__pose = function () { return state.lastPose; };
  root.__seed = function () { return state.seed; };
})(typeof window !== "undefined" ? window : this);
