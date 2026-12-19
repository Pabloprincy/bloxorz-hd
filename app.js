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

  function bindButton(btn) {
    const key = btn.dataset.key;
    const active = new Set();
    let downAt = 0, upTimer = 0;
    const press = (e) => {
      e.preventDefault();      // não tira o foco do jogo nem dá zoom
      e.stopPropagation();
      focusGame();
      clearTimeout(upTimer);
      if (active.size === 0) { btn.classList.add("on"); sendKey("keydown", key); downAt = performance.now(); }
      active.add(e.pointerId);
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      if (navigator.vibrate) navigator.vibrate(8);
    };
    const release = (e) => {
      if (!active.has(e.pointerId)) return;
      active.delete(e.pointerId);
      if (active.size === 0) {
        btn.classList.remove("on");
        const wait = Math.max(0, MIN_HOLD_MS - (performance.now() - downAt));
        upTimer = setTimeout(() => sendKey("keyup", key), wait);
      }
    };
    btn.addEventListener("pointerdown", press);
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("lostpointercapture", release);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  document.querySelectorAll("#controls [data-key]").forEach(bindButton);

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
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW", e));
  }
})();
