(function () {
  const vscode = acquireVsCodeApi();

  const banner = document.getElementById("banner");
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("canvas");

  /** @type {{ scale: number; tx: number; ty: number }} */
  let view = { scale: 1, tx: 0, ty: 0 };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function applyTransform() {
    canvas.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})`;
  }

  function fitToStage() {
    const svg = canvas.querySelector("svg");
    if (!svg || !stage) {
      return;
    }
    const stageRect = stage.getBoundingClientRect();
    const vb = svg.viewBox?.baseVal;
    const w = vb && vb.width > 0 ? vb.width : svg.width.baseVal.value || 800;
    const h = vb && vb.height > 0 ? vb.height : svg.height.baseVal.value || 600;
    const pad = 32;
    const scale = Math.min(
      (stageRect.width - pad) / w,
      (stageRect.height - pad) / h,
      4,
    );
    view.scale = Math.max(0.05, scale);
    view.tx = (stageRect.width - w * view.scale) / 2;
    view.ty = (stageRect.height - h * view.scale) / 2;
    applyTransform();
  }

  function showError(message) {
    banner.hidden = false;
    banner.textContent = message;
    canvas.innerHTML =
      '<p class="placeholder">Could not render diagram.</p>';
  }

  function showSvg(svgText) {
    banner.hidden = true;
    canvas.innerHTML = svgText;
    fitToStage();
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") {
      return;
    }
    if (data.ok === true && typeof data.svg === "string") {
      showSvg(data.svg);
      return;
    }
    if (data.ok === false && typeof data.error === "string") {
      showError(data.error);
    }
  });

  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.min(8, Math.max(0.05, view.scale * factor));
      const ratio = next / view.scale;
      view.tx = mx - (mx - view.tx) * ratio;
      view.ty = my - (my - view.ty) * ratio;
      view.scale = next;
      applyTransform();
    },
    { passive: false },
  );

  stage.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    stage.classList.add("is-dragging");
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener("pointermove", (e) => {
    if (!dragging) {
      return;
    }
    view.tx += e.clientX - lastX;
    view.ty += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    applyTransform();
  });

  function endDrag(e) {
    if (!dragging) {
      return;
    }
    dragging = false;
    stage.classList.remove("is-dragging");
    try {
      stage.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  }

  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  window.addEventListener("resize", () => {
    fitToStage();
  });

  vscode.postMessage({ type: "ready" });
})();