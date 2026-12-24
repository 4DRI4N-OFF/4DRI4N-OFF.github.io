import { AndromedaGlass } from "../src/andromeda-glass.js?v=0.3.0";

/* ------------------------- draggable lens -------------------------- */

const lens = document.getElementById("lens-glass");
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

/* --------------------- full optics lab + API ----------------------- */

const preview = document.getElementById("lab-preview");
const initialDefaults = AndromedaGlass.getDefaults();
const initialLabOptions = {
  material: "regular",
  shape: "pill",
  radius: null,
  bezel: null,
  refraction: 1,
  specular: null,
  blur: null,
  fallbackBlur: null,
  saturation: 1.6,
  tint: null,
  backdrop: "#lab-scene",
  scheme: "auto",
  content: "auto",
  interactive: "auto",
  prefer: "auto",
  elevated: true,
};
let labOptions = { ...initialLabOptions };
let previewInstance =
  (preview && AndromedaGlass.get(preview)) ||
  (preview ? AndromedaGlass.attach(preview, {}) : null);

const ensurePreview = () => {
  if (!preview) return null;
  let inst = AndromedaGlass.get(preview);
  if (!inst || inst.destroyed) {
    inst = AndromedaGlass.attach(preview, { ...labOptions });
  }
  previewInstance = inst;
  return inst;
};

const versionChip = document.getElementById("api-version");
const envChip = document.getElementById("api-env");
const apiLog = document.getElementById("api-log");
const apiButtons = Array.from(document.querySelectorAll("[data-api]"));
const resetButton = document.getElementById("lab-reset");
const materializeButton = document.getElementById("lab-materialize");
const dematerializeButton = document.getElementById("lab-dematerialize");

const materialButtons = Array.from(
  document.querySelectorAll("[data-lab-material]"),
);
const shapeButtons = Array.from(document.querySelectorAll("[data-lab-shape]"));
const schemeButtons = Array.from(document.querySelectorAll("[data-lab-scheme]"));
const contentButtons = Array.from(
  document.querySelectorAll("[data-lab-content]"),
);
const interactiveButtons = Array.from(
  document.querySelectorAll("[data-lab-interactive]"),
);
const elevatedButtons = Array.from(
  document.querySelectorAll("[data-lab-elevated]"),
);
const preferButtons = Array.from(document.querySelectorAll("[data-lab-prefer]"));
const backdropButtons = Array.from(
  document.querySelectorAll("[data-lab-backdrop]"),
);
const tintButtons = Array.from(document.querySelectorAll(".tint-swatch"));

const materialNote = document.getElementById("lab-material-note");
const radius = document.getElementById("lab-radius");
const radiusValue = document.getElementById("lab-radius-value");
const bezel = document.getElementById("lab-bezel");
const bezelValue = document.getElementById("lab-bezel-value");
const refraction = document.getElementById("lab-refraction");
const refractionValue = document.getElementById("lab-refraction-value");
const specular = document.getElementById("lab-specular");
const specularValue = document.getElementById("lab-specular-value");
const blur = document.getElementById("lab-blur");
const blurValue = document.getElementById("lab-blur-value");
const fallbackBlur = document.getElementById("lab-fallback-blur");
const fallbackBlurValue = document.getElementById("lab-fallback-blur-value");
const saturation = document.getElementById("lab-saturation");
const saturationValue = document.getElementById("lab-saturation-value");

const materialNotes = {
  regular: "Tinte adaptativo y máxima legibilidad.",
  clear: "Más transparente; capa de dimming para leer sobre medios.",
};

const specularDefault = (material) => (material === "clear" ? 0.7 : 0.92);
const clampValue = (value, min, max) =>
  value < min ? min : value > max ? max : value;
const previewMinSide = () => {
  if (!preview) return 62;
  const rect = preview.getBoundingClientRect();
  const side = Math.min(rect.width, rect.height);
  return side > 0 ? side : 62;
};
// Mirrors the library's automatic lens blur and fallback formulas so the
// slider shows the value the shader actually uses while it is untouched.
const blurDefault = (material) => {
  const scale = clampValue(previewMinSide() / 48, 0.6, 1.8);
  return (material === "clear" ? 2.0 : 5.5) * scale;
};
const fallbackDefault = (material) =>
  material === "clear"
    ? 4
    : clampValue(previewMinSide() * 0.22, 8, 22);
const bezelDefault = (shape) =>
  shape === "rounded" ? 8 : shape === "circle" ? 17 : shape === "pill" ? 15 : 16;

let specularTouched = false;
let blurTouched = false;
let fallbackTouched = false;
let bezelTouched = false;

const setPressed = (buttons, active) => {
  for (const button of buttons) {
    const on = button === active;
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("is-active", on);
  }
};

const syncSegmented = (buttons, dataKey, value) => {
  const active = buttons.find((button) => button.dataset[dataKey] === value);
  setPressed(buttons, active || null);
};

const updateStatus = () => {
  if (versionChip) versionChip.textContent = `v${AndromedaGlass.version}`;
  if (envChip) {
    const env = AndromedaGlass.environment;
    const inst = preview ? AndromedaGlass.get(preview) : null;
    const mode =
      inst && !inst.destroyed ? inst.mode || "inicial" : "sin material";
    envChip.textContent = `${mode} · dpr ${Number(env.dpr).toFixed(1)}`;
  }
};

const syncUiFromOptions = (options) => {
  const material = options.material === "clear" ? "clear" : "regular";
  const activeMaterial = materialButtons.find(
    (button) => button.dataset.labMaterial === material,
  );
  setPressed(materialButtons, activeMaterial || null);
  if (materialNote) materialNote.textContent = materialNotes[material];

  const shape = ["auto", "rounded", "pill", "circle"].includes(options.shape)
    ? options.shape
    : "pill";
  syncSegmented(shapeButtons, "labShape", shape);
  if (preview) preview.classList.toggle("is-icon", shape === "circle");

  if (radius && radiusValue) {
    if (shape === "pill" || shape === "circle") {
      radius.disabled = true;
      radius.value = shape === "circle" ? "31" : "29";
      radiusValue.textContent = shape === "circle" ? "Círculo" : "Cápsula";
    } else if (shape === "rounded") {
      radius.disabled = false;
      const r = options.radius != null ? Number(options.radius) : 16;
      radius.value = String(r);
      radiusValue.textContent = `${Math.round(r)} px`;
    } else if (options.radius != null) {
      radius.disabled = false;
      const r = Number(options.radius);
      radius.value = String(r);
      radiusValue.textContent = `${Math.round(r)} px`;
    } else {
      radius.disabled = false;
      radius.value = "31";
      radiusValue.textContent = "Auto";
    }
  }

  bezelTouched = options.bezel != null;
  if (bezel && bezelValue) {
    if (bezelTouched) {
      const b = Number(options.bezel);
      bezel.value = String(b);
      bezelValue.textContent = `${Math.round(b)} px`;
    } else {
      bezel.value = String(bezelDefault(shape));
      bezelValue.textContent = "Auto";
    }
  }

  if (refraction && refractionValue) {
    const r = options.refraction != null ? Number(options.refraction) : 1;
    refraction.value = String(r);
    refractionValue.textContent = r.toFixed(2);
  }

  specularTouched = options.specular != null;
  if (specular && specularValue) {
    const s = specularTouched
      ? Number(options.specular)
      : specularDefault(material);
    specular.value = String(s);
    specularValue.textContent = s.toFixed(2);
  }

  blurTouched = options.blur != null;
  if (blur && blurValue) {
    const b = blurTouched ? Number(options.blur) : blurDefault(material);
    blur.value = String(Math.round(b * 100) / 100);
    blurValue.textContent = b.toFixed(2);
  }

  fallbackTouched = options.fallbackBlur != null;
  if (fallbackBlur && fallbackBlurValue) {
    if (fallbackTouched) {
      const f = Number(options.fallbackBlur);
      fallbackBlur.value = String(f);
      fallbackBlurValue.textContent = `${f.toFixed(1)} px`;
    } else {
      const f = fallbackDefault(material);
      fallbackBlur.value = String(Math.round(f * 10) / 10);
      fallbackBlurValue.textContent = "Auto";
    }
  }

  if (saturation && saturationValue) {
    const s = options.saturation != null ? Number(options.saturation) : 1.6;
    saturation.value = String(s);
    saturationValue.textContent = s.toFixed(2);
  }

  const tint = options.tint || "";
  const activeTint = tintButtons.find(
    (button) => (button.dataset.tint || "") === tint,
  );
  setPressed(tintButtons, activeTint || null);

  syncSegmented(
    schemeButtons,
    "labScheme",
    options.scheme === "light" || options.scheme === "dark"
      ? options.scheme
      : "auto",
  );
  syncSegmented(
    contentButtons,
    "labContent",
    options.content === "light" || options.content === "dark"
      ? options.content
      : "auto",
  );
  syncSegmented(
    preferButtons,
    "labPrefer",
    ["live", "source", "blur"].includes(options.prefer)
      ? options.prefer
      : "auto",
  );
  syncSegmented(
    interactiveButtons,
    "labInteractive",
    options.interactive === true
      ? "true"
      : options.interactive === false
        ? "false"
        : "auto",
  );
  syncSegmented(
    elevatedButtons,
    "labElevated",
    options.elevated === false ? "false" : "true",
  );
  syncSegmented(
    backdropButtons,
    "labBackdrop",
    options.backdrop === "#lab-scene" ? "scene" : "none",
  );
};

const applyMaterial = (value) => {
  const material = value === "clear" ? "clear" : "regular";
  labOptions.material = material;
  if (!specularTouched) labOptions.specular = null;
  if (!blurTouched) labOptions.blur = null;
  if (!fallbackTouched) labOptions.fallbackBlur = null;

  syncUiFromOptions(labOptions);
  const patch = { material };
  if (!specularTouched) patch.specular = null;
  if (!blurTouched) patch.blur = null;
  if (!fallbackTouched) patch.fallbackBlur = null;
  const inst = ensurePreview();
  if (inst) inst.set(patch);
  updateStatus();
};

const applyShape = (value) => {
  const shape = ["auto", "rounded", "pill", "circle"].includes(value)
    ? value
    : "pill";
  labOptions.shape = shape;
  labOptions.radius = shape === "rounded" ? 16 : null;
  if (preview) preview.classList.toggle("is-icon", shape === "circle");

  syncUiFromOptions(labOptions);
  const inst = ensurePreview();
  if (inst) inst.set({ shape, radius: labOptions.radius });
  updateStatus();
};

const applyRadius = (value) => {
  labOptions.shape = "auto";
  labOptions.radius = value;
  if (preview) preview.classList.remove("is-icon");
  syncUiFromOptions(labOptions);
  const inst = ensurePreview();
  if (inst) inst.set({ shape: "auto", radius: value });
  updateStatus();
};

const resetLab = () => {
  AndromedaGlass.setDefaults(initialDefaults);
  labOptions = { ...initialLabOptions };
  specularTouched = false;
  blurTouched = false;
  fallbackTouched = false;
  bezelTouched = false;
  if (preview) preview.classList.remove("is-icon");

  const inst = preview ? AndromedaGlass.get(preview) : null;
  if (inst && !inst.destroyed) {
    inst.clearOverrides();
    inst.materialize({ duration: 0 });
    previewInstance = inst;
  } else if (preview) {
    previewInstance = AndromedaGlass.attach(preview, {});
  }
  syncUiFromOptions(labOptions);
  updateStatus();
};

if (preview) {
  for (const button of materialButtons) {
    button.addEventListener("click", () =>
      applyMaterial(button.dataset.labMaterial),
    );
  }

  for (const button of shapeButtons) {
    button.addEventListener("click", () =>
      applyShape(button.dataset.labShape),
    );
  }

  for (const button of schemeButtons) {
    button.addEventListener("click", () => {
      const value = button.dataset.labScheme;
      labOptions.scheme = value;
      syncSegmented(schemeButtons, "labScheme", value);
      const inst = ensurePreview();
      if (inst) inst.set({ scheme: value });
    });
  }

  for (const button of contentButtons) {
    button.addEventListener("click", () => {
      const value = button.dataset.labContent;
      labOptions.content = value;
      syncSegmented(contentButtons, "labContent", value);
      const inst = ensurePreview();
      if (inst) inst.set({ content: value });
    });
  }

  for (const button of interactiveButtons) {
    button.addEventListener("click", () => {
      const raw = button.dataset.labInteractive;
      const value = raw === "auto" ? "auto" : raw === "true";
      labOptions.interactive = value;
      syncSegmented(interactiveButtons, "labInteractive", raw);
      const inst = ensurePreview();
      if (inst) inst.set({ interactive: value });
    });
  }

  for (const button of elevatedButtons) {
    button.addEventListener("click", () => {
      const raw = button.dataset.labElevated;
      const value = raw === "true";
      labOptions.elevated = value;
      syncSegmented(elevatedButtons, "labElevated", raw);
      const inst = ensurePreview();
      if (inst) inst.set({ elevated: value });
    });
  }

  for (const button of preferButtons) {
    button.addEventListener("click", () => {
      const value = button.dataset.labPrefer;
      labOptions.prefer = value;
      syncSegmented(preferButtons, "labPrefer", value);
      const inst = ensurePreview();
      if (inst) inst.set({ prefer: value });
    });
  }

  for (const button of backdropButtons) {
    button.addEventListener("click", () => {
      const raw = button.dataset.labBackdrop;
      const value = raw === "scene" ? "#lab-scene" : null;
      labOptions.backdrop = value;
      syncSegmented(backdropButtons, "labBackdrop", raw);
      const inst = ensurePreview();
      if (inst) inst.set({ backdrop: value });
    });
  }

  for (const button of tintButtons) {
    button.addEventListener("click", () => {
      const tint = button.dataset.tint || null;
      labOptions.tint = tint;
      setPressed(tintButtons, button);
      const inst = ensurePreview();
      if (inst) inst.set({ tint });
    });
  }

  if (radius) {
    radius.addEventListener("input", () => {
      applyRadius(Number(radius.value));
    });
  }

  if (bezel) {
    bezel.addEventListener("input", () => {
      bezelTouched = true;
      const value = Number(bezel.value);
      labOptions.bezel = value;
      bezelValue.textContent = `${Math.round(value)} px`;
      const inst = ensurePreview();
      if (inst) inst.set({ bezel: value });
    });
  }

  if (refraction) {
    refraction.addEventListener("input", () => {
      const value = Number(refraction.value);
      labOptions.refraction = value;
      refractionValue.textContent = value.toFixed(2);
      const inst = ensurePreview();
      if (inst) inst.set({ refraction: value });
    });
  }

  if (specular) {
    specular.addEventListener("input", () => {
      specularTouched = true;
      const value = Number(specular.value);
      labOptions.specular = value;
      specularValue.textContent = value.toFixed(2);
      const inst = ensurePreview();
      if (inst) inst.set({ specular: value });
    });
  }

  if (blur) {
    blur.addEventListener("input", () => {
      blurTouched = true;
      const value = Number(blur.value);
      labOptions.blur = value;
      blurValue.textContent = value.toFixed(2);
      const inst = ensurePreview();
      if (inst) inst.set({ blur: value });
    });
  }

  if (fallbackBlur) {
    fallbackBlur.addEventListener("input", () => {
      fallbackTouched = true;
      const value = Number(fallbackBlur.value);
      labOptions.fallbackBlur = value;
      fallbackBlurValue.textContent = `${value.toFixed(1)} px`;
      const inst = ensurePreview();
      if (inst) inst.set({ fallbackBlur: value });
    });
  }

  if (saturation) {
    saturation.addEventListener("input", () => {
      const value = Number(saturation.value);
      labOptions.saturation = value;
      saturationValue.textContent = value.toFixed(2);
      const inst = ensurePreview();
      if (inst) inst.set({ saturation: value });
    });
  }

  if (resetButton) resetButton.addEventListener("click", resetLab);
  if (materializeButton) {
    materializeButton.addEventListener("click", () => {
      const inst = ensurePreview();
      if (inst) inst.materialize();
    });
  }
  if (dematerializeButton) {
    dematerializeButton.addEventListener("click", () => {
      const inst = ensurePreview();
      if (inst) inst.dematerialize();
    });
  }
}

/* --------------------------- API console --------------------------- */

let apiLogStarted = false;

const logApi = (message) => {
  if (!apiLog) return;
  const time = new Date().toLocaleTimeString("es-ES", { hour12: false });
  const line = `[${time}] ${message}`;
  if (!apiLogStarted) {
    apiLog.textContent = line;
    apiLogStarted = true;
  } else {
    apiLog.textContent = `${line}\n${apiLog.textContent}`.slice(0, 6000);
  }
  apiLog.scrollTop = 0;
  updateStatus();
};

const handleApi = (action) => {
  if (!preview) return;

  switch (action) {
    case "attach": {
      const existing = AndromedaGlass.get(preview);
      if (existing && !existing.destroyed) {
        previewInstance = AndromedaGlass.attach(preview, { ...labOptions });
        logApi(
          "attach(): ya estaba adjunto; opciones actuales aplicadas de nuevo.",
        );
      } else {
        previewInstance = AndromedaGlass.attach(preview, { ...labOptions });
        logApi("attach(): material creado con la óptica actual.");
      }
      break;
    }
    case "get": {
      const inst = AndromedaGlass.get(preview);
      previewInstance = inst;
      if (!inst) {
        logApi("get(): null.");
      } else {
        logApi(
          `get(): instancia ${
            inst.destroyed
              ? "destruida"
              : inst.connected
                ? "conectada"
                : "desconectada"
          } · modo ${inst.mode || "sin render"}.`,
        );
      }
      break;
    }
    case "enhance": {
      const created = AndromedaGlass.enhance(document);
      logApi(
        `enhance(): ${created.length} instancia(s) nueva(s); las existentes se refrescaron.`,
      );
      break;
    }
    case "refresh": {
      const inst = ensurePreview();
      if (inst) inst.refresh(true);
      logApi("refresh(): geometría, mapas y estilos recalculados.");
      break;
    }
    case "refreshAll": {
      AndromedaGlass.refreshAll();
      logApi("refreshAll(): todas las instancias recalculadas.");
      break;
    }
    case "set": {
      const inst = ensurePreview();
      if (inst) inst.set({ ...labOptions });
      logApi(`set(): ${JSON.stringify(labOptions)}`);
      break;
    }
    case "clearOverrides": {
      const inst = ensurePreview();
      if (inst) inst.clearOverrides();
      const defaults = AndromedaGlass.getDefaults();
      labOptions = {
        ...defaults,
        material: "regular",
        shape: "pill",
        backdrop: "#lab-scene",
      };
      if (preview) preview.classList.remove("is-icon");
      syncUiFromOptions(labOptions);
      logApi(
        "clearOverrides(): overrides eliminados; el preview usa sus atributos y los defaults actuales.",
      );
      break;
    }
    case "updateSource": {
      const inst = ensurePreview();
      if (inst) inst.updateSource();
      logApi("updateSource(): recorte del fondo actualizado.");
      break;
    }
    case "materialize": {
      const inst = ensurePreview();
      if (inst) inst.materialize();
      logApi(
        "materialize(): la lente y la luz de borde crecen sin animar la opacidad del contenido.",
      );
      break;
    }
    case "dematerialize": {
      const inst = ensurePreview();
      if (inst) inst.dematerialize();
      logApi("dematerialize(): la lente y la luz de borde se aplanan.");
      break;
    }
    case "setDefaults": {
      AndromedaGlass.setDefaults({ ...labOptions });
      logApi(`setDefaults(): ${JSON.stringify(labOptions)}`);
      break;
    }
    case "getDefaults": {
      logApi(
        `getDefaults(): ${JSON.stringify(AndromedaGlass.getDefaults())}`,
      );
      break;
    }
    case "start": {
      AndromedaGlass.start();
      logApi("start(): observador automático activo.");
      break;
    }
    case "detach": {
      AndromedaGlass.detach(preview);
      previewInstance = null;
      logApi("detach(): material retirado y estilos del elemento restaurados.");
      break;
    }
    case "destroy": {
      const inst = AndromedaGlass.get(preview);
      if (inst && !inst.destroyed) {
        inst.destroy();
        logApi("destroy(): instancia destruida.");
      } else {
        logApi("destroy(): no había una instancia activa.");
      }
      previewInstance = null;
      break;
    }
    case "environment": {
      logApi(
        `environment: ${JSON.stringify(AndromedaGlass.environment)}`,
      );
      break;
    }
    case "version": {
      logApi(`version: ${AndromedaGlass.version}`);
      break;
    }
    case "defaults": {
      logApi(`defaults: ${JSON.stringify(AndromedaGlass.defaults)}`);
      break;
    }
    default:
      logApi(`acción desconocida: ${action}`);
  }
  updateStatus();
};

for (const button of apiButtons) {
  button.addEventListener("click", () => handleApi(button.dataset.api));
}

if (preview) {
  syncUiFromOptions(labOptions);
  updateStatus();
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
