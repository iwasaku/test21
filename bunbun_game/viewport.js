(function fitGameViewport() {
  "use strict";

  const viewport = document.querySelector(".game-viewport");
  const app = document.querySelector("#app");

  function resizeGame() {
    const { width, height } = viewport.getBoundingClientRect();
    app.style.setProperty("--game-scale", Math.min(width / 900, height / 420));
  }

  window.addEventListener("resize", resizeGame);
  if (window.ResizeObserver) {
    new ResizeObserver(resizeGame).observe(viewport);
  }
  resizeGame();
})();
