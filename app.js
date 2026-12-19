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

  function focusGame() {
    if (player && document.activeElement !== player) player.focus({ preventScroll: true });
  }

  // Estado de cada tecla virtual: quais dedos estão nela e se ela está "apertada" no jogo.
  // No iPhone o "soltar" às vezes se perde (o dedo sai do botão, o Safari cancela o toque,
  // ou o jogo perdeu o foco). Por isso o soltar é garantido por vários caminhos abaixo.
  const keys = new Map(); // key -> { btn, pointers:Set, down:bool, downAt, timer }

  function keyDown(k) {
    const s = keys.get(k);
    clearTimeout(s.timer);
    s.btn.classList.add("on");
    if (!s.down) { s.down = true; s.downAt = performance.now(); focusGame(); sendKey("keydown", k); }
  }
  function keyUp(k, now) {
    const s = keys.get(k);
    s.btn.classList.remove("on");
    if (!s.down) return;
    clearTimeout(s.timer);
    const finish = () => {
      s.down = false;
      focusGame();             // o jogo só ouve o "soltar" se estiver com o foco
      sendKey("keyup", k);
      setTimeout(() => { if (!s.down) sendKey("keyup", k); }, 60); // repete, por garantia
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

  document.querySelectorAll("#controls [data-key]").forEach((btn) => {
    const k = btn.dataset.key;
    keys.set(k, { btn, pointers: new Set(), down: false, downAt: 0, timer: 0 });
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();      // não tira o foco do jogo nem dá zoom
      e.stopPropagation();
      keys.get(k).pointers.add(e.pointerId);
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      keyDown(k);
      if (navigator.vibrate) navigator.vibrate(8);
    });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  });

  // Soltar: vale em qualquer lugar da tela, não só em cima do botão.
  ["pointerup", "pointercancel"].forEach((t) =>
    window.addEventListener(t, (e) => releasePointer(e.pointerId), true));
  document.addEventListener("lostpointercapture", (e) => releasePointer(e.pointerId), true);
  // iPhone: quando não sobra nenhum dedo na tela, solta tudo.
  ["touchend", "touchcancel"].forEach((t) =>
    document.addEventListener(t, (e) => { if (e.touches.length === 0) releaseAll(); }, true));
  // Trocou de app, bloqueou a tela ou a página perdeu o foco: solta tudo na hora.
  window.addEventListener("blur", () => releaseAll(true));
  window.addEventListener("pagehide", () => releaseAll(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAll(true); });
  // Vigia: tecla "apertada" sem nenhum dedo nela por mais de meio segundo é solta.
  setInterval(() => {
    keys.forEach((s, k) => {
      if (s.down && s.pointers.size === 0 && performance.now() - s.downAt > 500) keyUp(k, true);
    });
  }, 250);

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
      await player.ruffle().load({ url: "bloxorz_hd.swf" });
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
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW", e));
    // Chegou versão nova: se o jogo ainda não começou, recarrega sozinho para usá-la.
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !player) location.reload();
    });
  }
})();
