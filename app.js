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
  async function boot() {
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
      await player.ruffle().load({ data, swfFileName: "bloxorz_hd.swf" });
      start.remove();
      player.focus();
    } catch (e) {
      start.classList.remove("loading");
      err.textContent = "Não foi possível abrir o jogo: " + (e && e.message ? e.message : e);
      console.error(e);
      if (player) { player.remove(); player = null; }
    }
  }
  start.addEventListener("click", boot);
  // teclado do PC também inicia
  window.addEventListener("keydown", (e) => { if (!player && (e.key === "Enter" || e.key === " ")) boot(); });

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
