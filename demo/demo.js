import { AndromedaGlass } from "../src/andromeda-glass.js";

/* ------------------------- draggable lens -------------------------- */

const lens = document.getElementById("lens");
const lensStage = document.getElementById("lens-stage");
const lensInstance = AndromedaGlass.get(lens);

if (lens && lensStage) {
  let drag = null;

  const clampToStage = (x, y, width, height) => {
    const pad = 8;
    return {
      x: Math.max(pad, Math.min(lensStage.clientWidth - width - pad, x)),
      y: Math.max(pad, Math.min(lensStage.clientHeight - height - pad, y)),
    };
  };

  const moveLens = (x, y) => {
    const rect = lens.getBoundingClientRect();
    const pos = clampToStage(x, y, rect.width, rect.height);
    lens.style.left = `${pos.x}px`;
    lens.style.top = `${pos.y}px`;
    const inst = AndromedaGlass.get(lens) || lensInstance;
    if (inst) inst.updateSource();
  };

  lens.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const stageRect = lensStage.getBoundingClientRect();
    const lensRect = lens.getBoundingClientRect();
    drag = {
      id: event.pointerId,
      dx: event.clientX - lensRect.left,
      dy: event.clientY - lensRect.top,
      stageLeft: stageRect.left,
      stageTop: stageRect.top,
    };
    try {
      lens.setPointerCapture(event.pointerId);
    } catch {}
    lens.classList.add("is-dragging");
    lensStage.classList.add("has-interacted");
    event.preventDefault();
  });

  lens.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const stageRect = lensStage.getBoundingClientRect();
    moveLens(
      event.clientX - drag.dx - stageRect.left,
      event.clientY - drag.dy - stageRect.top,
    );
    event.preventDefault();
  });

  const endDrag = (event) => {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const id = drag.id;
    drag = null;
    lens.classList.remove("is-dragging");
    try {
      lens.releasePointerCapture(id);
    } catch {}
  };

  lens.addEventListener("pointerup", endDrag);
  lens.addEventListener("pointercancel", endDrag);
  window.addEventListener("blur", () => endDrag(), { passive: true });

  // Keep the dragged position inside the stage when the stage changes size.
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      if (drag) return;
      const rect = lens.getBoundingClientRect();
      const x = lens.offsetLeft;
      const y = lens.offsetTop;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const pos = clampToStage(x, y, rect.width, rect.height);
      lens.style.left = `${pos.x}px`;
      lens.style.top = `${pos.y}px`;
      const inst = AndromedaGlass.get(lens);
      if (inst) inst.updateSource();
    });
    ro.observe(lensStage);
  }
}

/* --------------------------- optics lab ---------------------------- */

const preview = document.getElementById("lab-preview");
const previewInstance =
  AndromedaGlass.get(preview) || AndromedaGlass.attach(preview, {});

if (previewInstance) {
  const refraction = document.getElementById("lab-refraction");
  const refractionValue = document.getElementById("lab-refraction-value");
  const specular = document.getElementById("lab-specular");
  const specularValue = document.getElementById("lab-specular-value");
  const materialNote = document.getElementById("lab-material-note");
  const materialButtons = Array.from(
    document.querySelectorAll("[data-lab-material]"),
  );
  const shapeButtons = Array.from(document.querySelectorAll("[data-lab-shape]"));
  const tintButtons = Array.from(document.querySelectorAll(".tint-swatch"));

  let specularTouched = false;

  const materialNotes = {
    regular: "Tinte adaptativo y máxima legibilidad.",
    clear:
      "Más transparente; capa de dimming para leer sobre medios.",
  };

  const setPressed = (buttons, active) => {
    for (const button of buttons) {
      const on = button === active;
      button.setAttribute("aria-pressed", String(on));
      button.classList.toggle("is-active", on);
    }
  };

  const setMaterial = (material) => {
    const value = material === "clear" ? "clear" : "regular";
    const active = materialButtons.find(
      (button) => button.dataset.labMaterial === value,
    );
    if (active) setPressed(materialButtons, active);
    materialNote.textContent = materialNotes[value];
    previewInstance.set({ material: value });
    if (!specularTouched) {
      const next = value === "clear" ? 0.7 : 0.92;
      specular.value = String(next);
      specularValue.textContent = next.toFixed(2);
    }
  };

  for (const button of materialButtons) {
    button.addEventListener("click", () =>
      setMaterial(button.dataset.labMaterial),
    );
  }

  for (const button of shapeButtons) {
    button.addEventListener("click", () => {
      const shape = button.dataset.labShape;
      setPressed(shapeButtons, button);
      if (shape === "rounded") {
        previewInstance.set({ shape: "rounded", radius: 16 });
      } else {
        previewInstance.set({ shape: "pill", radius: null });
      }
    });
  }

  if (refraction) {
    refraction.addEventListener("input", () => {
      const value = Number(refraction.value);
      refractionValue.textContent = value.toFixed(2);
      previewInstance.set({ refraction: value });
    });
  }

  if (specular) {
    specular.addEventListener("input", () => {
      specularTouched = true;
      const value = Number(specular.value);
      specularValue.textContent = value.toFixed(2);
      previewInstance.set({ specular: value });
    });
  }

  for (const button of tintButtons) {
    button.addEventListener("click", () => {
      const tint = button.dataset.tint || null;
      setPressed(tintButtons, button);
      previewInstance.set({ tint });
    });
  }
}

/* ----------------------------- code ------------------------------- */

const codeTabs = Array.from(document.querySelectorAll("[data-code-tab]"));
const codePanels = {
  html: document.getElementById("code-html"),
  js: document.getElementById("code-js"),
};
const copyButton = document.getElementById("code-copy");

const selectCodeTab = (name) => {
  for (const tab of codeTabs) {
    const on = tab.dataset.codeTab === name;
    tab.setAttribute("aria-selected", String(on));
    tab.setAttribute("tabindex", on ? "0" : "-1");
    const panel = codePanels[tab.dataset.codeTab];
    if (panel) panel.hidden = !on;
  }
};

for (const tab of codeTabs) {
  tab.addEventListener("click", () => {
    selectCodeTab(tab.dataset.codeTab);
    if (copyButton) copyButton.textContent = "Copiar";
  });
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const index = codeTabs.indexOf(tab);
    const next =
      codeTabs[
        (index + (event.key === "ArrowRight" ? 1 : -1) + codeTabs.length) %
          codeTabs.length
      ];
    if (!next) return;
    selectCodeTab(next.dataset.codeTab);
    next.focus();
    event.preventDefault();
  });
}

if (copyButton) {
  let resetTimer = 0;
  copyButton.addEventListener("click", async () => {
    const active = codeTabs.find(
      (tab) => tab.getAttribute("aria-selected") === "true",
    );
    const panel = active && codePanels[active.dataset.codeTab];
    if (!panel) return;
    const text = panel.textContent || "";
    clearTimeout(resetTimer);
    try {
      await navigator.clipboard.writeText(text);
      copyButton.textContent = "Copiado";
    } catch {
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(panel);
        selection.removeAllRanges();
        selection.addRange(range);
        try {
          document.execCommand("copy");
          copyButton.textContent = "Copiado";
        } catch {
          copyButton.textContent = "Selecciona y copia";
        }
      }
    }
    resetTimer = setTimeout(() => {
      copyButton.textContent = "Copiar";
    }, 1600);
  });
}
