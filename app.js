// Bloxorz HD: liga o Ruffle (emulador de Flash) e os botões na tela.
(function () {
  "use strict";

  // ---------- configuração do Ruffle ----------
  window.RufflePlayer = window.RufflePlayer || {};
  window.RufflePlayer.config = {
    publicPath: "ruffle/",      // onde estão os arquivos .wasm
    autoplay: "on",
    unmuteOverlay: "hidden",
    splashScreen: false,
    letterbox: "on",
    quality: "high",
    backgroundColor: "#000000",
    contextMenu: "off",
    warnOnUnsupportedContent: false,
    showSwfDownload: false,
    openUrlMode: "deny",        // não abre links do jogo (o jogo é offline)
    allowNetworking: "none",
    logLevel: "error",
  };

  let player = null;

  // ---------- teclas virtuais ----------
  const KEYCODE = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, " ": 32 };
  const CODE = { ArrowLeft: "ArrowLeft", ArrowUp: "ArrowUp", ArrowRight: "ArrowRight", ArrowDown: "ArrowDown", " ": "Space" };

  function sendKey(type, key) {
    if (!player) return;
    const ev = new KeyboardEvent(type, {
      key, code: CODE[key], keyCode: KEYCODE[key], which: KEYCODE[key],
      bubbles: true, cancelable: true, composed: true,
    });
    player.dispatchEvent(ev); // sobe do player até a janela
  }

  // O jogo confere as teclas uma vez por quadro (36 por segundo).
  // Um toque muito rápido cairia entre dois quadros, então cada toque dura no mínimo isto:
  const MIN_HOLD_MS = 90;

  function focusGame(force) {
    if (player && (force || document.activeElement !== player)) player.focus({ preventScroll: true });
  }
  // Manda "soltar" para todas as teclas que não estão apertadas: destrava qualquer uma
  // que o jogo ainda ache que está presa (se um "soltar" anterior se perdeu).
  function flushUps(except) {
    keys.forEach((s, k) => { if (!s.down && k !== except && !physical.has(k)) sendKey("keyup", k); });
  }

  // Estado de cada tecla virtual: quais dedos estão nela e se ela está "apertada" no jogo.
  // No iPhone o "soltar" às vezes se perde (o dedo sai do botão, o Safari cancela o toque,
  // ou o jogo perdeu o foco). Por isso o soltar é garantido por vários caminhos abaixo.
  const keys = new Map(); // key -> { btn, pointers:Set, down:bool, downAt, timer }
  const physical = new Set(); // teclas do teclado do PC que estão apertadas agora

  function keyDown(k) {
    const s = keys.get(k);
    clearTimeout(s.timer);
    s.btn.classList.add("on");
    if (!s.down) {
      s.down = true; s.downAt = performance.now();
      focusGame(true);
      flushUps(k);             // antes de apertar uma, garante que as outras estão soltas
      sendKey("keydown", k);
    }
  }
  function keyUp(k, now) {
    const s = keys.get(k);
    s.btn.classList.remove("on");
    if (!s.down) return;
    clearTimeout(s.timer);
    const finish = () => {
      s.down = false;
      // O jogo só ouve o "soltar" se estiver com o foco. Devolve o foco e repete o "soltar"
      // algumas vezes, para o caso de o iPhone ter tirado o foco no meio do caminho.
      [0, 60, 200, 500].forEach((ms) => setTimeout(() => {
        if (!s.down) { focusGame(); sendKey("keyup", k); }
      }, ms));
    };
    const wait = now ? 0 : Math.max(0, MIN_HOLD_MS - (performance.now() - s.downAt));
    s.timer = setTimeout(finish, wait);
  }
  function releasePointer(id) {
    keys.forEach((s, k) => {
      if (s.pointers.delete(id) && s.pointers.size === 0) keyUp(k);
    });
  }
  function releaseAll(now) {
    keys.forEach((s, k) => { s.pointers.clear(); keyUp(k, now); });
  }

  document.querySelectorAll("#controls [data-key]").forEach((el) => {
    keys.set(el.dataset.key, { btn: el, pointers: new Set(), down: false, downAt: 0, timer: 0 });
  });
  function pressPointer(id, k) {
    keys.get(k).pointers.add(id);
    keyDown(k);
    if (navigator.vibrate) navigator.vibrate(8);
  }

  // Botão TROCAR (espaço): a área de toque é maior que o círculo (ver .swap::before no CSS)
  const swap = document.querySelector(".swap");
  swap.addEventListener("pointerdown", (e) => {
    e.preventDefault();        // não tira o foco do jogo nem dá zoom
    e.stopPropagation();
    try { swap.setPointerCapture(e.pointerId); } catch (_) {}
    pressPointer(e.pointerId, " ");
  });

  // D-pad: o quadrado inteiro é área de toque. A direção é o lado do centro onde está o dedo,
  // e deslizar o dedo troca de direção sem precisar soltar.
  const dpad = document.querySelector(".dpad");
  const dpadFinger = new Map(); // pointerId -> tecla atual
  function dirFromPoint(e) {
    const r = dpad.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(dx, dy) < r.width * 0.09) return null;   // bem no centro: nenhuma direção
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "ArrowRight" : "ArrowLeft";
    return dy > 0 ? "ArrowDown" : "ArrowUp";
  }
  function dpadUpdate(e) {
    const now = dirFromPoint(e), before = dpadFinger.get(e.pointerId) || null;
    if (now === before) return;
    if (before) { const s = keys.get(before); if (s.pointers.delete(e.pointerId) && s.pointers.size === 0) keyUp(before); }
    if (now) pressPointer(e.pointerId, now);
    dpadFinger.set(e.pointerId, now);
  }
  dpad.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    try { dpad.setPointerCapture(e.pointerId); } catch (_) {}
    dpadFinger.set(e.pointerId, null);
    dpadUpdate(e);
  });
  dpad.addEventListener("pointermove", (e) => { if (dpadFinger.has(e.pointerId)) dpadUpdate(e); });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((t) =>
    dpad.addEventListener(t, (e) => dpadFinger.delete(e.pointerId)));
  document.querySelectorAll("#controls .ctl").forEach((el) =>
    el.addEventListener("contextmenu", (e) => e.preventDefault()));

  // Soltar: vale em qualquer lugar da tela, não só em cima do botão.
  ["pointerup", "pointercancel"].forEach((t) =>
    window.addEventListener(t, (e) => releasePointer(e.pointerId), true));
  document.addEventListener("lostpointercapture", (e) => releasePointer(e.pointerId), true);
  // Tocou direto no jogo: destrava qualquer tecla que tenha ficado presa.
  document.addEventListener("pointerdown", (e) => {
    if (player && e.composedPath().includes(player)) setTimeout(() => flushUps(), 0);
  }, true);
  // iPhone: quando não sobra nenhum dedo na tela, solta tudo.
  ["touchend", "touchcancel"].forEach((t) =>
    document.addEventListener(t, (e) => { if (e.touches.length === 0) releaseAll(); }, true));
  // Trocou de app, bloqueou a tela ou a página perdeu o foco: solta tudo na hora.
  window.addEventListener("blur", () => { releaseAll(true); releasePhysical(); });
  window.addEventListener("pagehide", () => { releaseAll(true); releasePhysical(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { releaseAll(true); releasePhysical(); } });
  // Vigia: tecla "apertada" sem nenhum dedo nela por mais de meio segundo é solta.
  setInterval(() => {
    keys.forEach((s, k) => {
      if (s.down && s.pointers.size === 0 && performance.now() - s.downAt > 500) keyUp(k, true);
    });
  }, 250);

  // ---------- teclado do PC ----------
  // O Tab tirava o foco do jogo (ou ligava a navegação por Tab do Flash). Se uma seta
  // estivesse apertada nessa hora, o "soltar" ia para outro lugar e o bloco andava para sempre.
  // Agora: o Tab é ignorado, e o "soltar" das teclas físicas sempre chega ao jogo.
  const GAME_KEYS = new Set(["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", " "]);
  function releasePhysical() {
    if (!player) { physical.clear(); return; }
    focusGame(true);
    physical.forEach((k) => sendKey("keyup", k));
    physical.clear();
    flushUps();
  }
  window.addEventListener("keydown", (e) => {
    if (!player || !e.isTrusted) return;
    if (e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); focusGame(true); return; }
    if (!GAME_KEYS.has(e.key)) return;
    physical.add(e.key);
    if (document.activeElement !== player) { // foco fora do jogo: leva a tecla até ele
      e.preventDefault(); focusGame(true); sendKey("keydown", e.key);
    }
  }, true);
  window.addEventListener("keyup", (e) => {
    if (!player || !e.isTrusted) return;
    if (e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!GAME_KEYS.has(e.key)) return;
    physical.delete(e.key);
    if (document.activeElement !== player) { e.preventDefault(); focusGame(true); sendKey("keyup", e.key); }
  }, true);
  // o jogo perdeu o foco por qualquer motivo: solta as teclas físicas e devolve o foco
  document.addEventListener("focusout", (e) => {
    if (player && e.target === player) setTimeout(releasePhysical, 0);
  }, true);

  // ---------- mostrar/esconder botões ----------
  const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
  const saved = localStorage.getItem("bloxorz.pad");
  document.body.classList.toggle("touch", saved ? saved === "1" : isTouch);
  document.getElementById("btnPad").addEventListener("click", () => {
    const on = !document.body.classList.contains("touch");
    document.body.classList.toggle("touch", on);
    localStorage.setItem("bloxorz.pad", on ? "1" : "0");
  });
  // depois de tocar nos botões de cima, o teclado volta para o jogo
  document.getElementById("bar").addEventListener("click", () => setTimeout(focusGame, 0));

  // ---------- tela cheia ----------
  const btnFull = document.getElementById("btnFull");
  const root = document.documentElement;
  const canFull = root.requestFullscreen || root.webkitRequestFullscreen;
  const standalone = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || navigator.standalone;
  if (!canFull || standalone) btnFull.style.display = "none";
  btnFull.addEventListener("click", () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: "hide" });
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {});
    }
  });

  // ---------- iniciar (o toque libera o som no celular) ----------
  const start = document.getElementById("start");
  const err = document.getElementById("err");
const [maps,codes]=[["", ["               ", "               ", "  bbb          ", "  bbbbbb       ", "  bbbbbbbbb    ", "   bbbbbbbbb   ", "       bbebb   ", "        bbb    ", "               ", "               ", [3, 3]], ["               ", "      bbbb  bbb", "bbbb  bbhb  beb", "bbsb  bbbb  bbb", "bbbb  bbbb  bbb", "bbbblrbbbblrbbb", "bbbb  bbbb     ", "               ", "               ", "               ", [1, 5], {"swatch82": [[10, 5, "onoff"], [11, 5, "onoff"]], "swatch23": [[4, 5, "onoff"], [5, 5, "onoff"]]}], ["               ", "               ", "      bbbbbbb  ", "bbbb  bbb  bb  ", "bbbbbbbbb  bbbb", "bbbb       bbeb", "bbbb       bbbb", "            bbb", "               ", "               ", [1, 5], {}], ["               ", "   fffffff     ", "   fffffff     ", "bbbb     bbb   ", "bbb       bb   ", "bbb       bb   ", "bbb  bbbbfffff ", "bbb  bbbbfffff ", "     beb  ffbf ", "     bbb  ffff ", [1, 6], {}], ["           bbbb", " bbbbkqbsbbbbbb", " bbbb       bbb", " bbsb          ", " bbbb          ", "   bbbsbkqbbb  ", "          bbbbs", "bbb       bbbbb", "bebbbkqbbbbbb  ", "bbbb           ", [13, 1], {"swatch146": [[5, 8, "onoff"], [6, 8, "onoff"]], "swatch33": [[5, 8, "on"], [6, 8, "on"]], "swatch65": [[5, 8, "off"], [6, 8, "off"]], "swatch81": [[6, 1, "onoff"], [5, 1, "onoff"]]}], ["     bbbbbb    ", "     b  bbb    ", "     b  bbbbb  ", "bbbbbb     bbbb", "    bbb    bbeb", "    bbb     bbb", "      b  bb    ", "      bbbbb    ", "      bbbbb    ", "       bbb     ", [0.0, 3], {}], ["               ", "        bbbb   ", "        bbbb   ", "bbb     b  bbbb", "bbbbbbbbb   beb", "bbb    bbh  bbb", "bbb    bbb  bbb", " bbl   b       ", "  bbbbbb       ", "               ", [1, 4], {"swatch95": [[3, 7, "onoff"]]}], ["         bbb   ", "         bbb   ", "         bbb   ", "bbbbbb   bbbbbb", "bbbbvb   bbbbeb", "bbbbbb   bbbbbb", "         bbb   ", "         bbb   ", "         bbb   ", "               ", [1, 4], {}, {"swatch44": [10, 1, 10, 7]}], ["               ", "               ", "               ", "bbbb   b   bbbb", "bbbb   b   bbvb", "bbbbbbbbbbbbbbb", "      beb      ", "      bbb      ", "               ", "               ", [1, 4], {}, {"swatch134": [12, 4, 2, 4]}], [" bbb     bbbbbb", " beblrblrbbbbvb", " bbb     bbbbl ", "          bbbl ", "            bb ", "             b ", "             b ", "            bb ", "     bbbbb  bb ", "     bs  bbbhb ", [10, 1], {"swatch69": [[4, 1, "onoff"], [5, 1, "onoff"]], "swatch129": [[7, 1, "onoff"], [8, 1, "onoff"], [13, 2, "onoff"], [13, 3, "onoff"]]}, {"swatch131": [13, 1, 10, 1]}], ["   bbbk        ", "   bebk        ", "   bbb         ", "   b   bbbbbb  ", "   b   bb  bb  ", "  bbbbbbb  bbb ", "       bs    b ", "       bbbb  b ", "       bbbbbbb ", "          bbb  ", [2, 5], {"swatch86": [[6, 0.0, "off"], [6, 1, "off"]]}], ["             h ", "      bbb  bbb ", "      bhbbbbbl ", "    bbbbb  bb  ", "    bebl   bb  ", "  bbbbb   bbbb ", " bbbb     bbbb ", " bbbb  bbbbb   ", "      bbb      ", "      bbb      ", [3, 6], {"swatch130": [[7, 4, "onoff"]], "swatch72": [[13, 2, "onoff"]]}], [" bbbfbbbbfbbbb ", " bb        bbb ", " bb         bbb", " bbb   bbb  bbb", " bbbfffbeb  bbb", " bbb  fbbb  b  ", "   b  fffffbb  ", "   bbbffbfff   ", "    bbffffff   ", "    bbb  bb    ", [13, 3], {}], ["        bbb    ", "   bbb  bbb    ", "blrbbbbbbbbbbb ", "blrbbb      hb ", "b           bb ", "b           bb ", "b       bbbbbb ", "bbbbb   bbb    ", " bbeb   bbb    ", "  bbb   bbbbbh ", [4, 2], {"swatch139": [[1, 3, "onoff"], [2, 3, "onoff"]], "swatch123": [[1, 2, "onoff"], [2, 2, "onoff"]]}], ["       bbb  bbb", "    bkqbbblrhbb", "bblrb  bbb  bbb", "bbbbb   s      ", "bb             ", " b     v       ", " b     b       ", "bbb   bbb  sbb ", "bbbbbbbbbkqbeb ", "bbb   bbb  sbb ", [1, 8], {"swatch119": [[9, 8, "off"], [10, 8, "off"]], "swatch117": [[9, 8, "off"], [10, 8, "off"]], "swatch83": [[5, 1, "onoff"], [6, 1, "onoff"], [10, 1, "onoff"], [11, 1, "onoff"]], "swatch121": [[2, 2, "onoff"], [3, 2, "onoff"], [5, 1, "onoff"], [6, 1, "onoff"]]}, {"swatch75": [13, 1, 1, 8]}], ["               ", "               ", " v        bbb  ", "vbvlrhhblrbeb  ", " v        bbb  ", "               ", "               ", "  bbb   bbb    ", "  bbbbbbbvb    ", "  bbb   bbb    ", [3, 8], {"swatch63": [[8, 3, "on"], [9, 3, "on"]], "swatch53": [[3, 3, "on"], [4, 3, "on"]]}, {"swatch14": [1, 4, 0.0, 3], "swatch23": [0.0, 3, 2, 3], "swatch03": [2, 3, 1, 2], "swatch12": [7, 3, 5, 3], "swatch98": [1, 2, 0.0, 3]}], ["bbb            ", "bbbbbbbbbl  bbb", "bbb    rbbbbbeb", "bbb         hhb", "bbb            ", "bbb            ", "bbb   rbbbbbh  ", "bbbbbbbbl  bb  ", "bsb        bb  ", "bbb        bh  ", [1, 1], {"swatch133": [[6, 6, "on"]], "swatch123": [[6, 6, "off"]], "swatch129": [[9, 1, "on"], [8, 7, "off"]], "swatch126": [[7, 2, "on"]], "swatch18": [[8, 7, "onoff"]]}], ["               ", "       s       ", "bbsb   b       ", "bbbbb  b       ", "bsbbbbbblrbblrb", "bbbbbl  b   b  ", "bbsb    b   b  ", "b       s  bbb ", "b         bbeb ", "blrh      bbbb ", [2, 4], {"swatch87": [[12, 4, "on"], [13, 4, "on"], [1, 9, "on"], [2, 9, "on"]], "swatch39": [[5, 5, "onoff"]], "swatch26": [[12, 4, "off"], [13, 4, "off"], [1, 9, "off"], [2, 9, "off"]], "swatch22": [[12, 4, "off"], [13, 4, "off"], [1, 9, "off"], [2, 9, "off"]], "swatch71": [[8, 4, "on"], [9, 4, "on"]], "swatch14": [[8, 4, "off"], [9, 4, "off"]]}], [" bbbbbbbbbsbbbb", "     bb      bb", "     bb      bb", "             bb", "             bb", "bbb  bblrbsbbbb", "beb  bb        ", "bbb  bb        ", " bb  bb        ", " bkqbbbbbbsbbb ", [1, 0.0], {"swatch109": [[2, 9, "on"], [3, 9, "on"]], "swatch105": [[2, 9, "off"], [3, 9, "off"]], "swatch100": [[7, 5, "onoff"], [8, 5, "onoff"]]}], ["            bbb", "  bbbkqbbblrbbb", "  bbb  sbb  bbb", "  bbb  bbb     ", "  bsb  vbs     ", "  bbb  bbb     ", "bbbb   bbblrsbb", "bs          bbb", "            beb", "            bbb", [8, 2], {"swatch17": [[10, 1, "onoff"], [11, 1, "onoff"]], "swatch126": [[10, 6, "onoff"], [11, 6, "onoff"]], "swatch34": [[5, 1, "off"], [6, 1, "off"]], "swatch94": [[5, 1, "off"], [6, 1, "off"]], "swatch72": [[5, 1, "off"], [6, 1, "off"]]}, {"swatch74": [13, 1, 13, 7]}], ["        bb     ", "       bbb     ", "bb  bbbbbb     ", "bbbbbb  b      ", "bbbb    b   bbb", " bb     hbbbbeb", "  b     hb  bbb", "  bbbl  bb     ", "   bbb  bb     ", "   rbbbbbb     ", [1, 3], {"swatch86": [[5, 7, "onoff"]], "swatch85": [[3, 9, "onoff"]]}], ["      bb    bbb", "    bbbbbb  beb", " bbbbbbsbbbbbbb", " bbbbs  bbbbbl ", " bbb      bbb  ", "  b        b   ", "  b        b   ", "  bl      qb   ", "  bb      bb   ", "   h      h    ", [2, 3], {"swatch72": [[3, 7, "off"], [13, 3, "off"]], "swatch53": [[3, 7, "off"], [13, 3, "off"]], "swatch39": [[13, 3, "onoff"]], "swatch109": [[3, 7, "onoff"]]}], [" bbb        bbb", " bhb        bsb", " bbb   bbbkqbbb", "rbbbl  beb  bbs", "b   b  bbb    b", "s   b  fff    b", "blrbbbfffffbbbk", "   bbbfffffbvb ", "   bbbfffffbbb ", "   bbbbbl      ", [4, 7], {"swatch21": [[4, 3, "on"]], "swatch05": [[0.0, 3, "on"], [1, 6, "off"], [2, 6, "off"]], "swatch131": [[8, 9, "onoff"], [1, 6, "on"], [2, 6, "on"]], "swatch143": [[14, 6, "off"], [10, 2, "off"], [11, 2, "off"]]}, {"swatch127": [12, 7, 2, 2]}], ["               ", "           bbbb", "    rbbbbbbbhbv", "  blrbhb   bbbb", " hb  bb      b ", " bb  b       b ", " bbbbb     bbb ", " bbb  bbblrbeb ", "      hbl  bbb ", "               ", [2, 3], {"swatch68": [[9, 7, "on"], [10, 7, "on"]], "swatch63": [[8, 8, "on"]], "swatch122": [[4, 3, "on"], [3, 3, "on"]], "swatch14": [[4, 2, "on"]]}, {"swatch142": [6, 7, 8, 7]}], ["  bb           ", "  bbb          ", "  bbs     bbbl ", "   bbbbl  bebl ", "      bblrbbb  ", " bb   bb       ", "bbhbkqbb       ", "bbk   bb   bbb ", "bbk   bbsbbbbb ", "           bbb ", [1, 7], {"swatch26": [[8, 4, "on"], [9, 4, "on"]], "swatch88": [[7, 3, "on"], [4, 6, "off"], [5, 6, "off"]], "swatch42": [[13, 2, "onoff"], [13, 3, "onoff"], [8, 4, "onoff"], [9, 4, "onoff"]]}], ["     bbbb    v ", "     bbsbbb  b ", "    bbbbbbb  b ", "bbkqbbbb  bbbb ", "bbbl  b   bb   ", "bbb   b   b    ", " b    bbb      ", " h    bebl     ", "      bbb      ", "               ", [10, 5], {"swatch17": [[9, 7, "on"], [3, 4, "on"]], "swatch71": [[2, 3, "off"], [3, 3, "off"]]}, {"swatch130": [12, 3, 10, 5]}], ["bbb    bbbbbbbb", "bbbbbbbbbbb  bb", "bbb    bb    bb", "            bhb", "            bb ", "bbb  ffffb  ss ", "bebfffffff  bbb", "bbbfffffffffbbb", "     fffffffbbb", "      qbbk     ", [1, 1], {"swatch133": [[6, 9, "off"], [9, 9, "off"]], "swatch135": [[9, 9, "off"]], "swatch125": [[6, 9, "off"]]}], [" bbkqbb        ", " bb  bbb       ", "ffb  bbbb      ", "ff     bbb     ", "ff      bbb    ", "fbbb     bbv   ", " beb      bbbbb", " bbbbbb   bsbbb", "  b  bb   bbb  ", "  b  bbbkqbbb  ", [2, 2], {"swatch117": [[4, 0.0, "off"], [3, 0.0, "off"], [8, 9, "off"], [9, 9, "off"]]}, {"swatch115": [14, 6, 12, 9]}], ["  skqb   blrh  ", "     b   b     ", "     bbbbb     ", "hlrbbbbbbbbblrh", "     bbbbb     ", "     rb  b     ", "     rb  bkqs  ", "bbb  bb  b     ", "beblrb   b     ", "bbbl     bkqs  ", [7, 3], {"swatch129": [[12, 3, "on"], [13, 3, "on"], [10, 6, "off"], [11, 6, "off"], [3, 0.0, "off"], [4, 0.0, "off"], [10, 0.0, "off"], [11, 0.0, "off"]], "swatch126": [[1, 3, "on"], [2, 3, "on"]], "swatch143": [[3, 9, "on"]], "swatch03": [[3, 8, "on"], [4, 8, "on"], [10, 9, "off"], [11, 9, "off"]], "swatch120": [[5, 5, "on"], [5, 6, "on"]], "swatch20": [[10, 0.0, "on"], [11, 0.0, "on"], [10, 6, "off"], [11, 6, "off"]]}], ["   bbbbbffbbbb ", "   bebb     fb ", "   bbb      fbh", "       fbbkqbbb", "  b    ff     b", " hbf   ff     b", "ffff   bbl  rbb", "fffbfbffbf  hbl", "bfffffffffffb  ", " fbfff  ffffb  ", [2, 4], {"swatch127": [[14, 7, "onoff"]], "swatch142": [[10, 3, "off"], [11, 3, "off"], [9, 6, "on"], [12, 6, "on"]], "swatch15": [[10, 3, "on"], [11, 3, "on"]]}], ["           bbbl", " bbb    h  bebl", " bbbkqbbblrbbbl", " bbb  bbb   b  ", " fff  sbb   f  ", "  f   bbb  fff ", "  b   bbb  bbb ", "qbbblrbsbkqbbb ", "qbhb  h    bbb ", "qbbb           ", [12, 7], {"swatch64": [[4, 2, "off"], [5, 2, "off"], [9, 2, "off"], [10, 2, "off"], [4, 7, "off"], [5, 7, "off"], [9, 7, "off"], [10, 7, "off"]], "swatch77": [[4, 2, "off"], [5, 2, "off"], [9, 2, "off"], [10, 2, "off"], [4, 7, "off"], [5, 7, "off"], [9, 7, "off"], [10, 7, "off"]], "swatch28": [[14, 2, "on"], [14, 1, "on"], [14, 0.0, "on"], [4, 2, "off"], [5, 2, "off"]], "swatch68": [[4, 7, "onoff"], [5, 7, "onoff"]], "swatch81": [[9, 2, "onoff"], [10, 2, "onoff"]]}], ["             bh", "   bbkqbb   bbb", "  bbblrbb  bhbb", "  beb   bbbbb  ", "  bbb    bbb   ", "          bb   ", "     bbb  bb   ", " bblrbhb  bb   ", " bblrbbbbbbb   ", "               ", [11, 6], {"swatch67": [[5, 2, "onoff"], [6, 2, "onoff"]], "swatch122": [[3, 8, "onoff"], [4, 8, "onoff"]], "swatch140": [[3, 7, "onoff"], [4, 7, "onoff"], [5, 1, "onoff"], [6, 1, "onoff"]]}], ["     bbsbbb    ", "     bbbbbbl   ", "bbb  sbbsbbbbb ", "bbbkqbbbbssbbs ", "     bbsbbsbbb ", "     bbbbbbsbb ", "bbb  bbbbbbsbbb", "bebkqbsb  bbbsh", "bbb  bbb   bbbb", "bbb         bbb", [1, 3], {"swatch67": [[3, 7, "off"], [4, 7, "off"]], "swatch74": [[3, 7, "off"], [4, 7, "off"]], "swatch137": [[3, 7, "off"], [4, 7, "off"]], "swatch116": [[3, 7, "off"], [4, 7, "off"]], "swatch133": [[3, 7, "off"], [4, 7, "off"]], "swatch115": [[3, 7, "off"], [4, 7, "off"]], "swatch104": [[3, 7, "off"], [4, 7, "off"]], "swatch103": [[3, 7, "off"], [4, 7, "off"]], "swatch93": [[3, 7, "off"], [4, 7, "off"]], "swatch82": [[3, 7, "off"], [4, 7, "off"]], "swatch52": [[3, 7, "off"], [4, 7, "off"]], "swatch70": [[3, 7, "off"], [4, 7, "off"]], "swatch147": [[11, 1, "on"]]}]], ["", "780464", "290299", "918660", "520967", "028431", "524383", "189493", "499707", "074355", "300590", "291709", "958640", "448106", "210362", "098598", "000241", "683596", "284933", "119785", "543019", "728724", "987319", "293486", "088198", "250453", "426329", "660141", "769721", "691859", "280351", "138620", "879021", "614955"]];
let L,n;
const dirs=[[1,0],[0,1],[-1,0],[0,-1]];
function tile(x,y){return x<0||x>=15||y<0||y>=10?' ':L[y][x]}
function initial(i){
 n=i;L=maps[i];let bridges={}
 for(let y=0;y<10;y++)for(let x=0;x<15;x++)if('kqlr'.includes(tile(x,y)))bridges[[x,y]]=+'kq'.includes(tile(x,y))
 return {p:[[...L[10],1,1,2]],bridges}
}
function step(s,d){
 let [a,b]=s.p;if(d===4)return b?{...s,p:[b,a]}:s;
 let [x,y,w,h,z]=a,[u,v]=dirs[d],bridges={...s.bridges}
 x+=u>0?w:u*z;y+=v>0?h:v*z
 if(u)[w,z]=[z,w];else [h,z]=[z,h]
 a=[x,y,w,h,z]
 let p=b?[a,b]:[a],t=tile(x,y)
 if(z===2&&t==='e')return {win:true,p,bridges}
 if(z===2&&t==='f')return {lost:true,p,bridges}
 if(z===2&&t==='v'){
 let [i,j,k,l]=L[12]['swatch'+x+y]
 return {p:[[i,j,1,1,1],[k,l,1,1,1]],bridges}
 }
 for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++){
 let f=tile(i,j)
 if(f==='s'||(f==='h'&&z===2))for(let [X,Y,mode] of L[11]['swatch'+i+j]||[])bridges[[X,Y]]=mode==='onoff'?1-bridges[[X,Y]]:+(mode==='on')
 }
 for(let [X,Y,W,H] of p)for(let i=X;i<X+W;i++)for(let j=Y;j<Y+H;j++)if(tile(i,j)===' '||bridges[[i,j]]===0)return {p,bridges,lost:true}
 if(b&&Math.abs(x-b[0])+Math.abs(y-b[1])===1)p=[[Math.min(x,b[0]),Math.min(y,b[1]),1+Math.abs(x-b[0]),1+Math.abs(y-b[1]),1]]
 return {p,bridges}
}
// Checkpoints are scoped to this edition and this device.
const slot='bloxorz.resume.'+location.pathname.replace(/index\.html$/,'')
let point=null, restore=null, active='block2', current=null, total=0, base=0
const validStage=i=>Number.isInteger(i)&&i>=1&&i<=33
try{
 const v=JSON.parse(localStorage.getItem(slot))
 if(v&&validStage(v.stage)&&Number.isSafeInteger(v.total)&&v.total>=0&&
    [1,2].includes(v.s?.p?.length)&&v.s.p.every(a=>a.length===5&&a.every(Number.isInteger)&&a[0]>=0&&a[0]<15&&a[1]>=0&&a[1]<10)&&v.s.bridges)point=v
}catch{}
function storePoint(stage,s,m,b,selected){
 point={stage,s,total:m,base:b,active:selected}
 try{localStorage.setItem(slot,JSON.stringify(point))}catch{document.querySelector('#ver').textContent='Sem espaço para salvar'}
}
function fresh(i){return {stage:i,s:initial(i),total:0,base:0,active:'block2'}}
function observe(msg){
 const [kind,arg,name]=String(msg).trim().split(':')
 if(kind==='BXstage'&&validStage(+arg)){
  let i=+arg
  current=initial(i)
  if(restore&&restore.stage===i){
   current=restore.s;active=restore.active;total=restore.total;base=restore.base
  }else{
   if(i===1||!current&&point?.stage!==i)total=0
   active='block2';base=total
  }
  restore=null
  storePoint(i,current,total,base,active)
 }else if(kind==='BXmove'&&current){
  let d=['right','down','left','up'].indexOf(arg)
  if(d<0)return
  if(current.p.length===2&&name!==active&&['block2','block3'].includes(name)){
   current=step(current,4);active=name
  }
  let next=step(current,d)
  if(next.win){
   let j=Math.min(33,n+1),s=initial(j)
   storePoint(j,s,total+1,total+1,'block2');current=null;total++
  }else if(next.lost){
   current=null;storePoint(n,initial(n),total,base,'block2')
  }else{
   if(next.p.length>current.p.length)active='block2'
   current=next;storePoint(n,current,++total,base,active)
  }
 }
}
// Add checkpoint notifications to the Flash timeline in memory.
// Only the animation's own direction events count, never raw keydown.
async function instrument(data,save){
 const end=new TextEncoder(),word=n=>[n&255,(n>>>8)&255],long=n=>[...word(n),...word(n>>>16)]
 const cat=(...arr)=>{
  const bytes=new Uint8Array(arr.reduce((s,a)=>s+a.length,0))
  let p=0;for(const a of arr){bytes.set(a,p);p+=a.length}
  return bytes
 }
 const op=(c,...a)=>[c,...word(a.length),...a]
 const push=v=>typeof v==='number'?op(150,7,...long(v)):op(150,0,...end.encode(v),0)
 const get=v=>[...push(v),28],member=k=>[...push(k),78]
 const set=(k,v)=>[...push(k),...push(v),29]
 const go=f=>op(129,...word(f-1))
 const tag=(k,t)=>cat([...word(k*64+63),...long(t.length)],t)
 const append=(t,code)=>cat(t.subarray(0,-1),code,[0])
 const plain=data[0]===67?new Uint8Array(await new Response(new Blob([data.subarray(8)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()):data.subarray(8)
 if(![67,70].includes(data[0])||data[1]!==87)throw Error('Formato de jogo incompatível')
 let count=0
 const start=4+Math.ceil((5+4*(plain[0]>>>3))/8)
 function walk(bytes,p,inner=false){
  const out=[bytes.subarray(0,p)],dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  let frame=1
  while(p<bytes.length){
   const pos=p,h=dv.getUint16(p,true),kind=h>>>6;p+=2
   let size=h&63
   if(size===63){size=dv.getUint32(p,true);p+=4}
   if(p+size>bytes.length)throw Error('Pacote de jogo incompleto')
   let t=bytes.subarray(p,p+size),updated=null;p+=size
   if(!inner&&kind===39){
    const id=t[0]+256*t[1]
    if(id===1157||id===834)updated=walk(t,4,true)
    if(id===13&&new TextDecoder().decode(t).includes('playads.net'))updated=[13,0,1,0,64,0,0,0]
   }
   if(kind===12){
    if(inner){
     const action=t.length<32?new TextDecoder().decode(t):''
     const match=action.match(/dir\x00\x00(left|right|up|down)\x00/)
     if(match){
      updated=append(t,[...push('BXmove:'+match[1]+':'),...get('_name'),33,38])
      count++
     }
     if(save&&frame===257&&t[0]===129){
      const [a,b]=save.s.p
      const code=[...get('_root'),...push('bxRestore'),...push(0),79,...set('xp',a[0]),...set('yp',a[1]),...push(0),...push('reposition'),61,23]
      if(b){
       const where=[...get('_root'),...member('levels'),...member(save.stage),...member(12)]
       const sw='swatch'+a[0]+a[1]
       code.push(...where,...push(sw),...push(b[1]),...push(b[0]),...push(a[1]),...push(a[0]),...push(4),66,79,...go(282),7)
      }else code.push(...go(a[2]===2?81:a[3]===2?41:1),7)
      updated=cat([...get('_root'),...member('bxRestore'),18,...op(157,...word(code.length+5)),...code,...op(153,...word(t.length-1))],t)
     }
    }else{
     if(frame===1&&t[0]===7)updated=cat([6],t.subarray(1))
     if(frame===15&&save)updated=append(t,[...get('_global'),...push('level'),...push(save.stage),79,...set('bxRestore',1),...go(40),6])
     if(frame===40&&save){
      const code=[...set('moves',save.total)]
      updated=append(t,[...get('bxRestore'),18,...op(157,...word(code.length)),...code])
     }
     if(frame===47){
      const code=[]
      if(save){
       const init=initial(save.stage)
       for(const key in init.bridges)if(init.bridges[key]!==save.s.bridges[key])
        code.push(...set('stone'+key+'.starton',+!!save.s.bridges[key]))
       code.push(...set('movesrem',save.base))
      }
      updated=append(t,[...(code.length?[...get('bxRestore'),18,...op(157,...word(code.length)),...code]:[]),...push('BXstage:'),...get('_global'),...member('level'),33,38])
     }
    }
   }
   out.push(updated?tag(kind,updated):bytes.subarray(pos,p))
   if(kind===1)frame++
   if(!kind)break
  }
  return cat(...out)
 }
 const body=walk(plain,start)
 if(count!==16)throw Error('Animações de movimento incompatíveis')
 return cat([70,87,83,data[3],...long(body.length+8)],body)
}

  const cont=document.getElementById('continue')
  cont.textContent=point?'Continuar · Fase '+point.stage:'Jogar · Fase 1'
  if(point)start.querySelector('p').textContent='Salvo neste aparelho · '+point.total+(point.total===1?' movimento':' movimentos')
  async function boot(checkpoint=point||fresh(1)) {
    restore=checkpoint
    err.textContent=''

    if (player) return;
    start.classList.add("loading");
    try {
      const ruffle = window.RufflePlayer.newest();
      player = ruffle.createPlayer();
      document.getElementById("holder").appendChild(player);
      // O pacote HD v7.1 usa os mesmos caminhos no servidor e no cache offline.
      const parts = ["hd71-00","hd71-01","hd71-02","hd71-03","hd71-04","hd71-05"];
      const buffers = await Promise.all(parts.map(async (path, index) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error("Falha ao carregar " + path);
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength !== (index === 5 ? 2339574 : 2800000)) throw new Error("Download incompleto. Recarregue com internet.");
        return bytes;
      }));
      const data = new Uint8Array(16339574);
      buffers.forEach((buf, i) => data.set(new Uint8Array(buf), i * 2800000));
      await player.ruffle().load({ data:await instrument(data,restore), swfFileName: "bloxorz_hd.swf" });
      player.ruffle().traceObserver=observe;
      start.remove();
      player.focus();
    } catch (e) {
      start.classList.remove("loading");
      err.textContent = "Não foi possível abrir o jogo: " + (e && e.message ? e.message : e);
      console.error(e);
      if (player) { player.remove(); player = null; }
    }
  }
  cont.onclick=()=>boot()
  document.getElementById('original').onclick=()=>boot(null)
  const form=document.getElementById('codeForm'),field=form.querySelector('input')
  document.getElementById('byCode').onclick=()=>{
    form.hidden=!form.hidden;err.textContent=''
    if(!form.hidden)field.focus()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const i=codes.indexOf(field.value.trim())
    if(!validStage(i)){err.textContent='Código inválido. Confira os seis dígitos.';field.select();return}
    field.blur();boot(fresh(i))
  }
  // teclado do PC também inicia
  window.addEventListener("keydown", (e) => { if (!player && !e.target.closest("button,input,select") && (e.key === "Enter" || e.key === " ")) boot(); });

  // ---------- funcionar offline ----------
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").then((reg) => {
      // procura versão nova ao abrir e sempre que o app volta para a tela
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch((e) => console.warn("SW", e));
    // Chegou versão nova: se o jogo ainda não começou, recarrega sozinho para usá-la.
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !player) location.reload();
    });
  }
})();
