# Andromeda Glass

**Liquid Glass para cualquier web, con cualquier tecnología.**  
Un único web component, sin dependencias, que lleva el material de Apple a HTML, React, Vue, Svelte, Angular, Astro, Laravel, Rails, WordPress o cualquier stack que pueda cargar un módulo ES.

**Preview en GitHub Pages:**  
https://4dri4n-off.github.io/

La preview incluye todos los botones y funciones: la lente arrastrable, las
tarjetas Regular y Clear, el laboratorio con cada opción de la óptica y una
consola para llamar a todos los métodos públicos de la API.

Andromeda Glass es una implementación independiente del material **Liquid Glass** presentado por Apple en la WWDC25. Sigue su modelo óptico y de interacción —perfil convex squircle, refracción de Snell, lente normalizado al bisel, dispersión cromática en el borde, luz especular direccional teñida por el contenido, tinte adaptativo y las variantes Regular y Clear— sin usar código privado de Apple.

Abre [`index.html`](index.html) para ver la demo: una lente arrastrable sobre una fotografía, tarjetas Regular y Clear, un laboratorio de óptica en vivo y ejemplos de uso.

---

## Inicio rápido

### HTML, sin build

```html
<script type="module" src="./src/andromeda-glass.js"></script>

<button data-andromeda-glass="regular">
  Continue
</button>

<andromeda-glass material="clear" backdrop="#hero">
  <span>Anything can live inside.</span>
</andromeda-glass>
```

> Ajusta la ruta (`./src/andromeda-glass.js` en este repo, o
> `./andromeda-glass.js` si copias el archivo a la raíz de tu web).

Los elementos con `data-andromeda-glass` se mejoran solos. El atributo acepta
`regular`, `clear` o `true`. Para cualquier otro ajuste usa los atributos
`data-ag-*`:

```html
<button
  data-andromeda-glass="regular"
  data-ag-backdrop="#hero"
  data-ag-shape="pill"
  data-ag-refraction="1.1"
  data-ag-tint="rgba(10, 132, 255, 0.55)"
>
  Continue
</button>
```

### React, Vue, Svelte, Angular…

El archivo es un módulo ES estándar y el elemento es un web component estándar.
No hay wrapper ni proveedor que instalar. Si todavía no has publicado el paquete,
importa la ruta local (`./andromeda-glass.js`) o instálalo desde tu carpeta con
`npm install ./ruta/a/Andromeda-Glass`. Incluye tipos en
`src/andromeda-glass.d.ts` para TypeScript.

```js
// React, Vue, Svelte, Angular, cualquier bundler
import "andromeda-glass";

// o, si necesitas la API:
import { AndromedaGlass } from "andromeda-glass";
```

```tsx
// React
export function Cta() {
  return (
    <a
      href="#docs"
      data-andromeda-glass="regular"
      data-ag-backdrop="#hero"
      data-ag-shape="pill"
    >
      Leer los docs
    </a>
  );
}
```

```vue
<!-- Vue -->
<script setup>
import "andromeda-glass";
</script>

<template>
  <button data-andromeda-glass="regular" data-ag-backdrop="#hero">
    Continue
  </button>
</template>
```

```svelte
<!-- Svelte -->
<script>
  import "andromeda-glass";
</script>

<button data-andromeda-glass="regular" data-ag-backdrop="#hero">
  Continue
</button>
```

```ts
// Angular: importa el módulo una vez, por ejemplo en main.ts
import "andromeda-glass";
```

En Angular, añade `CUSTOM_ELEMENTS_SCHEMA` al módulo o al componente que use
`<andromeda-glass>`; los elementos con `data-andromeda-glass` no lo necesitan.

```html
<!-- Angular template -->
<button data-andromeda-glass="regular" data-ag-backdrop="#hero">
  Continue
</button>
```

Desde JavaScript también puedes mejorarlo a mano:

```js
import { AndromedaGlass } from "./andromeda-glass.js";

const button = document.querySelector("#continue");
const glass = AndromedaGlass.attach(button, {
  material: "regular",
  shape: "pill",
  backdrop: "#hero",
  refraction: 1.1,
});

glass.set({ tint: "rgba(10, 132, 255, 0.55)" });
```

---

## Por qué se ve como vidrio y no como un blur

La mayoría de los efectos «liquid glass» de la web son `backdrop-filter: blur()`:
eso es glassmorphism, un panel esmerilado. Liquid Glass es una lente. Andromeda Glass construye esa lente:

1. **Superficie convex squircle.** El perfil del bisel no es un semicírculo: es
   `y = ⁴√(1 − (1 − x)⁴)`, la curva suave que Apple favorece porque mantiene
   suave el gradiente de refracción incluso al estirar la forma a un rectángulo.
2. **Refracción real.** Para cada punto del bisel se calcula la normal de la
   superficie y se refracta un rayo incidente con la ley de Snell–Descartes
   (`n₁ = 1`, `n₂ = 1.5`). Esa magnitud se normaliza y se limita al grosor del
   bisel: el centro de la superficie queda limpio y el borde es donde más se
   desvía la luz.
3. **Dispersión cromática.** En el shader WebGL los canales rojo y azul se
   muestrean ligeramente separados a lo largo de la dirección de refracción. La
   separación crece hacia el borde de la lente, donde la luz se desvía más, y se
   apaga en el centro: así aparece el fleco de color que separa un vidrio real
   de un simple blur.
4. **Mapa de desplazamiento y blur de lente.** El campo de vectores se convierte
   en una imagen `RGBA` (rojo = eje X, verde = eje Y, 128 = sin desplazamiento).
   En Chromium se aplica con `<feDisplacementMap>` y
   `backdrop-filter: url(#id)` para refractar **la página viva** que hay detrás.
   En Safari, Firefox y en `prefer="source"` el mapa se sube a WebGL y el shader
   hace la refracción con un blur gaussiano de 9 muestras (27 cuando la
   dispersión está activa), sin `backdrop-filter: url()`.
5. **Luz especular direccional y teñida.** A partir de la normal del bisel y de
   una luz fija se genera un mapa de luz y sombra: el borde iluminado recibe un
   brillo y el opuesto una sombra. En los modos `live` y `blur` se superpone con
   CSS; en el modo `source` el mapa se sube como textura WebGL y el shader
   ilumina el propio color refractado, aclarándolo en el borde iluminado y
   oscureciéndolo en el opuesto, en lugar de pintar blanco y negro puros.
6. **Tinte adaptativo.** Se muestrea la luminancia del contenido de detrás (la
   imagen del `backdrop` o el DOM que hay bajo el elemento), se elige el modo
   claro u oscuro de contenido y se ajusta el relleno. Regular cambia de claro a
   oscuro según lo que tiene debajo; Clear permanece más transparente, reduce la
   opacidad del tinte y añade una capa de dimming para la lectura. El tinte y el
   dimming se aplican dentro del shader en modo `source`.
7. **Dos variantes.** `regular` es la versión cotidiana, adaptable y legible
   sobre cualquier contenido. `clear` es deliberadamente más transparente y está
   pensada para fondos ricos en medios y contenido claro y en negrita encima.
8. **Respuesta de líquido.** El brillo sigue al puntero, los controles
   interactivos se hunden ligeramente al pulsar y el material puede recibir un
   tinte que no es un relleno opaco: se mezcla con la luz del fondo. La física
   se desactiva con `prefers-reduced-motion`.

No se dibuja una captura estática ni se finge el efecto con una imagen
prefabricada. Los mapas son el resultado de la geometría real del elemento y se
regeneran cuando cambia su forma.

---

## Modos de renderizado

Andromeda Glass elige el mejor camino que el navegador puede dibujar de verdad:

| Modo | Dónde | Qué hace |
| --- | --- | --- |
| **live** | Chromium de escritorio y Android | `backdrop-filter: url(#filtro)` refracta directamente el contenido vivo de la página; el tinte y la luz especular van en capas CSS. |
| **source** | Chromium, Safari/iOS y Firefox | Refracta una copia conocida del fondo con WebGL: Snell, blur de lente, dispersión cromática y luz especular teñida por el contenido en el shader. No depende de `backdrop-filter: url()`, que Safari no soporta. |
| **blur** | Navegadores sin WebGL, CSP que bloquea `data:`, fondos sin fuente o `prefer="blur"` | `backdrop-filter: blur()` + tinte adaptativo + luz especular. Sigue siendo un material legible, pero sin lente. |

**Safari y Firefox no dibujan `backdrop-filter: url()`.** Para que la lente
funcione allí, el elemento necesita un fondo conocido:

```html
<img id="hero" src="hero.jpg" alt="">

<button data-andromeda-glass="regular" data-ag-backdrop="#hero">
  Continue
</button>
```

`backdrop` acepta un selector a un `<img>`, `<video>`, `<canvas>` o a un
elemento con una imagen de fondo CSS (`background-image: url(...)`). Con la API
de JavaScript también puedes pasar directamente el elemento (`backdrop:
document.querySelector("#hero")`), lo que funciona dentro de un shadow root.
También puedes apuntar a un contenedor fijo con una imagen de fondo:

```css
#scene {
  position: fixed;
  inset: 0;
  background: url("wallpaper.jpg") center / cover no-repeat;
}
```

```html
<button data-andromeda-glass="regular" data-ag-backdrop="#scene">
  Continue
</button>
```

La biblioteca resuelve el recorte del fondo, lo sube como textura y lo refracta
con el mismo perfil y el mismo mapa que usa Chromium. Si el `<img>` o vídeo
cambia de tamaño o de posición, o si la página hace scroll, el recorte se
actualiza. Los fondos CSS con `background-attachment: fixed` se mapean contra el
viewport, no contra la caja del ancestro.

Si no indicas `backdrop`, Andromeda Glass busca una imagen de fondo en los
ancestros (ignorando sus propios mapas `data:`). Si no encuentra ninguna, usa
`blur`. Un `<img>` de fondo colocado detrás del elemento no se detecta solo:
señálalo con `backdrop`.

> **Fuentes y CORS.** Para subir una imagen a WebGL, el navegador necesita que
> sea del mismo origen o que envíe cabeceras CORS. Si la imagen es de otro origen
> sin CORS, la textura no se puede leer y Andromeda Glass cae a `blur`. Usa una
> imagen local, un `data:` URL en un `<img>` o en un `backdrop` explícito, o un
> CDN con `Access-Control-Allow-Origin`.
> Los fondos CSS que son solo gradientes o colores planos no sirven como fuente
> de refracción; en una superficie plana no hay nada que doblar, así que usa
> `blur` o un fondo con imágenes y contraste.

> **Chromium y `backdrop-filter: url()`.** El filtro SVG de fondo referencia
> un `<feImage>` con el mapa. Los mapas se regeneran al cambiar la forma del
> elemento y el filtro se sustituye por uno nuevo con otro `id`; así se evita la
> caché de filtros de WebKit y los cambios de tamaño no reutilizan un mapa
> obsoleto.

---

## API

### Automático, sin JavaScript

| Atributo | Efecto |
| --- | --- |
| `data-andromeda-glass` | Mejora el elemento. Vacío, `true` o `regular` usa Regular; `clear` usa Clear. |
| `data-ag-material` | `regular` o `clear`. |
| `data-ag-shape` | `auto`, `rounded`, `pill` o `circle`. |
| `data-ag-radius` | Radio en px o porcentaje. |
| `data-ag-bezel` | Ancho del bisel en px o porcentaje. |
| `data-ag-refraction` | Intensidad de la refracción, `0`–`2.5`. |
| `data-ag-blur` | Blur del fondo en modo live, en px. |
| `data-ag-fallback-blur` | Blur en modo fallback, en px. |
| `data-ag-specular` | Opacidad de la luz especular, `0`–`2`. |
| `data-ag-saturation` | Saturación del fondo, `0.2`–`4`. |
| `data-ag-tint` | Color CSS del tinte. Un color opaco usa el alfa del material; un color con alfa menor que 1 respeta ese alfa. |
| `data-ag-backdrop` | Selector de la fuente de refracción. |
| `data-ag-scheme` | `auto`, `light` o `dark`. |
| `data-ag-content` | Color del contenido: `auto`, `light` (blanco) o `dark` (casi negro). |
| `data-ag-interactive` | `auto`, `true` o `false`. Fuerza o desactiva la respuesta de pulsación. |
| `data-ag-prefer` | `auto`, `live`, `source` o `blur`. |
| `data-ag-elevated` | `false` reduce la sombra exterior al mínimo. |

Los elementos `<andromeda-glass>` usan los mismos nombres sin el prefijo
`data-ag-`: `material`, `shape`, `radius`, `bezel`, `refraction`, `blur`,
`fallback-blur`, `specular`, `saturation`, `tint`, `backdrop`, `scheme`,
`content`, `interactive`, `prefer`, `elevated`. Los elementos con
`data-andromeda-glass` son la vía recomendada para botones, enlaces y controles
existentes.

### El elemento `<andromeda-glass>`

```html
<andromeda-glass
  material="regular"
  shape="rounded"
  backdrop="#hero"
  tint="rgba(124, 92, 255, 0.5)"
>
  <div class="content">Cualquier contenido</div>
</andromeda-glass>
```

Es un contenedor de verdad: el contenido vive en el DOM normal, conserva sus
eventos, su foco y su semántica. La superficie de vidrio es el propio host; el
contenido no se clona ni se reescribe.

### JavaScript

```js
import { AndromedaGlass } from "./andromeda-glass.js";

const glass = AndromedaGlass.attach(element, {
  material: "regular", // "regular" | "clear"
  shape: "pill", // "auto" | "rounded" | "pill" | "circle"
  radius: 16,
  bezel: 14,
  refraction: 1, // 0–2.5
  blur: 7.1, // px, live; automático si se omite
  fallbackBlur: 13.6, // px, fallback; automático si se omite
  specular: 0.92, // 0–2
  saturation: 1.6,
  tint: "rgba(10, 132, 255, 0.55)",
  backdrop: "#hero",
  scheme: "auto", // "auto" | "light" | "dark"
  content: "auto", // "auto" | "light" | "dark"
  interactive: "auto", // "auto" | true | false
  prefer: "auto", // "auto" | "live" | "source" | "blur"
  elevated: true,
});

glass.set({ tint: null });
glass.refresh();
glass.destroy();
```

`AndromedaGlass.attach(elemento, opciones)` devuelve una instancia. Si el
elemento ya está mejorado, devuelve la existente y aplica las opciones nuevas.

| Método | Descripción |
| --- | --- |
| `AndromedaGlass.attach(el, options?)` | Mejora un elemento o devuelve su instancia. |
| `AndromedaGlass.get(el)` | Devuelve la instancia o `null`. |
| `AndromedaGlass.detach(el)` | Destruye la instancia y restaura los estilos originales del elemento. |
| `AndromedaGlass.enhance(root?)` | Mejora todos los `[data-andromeda-glass]` dentro de `root`. |
| `AndromedaGlass.refresh(el)` | Recalcula geometría, mapas y estilos. |
| `AndromedaGlass.refreshAll()` | Recalcula todas las instancias. |
| `AndromedaGlass.setDefaults(options)` | Cambia los valores por defecto globales. |
| `AndromedaGlass.getDefaults()` | Devuelve una copia de los valores por defecto. |
| `AndromedaGlass.start()` | Arranca el observador automático (se arranca solo al importar). |
| `AndromedaGlass.environment` | Estado detectado: `live`, `blur`, `reduceTransparency`, `contrastMore`, `reduceMotion`, `dpr`. |
| `AndromedaGlass.version` | Versión. |

Instancia:

| Método | Descripción |
| --- | --- |
| `set(options)` | Aplica opciones en tiempo de ejecución. |
| `clearOverrides()` | Quita las opciones puestas con `set()`. |
| `refresh()` | Recalcula inmediatamente. |
| `updateSource()` | Vuelve a mapear el fondo (útil si mueves una lente sobre una imagen). |
| `materialize(options?)` | Anima la entrada del material: crece la lente y la luz de borde sin tocar la opacidad del contenido. Devuelve una promesa. |
| `dematerialize(options?)` | Anima la salida aplanando la lente y la luz de borde. Devuelve una promesa. |
| `destroy()` | Limpia observadores, filtros, canvas y estilos. |

### Materializar y desmaterializar

`materialize()` y `dematerialize()` animan la entrada y la salida del vidrio sin
fundir la opacidad del elemento ni la de su contenido: la refracción, el blur, el
tinte, la luz del borde, el brillo y las sombras crecen o se aplanan a la vez,
usando los mapas ya cacheados. Las dos devuelven una promesa que se resuelve al
terminar la animación.

Ambas aceptan `{ duration, delay }` en milisegundos. `materialize()` tarda 460 ms
y `dematerialize()` 320 ms por defecto; con `duration: 0` el estado se aplica al
instante. Con `prefers-reduced-motion: reduce` el estado final se aplica de
inmediato, sin animación.

```js
const glass = AndromedaGlass.attach(el, { backdrop: "#hero" });

await glass.dematerialize(); // el vidrio se aplana; el contenido sigue visible
el.hidden = true;

el.hidden = false;
await glass.materialize(); // la lente y la luz de borde vuelven a crecer
```

Después de `dematerialize()` el elemento conserva su contenido y su layout:
ocúltalo o retíralo tú cuando la promesa termine. Llamar a `materialize()` o
`dematerialize()` mientras hay otra animación en curso la interrumpe y continúa
desde la presencia actual.

### Variables de diseño

- Radio y forma: `radius`, `bezel`, `shape`.
- Óptica: `refraction`, `specular`, `saturation`.
- Legibilidad: `material`, `tint`, `scheme`, `content`.
- Fondo: `backdrop`, `prefer`.
- Movimiento: `interactive`, `elevated`.

No se necesita un build. Un solo archivo ES module contiene el motor y los
estilos internos; la página no tiene que importar CSS. La fuente recomendada es
el propio archivo `andromeda-glass.js`.

---

## Reglas de diseño que respeta la demo

Las reglas siguientes salen de la guía de Apple para Liquid Glass y están
aplicadas en la demo:

- **El vidrio es la capa de navegación, no el contenido.** Úsalo en barras,
  botones, menús, hojas y controles que flotan sobre el contenido. No conviertas
  una tabla o un artículo entero en vidrio.
- **Nada de vidrio sobre vidrio.** Si pones contenido encima de vidrio, ese
  contenido debe ser sólido, transparente o vibrante, no otra superficie de
  vidrio. Apilar lentes oscurece la jerarquía y multiplica el coste de filtros.
- **Regular frente a Clear.** Regular es la opción versátil: funciona en
  cualquier tamaño y sobre cualquier contenido. Clear solo cuando el fondo es rico
  en medios, la capa de dimming no perjudica el contenido y lo que va encima es
  claro y en negrita. No mezcles las dos variantes en la misma jerarquía.
- **El tinte es para lo importante.** Tiñe la acción principal, no cada botón.
  Un tinte es una lente de color, no un relleno sólido.
- **La luz importa.** El brillo especular y la sombra se calculan con la normal
  del borde; el puntero hace que la luz interior siga la interacción. No es una
  animación decorativa.
- **Deja que el contenido respire.** En la demo, las tarjetas y la lente son los
  únicos elementos de vidrio grandes; los textos y los controles del laboratorio
  son sólidos.
- **La accesibilidad manda.** Con `prefers-reduced-transparency` o
  `prefers-contrast: more`, el material se vuelve más denso y legible. Con
  `prefers-reduced-motion`, se desactivan el seguimiento del puntero, la escala
  al pulsar y la animación de materializar o desmaterializar (el estado final se
  aplica sin transición). El foco visible del navegador no se elimina.

> Las reglas de la guía son la referencia; esta demo aplica las decisiones de
> diseño que se pueden trasladar a la web. El material no pretende ser una
> réplica del código privado de Apple.

---

## Accesibilidad

Andromeda Glass escucha las preferencias del sistema cuando el navegador las
expone:

- `prefers-reduced-transparency: reduce`: fuerza el modo `blur`, sube la
  opacidad del relleno a ~0.86 y aumenta el blur de respaldo. El vidrio se
  vuelve más esmerilado y tapa más contenido.
- `prefers-contrast: more`: fuerza el relleno casi opaco y un borde de contraste
  de 1.5 px; el contenido pasa a blanco o negro según el esquema. Se elimina
  `backdrop-filter` para no perder contraste.
- `prefers-reduced-motion: reduce`: desactiva la escala al pulsar, el
  seguimiento del puntero y la animación de `materialize()` y `dematerialize()`;
  ambos aplican su estado final de forma estática. El brillo base y el tinte
  siguen funcionando; no hay movimiento elástico.
- `prefers-color-scheme`: se usa como última opción para el modo claro u oscuro
  cuando no hay fondo que muestrear.
- `prefers-reduced-transparency` no está soportado en Safari; si tu público usa
  iPhone, prueba también el modo `prefer="blur"` o un control visible en tu web
  que permita pasar a un panel sólido. El texto sobre vidrio debe pasar
  contraste por sí solo.

El foco visible del navegador se conserva; la librería no aplica `outline: none`.
Los elementos interactivos conservan su semántica nativa (`button`, `a`, `input`).
En `<andromeda-glass>` el contenido no se oculta a las tecnologías de asistencia:
la capa visual lleva `aria-hidden="true"`.

---

## Rendimiento

- El coste de `backdrop-filter` crece con el área y con el número de
  superficies de vidrio. Un panel grande a pantalla completa puede costar más que
  tres botones pequeños. Prefiere una barra de vidrio con iconos dentro que doce
  iconos cada uno con su propio vidrio.
- El contenido en movimiento bajo el vidrio (vídeo, parallax, listas que hacen
  scroll) obliga a recalcular el filtro cada fotograma. Sobre una imagen fija o
  una superficie estable el coste baja mucho.
- Los mapas de desplazamiento y especulares se generan una vez y se guardan en
  una caché LRU por geometría y óptica. No se regeneran al mover el elemento, al
  cambiar el tinte ni durante las animaciones de presencia: `materialize()` y
  `dematerialize()` escalan la refracción, el blur, el tinte y la luz de borde
  sobre esos mismos mapas.
- La resolución del mapa se adapta al tamaño del elemento y al `devicePixelRatio`
  y se limita a 900 px de lado. El mapa se reescala al tamaño real de la
  superficie.
- La forma se mide con `ResizeObserver` (`border-box`), no con
  `getBoundingClientRect()` en mitad de una transición. Si cambias el tamaño del
  elemento, el mapa se recalcula con un pequeño `debounce`.
- El modo `source` sube la textura de origen, el mapa de desplazamiento y el
  mapa especular al contexto WebGL y dibuja en un canvas del tamaño de la
  superficie. Los fondos estáticos se suben una vez; los vídeos y canvas se
  actualizan a 30/60 fps solo cuando son visibles y la pestaña no está oculta.
  El blur del shader usa 9 muestras y la dispersión cromática añade 18 muestras
  más solo en las zonas del bisel donde la refracción es intensa.
- El modo `live` en Chromium añade un filtro SVG por elemento y usa
  `backdrop-filter: url(#filtro)`. El filtro se reconstruye solo cuando cambia
  la forma o la óptica, no en cada fotograma.
- Para un efecto más ligero, usa `prefer="blur"`, `material="clear"` (menos
  blur), `refraction="0"` (sin dispersión) o menos elementos de vidrio.

No se anima `backdrop-filter`, `blur` ni `scale` del filtro SVG en hover: se
animan propiedades de composición (escala de pulsación) y el brillo del puntero
con variables CSS. El mapa no se recalcula al mover una lente: el shader WebGL
solo cambia el recorte de la textura de origen.

---

## CSP, SSR y limitaciones

- **CSP.** La librería usa hojas de estilo adoptadas (`adoptedStyleSheets`)
  cuando el navegador las soporta, así que no necesita permisos de estilo para
  la regla mínima. En navegadores antiguos inyecta una hoja `<style>`; si tu CSP
  la bloquea, añade tu propia regla o permite `style-src 'unsafe-inline'`.
  Para los mapas y las fuentes de imagen, permite `img-src data: blob:` (las
  fuentes externas necesitan además CORS). Como alternativa,
  `prefer="blur"` evita los mapas `data:` y usa solo `backdrop-filter` CSS.
  Las rutas de refracción no usan scripts externos. Los atributos `style` se
  actualizan con CSSOM; si tu CSP bloquea estilos inline, la librería no podrá
  aplicar el material. En ese caso enlaza `src/andromeda-glass.css` (solo tiene
  las reglas de `display` y `position`) y revisa tu política.
- **SSR.** El módulo no toca `window` ni `document` al importarse en el
  servidor; el registro del custom element y los observadores se activan solo en
  el cliente. En React/Vue/Svelte con SSR, importa el módulo en el cliente
  (por ejemplo, dentro de `useEffect` o de un componente solo cliente) o usa
  `<andromeda-glass>` como elemento personalizado.
- **Shadow DOM.** `<andromeda-glass>` funciona dentro de cualquier shadow root.
  Los atributos `data-andromeda-glass` se mejoran solos en el documento; dentro
  de un shadow root, llama una vez a `AndromedaGlass.enhance(shadowRoot)` o
  mejora el elemento con `AndromedaGlass.attach(el)`.
- **La web no puede refractar lo que no tiene.** En Chromium el modo `live`
  refracta la página real. En Safari y Firefox el modo `source` refracta la copia
  del fondo que hayas indicado; si no hay una fuente, se usa `blur`. Lo ideal es
  que el elemento de vidrio esté sobre una imagen, un vídeo o un fondo rico en
  color: sobre un color plano no hay nada que doblar.
- **No se usa `html2canvas` ni se clona el DOM.** La refracción nunca es una
  captura estática de la página; los fondos conocidos se muestrean directamente
  como imagen o como fondo CSS y se refractan en WebGL.
- **Safari y `backdrop-filter: url()`.** Safari no dibuja el filtro SVG en
  `backdrop-filter` (WebKit bug 245510). Andromeda Glass no lo intenta: usa el
  modo `source`. En Chromium se usa el modo `live` cuando no indicas `backdrop`.
- **Filtros de `backdrop`.** `prefers-reduced-transparency` no se puede
  detectar en Safari; el modo `blur` siempre está disponible con
  `prefer="blur"` o `data-ag-prefer="blur"`.
- **Fuentes sin CORS.** Si una imagen `backdrop` está en otro origen sin
  cabeceras CORS, el canvas de WebGL queda contaminado y se cae a `blur`. Usa
  una imagen local o un CDN con CORS.
- **Fondo de la propia página.** La lente no puede refractar contenido que está
  fuera de su fuente conocida. Para una barra fija sobre una imagen de fondo,
  usa un `backdrop` explícito; no se recomienda `background-attachment: fixed`
  sobre el `body` con contenido que no sea del mismo origen.
- **No es una réplica de Apple.** Andromeda Glass no usa los frameworks,
  materiales privados ni el código de Apple. Reproduce el modelo óptico descrito
  en la WWDC25 con tecnología web abierta. Las diferencias de implementación
  entre motores gráficos y la falta de acceso al compositor nativo hacen que
  puedas ver diferencias de detalle frente a iOS o macOS. La demo busca el
  comportamiento y la lectura de Apple, no una copia byte a byte.

---

## Demo

- `demo/demo.css` y `demo/demo.js` contienen la puesta en escena, la lente
  arrastrable, el laboratorio y las pestañas de código. No forman parte del
  material.
- El fondo es una imagen de Unsplash usada como pared de luz para la demo. La
  lente y las tarjetas usan esa imagen como `backdrop` explícito.
- La lente se arrastra con ratón, lápiz o dedo. El laboratorio permite cambiar
  material, forma, refracción, especular y tinte; los cambios se aplican al
  instante. También incluye botones para materializar y desmaterializar el
  preview y ver cómo la lente y la luz de borde crecen y se aplanan sin fundir el
  contenido.
- En la demo, las tarjetas, la barra y los botones usan `backdrop="#scene"` para
  que la refracción sea reproducible en Safari y Firefox, no solo en Chromium.
  Si quitas ese atributo en Chromium, la superficie refracta la página viva.

Para publicar la demo en FreeMilk, pulsa **Run** con el proyecto abierto; el
archivo `index.html` está en la raíz y no necesita build.

---

## Estructura

```
.
├── index.html               # demo
├── demo/
│   ├── demo.css             # estilos de la demo
│   ├── demo.js              # interacciones de la demo
│   ├── backdrop.jpg          # imagen de fondo (paisaje)
│   └── backdrop-portrait.jpg # imagen de fondo (retrato)
├── src/
│   ├── andromeda-glass.js   # el material
│   ├── andromeda-glass.css  # reglas opcionales para CSP estricta
│   └── andromeda-glass.d.ts # tipos TypeScript
├── package.json
├── README.md
└── LICENSE
```

## Créditos

- Inspiración y modelo óptico: la sesión **Meet Liquid Glass** de la WWDC25 y
  la documentación de diseño de Apple.
- Referencias técnicas de refracción en la web: el artículo de kube.io
  *Liquid Glass in the Browser: Refraction with CSS and SVG* y las notas de
  compatibilidad de `samasante/liquid-glass`.
- Fondo de la demo: imagen de Unsplash.
- Andromeda Glass es un proyecto independiente y no está afiliado a Apple.
