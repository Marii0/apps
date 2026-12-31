// Mi Lector: biblioteca, lector con resaltado y reproductor.
import * as DB from './db.js';
import { importar } from './importar.js';
import { dividir, detectar, cargarDiccionarios, IDIOMAS_DETECTABLES, cargarPronunciacion, pronunciar, romanos } from './texto.js';
import { Voz } from './voz.js';
import { Sync, SERVIDOR_KOREADER } from './kosync.js';

const VERSION = '1.10.3';
const LPS = 14.5;          // letras por segundo a velocidad 1× (para estimar tiempos)
const BL = 40;             // párrafos por bloque al pintar el texto

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const IC = {
  play: '<path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z"/>',
  pausa: '<rect x="6" y="5" width="4.3" height="14" rx="1.4"/><rect x="13.7" y="5" width="4.3" height="14" rx="1.4"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  atras: '<path d="M15 5l-7 7 7 7"/>',
  indice: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  puntos: '<circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/>',
  luna: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  vel: '<path d="M12 14l4-5"/><path d="M4.6 18a9 9 0 1 1 14.8 0"/>',
  voz: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  antes: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4 3.8v4.7h4.7"/><path d="M10.5 9.5v5M13.5 9.5v5"/>',
  despues: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M20 3.8v4.7h-4.7"/><path d="M10.5 9.5v5M13.5 9.5v5"/>',
  abajo: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  basura: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  bocina: '<path d="M5 9.5v5h3.5L13 18V6L8.5 9.5H5z"/><path d="M16.5 9a4 4 0 0 1 0 6"/>',
  libro: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>',
  inicio: '<path d="M6 5v14M18 6l-8 6 8 6V6z"/>',
  hoja: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  inicioCasa: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
  estante: '<path d="M5 4v16M9 4v16M14 5l4 15"/><path d="M3 20h18"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  coleccion: '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M7 4h10M9 2h6"/>',
  qr: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>'
};
const LLENOS = new Set(['play', 'pausa', 'puntos']);
const ico = (n, cls = '') => '<svg class="ico ' + (LLENOS.has(n) ? 'lleno ' : '') + cls + '" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>';

// ---------- Ajustes ----------
const DEF = { genero: 'f', voces: {}, vel: 1, tono: 1, letra: 20, fuente: 'serif', tema: 'oscuro', inter: 1.62, mezcla: true, pronuncia: 'misma', motor: 'ia', vozIA: null, tachado: 'avisa' };
let A = (() => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem('milector.ajustes')) || {}); } catch (e) { return { ...DEF }; } })();
const guardarAj = () => { try { localStorage.setItem('milector.ajustes', JSON.stringify(A)); } catch (e) { /* lleno */ } };

// ---------- Estado ----------
let libros = [];
let voces = [];
let L = null;                 // libro abierto
const est = { sonando: false, i: 0, fin: 0, pararEn: null, cargado: '' };
let vista = 'biblio';
let ia = { instalado: false, disponible: false, descargando: false, hecho: 0, total: 0 };
const NOMBRES_IA = ['Mujer 1', 'Mujer 2', 'Mujer 3', 'Mujer 4', 'Mujer 5', 'Hombre 1', 'Hombre 2', 'Hombre 3', 'Hombre 4', 'Hombre 5'];
const vozIAActual = () => A.vozIA != null ? A.vozIA : (A.genero === 'm' ? 5 : 0);
const usaIA = () => A.motor === 'ia' && ia.instalado;
let seguir = true, usuario = false;

// ---------- Utilidades ----------
function tiempo(seg) {
  const m = Math.round(Math.max(0, seg) / 60);
  if (m < 1) return 'menos de 1 min';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : m + ' min';
}
const fmtVel = v => (+v).toFixed(2).replace(/0$/, '');
const restanteDe = (total, c, vel = A.vel) => (total - c) / (LPS * vel);
let tToast;
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('ver');
  clearTimeout(tToast); tToast = setTimeout(() => el.classList.remove('ver'), 2600);
}
function vibrar() { try { const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; if (H) H.impact({ style: 'LIGHT' }); } catch (e) { /* sin vibración */ } }
function hue(t) { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function portadaHtml(m) {
  if (m.portada) return '<div class="portada"><img src="' + m.portada + '" alt="" loading="lazy"></div>';
  const h = hue(m.titulo);
  return '<div class="portada gen" style="background:linear-gradient(160deg,hsl(' + h + ' 42% 40%),hsl(' + ((h + 35) % 360) + ' 48% 18%))"><span class="gl"></span><span class="gt">' + esc(m.titulo) + '</span><span class="ga">' + esc(m.autor || '') + '</span></div>';
}
const NOMBRE_REGION = { MX: 'México', ES: 'España', US: 'Estados Unidos', AR: 'Argentina', CO: 'Colombia', CL: 'Chile', GB: 'Reino Unido', AU: 'Australia', IE: 'Irlanda', IN: 'India', ZA: 'Sudáfrica', CA: 'Canadá', BR: 'Brasil', PT: 'Portugal', FR: 'Francia', BE: 'Bélgica', CH: 'Suiza', IT: 'Italia', DE: 'Alemania', AT: 'Austria', NZ: 'Nueva Zelanda', SC: 'Escocia', '419': 'Latinoamérica' };
const IDIOMAS = { es: 'Español', en: 'Inglés', fr: 'Francés', pt: 'Portugués', it: 'Italiano', de: 'Alemán' };
const nombreIdioma = l => IDIOMAS[l] || (l || '').toUpperCase();
const CALIDAD = ['Clásica', 'Básica', 'Mejorada', 'Premium'];
const region = id => { const r = (/[-_]([A-Za-z0-9]+)$/.exec(id) || [])[1]; return r ? (NOMBRE_REGION[r.toUpperCase()] || r.toUpperCase()) : ''; };

// ---------- Voces ----------
const PREF_REGION = { es: ['es-MX', 'es-US', 'es-419', 'es-CO', 'es-AR', 'es-ES'], en: ['en-US', 'en-GB', 'en-AU'] };
function candidatas(idioma, genero) {
  let c = voces.filter(v => (v.idioma || '').toLowerCase().startsWith(idioma));
  if (genero) c = c.filter(v => v.genero === genero);
  const pref = PREF_REGION[idioma] || [];
  const rango = v => { const k = pref.findIndex(r => (v.idioma || '').toLowerCase() === r.toLowerCase()); return k < 0 ? 50 : k; };
  return c.sort((a, b) => (b.calidad - a.calidad) || (rango(a) - rango(b)) || a.nombre.localeCompare(b.nombre));
}
function vozPara(idioma, genero) {
  const g = A.voces[idioma + '-' + genero];
  if (g && voces.some(v => v.id === g)) return g;
  const c = candidatas(idioma, genero);
  if (c.length) return c[0].id;
  const otra = candidatas(idioma, null);
  return otra.length ? otra[0].id : '';
}
const idiomaLibro = () => (L && L.meta.idioma) || 'es';
const vozActual = () => voces.find(v => v.id === vozPara(idiomaLibro(), A.genero));
function configVoz() {
  const B = idiomaLibro(), otras = {};
  ((L && L.usadosVoz) || []).forEach(l => { if (l !== B) { const id = vozPara(l, A.genero); if (id) otras[l] = id; } });
  return { voz: vozPara(B, A.genero), vel: A.vel, tono: A.tono, otras, motor: A.motor, vozIA: vozIAActual(), idioma: B };
}

// Pedazos de cada oración que están en otro idioma (los lee una voz de ese idioma).
const AVISO_TACHADO = { es: 'tachado:', en: 'crossed out:', fr: 'barré :', pt: 'riscado:', it: 'barrato:', de: 'durchgestrichen:' };
function calcularPartes() {
  const B = idiomaLibro();
  const otros = IDIOMAS_DETECTABLES.filter(x => x !== B);
  const partes = {}, cuenta = {};
  if (A.mezcla) {
    L.ors.forEach((o, k) => {
      let s = detectar(o.t, B, otros);
      const par = L.par[o.p];
      if (par.l) for (const [po, pn, pl] of par.l) {
        const a = Math.max(po - o.ini, 0), b = Math.min(po + pn - o.ini, o.t.length);
        if (b <= a || pl === B) continue;
        s = s.filter(x => x.o + x.n <= a || x.o >= b);
        s.push({ o: a, n: b - a, l: pl });
      }
      if (s.length) {
        partes[k] = s.sort((x, y) => x.o - y.o);
        s.forEach(x => { cuenta[x.l] = (cuenta[x.l] || 0) + 1; });
      }
    });
  }
  L.partes = partes; L.cuenta = cuenta; L.usados = Object.keys(cuenta);
  // Tramos de párrafo (susurros y tachados) pasados a cada oración.
  const porOracion = (mapaPar) => {
    const r = {};
    for (const p in mapaPar) {
      for (let k = L.primera[p]; k != null && k < L.ors.length && L.ors[k].p === +p; k++) {
        const o = L.ors[k];
        for (const [po, pn] of mapaPar[p]) {
          const a = Math.max(po - o.ini, 0), b = Math.min(po + pn - o.ini, o.t.length);
          if (b > a) (r[k] = r[k] || []).push([a, b]);
        }
      }
    }
    return r;
  };
  const sus = {};   // (los susurros se quitaron: no se entendían)
  const taPar = {}; L.par.forEach((p, i) => { if (p.ta) taPar[i] = p.ta; });
  const tach = porOracion(taPar);
  L.nTachados = Object.keys(tach).length;
  // Cada oración con algo especial se parte en tramos con: idioma (l), susurro (s) y tachado (x).
  L.tramos = {}; L.dichos = {}; L.mapas = {}; L.voz = {}; L.piezas = {};
  const misma = A.pronuncia === 'misma' && B === 'es';
  const modoTa = A.tachado || 'avisa';
  const aviso = AVISO_TACHADO[B] || AVISO_TACHADO.es;
  // Números romanos ("Apple II", "siglo XIX") se dicen con palabras
  const conRomanos = [];
  L.ors.forEach((o, k) => { if (/[IVXLCDM]/.test(o.t) && romanos(o.t, B).length) conRomanos.push(k); });
  const ks = new Set([...Object.keys(partes), ...Object.keys(sus), ...Object.keys(tach), ...conRomanos.map(String)]);
  for (const kk of ks) {
    const k = +kk, t = L.ors[k].t;
    const cortes = new Set([0, t.length]);
    const ext = [];
    let pos = 0;
    for (const x of (partes[k] || [])) { if (x.o < pos) continue; ext.push([x.o, x.o + x.n, x.l]); cortes.add(x.o); cortes.add(x.o + x.n); pos = x.o + x.n; }
    (sus[k] || []).concat(tach[k] || []).forEach(([a, b]) => { cortes.add(a); cortes.add(b); });
    const cs = [...cortes].filter(c => c >= 0 && c <= t.length).sort((a, b) => a - b);
    const dentro = (lista, a, b) => (lista || []).some(([x, y]) => x <= a && b <= y);
    const runs = [];
    for (let j = 0; j + 1 < cs.length; j++) {
      const a = cs[j], b = cs[j + 1]; if (b <= a) continue;
      const e = ext.find(([x, y]) => x <= a && b <= y);
      const r = { a, b, l: e ? e[2] : '', s: dentro(sus[k], a, b) ? 1 : 0, x: dentro(tach[k], a, b) ? 1 : 0 };
      const u = runs[runs.length - 1];
      if (u && u.l === r.l && u.s === r.s && u.x === r.x) u.b = b; else runs.push(r);
    }
    L.tramos[k] = runs;
    // Lo que dice la voz del iPhone (con las palabras extranjeras reescritas si es "misma voz") y sus pedazos.
    let d = '';
    const mapa = [], segs = [], piezas = [];
    const tramo = (a, b, dicho) => { const d0 = d.length; d += dicho != null ? dicho : t.slice(a, b); mapa.push([d0, d.length - d0, a, b - a, dicho != null ? 1 : 0]); return [d0, d.length - d0]; };
    const seg = (o, n, l, s) => { const u = segs[segs.length - 1]; if (u && u[2] === l && u[3] === s && u[0] + u[1] === o) u[1] += n; else if (n > 0) segs.push([o, n, l, s]); };
    const pieza = (txt, l, s) => { const u = piezas[piezas.length - 1]; if (u && u[1] === l && u[2] === s) u[0] += txt; else if (txt) piezas.push([txt, l, s]); };
    // Texto de [a, b) con los números romanos cambiados por palabras del idioma l; si emitir, también arma lo de la voz del iPhone.
    const hablar = (a, b, l, segL, sv, emitir) => {
      let p = a, h = '';
      const parte = (x, y, dicho) => { h += dicho != null ? dicho : t.slice(x, y); if (emitir) { const [o, n] = tramo(x, y, dicho); seg(o, n, segL, sv); } };
      for (const x of romanos(t, l)) {
        if (x.o < a || x.o + x.n > b) continue;
        if (x.o > p) parte(p, x.o, null);
        parte(x.o, x.o + x.n, x.d);
        p = x.o + x.n;
      }
      if (b > p) parte(p, b, null);
      return h;
    };
    runs.forEach((r, j) => {
      const txt = t.slice(r.a, r.b);
      if (r.x && modoTa === 'omite') { tramo(r.a, r.b, ''); return; }
      if (r.x && modoTa === 'avisa' && !(runs[j - 1] && runs[j - 1].x)) {
        const pre = (d && !/\s$/.test(d) ? ' ' : '') + aviso + ' ';
        const [o, n] = tramo(r.a, r.a, pre); seg(o, n, '', r.s); pieza(pre, B, r.s);
      }
      if (r.l) {
        const resp = misma ? pronunciar(txt, r.l) : null;
        if (resp) { const conPalabras = hablar(r.a, r.b, r.l, r.l, r.s, false); const [o, n] = tramo(r.a, r.b, conPalabras !== txt ? pronunciar(conPalabras, r.l) || resp : resp); seg(o, n, '', r.s); pieza(conPalabras, r.l, r.s); }
        else pieza(hablar(r.a, r.b, r.l, r.l, r.s, true), r.l, r.s);
      } else pieza(hablar(r.a, r.b, B, '', r.s, true), B, r.s);
      // Pausita después de lo tachado para que se oiga dónde termina.
      const sig = runs[j + 1];
      if (r.x && modoTa === 'avisa' && sig && !sig.x && !/[,.;:!?…]\s*$/.test(txt) && !/^\s*[,.;:!?…]/.test(t.slice(sig.a, sig.b))) {
        const [o, n] = tramo(r.b, r.b, ','); seg(o, n, '', r.s); pieza(',', r.l || B, r.s);
      }
    });
    if (d !== t) { L.dichos[k] = d; L.mapas[k] = mapa; }
    if (segs.some(x => x[2] || x[3])) L.voz[k] = segs;
    if (runs.length === 1 && !runs[0].l && !runs[0].s && !runs[0].x) delete L.tramos[k];   // solo romanos: se pinta normal
    const pz = arreglarPiezas(piezas);
    if (pz.length > 1 || (pz[0] && (pz[0][0] !== t || pz[0][1] !== B || pz[0][2]))) L.piezas[k] = pz;
  }
  L.usadosVoz = [...new Set(Object.values(L.voz).flat().map(x => x[2]).filter(Boolean))];
}
// La voz de IA dice cada pieza por separado: los signos sueltos se pegan a la pieza anterior (para no perder el "?" del
// final) y a las piezas de en medio sin puntuación se les pone una coma (si no, la voz les agrega un punto y baja el tono).
function arreglarPiezas(ps) {
  const r = [];
  for (const p of ps) {
    // Signos que abren (—, ¿, «…) van con la pieza siguiente; los que cierran (?, !, ., »…) con la anterior.
    if (!/[\p{L}\p{N}]/u.test(p[0]) && !(r.length && /^[\s—―–«“"‹¿¡(\[]+$/.test(p[0]))) { if (r.length) r[r.length - 1][0] += p[0]; else r.push(p.slice()); continue; }
    if (!/[\p{L}\p{N}]/u.test(p[0])) { r.push(p.slice()); continue; }
    if (r.length && !/[\p{L}\p{N}]/u.test(r[r.length - 1][0])) { p[0] = r.pop()[0] + p[0]; }
    r.push(p.slice());
  }
  for (let j = 0; j + 1 < r.length; j++) {
    // "?" o "!" al inicio de la pieza siguiente cierran esta pieza (p. ej. "The Lord of the Rings" + "? —preguntó").
    const cierra = /^[\s?!.,;:…»”"')\]]+/.exec(r[j + 1][0]);
    if (cierra && /[\p{L}\p{N}]/u.test(r[j + 1][0].slice(cierra[0].length))) { r[j][0] = r[j][0].replace(/\s+$/, '') + cierra[0].trim(); r[j + 1][0] = r[j + 1][0].slice(cierra[0].length); }
    const abre = /[\s—―–«“"‹¿¡(\[]+$/.exec(r[j][0]);
    if (abre && /[\p{L}\p{N}]/u.test(r[j][0].slice(0, abre.index))) { r[j + 1][0] = abre[0].trim() + r[j + 1][0]; r[j][0] = r[j][0].slice(0, abre.index); }
    const s = r[j][0].replace(/\s+$/, '');
    // Sin signo: la frase sigue de corrido. Se pone una coma (para que la voz no baje el tono) y se marca "pegado"
    // para que no haya pausa entre un pedazo y otro.
    if (/[,.;:!?…»”")\]]$/.test(s)) r[j][0] = s; else { r[j][0] = s + ','; r[j][3] = 1; }
  }
  return r.map(p => [p[0].trim(), p[1], p[2], p[3] ? 1 : 0]).filter(p => p[0]);
}
// Pasa una posición de lo que dijo la voz a la posición en el texto que se ve.
function posicionVista(i, ini, len) {
  const mapa = L && L.mapas[i];
  if (!mapa) return { ini, len };
  for (const [d0, dn, o0, on, cambio] of mapa) {
    if (ini >= d0 && ini < d0 + dn) return cambio ? { ini: o0, len: on } : { ini: o0 + (ini - d0), len: Math.min(len, o0 + on - (o0 + ini - d0)) };
  }
  return { ini, len };
}

async function recargarMotor() {
  if (!L) return;
  calcularPartes();
  if (vista === 'lector') { pintarAlrededor(est.i); marcar(est.i, true); }
  if (est.cargado === L.meta.id) {
    const sonaba = est.sonando;
    est.cargado = '';
    await asegurarCargado();
    if (sonaba) await Voz.reproducir(est.i); else await Voz.saltar(est.i);
  }
  pintarChips();
}

// ---------- Inicio ----------
// Nada de lo que pasa al abrir la app puede dejarla atorada en el logo: cada paso tiene tiempo límite.
const aTiempo = (p, ms, otro) => Promise.race([p, new Promise(r => setTimeout(() => r(otro), ms))]);
function quitarArranque() { const a = $('.arranque'); if (a && !a.classList.contains('fuera')) { a.classList.add('fuera'); setTimeout(() => a.remove(), 700); } }
async function iniciar() {
  setTimeout(quitarArranque, 9000);
  try { libros = await aTiempo(DB.libros(), 15000, null); } catch (e) { libros = null; }
  if (!libros) { libros = []; setTimeout(async () => { try { libros = await DB.libros(); pintarBiblio(); } catch (e) { toast('No pude abrir tu biblioteca. Cierra la app y ábrela de nuevo.'); } }, 0); }
  try { voces = (await aTiempo(Voz.voces(), 4000, [])) || []; } catch (e) { voces = []; }
  try { ia = Object.assign(ia, await aTiempo(Voz.iaEstado(), 3000, {})); } catch (e) { /* sin IA */ }
  try { pintarBiblio(); } catch (e) { console.error(e); }
  try {
    const e = await aTiempo(Voz.estado(), 3000, null);
    if (e && e.libro && libros.some(b => b.id === e.libro)) {
      await aTiempo(cargarLibro(e.libro), 8000, null);
      if (L && L.meta.id === e.libro) est.cargado = e.libro;
      est.i = e.i; est.sonando = !!e.sonando; est.fin = e.fin || 0;
      pintarBiblio();
    }
  } catch (e) { /* sin estado */ }
  setTimeout(() => sincronizarBiblioteca(false), 1500);
  if (ia.disponible && !ia.instalado && !A.avisoIA) setTimeout(hojaPresentarIA, 1200);
  setTimeout(quitarArranque, 350);
}

// ---------- Biblioteca ----------
// ---------- Colecciones ----------
// Propias (se guardan en el iPhone) y las del Kindle (KOReader las manda a tu servidor con el plugin de Mi Lector).
const LLAVE_COL = 'milector.colecciones', LLAVE_KINDLE = 'milector.kindle', LLAVE_NUBE_K = 'milector.nubeKindle';
const leerJSON = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } };
const guardarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* lleno */ } };
let colecciones = leerJSON(LLAVE_COL, []);           // [{ id, nombre, libros: [idLibro], creado }]
// El plugin del Kindle (Lua) guarda las listas vacías como {} en lugar de []: aquí todo se vuelve lista.
const comoLista = x => Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.values(x) : []);
function limpiarKindle(k) {
  if (!k || typeof k !== 'object') return null;
  k.colecciones = comoLista(k.colecciones).filter(c => c && typeof c === 'object').map(c => ({ ...c, nombre: String(c.nombre || 'Sin nombre'), libros: comoLista(c.libros).filter(x => x && x.archivo) }));
  k.terminados = comoLista(k.terminados).filter(x => x && x.archivo);
  // Historial de KOReader (lo último que abriste, esté o no en una colección), del más reciente al más viejo
  k.recientes = comoLista(k.recientes).filter(x => x && x.archivo).sort((a, b) => (b.fecha || 0) - (a.fecha || 0));
  return k;
}
let kindle = limpiarKindle(leerJSON(LLAVE_KINDLE, null));           // { fecha, colecciones: [{ nombre, libros: [{ archivo, estado, porcentaje }] }] }
let nubeKindle = leerJSON(LLAVE_NUBE_K, []);         // archivos que el Kindle subió: [{ nombre, tam }]
const guardarColecciones = () => guardarJSON(LLAVE_COL, colecciones);
const nombreColeccion = n => n === 'favorites' ? 'Favoritos' : n;
const libroPorArchivo = a => libros.find(b => b.archivo === a);

function todasColecciones() {
  const r = colecciones.map(c => ({ id: c.id, nombre: c.nombre, origen: 'propia', items: c.libros.map(id => libros.find(b => b.id === id)).filter(Boolean).map(b => ({ libro: b })) }));
  const itemKindle = x => ({ libro: libroPorArchivo(x.archivo), archivo: x.archivo, estado: x.estado, porcentaje: x.porcentaje, enNube: nubeKindle.some(n => n.nombre === x.archivo) });
  const rec = (kindle && kindle.recientes) || [];
  const leyendo = rec.filter(x => x.estado !== 'complete');
  if (leyendo.length) r.push({ id: 'kl', nombre: 'Leyendo en el Kindle', origen: 'kindle', items: leyendo.map(itemKindle) });
  if (rec.length) r.push({ id: 'kh', nombre: 'Recientes del Kindle', origen: 'kindle', items: rec.map(itemKindle) });
  ((kindle && kindle.colecciones) || []).forEach((c, k) => {
    r.push({ id: 'k' + k, nombre: nombreColeccion(c.nombre), origen: 'kindle', items: (c.libros || []).map(itemKindle) });
  });
  return r;
}
// Lo que el Kindle dice de un archivo (estado y % leído): primero el historial, luego las colecciones.
function datoKindle(archivo) {
  if (!kindle || !archivo) return null;
  return (kindle.recientes || []).find(x => x.archivo === archivo) || (kindle.colecciones || []).flatMap(c => c.libros || []).find(x => x.archivo === archivo) || null;
}
// Oración que queda en ese porcentaje del libro
function indicePorPorcentaje(ors, pct) {
  const total = ors.reduce((s, o) => s + o.t.length, 0), meta = total * Math.min(Math.max(pct, 0), 1);
  let c = 0;
  for (let k = 0; k < ors.length; k++) { c += ors[k].t.length; if (c >= meta) return k; }
  return Math.max(0, ors.length - 1);
}
// Lo que estás leyendo en el Kindle (del historial de KOReader)
function leyendoEnKindle() { return (todasColecciones().find(c => c.id === 'kl') || { items: [] }).items; }
const nLibros = n => n + (n === 1 ? ' libro' : ' libros');
const terminado = b => !!(b && (b.terminado || (b.pct || 0) >= 0.99));

// ---------- Inicio y Biblioteca ----------
let pestana = 'inicio';
const estante = { modo: 'colecciones', abierta: null, filtro: 'todos', orden: 'recientes' };
let suprimirClic = false;

function tarjetaLibro(b, k, extra) {
  const pct = Math.round((b.pct || 0) * 100);
  const sub = terminado(b) ? 'Terminado' : b.nuevo ? (b.tipo || '').toUpperCase() : pct + ' %';
  return '<div class="libro" role="button" tabindex="0" data-a="abrir" data-id="' + b.id + '" style="animation-delay:' + Math.min(k * 40, 400) + 'ms">' + portadaHtml(b) +
    (b.nuevo ? '<span class="nuevo">NUEVO</span>' : '') + (terminado(b) ? '<span class="leido">' + ico('check') + '</span>' : '') +
    '<button class="mas" data-a="menu-libro" data-id="' + b.id + '" aria-label="Opciones">' + ico('puntos') + '</button>' +
    '<div class="barra"><i style="width:' + (terminado(b) ? 100 : pct) + '%"></i></div><b>' + esc(b.titulo) + '</b><span class="sub">' + esc(b.autor ? b.autor + ' · ' : '') + (extra || sub) + '</span></div>';
}
function tarjetaNube(it, k) {
  const fake = { titulo: it.archivo.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '').replace(/[_]+/g, ' '), autor: '' };
  const est2 = it.estado === 'complete' ? 'Terminado en el Kindle' : it.porcentaje ? Math.round(it.porcentaje * 100) + ' % en el Kindle' : 'En tu Kindle';
  return '<div class="libro nube" role="button" tabindex="0" data-a="' + (it.enNube ? 'bajar-kindle' : 'no-subido') + '" data-archivo="' + esc(it.archivo) + '" style="animation-delay:' + Math.min(k * 40, 400) + 'ms">' + portadaHtml(fake) +
    '<span class="bajar">' + ico(it.enNube ? 'abajo' : 'libro') + '</span><b>' + esc(fake.titulo) + '</b><span class="sub">' + est2 + '</span></div>';
}
function portadaColeccion(c) {
  const conPortada = c.items.map(x => x.libro).filter(Boolean).slice(0, 3);
  let h = '<div class="pila">';
  for (let k = 2; k >= 0; k--) {
    const b = conPortada[k];
    h += '<div class="hoja-pila p' + k + '">' + (b ? portadaHtml(b) : '<div class="portada gen" style="background:linear-gradient(160deg,hsl(' + ((hue(c.nombre) + k * 25) % 360) + ' 35% 32%),hsl(' + ((hue(c.nombre) + 40) % 360) + ' 40% 16%))"></div>') + '</div>';
  }
  return h + '</div>';
}

function htmlInicio() {
  const orden = [...libros].sort((a, b) => (b.abierto || 0) - (a.abierto || 0) || b.creado - a.creado);
  const ultimo = orden.find(b => b.abierto && !terminado(b));
  let h = '<h1 class="titulo-grande">Inicio</h1>';
  if (!libros.length) {
    return h + '<div class="vacio"><svg class="dibujo" viewBox="0 0 160 120" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--acento)">' +
      '<path d="M80 34c-14-10-34-12-52-8v62c18-4 38-2 52 8 14-10 34-12 52-8V26c-18-4-38-2-52 8z"/><path d="M80 34v62"/>' +
      '<path d="M126 18c6 6 6 18 0 24M136 10c11 11 11 30 0 41" opacity=".7"/><path d="M40 46h26M40 56h26M40 66h18M94 46h26M94 56h26M94 66h18" opacity=".45"/></svg>' +
      '<h2>Tus libros, en voz alta</h2><p>Agrega un PDF, EPUB o TXT y escúchalo con la voz que quieras, sin internet y con la pantalla bloqueada.</p>' +
      '<button class="boton" data-a="importar">' + ico('mas') + 'Agregar libro</button></div>';
  }
  if (ultimo) {
    const pct = Math.round((ultimo.pct || 0) * 100);
    const rest = ultimo.total ? tiempo(restanteDe(ultimo.total, (ultimo.pos && ultimo.pos.c) || 0)) : '';
    const sonandoEste = L && L.meta.id === ultimo.id && est.sonando;
    h += '<div class="continuar" role="button" data-a="abrir" data-id="' + ultimo.id + '">' +
      (ultimo.portada ? '<div class="fondo-borroso" style="background-image:url(' + ultimo.portada + ')"></div>' : '') +
      portadaHtml(ultimo) + '<div class="info"><span class="eti">Seguir escuchando</span><b>' + esc(ultimo.titulo) + '</b><span class="sub">' + pct + ' %' + (rest ? ' · faltan ' + rest : '') + '</span>' +
      '<div class="barra"><i style="width:' + pct + '%"></i></div></div>' +
      '<button class="boton-play" data-a="play-libro" data-id="' + ultimo.id + '" aria-label="' + (sonandoEste ? 'Pausar' : 'Escuchar') + '">' + ico(sonandoEste ? 'pausa' : 'play') + '</button></div>';
  }
  const leyendo = orden.filter(b => b.abierto && !terminado(b) && b !== ultimo);
  if (leyendo.length) h += '<div class="seccion-t">Leyendo · ' + leyendo.length + '</div><div class="fila-h">' + leyendo.map((b, k) => tarjetaLibro(b, k)).join('') + '</div>';
  const enKindle = leyendoEnKindle().filter(it => !(it.libro && (it.libro === ultimo || leyendo.includes(it.libro))));
  if (enKindle.length) h += '<div class="seccion-t con-boton">Leyendo en el Kindle<button data-a="abrir-col" data-col="kl">Ver todos</button></div><div class="fila-h">' +
    enKindle.slice(0, 12).map((it, k) => it.libro ? tarjetaLibro(it.libro, k) : tarjetaNube(it, k)).join('') + '</div>';
  const cols = todasColecciones().filter(c => c.items.length);
  if (cols.length) h += '<div class="seccion-t con-boton">Colecciones<button data-a="ir-colecciones">Ver todas</button></div><div class="fila-h cols">' +
    cols.slice(0, 8).map((c, k) => '<div class="coleccion" role="button" data-a="abrir-col" data-col="' + c.id + '" style="animation-delay:' + k * 40 + 'ms">' + portadaColeccion(c) + '<b>' + esc(c.nombre) + '</b><span class="sub">' + (c.origen === 'kindle' ? 'Kindle · ' : '') + c.items.length + ' libros</span></div>').join('') + '</div>';
  const recientes = [...libros].sort((a, b) => b.creado - a.creado).slice(0, 12);
  h += '<div class="seccion-t con-boton">Agregados hace poco<button data-a="ir-todos">Ver todos</button></div><div class="rejilla">' + recientes.map((b, k) => tarjetaLibro(b, k)).join('') + '</div>';
  return h;
}

function htmlBiblioteca() {
  if (estante.abierta) {
    const c = todasColecciones().find(x => x.id === estante.abierta);
    if (!c) { estante.abierta = null; return htmlBiblioteca(); }
    let h = '<button class="volver-col" data-a="cerrar-col">' + ico('atras') + 'Colecciones</button><h1 class="titulo-grande">' + esc(c.nombre) + '</h1>' +
      '<p class="nota" style="margin:-10px 2px 16px">' + (c.origen === 'kindle' ? 'Colección de tu Kindle' + (kindle && kindle.fecha ? ' · actualizada ' + new Date(kindle.fecha * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : '') : 'Colección tuya') +
      ' · ' + nLibros(c.items.length) + (c.origen === 'propia' ? ' · <a data-a="editar-col" data-col="' + c.id + '">Editar</a>' : '') + '</p>';
    if (!c.items.length) return h + '<p class="nota">Todavía no hay libros. Agrégalos desde el menú ⋯ de cada libro.</p>';
    return h + '<div class="rejilla">' + c.items.map((it, k) => it.libro ? tarjetaLibro(it.libro, k, it.estado === 'complete' ? 'Terminado en el Kindle' : null) : tarjetaNube(it, k)).join('') + '</div>';
  }
  let h = '<h1 class="titulo-grande">Biblioteca</h1>' + segmento([['colecciones', 'Colecciones'], ['todos', 'Todos'], ['terminados', 'Terminados']], estante.modo, 'modo-est');
  if (estante.modo === 'colecciones') {
    const cols = todasColecciones();
    const propias = cols.filter(c => c.origen === 'propia'), dk = cols.filter(c => c.origen === 'kindle');
    h += '<div class="seccion-t con-boton">Mis colecciones<button data-a="nueva-col">+ Nueva</button></div>';
    h += propias.length ? '<div class="rejilla cols">' + propias.map(tarjetaCol).join('') + '</div>' : '<p class="nota">Crea colecciones para ordenar tus libros (por ejemplo «Maestría» o «Para dormir»).</p>';
    h += '<div class="seccion-t">Del Kindle</div>';
    h += dk.length ? '<div class="rejilla cols">' + dk.map(tarjetaCol).join('') + '</div>'
      : '<p class="nota">Aquí salen las colecciones de KOReader cuando el Kindle las manda con el plugin de Mi Lector (Ajustes › Kindle · KOReader).</p>';
    return h;
  }
  let lista = libros.filter(b => estante.modo === 'terminados' ? terminado(b) : true);
  if (estante.modo === 'todos' && estante.filtro !== 'todos') lista = lista.filter(b => estante.filtro === 'leyendo' ? (b.abierto && !terminado(b)) : estante.filtro === 'nuevos' ? !b.abierto : terminado(b));
  const ord = { recientes: (a, b) => (b.abierto || b.creado) - (a.abierto || a.creado), titulo: (a, b) => a.titulo.localeCompare(b.titulo, 'es'), autor: (a, b) => (a.autor || 'zzz').localeCompare(b.autor || 'zzz', 'es') }[estante.orden];
  lista.sort(ord);
  if (estante.modo === 'todos') h += '<div class="chips-lin">' + [['todos', 'Todos'], ['leyendo', 'Leyendo'], ['nuevos', 'Sin empezar']].map(f => '<button data-a="filtro" data-v="' + f[0] + '" aria-pressed="' + (estante.filtro === f[0]) + '">' + f[1] + '</button>').join('') + '</div>';
  h += '<div class="orden">Ordenar: ' + [['recientes', 'Recientes'], ['titulo', 'Título'], ['autor', 'Autor']].map(o => '<button data-a="orden" data-v="' + o[0] + '" aria-pressed="' + (estante.orden === o[0]) + '">' + o[1] + '</button>').join('') + '</div>';
  if (!lista.length) return h + '<p class="nota">' + (estante.modo === 'terminados' ? 'Aquí aparecen los libros que termines o marques como leídos.' : 'No hay libros aquí.') + '</p>';
  return h + '<div class="rejilla">' + lista.map((b, k) => tarjetaLibro(b, k)).join('') + '</div>';
}
function tarjetaCol(c, k) {
  return '<div class="coleccion" role="button" data-a="abrir-col" data-col="' + c.id + '" style="animation-delay:' + Math.min(k * 40, 400) + 'ms">' + portadaColeccion(c) +
    '<b>' + esc(c.nombre) + '</b><span class="sub">' + nLibros(c.items.length) + (c.origen === 'kindle' ? ' · ' + c.items.filter(x => x.libro).length + ' aquí' : '') + '</span></div>';
}

function pintarBiblio() {
  let v = $('#biblio');
  if (!v) {
    v = document.createElement('section');
    v.id = 'biblio'; v.className = 'vista';
    $('#app').appendChild(v);
    v.addEventListener('click', clicBiblio);
    // Mantener presionado un libro abre sus opciones (como en el iPhone)
    let reloj = null, x0 = 0, y0 = 0;
    v.addEventListener('touchstart', e => {
      const t = e.target.closest('.libro[data-id]'); if (!t || e.target.closest('.mas')) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
      reloj = setTimeout(() => { reloj = null; suprimirClic = true; vibrar(); t.classList.add('presionado'); setTimeout(() => t.classList.remove('presionado'), 300); menuLibro(t.dataset.id); }, 480);
    }, { passive: true });
    v.addEventListener('touchmove', e => { if (reloj && (Math.abs(e.touches[0].clientX - x0) > 8 || Math.abs(e.touches[0].clientY - y0) > 8)) { clearTimeout(reloj); reloj = null; } }, { passive: true });
    v.addEventListener('touchend', () => { if (reloj) { clearTimeout(reloj); reloj = null; } });
    v.addEventListener('contextmenu', e => { if (e.target.closest('.libro')) e.preventDefault(); });
  }
  const con = L && (est.sonando || est.cargado === L.meta.id);
  const titulo = pestana === 'inicio' ? 'Inicio' : estante.abierta ? ((todasColecciones().find(c => c.id === estante.abierta) || {}).nombre || 'Biblioteca') : 'Biblioteca';
  let h = '<header class="cab" id="cab-b"><span class="chico">' + esc(titulo) + '</span><div class="cab-der">' + (hayQR() ? '<button class="qr-mini" data-a="qr" aria-label="Leer QR de la pantalla">' + ico('qr') + '</button>' : '') + '<button class="redondo" data-a="ajustes" aria-label="Ajustes">' + ico('ajustes') + '</button></div></header>';
  h += '<div class="desliza" id="sc-b">' + (pestana === 'inicio' ? htmlInicio() : htmlBiblioteca()) + '</div>';
  h += '<button class="fab" data-a="importar" aria-label="Agregar libro">' + ico('mas') + '</button>';
  if (con) h += miniHtml();
  h += '<nav class="pestanas"><button data-a="pestana" data-v="inicio" aria-pressed="' + (pestana === 'inicio') + '">' + ico('inicioCasa') + '<span>Inicio</span></button>' +
    '<button data-a="pestana" data-v="biblioteca" aria-pressed="' + (pestana === 'biblioteca') + '">' + ico('estante') + '<span>Biblioteca</span></button></nav>';
  v.className = 'vista' + (con ? ' con-mini' : '') + (vista === 'lector' ? ' atras' : '');
  const scAnt = $('#sc-b') ? $('#sc-b').scrollTop : 0;
  v.innerHTML = h;
  const sc = $('#sc-b'); sc.scrollTop = scAnt;
  const cab = $('#cab-b');
  sc.addEventListener('scroll', () => cab.classList.toggle('solida', sc.scrollTop > 36), { passive: true });
  cab.classList.toggle('solida', sc.scrollTop > 36);
}

function miniHtml() {
  const cap = capituloDe(est.i);
  return '<div class="mini' + (est.sonando ? '' : ' pausa') + '" id="mini" role="button" data-a="abrir" data-id="' + L.meta.id + '">' + portadaHtml(L.meta) +
    '<div class="info"><b>' + esc(L.meta.titulo) + '</b><span>' + esc(cap ? cap.t : Math.round(est.i / Math.max(1, L.ors.length - 1) * 100) + ' %') + '</span></div>' +
    '<span class="ondas"><i></i><i></i><i></i></span>' +
    '<button class="boton-play" data-a="play-libro" data-id="' + L.meta.id + '" aria-label="' + (est.sonando ? 'Pausar' : 'Escuchar') + '">' + ico(est.sonando ? 'pausa' : 'play') + '</button></div>';
}

// Lector de QRs de la pantalla (solo en la app nativa de iPhone).
function hayQR() { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.isPluginAvailable('QR')); } catch (e) { return false; } }

function irArriba() { const sc = $('#sc-b'); if (sc) sc.scrollTop = 0; }
async function clicBiblio(e) {
  if (suprimirClic) { suprimirClic = false; e.preventDefault(); return; }
  const el = e.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id;
  if (a === 'menu-libro') { e.stopPropagation(); menuLibro(id); return; }
  if (a === 'importar') { $('#archivo').value = ''; $('#archivo').click(); }
  else if (a === 'abrir') abrirLector(id);
  else if (a === 'ajustes') hojaAjustes();
  else if (a === 'qr') { vibrar(); try { window.Capacitor.Plugins.QR.abrir(); } catch (e) { /* solo en la app nativa */ } }
  else if (a === 'pestana') { if (pestana === el.dataset.v && estante.abierta) estante.abierta = null; pestana = el.dataset.v; vibrar(); pintarBiblio(); irArriba(); }
  else if (a === 'ir-colecciones') { pestana = 'biblioteca'; estante.modo = 'colecciones'; estante.abierta = null; pintarBiblio(); irArriba(); }
  else if (a === 'ir-todos') { pestana = 'biblioteca'; estante.modo = 'todos'; estante.abierta = null; pintarBiblio(); irArriba(); }
  else if (a === 'abrir-col') { pestana = 'biblioteca'; estante.abierta = el.dataset.col; pintarBiblio(); irArriba(); }
  else if (a === 'cerrar-col') { estante.abierta = null; pintarBiblio(); irArriba(); }
  else if (a === 'modo-est') { moverSegmento(el); estante.modo = el.dataset.v; setTimeout(pintarBiblio, 220); }
  else if (a === 'filtro') { estante.filtro = el.dataset.v; pintarBiblio(); }
  else if (a === 'orden') { estante.orden = el.dataset.v; pintarBiblio(); }
  else if (a === 'nueva-col') hojaNuevaColeccion();
  else if (a === 'editar-col') hojaEditarColeccion(el.dataset.col);
  else if (a === 'bajar-kindle') bajarDelKindle(el.dataset.archivo, el);
  else if (a === 'no-subido') toast('Ese libro está en tu Kindle pero todavía no lo sube. En el Kindle usa «Mi Lector › Sincronizar».');
  else if (a === 'play-libro') {
    e.stopPropagation(); vibrar();
    if (!L || L.meta.id !== id) await cargarLibro(id);
    await alternar();
    pintarBiblio();
  }
}

async function bajarDelKindle(archivo, el) {
  if (!Sync.conectado()) { toast('Conecta tu servidor en Ajustes'); return; }
  if (el) el.classList.add('bajando');
  try {
    const bytes = await Sync.bajarLibro(archivo, 'kindle');
    const dato = datoKindle(archivo);
    const m = await importarUno(new File([bytes], archivo), { nube: true, kindle: true, porcentaje: dato && dato.estado !== 'complete' ? +dato.porcentaje || 0 : 0 });
    if (m) {
      if (dato && dato.estado === 'complete') { m.terminado = true; await DB.guardarLibro(m); }
      pintarBiblio(); abrirLector(m.id);
    }
  } catch (e) { toast('No pude bajar ese libro. Revisa tu conexión.'); }
  if (el) el.classList.remove('bajando');
}

function hojaNuevaColeccion(alCrear) {
  const h = hoja({ titulo: 'Nueva colección', cuerpo: '<div class="campos"><input id="col-n" placeholder="Nombre (por ejemplo «Maestría»)" maxlength="60"></div>' +
    '<button class="boton" data-a="crear" style="width:100%;justify-content:center;margin-top:12px">Crear</button>', alAccion: (a, el, hh) => {
    if (a !== 'crear') return;
    const n = hh.el.querySelector('#col-n').value.trim();
    if (!n) return;
    const c = { id: 'c' + Date.now().toString(36), nombre: n, libros: [], creado: Date.now() };
    colecciones.push(c); guardarColecciones(); hh.cerrar(); pintarBiblio();
    if (alCrear) alCrear(c);
  } });
  setTimeout(() => { const i = h.el.querySelector('#col-n'); if (i) i.focus(); }, 450);
}
function hojaEditarColeccion(id) {
  const c = colecciones.find(x => x.id === id); if (!c) return;
  let confirmar = false;
  hoja({ titulo: 'Editar colección', cuerpo: '<div class="campos"><input id="col-n" value="' + esc(c.nombre) + '" maxlength="60"></div>' +
    '<button class="boton" data-a="guardar" style="width:100%;justify-content:center;margin:12px 0">Guardar</button>' +
    '<button class="fila peligro" data-a="borrar">' + ico('basura') + '<div class="txt"><b id="bc">Borrar colección</b><span>Los libros no se borran</span></div></button>', alAccion: (a, el, hh) => {
    if (a === 'guardar') { const n = hh.el.querySelector('#col-n').value.trim(); if (n) { c.nombre = n; guardarColecciones(); hh.cerrar(); pintarBiblio(); } }
    if (a === 'borrar') {
      if (!confirmar) { confirmar = true; hh.el.querySelector('#bc').textContent = 'Toca otra vez para borrarla'; return; }
      colecciones = colecciones.filter(x => x.id !== id); guardarColecciones(); estante.abierta = null; hh.cerrar(); pintarBiblio();
    }
  } });
}
function hojaColeccionesDe(b) {
  const pintar = () => '<div class="lista">' + colecciones.map(c => '<button class="fila' + (c.libros.includes(b.id) ? ' sel' : '') + '" data-a="t" data-v="' + c.id + '"><div class="txt"><b>' + esc(c.nombre) + '</b><span>' + nLibros(c.libros.length) + '</span></div><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></button>').join('') +
    '<button class="fila" data-a="nueva">' + ico('mas') + '<div class="txt"><b>Nueva colección</b></div></button></div>';
  hoja({ titulo: 'Agregar a colección', cuerpo: pintar(), alAccion: (a, el, h) => {
    if (a === 't') {
      const c = colecciones.find(x => x.id === el.dataset.v); if (!c) return;
      if (c.libros.includes(b.id)) c.libros = c.libros.filter(x => x !== b.id); else c.libros.push(b.id);
      guardarColecciones(); el.classList.toggle('sel'); vibrar(); pintarBiblio();
    }
    if (a === 'nueva') { h.cerrar(); hojaNuevaColeccion(c => { c.libros.push(b.id); guardarColecciones(); pintarBiblio(); toast('Agregado a ' + c.nombre); }); }
  } });
}
function hojaEditarLibro(b) {
  hoja({ titulo: 'Editar datos', cuerpo: '<div class="campos"><input id="ed-t" value="' + esc(b.titulo) + '" placeholder="Título"><input id="ed-a" value="' + esc(b.autor || '') + '" placeholder="Autor"></div>' +
    '<button class="boton" data-a="guardar" style="width:100%;justify-content:center;margin-top:12px">Guardar</button>', alAccion: async (a, el, h) => {
    if (a !== 'guardar') return;
    const t = h.el.querySelector('#ed-t').value.trim(), au = h.el.querySelector('#ed-a').value.trim();
    if (t) b.titulo = t; b.autor = au;
    await DB.guardarLibro(b); h.cerrar(); pintarBiblio(); toast('Guardado');
  } });
}

// ---------- Importar ----------
$('#archivo').addEventListener('change', async e => {
  const archivos = Array.from(e.target.files || []);
  for (const f of archivos) await importarUno(f);
});

async function importarUno(f, op = {}) {
  const h = hoja({
    titulo: 'Agregando libro', fija: true,
    cuerpo: '<div class="progreso-imp"><svg class="libro-gira ico" viewBox="0 0 24 24">' + IC.libro + '</svg><p style="text-align:center;color:var(--texto);font-weight:600;margin-top:8px">' + esc(f.name) + '</p>' +
      '<div class="barra"><i id="imp-b" style="width:2%"></i></div><p id="imp-t">Abriendo…</p></div>'
  });
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const r = await importar(f, (x, msg) => { const b = $('#imp-b'), t = $('#imp-t'); if (b) b.style.width = Math.round(x * 100) + '%'; if (t) t.textContent = msg; });
    const { ors } = dividir(r.parrafos);
    if (!ors.length) throw new Error('vacio');
    const total = ors.reduce((s, o) => s + o.t.length, 0);
    const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const meta = { id, titulo: r.titulo, autor: r.autor || '', tipo: r.tipo, idioma: r.idioma, portada: r.portada || '', creado: Date.now(), abierto: 0,
      total, nOr: ors.length, paginas: r.paginas || 0, pos: { i: 0, t: 0, c: 0 }, pct: 0, nuevo: true,
      md5: r.md5, md5Nombre: r.md5Nombre, archivo: r.archivo, subido: !!op.nube, deKindle: !!op.kindle };
    // Si viene del Kindle, empieza donde vas allá (por porcentaje) en lugar de en 0 %.
    if (op.porcentaje > 0 && op.porcentaje < 1) {
      const i = indicePorPorcentaje(ors, op.porcentaje);
      let c = 0; for (let k = 0; k < i; k++) c += ors[k].t.length;
      meta.pos = { i, t: 0, c }; meta.pct = op.porcentaje;
    }
    await DB.guardarNuevo(meta, { id, parrafos: r.parrafos, capitulos: r.capitulos }, bytes.buffer);
    libros.push(meta);
    h.cerrar();
    pintarBiblio();
    toast((op.nube ? 'Llegó de tu nube: ' : 'Listo: ') + meta.titulo + ' · en ' + nombreIdioma(meta.idioma).toLowerCase() + ' · ' + tiempo(total / LPS) + ' de audio');
    if (!op.nube && Sync.conectado() && Sync.cfg.libros) subirLibro(meta, bytes);
    return meta;
  } catch (err) {
    console.error(err);
    const m = err && err.message;
    const msj = m === 'escaneado' ? 'Este PDF está hecho de fotos (escaneado), así que no trae texto que se pueda leer en voz alta.'
      : m === 'formato' ? 'Solo puedo abrir archivos PDF, EPUB o TXT. Si el EPUB tiene candado (DRM), tampoco se puede abrir.'
      : m === 'vacio' ? 'El archivo no trae texto para leer.'
      : 'No pude leer este archivo. Puede estar dañado o protegido con contraseña.';
    if (op.nube) { h.cerrar(); marcarIgnorado(f.name, true); toast('No pude abrir ' + f.name + ' (de tu nube)'); return null; }
    h.poner('<div class="progreso-imp"><p style="color:var(--texto);font-size:16px;line-height:1.5;margin-bottom:18px">' + esc(msj) + '</p><button class="boton" data-a="cerrar" style="width:100%;justify-content:center">Entendido</button></div>');
    h.fija = false;
  }
}

// ---------- Libros en tu servidor (para pasarlos al Kindle y traerlos de él) ----------
const LLAVE_IGN = 'milector.ignorados';
function ignorados() { try { return new Set(JSON.parse(localStorage.getItem(LLAVE_IGN)) || []); } catch (e) { return new Set(); } }
function marcarIgnorado(nombre, si) {
  const s = ignorados(); if (si) s.add(nombre); else s.delete(nombre);
  try { localStorage.setItem(LLAVE_IGN, JSON.stringify([...s])); } catch (e) { /* lleno */ }
}
async function subirLibro(meta, bytes) {
  try {
    if (!bytes) { const a = await DB.archivo(meta.id); if (!a || !a.datos) return false; bytes = new Uint8Array(a.datos); }
    await Sync.subirLibro(meta.archivo, bytes);
    meta.subido = true; await DB.guardarLibro(meta);
    return true;
  } catch (e) { return false; }
}
let sincronizandoBib = false, ultimaBib = 0;
async function sincronizarBiblioteca(manual) {
  if (sincronizandoBib || !Sync.conectado() || !Sync.cfg.libros) { if (manual && !Sync.conectado()) toast('Primero conecta tu servidor en Ajustes'); return; }
  if (!manual && Date.now() - ultimaBib < 120000) return;
  sincronizandoBib = true; ultimaBib = Date.now();
  let subidos = 0, bajados = 0;
  try {
    const remotos = await Sync.listarLibros();
    try {
      nubeKindle = await Sync.listarLibros('kindle'); guardarJSON(LLAVE_NUBE_K, nubeKindle);
      const k = limpiarKindle(await Sync.leerJSON('.milector/colecciones.json'));
      if (k) {
        kindle = k; guardarJSON(LLAVE_KINDLE, kindle);
        // Lo que en el Kindle está terminado, aquí también
        (k.colecciones || []).concat([{ libros: k.terminados || [] }]).forEach(c => (c.libros || []).forEach(x => {
          const b = libroPorArchivo(x.archivo);
          if (b && x.estado === 'complete' && !b.terminado) { b.terminado = true; DB.guardarLibro(b).catch(() => {}); }
        }));
      }
    } catch (e) { /* todavía no hay nada del Kindle */ }
    const enNube = new Set(remotos.map(r => r.nombre).concat(nubeKindle.map(r => r.nombre)));
    for (const b of libros) {
      if (b.deKindle) continue;
      if (b.archivo && !enNube.has(b.archivo) && (!b.subido || manual)) { if (await subirLibro(b)) subidos++; }
      else if (b.archivo && enNube.has(b.archivo) && !b.subido) { b.subido = true; DB.guardarLibro(b).catch(() => {}); }
    }
    const aqui = new Set(libros.map(b => b.archivo).filter(Boolean)), ign = ignorados();
    const nuevos = remotos.filter(r => /\.(pdf|epub|txt)$/i.test(r.nombre) && !aqui.has(r.nombre) && !ign.has(r.nombre));
    for (const r of nuevos) {
      const bytes = await Sync.bajarLibro(r.nombre);
      if (await importarUno(new File([bytes], r.nombre), { nube: true })) bajados++;
    }
    pintarBiblio();
    if (manual) toast(bajados || subidos ? (bajados ? bajados + (bajados === 1 ? ' libro nuevo' : ' libros nuevos') : '') + (bajados && subidos ? ' · ' : '') + (subidos ? subidos + ' subido' + (subidos === 1 ? '' : 's') : '') : 'Tu biblioteca ya está al día');
    else if (subidos) toast(subidos === 1 ? 'Subí 1 libro a tu servidor' : 'Subí ' + subidos + ' libros a tu servidor');
  } catch (e) {
    console.error(e);
    if (manual) toast(e.message === 'clave' ? 'Revisa tu usuario y contraseña en Ajustes' : e.message === 'red' || e.message === 'servidor' || /network|conex|timed out|offline/i.test(e.message || '') ? 'No pude conectarme con tu servidor' : 'Algo falló al sincronizar: ' + (e.message || e));
  } finally { sincronizandoBib = false; }
}

// ---------- Libro ----------
async function cargarLibro(id) {
  if (L && L.meta.id === id) return L;
  const meta = libros.find(b => b.id === id);
  const t = await DB.texto(id);
  if (!meta || !t) throw new Error('sin libro');
  const { ors, primera } = dividir(t.parrafos);
  const acum = new Array(ors.length); let c = 0;
  ors.forEach((o, k) => { acum[k] = c; c += o.t.length; });
  const ultimo = Math.max(0, ors.length - 1);
  const caps = (t.capitulos || []).map(x => ({ t: x.t, n: x.n || 0, i: Math.min(primera[x.p] != null ? primera[x.p] : 0, ultimo) }))
    .filter((x, k, arr) => k === 0 || x.i !== arr[k - 1].i || x.t !== arr[k - 1].t);
  L = { meta, par: t.parrafos, ors, primera, acum, total: c, caps, nb: Math.ceil(t.parrafos.length / BL), partes: {}, cuenta: {}, usados: [], dichos: {}, mapas: {}, voz: {}, usadosVoz: [], tramos: {}, piezas: {} };
  if (A.mezcla) await Promise.all([cargarDiccionarios(), cargarPronunciacion()]);
  calcularPartes();
  let pos = meta.pos || { i: 0, t: 0 };
  try { const pn = await aTiempo(Voz.posicion(id), 3000, null); if (pn && pn.t > (pos.t || 0)) pos = pn; if (pn && pn.enviada != null) meta.enviada = pn.enviada; } catch (e) { /* sin posición nativa */ }
  est.i = Math.min(Math.max(pos.i || 0, 0), ultimo);
  return L;
}

let cargando = null;
function asegurarCargado() {
  const id = L.meta.id;
  if (est.cargado === id) return Promise.resolve();
  if (cargando && cargando.id === id) return cargando.p;
  const p = (async () => {
    const e = await Voz.estado().catch(() => ({}));
    if (e.sonando && e.libro !== id) await Voz.pausar();
    // Oraciones con las que termina un párrafo: ahí la pausa es más larga
    const finPar = [];
    for (let k = 0; k < L.ors.length; k++) if (k + 1 >= L.ors.length || L.ors[k + 1].p !== L.ors[k].p) finPar.push(k);
    await Voz.cargar({ libro: id, oraciones: L.ors.map(o => o.t), titulo: L.meta.titulo, autor: L.meta.autor, portada: L.meta.portada || '', capitulos: L.caps.map(c => ({ t: c.t, i: c.i })),
      partes: Object.keys(L.voz).map(k => ({ i: +k, s: L.voz[k] })),
      dichos: Object.keys(L.dichos).map(k => ({ i: +k, t: L.dichos[k] })),
      piezasIA: Object.keys(L.piezas).map(k => ({ i: +k, p: L.piezas[k] })),
      finPar, idioma: idiomaLibro() });
    await Voz.config(configVoz());
    if (L && L.meta.id === id) { est.cargado = id; await pasarAvance(); }
  })();
  cargando = { id, p };
  const fin = () => { if (cargando && cargando.p === p) cargando = null; };
  p.then(fin, fin);
  return p;
}
// Al abrir un libro se deja todo listo (libro cargado y el audio del arranque hecho) para que el play suene al instante.
async function precargar() {
  if (!L || vista !== 'lector' || est.cargado === L.meta.id) return;
  const id = L.meta.id;
  try {
    const e = await Voz.estado();
    if (e && e.sonando) return;   // está sonando otro libro: no se toca
    await asegurarCargado();
    if (L && L.meta.id === id && !est.sonando && !ocupado) await Voz.saltar(est.i);
  } catch (e) { console.error(e); }
}

let ocupado = false;
async function alternar() {
  if (!L || ocupado) return;
  ocupado = true;
  try {
    if (est.sonando) { est.sonando = false; pintarPlay(); await Voz.pausar(); }
    else {
      const yaCargado = est.cargado === L.meta.id;
      await asegurarCargado();
      est.sonando = true; seguir = true; pintarPlay();
      if (vista === 'lector') { marcar(est.i); }
      // Si ya estaba cargado y en pausa, continúa al instante (el audio ya está hecho); si no, empieza en est.i.
      if (yaCargado) await Voz.continuar(); else await Voz.reproducir(est.i);
    }
  } catch (e) { console.error(e); }
  finally {
    ocupado = false;
    // Lo que diga el motor manda: así el botón nunca se queda al revés.
    try { const e = await Voz.estado(); if (e && e.libro === L.meta.id) { est.sonando = !!e.sonando; pintarPlay(); } } catch (e) { /* sin estado */ }
  }
}

async function irA(i, sonar) {
  if (!L) return;
  est.i = Math.min(Math.max(i, 0), L.ors.length - 1);
  seguir = true;
  marcar(est.i);
  guardarPos(true);
  if (est.cargado === L.meta.id) await Voz.saltar(est.i);
  if (sonar && !est.sonando) await alternar();
  clearTimeout(tSubir); tSubir = setTimeout(() => subirAvance(true), 8000);
}
let tSubir = 0;

let tGuardar = 0;
function guardarPos(ya) {
  if (!L) return;
  const m = L.meta;
  // La hora solo cambia si te moviste: con ella se decide quién va más al día, el iPhone o el Kindle.
  m.pos = { i: est.i, t: m.pos && m.pos.i === est.i && m.pos.t ? m.pos.t : Date.now(), c: L.acum[est.i] || 0 };
  m.pct = L.ors.length > 1 ? est.i / (L.ors.length - 1) : 0;
  m.total = L.total;
  if (ya || Date.now() - tGuardar > 2500) { tGuardar = Date.now(); DB.guardarLibro(m).catch(() => {}); }
}

function capituloDe(i) {
  if (!L || !L.caps.length) return null;
  let r = null;
  for (const c of L.caps) { if (c.i <= i) r = c; else break; }
  return r;
}
const paginaDe = i => (L && L.ors[i] && L.par[L.ors[i].p].pg) || 0;

// ---------- Sincronización con KOReader ----------
const sincronizable = m => !!(m && Sync.conectado() && Sync.documento(m) && (m.tipo === 'pdf' || m.tipo === 'epub'));
// Cómo escribe KOReader la posición: número de página en PDF, "xpointer" en EPUB.
function progresoKO(i) {
  const par = L.par[L.ors[i].p];
  if (L.meta.tipo === 'pdf') return par.pg ? String(par.pg) : null;
  if (!par.x) return null;
  const k = par.x.indexOf(':');
  const ruta = par.x.slice(k + 1);
  return '/body/DocFragment[' + par.x.slice(0, k) + ']/body' + (ruta ? '/' + ruta : '');
}
const normRuta = r => r.replace(/\[1\]/g, '');
function indiceDeKO(r) {
  const n = L.ors.length - 1;
  const porPct = () => Math.round(Math.min(1, Math.max(0, +r.percentage || 0)) * n);
  if (L.meta.tipo === 'pdf') {
    const pg = parseInt(r.progress, 10);
    if (!pg) return porPct();
    const k = L.par.findIndex(p => p.pg >= pg);
    return k < 0 ? n : Math.min(L.primera[k], n);
  }
  const m = /DocFragment\[(\d+)\]\/body(\/.*)?$/.exec(String(r.progress).replace(/\/text\(\).*$/, '').replace(/\.\d+$/, ''));
  if (!m) return porPct();
  const frag = m[1] + ':', meta = normRuta(m[2] ? m[2].slice(1) : '');
  let exacto = -1, hijo = -1, padre = -1, primero = -1;
  L.par.forEach((p, k) => {
    if (!p.x || !p.x.startsWith(frag)) return;
    const ru = normRuta(p.x.slice(frag.length));
    if (primero < 0) primero = k;
    if (ru === meta && exacto < 0) exacto = k;
    else if (hijo < 0 && meta && ru.startsWith(meta + '/')) hijo = k;
    else if (meta.startsWith(ru + '/') || (!ru && meta)) padre = k;
  });
  const k = exacto >= 0 ? exacto : hijo >= 0 ? hijo : padre >= 0 ? padre : primero;
  return k < 0 ? porPct() : Math.min(L.primera[k], n);
}
// % como lo cuenta KOReader (por cantidad de texto, no por número de oraciones)
const pctDe = i => i >= L.ors.length - 1 ? 1 : (L.acum[i] || 0) / Math.max(1, L.total);
// El motor de voz manda el avance por su cuenta mientras lee: con la pantalla bloqueada este código está dormido.
async function pasarAvance() {
  if (!L || !Voz.avance || est.cargado !== L.meta.id) return;
  const m = L.meta, puntos = [];
  if (Sync.cfg.auto && sincronizable(m)) {
    for (let i = 0; i < L.ors.length; i++) {
      if (i && L.ors[i].p === L.ors[i - 1].p) continue;
      const p = progresoKO(i);
      if (p != null) puntos.push({ i, p });
    }
  }
  try {
    await Voz.avance(puntos.length ? { libro: m.id, url: Sync.cfg.servidor.replace(/\/+$/, '') + '/syncs/progress', usuario: Sync.cfg.usuario, clave: Sync.cfg.clave,
      dispositivo: Sync.cfg.dispositivo, documento: Sync.documento(m), puntos } : {});
  } catch (e) { console.error(e); }
}
// m.enviada = última oración que sí llegó al servidor. Si no te has movido de ahí no se vuelve a mandar,
// para no taparle al Kindle un avance más nuevo. encima = true lo manda de todos modos.
let ultimaSubida = 0, avisoClave = false;
async function subirAvance(forzar, encima) {
  if (!L || !Sync.cfg.auto || !sincronizable(L.meta)) return false;
  const m = L.meta, i = est.i, prog = progresoKO(i), pct = pctDe(i);
  if (prog == null || (!encima && m.enviada === i)) return false;
  if (!encima && i === 0 && m.enviada == null) return false; // recién agregado, sin empezar
  if (!forzar && Date.now() - ultimaSubida < 20000) return false;
  ultimaSubida = Date.now();
  try {
    // Lo que se quedó sin mandar hace rato (no había internet): solo si el Kindle no va más al día
    const t = (m.pos && m.pos.t) || 0;
    if (!encima && Date.now() - t > 120000) {
      const r = await Sync.bajar(m);
      if (r && !r.mio && (r.timestamp || 0) * 1000 > t) return false;
    }
    if (!await Sync.subir(m, prog, pct)) return false;
    m.enviada = i;
    DB.guardarLibro(m).catch(() => {});
    return true;
  } catch (e) {
    if (e.message === 'clave' && !avisoClave) { avisoClave = true; toast('Revisa tu cuenta de KOReader en Ajustes'); }
    return false;
  }
}
Voz.on('avance', d => { if (L && L.meta.id === d.libro) L.meta.enviada = d.i; });
setInterval(() => { if (est.sonando && !document.hidden) subirAvance(false); }, 90000);

// Al abrir un libro: si en el Kindle vas en otra parte, ofrece saltar ahí.
async function revisarKindle(manual) {
  if (!L || !sincronizable(L.meta)) { if (manual) toast(L && !Sync.conectado() ? 'Conecta tu cuenta de KOReader en Ajustes' : 'Este libro no se puede sincronizar'); return; }
  const libro = L.meta.id;
  let r;
  try { r = await Sync.bajar(L.meta); } catch (e) { if (manual) toast(e.message === 'clave' ? 'Tu usuario o contraseña de KOReader no funcionan' : 'No hay conexión con el servidor'); return; }
  if (!L || L.meta.id !== libro) return;
  if (!r || r.mio) {
    // KOReader no ha mandado su avance de este libro (pasa si lo empezaste antes de activar la sincronización):
    // se usa el % que el plugin del Kindle reporta en su historial o colecciones.
    const d = datoKindle(L.meta.archivo), local = est.i / Math.max(1, L.ors.length - 1);
    const fechaK = ((kindle && kindle.fecha) || 0) * 1000;
    // Si el Kindle va más adelante, siempre se ofrece (abrir el libro aquí no cuenta como haber leído);
    // si va más atrás, solo si lo del Kindle es más nuevo.
    const adelante = d && d.porcentaje - local > 0.02;
    if (d && d.porcentaje > 0 && d.estado !== 'complete' && Math.abs(d.porcentaje - local) > 0.02 && (manual || adelante || fechaK > ((L.meta.pos && L.meta.pos.t) || 0))) {
      r = { porcentaje: d.porcentaje, device: 'Kindle', timestamp: fechaK / 1000 };
    } else { if (manual) toast(await subirAvance(true, true) ? 'Listo: tu avance quedó guardado para el Kindle' : 'No se pudo guardar el avance: revisa la conexión y que «Sincronizar solo» esté activado'); else subirAvance(true); return; }
  }
  let i = r.porcentaje != null ? indicePorPorcentaje(L.ors, r.porcentaje) : indiceDeKO(r);
  { const d = datoKindle(L.meta.archivo); if (r.porcentaje == null && d && d.porcentaje > 0 && d.estado !== 'complete' && (d.fecha || 0) > (r.timestamp || 0)) { const j = indicePorPorcentaje(L.ors, d.porcentaje); if (j > i + 2) i = j; } }
  if (Math.abs(i - est.i) <= 2) { if (manual) toast('Ya van parejos con el Kindle'); return; }
  if (!manual && i <= est.i + 2 && (r.timestamp || 0) * 1000 < ((L.meta.pos && L.meta.pos.t) || 0)) { subirAvance(true, true); return; }
  const n = Math.max(1, L.ors.length - 1);
  const donde = i2 => { const c = capituloDe(i2), pg = paginaDe(i2); return (c ? c.t : pg ? 'página ' + pg : '') + ' · ' + Math.round(i2 / n * 100) + ' %'; };
  const h = hoja({ titulo: 'Avance en ' + (r.device && r.device !== 'Mi Lector' ? r.device : 'tu Kindle'), cuerpo:
    '<p class="nota" style="margin-top:0;font-size:15px">Allá vas en <b>' + esc(donde(i)) + '</b>.<br>Aquí vas en <b>' + esc(donde(est.i)) + '</b>.</p>' +
    '<p class="nota" style="margin:10px 0 16px">«' + esc(L.ors[i].t.slice(0, 120)) + (L.ors[i].t.length > 120 ? '…' : '') + '»</p>' +
    '<button class="boton" data-a="ir" style="width:100%;justify-content:center;margin-bottom:10px">Ir a donde voy en el Kindle</button>' +
    '<button class="boton sec" data-a="quedar" style="width:100%;justify-content:center">Seguir aquí</button>',
    alAccion: (a, el, hh) => {
      if (a === 'ir') { irA(i); toast('Saltaste a donde vas en el Kindle'); }
      if (a === 'quedar') subirAvance(true, true);
      hh.cerrar();
    } });
  return h;
}

// ---------- Lector ----------
async function abrirLector(id, sinRevisar) {
  try { await cargarLibro(id); } catch (e) { toast('No encontré ese libro'); return; }
  const m = L.meta;
  m.abierto = Date.now(); if (m.nuevo) delete m.nuevo;
  DB.guardarLibro(m).catch(() => {});
  try {
    const e = await Voz.estado();
    if (e.libro === id) { est.cargado = id; est.i = e.i; est.sonando = !!e.sonando; est.fin = e.fin || 0; est.pararEn = e.pararEn != null ? e.pararEn : null; }
  } catch (e) { /* sin estado */ }
  vista = 'lector'; seguir = true;
  let v = $('#lector');
  if (v) v.remove();
  v = document.createElement('section');
  v.id = 'lector';
  v.className = 'vista lector entra tema-' + A.tema + (est.sonando ? ' sonando' : '');
  v.innerHTML =
    '<header class="lec-cab"><button class="redondo" data-a="volver" aria-label="Biblioteca">' + ico('atras') + '</button>' +
    '<div class="t"><b>' + esc(m.titulo) + '</b><span id="lec-cap"></span></div>' +
    '<button class="redondo" data-a="indice" aria-label="Índice">' + ico('indice') + '</button><button class="redondo aa" data-a="texto" aria-label="Letra y colores">Aa</button></header>' +
    '<div class="lec-scroll" id="ls"><article class="texto' + (A.fuente === 'sans' ? ' sans' : '') + '" id="art" lang="' + esc(m.idioma || 'es') + '"></article></div>' +
    '<button class="volver-lectura" id="volver" data-a="seguir">' + ico('abajo') + 'Volver a donde va</button>' +
    '<footer class="reproductor" id="rep">' +
    '<input type="range" class="rango" id="prog" min="0" max="' + Math.max(1, L.ors.length - 1) + '" value="' + est.i + '" aria-label="Avance del libro">' +
    '<div class="tiempos"><span id="t-izq"></span><span id="t-der"></span></div>' +
    '<div class="controles"><button class="salto" data-a="ant" aria-label="Párrafo anterior">' + ico('antes') + '</button>' +
    '<button class="play-grande" data-a="play" aria-label="Escuchar o pausar">' + ico('play', 'i-play') + ico('pausa', 'i-pausa') + '</button>' +
    '<button class="salto" data-a="sig" aria-label="Párrafo siguiente">' + ico('despues') + '</button></div>' +
    '<div class="chips"><button class="chip" data-a="vel" id="c-vel"></button><button class="chip" data-a="voz" id="c-voz"></button><button class="chip" data-a="dormir" id="c-dormir"></button></div>' +
    '</footer>';
  $('#app').appendChild(v);
  setTimeout(() => v.classList.remove('entra'), 500);
  $('#biblio').classList.add('atras');
  aplicarTexto();
  pintarAlrededor(est.i);
  marcar(est.i, true);
  pintarChips();
  v.addEventListener('click', clicLector);
  const sc = $('#ls');
  ['touchstart', 'wheel', 'mousedown'].forEach(ev => sc.addEventListener(ev, () => { usuario = true; }, { passive: true }));
  sc.addEventListener('scroll', alDesplazar, { passive: true });
  const prog = $('#prog');
  prog.addEventListener('input', () => {
    const i = +prog.value; pintarRango();
    const c = capituloDe(i), pg = paginaDe(i);
    $('#lec-cap').textContent = c ? c.t : pg ? 'Página ' + pg : Math.round(i / Math.max(1, L.ors.length - 1) * 100) + ' %';
    $('#t-izq').textContent = Math.round(i / Math.max(1, L.ors.length - 1) * 100) + ' %';
  });
  prog.addEventListener('change', () => irA(+prog.value));
  if (Sync.cfg.auto && !sinRevisar) setTimeout(() => revisarKindle(false), 600);
  setTimeout(precargar, 700);
}

function cerrarLector() {
  const v = $('#lector'); if (!v) return;
  subirAvance(true);
  vista = 'biblio';
  v.classList.add('fuera');
  $('#biblio').classList.remove('atras');
  setTimeout(() => v.remove(), 460);
  pintarBiblio();
}

function aplicarTexto() {
  const art = $('#art'); if (!art) return;
  art.style.setProperty('--letra', A.letra + 'px');
  art.style.setProperty('--inter', A.inter);
  art.classList.toggle('sans', A.fuente === 'sans');
  const v = $('#lector');
  v.className = v.className.replace(/\btema-\w+/, 'tema-' + A.tema);
  document.querySelector('meta[name=theme-color]').setAttribute('content', { oscuro: '#14120F', sepia: '#F3EAD7', claro: '#FBFAF7', negro: '#000000' }[A.tema]);
}

// Pinta el texto por bloques: solo lo que está cerca de donde vas, para que los libros grandes no traben el teléfono.
let bMin = 0, bMax = -1;
function htmlBloque(b) {
  const ini = b * BL, fin = Math.min(L.par.length, ini + BL);
  let h = '<section data-b="' + b + '">';
  let pgAnt = ini > 0 ? L.par[ini - 1].pg : L.par[0].pg;
  for (let p = ini; p < fin; p++) {
    const par = L.par[p];
    if (L.meta.tipo === 'pdf' && par.pg && par.pg !== pgAnt) h += '<div class="pg">PÁGINA ' + par.pg + '</div>';
    pgAnt = par.pg;
    let k = L.primera[p];
    const s = [];
    while (k < L.ors.length && L.ors[k].p === p) { s.push('<span class="o" data-i="' + k + '">' + htmlOracion(k) + '</span>'); k++; }
    if (s.length) h += '<p' + (par.h ? ' class="h"' : '') + '>' + s.join(' ') + '</p>';
  }
  if (b === L.nb - 1) h += '<div class="fin-libro">' + ico('libro', '') + '<p>Fin del libro</p></div>';
  return h + '</section>';
}
function htmlOracion(k) {
  const t = L.ors[k].t, rs = L.tramos[k];
  if (!rs) return esc(t);
  return rs.map(r => {
    let h = esc(t.slice(r.a, r.b));
    if (r.x) h = '<s>' + h + '</s>';
    if (r.s) h = '<span class="sus">' + h + '</span>';
    if (r.l) h = '<span class="ext" lang="' + r.l + '" data-l="' + r.l.toUpperCase() + '">' + h + '</span>';
    return h;
  }).join('');
}
const bloqueDe = i => Math.floor((L.ors[i] ? L.ors[i].p : 0) / BL);
function pintarAlrededor(i) {
  const b = bloqueDe(i);
  bMin = Math.max(0, b - 1); bMax = Math.min(L.nb - 1, b + 1);
  let h = '';
  for (let k = bMin; k <= bMax; k++) h += htmlBloque(k);
  $('#art').innerHTML = h;
}
function extender() {
  const sc = $('#ls'), art = $('#art'); if (!sc || !art) return;
  if (sc.scrollTop < 1600 && bMin > 0) {
    const h0 = sc.scrollHeight;
    art.insertAdjacentHTML('afterbegin', htmlBloque(--bMin));
    sc.scrollTop += sc.scrollHeight - h0;
    if (bMax - bMin > 8) { art.lastElementChild.remove(); bMax--; }
  }
  if (sc.scrollTop + sc.clientHeight > sc.scrollHeight - 1600 && bMax < L.nb - 1) {
    art.insertAdjacentHTML('beforeend', htmlBloque(++bMax));
    if (bMax - bMin > 8) { const f = art.firstElementChild, hf = f.offsetHeight; f.remove(); bMin++; sc.scrollTop -= hf; }
  }
}
function spanDe(i) { return $('#art') && $('#art').querySelector('.o[data-i="' + i + '"]'); }
function visible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.bottom > 80 && r.top < innerHeight - 220;
}
let rafDesp = 0;
function alDesplazar() {
  if (rafDesp) return;
  rafDesp = requestAnimationFrame(() => {
    rafDesp = 0;
    extender();
    if (usuario) {
      seguir = visible(spanDe(est.i));
      $('#volver').classList.toggle('ver', !seguir);
    }
  });
}
function llevar(sp, inmediato) {
  const sc = $('#ls'); if (!sc || !sp) return;
  const r = sp.getBoundingClientRect(), alto = innerHeight;
  if (inmediato || r.top < 110 || r.bottom > alto - 250) {
    usuario = false;
    sc.scrollTo({ top: Math.max(0, sc.scrollTop + r.top - alto * 0.3), behavior: inmediato ? 'auto' : 'smooth' });
    setTimeout(extender, inmediato ? 0 : 450);
  }
}

function marcar(i, inmediato) {
  if (vista !== 'lector' || !$('#art')) return;
  const ant = $('#art').querySelector('.o.actual');
  if (ant) ant.classList.remove('actual');
  try { if (window.CSS && CSS.highlights) CSS.highlights.delete('palabra'); } catch (e) { /* sin resaltado por palabra */ }
  let sp = spanDe(i);
  if (!sp && seguir) { pintarAlrededor(i); sp = spanDe(i); inmediato = true; }
  if (sp) { sp.classList.add('actual'); if (seguir) llevar(sp, inmediato); }
  $('#volver').classList.toggle('ver', !seguir);
  pintarProgreso();
}

function palabra(d) {
  if (vista !== 'lector' || d.i !== est.i || !window.Highlight || !window.CSS || !CSS.highlights) return;
  const sp = spanDe(d.i); if (!sp) return;
  const v = posicionVista(d.i, d.ini, d.len);
  const a = puntoEn(sp, v.ini), b = puntoEn(sp, v.ini + Math.max(v.len, 1));
  if (!a || !b) return;
  try { const r = new Range(); r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]); CSS.highlights.set('palabra', new Highlight(r)); } catch (e) { /* rango fuera */ }
}

function puntoEn(sp, off) {
  const w = document.createTreeWalker(sp, NodeFilter.SHOW_TEXT);
  let n, acc = 0, ult = null;
  while ((n = w.nextNode())) { if (off <= acc + n.length) return [n, off - acc]; acc += n.length; ult = n; }
  return ult ? [ult, ult.length] : null;
}
function pintarRango() {
  const p = $('#prog'); if (!p) return;
  p.style.setProperty('--p', (+p.value / Math.max(1, +p.max) * 100) + '%');
}
function pintarProgreso() {
  if (!L || !$('#prog')) return;
  const n = Math.max(1, L.ors.length - 1);
  const prog = $('#prog');
  if (document.activeElement !== prog) { prog.value = est.i; pintarRango(); }
  const c = capituloDe(est.i), pg = paginaDe(est.i);
  $('#lec-cap').textContent = c ? c.t : pg ? 'Página ' + pg + ' de ' + (L.meta.paginas || '?') : '';
  $('#t-izq').textContent = Math.round(est.i / n * 100) + ' %';
  $('#t-der').textContent = 'faltan ' + tiempo(restanteDe(L.total, L.acum[est.i] || 0));
}
function pintarPlay() {
  const v = $('#lector'); if (v) v.classList.toggle('sonando', est.sonando);
  const mini = $('#mini');
  if (mini) { mini.classList.toggle('pausa', !est.sonando); const b = mini.querySelector('.boton-play'); if (b) b.innerHTML = ico(est.sonando ? 'pausa' : 'play'); }
  const cb = document.querySelector('.continuar .boton-play');
  if (cb && L && cb.dataset.id === L.meta.id) cb.innerHTML = ico(est.sonando ? 'pausa' : 'play');
}
function pintarChips() {
  if (!$('#c-vel')) return;
  $('#c-vel').innerHTML = ico('vel') + '<span>' + fmtVel(A.vel) + '×</span>';
  const v = vozActual();
  $('#c-voz').innerHTML = ico('voz') + '<span>' + esc(usaIA() ? NOMBRES_IA[vozIAActual()] : v ? v.nombre : 'Voz') + '</span>';
  const activo = est.fin > Date.now() || est.pararEn != null;
  $('#c-dormir').classList.toggle('activo', activo);
  $('#c-dormir').innerHTML = ico('luna') + '<span>' + (est.fin > Date.now() ? Math.ceil((est.fin - Date.now()) / 60000) + ' min' : est.pararEn != null ? 'Fin cap.' : 'Dormir') + '</span>';
}
setInterval(() => { if (vista === 'lector' && est.fin) { if (est.fin < Date.now()) est.fin = 0; pintarChips(); } }, 20000);

function parrafoVecino(dir) {
  const p = L.ors[est.i].p;
  const iniActual = L.primera[p];
  if (dir < 0 && est.i - iniActual > 1) return iniActual; // primero regresa al inicio del párrafo actual
  let q = p + dir;
  while (q >= 0 && q < L.par.length && (L.primera[q] >= L.ors.length || L.ors[L.primera[q]].p !== q)) q += dir;
  if (q < 0) return 0;
  if (q >= L.par.length) return L.ors.length - 1;
  return L.primera[q];
}

async function clicLector(e) {
  const el = e.target.closest('[data-a]');
  if (!el) {
    const o = e.target.closest('.o');
    const sel = window.getSelection && String(window.getSelection());
    if (o && !sel) { vibrar(); irA(+o.dataset.i); }
    else if (!o && e.target.closest('.lec-scroll')) $('#lector').classList.toggle('inmersivo');
    return;
  }
  const a = el.dataset.a;
  if (a === 'volver') cerrarLector();
  else if (a === 'play') { vibrar(); await alternar(); }
  else if (a === 'ant' || a === 'sig') { vibrar(); irA(parrafoVecino(a === 'ant' ? -1 : 1)); }
  else if (a === 'seguir') { seguir = true; usuario = false; const sp = spanDe(est.i); if (sp) llevar(sp); else marcar(est.i, true); $('#volver').classList.remove('ver'); }
  else if (a === 'vel') hojaVelocidad();
  else if (a === 'voz') hojaVoz();
  else if (a === 'dormir') hojaDormir();
  else if (a === 'indice') hojaIndice();
  else if (a === 'texto') hojaTexto();
}

// ---------- Eventos de la voz ----------
Voz.on('oracion', d => {
  if (!L || (est.cargado && est.cargado !== L.meta.id)) return;
  est.i = d.i;
  marcar(d.i);
  guardarPos(false);
  const mini = $('#mini');
  if (mini) { const c = capituloDe(est.i); mini.querySelector('.info span').textContent = c ? c.t : Math.round(est.i / Math.max(1, L.ors.length - 1) * 100) + ' %'; }
});
Voz.on('palabra', palabra);
Voz.on('ia', d => {
  if (d.error) { ia.descargando = false; toast('Se cortó la descarga de las voces. Inténtalo otra vez con Wi-Fi.'); }
  else { ia.descargando = !d.listo; ia.hecho = d.hecho || 0; ia.total = d.total || ia.total; if (d.listo) { ia.instalado = true; toast('¡Listas las voces de IA!'); if (L && est.cargado === L.meta.id) Voz.config(configVoz()); pintarChips(); } }
  document.querySelectorAll('[data-ia-barra]').forEach(b => { b.style.width = Math.round(ia.hecho / Math.max(1, ia.total) * 100) + '%'; });
  document.querySelectorAll('[data-ia-texto]').forEach(t => { t.textContent = ia.instalado ? 'Listo' : Math.round(ia.hecho / 1048576) + ' de ' + Math.round(ia.total / 1048576) + ' MB'; });
  if (d.listo || d.error) document.querySelectorAll('[data-ia-refrescar]').forEach(x => x.dispatchEvent(new Event('refrescar', { bubbles: true })));
});
Voz.on('estado', d => {
  est.sonando = !!d.sonando;
  if (d.i != null && L && est.cargado === L.meta.id) est.i = d.i;
  pintarPlay();
  if (!est.sonando) { guardarPos(true); subirAvance(true); }
  if (d.terminado) { toast('¡Terminaste el libro!'); if (vista === 'biblio') pintarBiblio(); }
  if (vista === 'biblio' && !$('#mini') && est.sonando) pintarBiblio();
});
Voz.on('temporizador', () => { est.fin = 0; est.pararEn = null; pintarChips(); toast('Temporizador: lectura en pausa'); });

document.addEventListener('visibilitychange', async () => {
  if (!document.hidden) setTimeout(() => sincronizarBiblioteca(false), 800);
  if (document.hidden || !L) { if (L) { guardarPos(true); subirAvance(true); } return; }
  try {
    const e = await Voz.estado();
    if (e.libro === L.meta.id) {
      est.i = e.i; est.sonando = !!e.sonando; est.fin = e.fin || 0; est.pararEn = e.pararEn != null ? e.pararEn : null;
      if (e.enviada != null) L.meta.enviada = e.enviada;
      if (e.t && (!L.meta.pos || L.meta.pos.i !== e.i)) L.meta.pos = { i: e.i, t: e.t, c: L.acum[e.i] || 0 };
      seguir = true; marcar(est.i, true); pintarPlay(); pintarChips(); guardarPos(true);
      subirAvance(true);
      if (vista === 'biblio') pintarBiblio();
    }
  } catch (err) { /* sin estado */ }
});

// ---------- Hojas ----------
function hoja({ titulo, cuerpo, alAccion, fija, listo }) {
  const velo = document.createElement('div'); velo.className = 'velo';
  const h = document.createElement('div'); h.className = 'hoja'; h.setAttribute('role', 'dialog');
  h.innerHTML = '<div class="asa"></div><div class="h-cab"><h3>' + esc(titulo) + '</h3>' + (listo === false ? '' : fija ? '' : '<button class="listo" data-a="cerrar">Listo</button>') + '</div><div class="h-cuerpo"></div>';
  const cuerpoEl = h.querySelector('.h-cuerpo');
  cuerpoEl.innerHTML = cuerpo;
  $('#hojas').append(velo, h);
  requestAnimationFrame(() => requestAnimationFrame(() => { velo.classList.add('ver'); h.classList.add('ver'); }));
  const obj = {
    el: h, cuerpo: cuerpoEl, fija: !!fija,
    poner(html) { cuerpoEl.innerHTML = html; },
    cerrar() { velo.classList.remove('ver'); h.classList.remove('ver'); setTimeout(() => { velo.remove(); h.remove(); }, 480); }
  };
  velo.addEventListener('click', () => { if (!obj.fija) obj.cerrar(); });
  h.addEventListener('click', e => {
    const el = e.target.closest('[data-a]'); if (!el) return;
    if (el.dataset.a === 'cerrar') { obj.cerrar(); return; }
    if (alAccion) alAccion(el.dataset.a, el, obj);
  });
  // Arrastrar hacia abajo para cerrar
  let y0 = null, dy = 0;
  const asa = h.querySelector('.asa'), cab = h.querySelector('.h-cab');
  [asa, cab].forEach(z => {
    z.addEventListener('touchstart', e => { if (obj.fija) return; y0 = e.touches[0].clientY; dy = 0; h.style.transition = 'none'; }, { passive: true });
    z.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); h.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
    z.addEventListener('touchend', () => { if (y0 == null) return; h.style.transition = ''; h.style.transform = ''; if (dy > 90) obj.cerrar(); y0 = null; });
  });
  return obj;
}

function segmento(opciones, actual, accion) {
  const k = Math.max(0, opciones.findIndex(o => o[0] === actual));
  return '<div class="segmento" style="--n:' + opciones.length + '"><span class="pastilla" style="width:calc((100% - 6px) / ' + opciones.length + ');transform:translateX(' + (k * 100) + '%)"></span>' +
    opciones.map(o => '<button data-a="' + accion + '" data-v="' + o[0] + '" aria-pressed="' + (o[0] === actual) + '">' + o[1] + '</button>').join('') + '</div>';
}
function moverSegmento(btn) {
  const seg = btn.closest('.segmento'); const bs = [...seg.querySelectorAll('button')];
  const k = bs.indexOf(btn);
  bs.forEach(b => b.setAttribute('aria-pressed', b === btn));
  seg.querySelector('.pastilla').style.transform = 'translateX(' + (k * 100) + '%)';
}

// Voz
function hojaVoz() {
  let modo = '';   // '' = voz del libro; 'en', 'fr'… = voz para las palabras en ese idioma
  const filaVoz = (v, sel) => '<div class="fila' + (v.id === sel ? ' sel' : '') + '" role="button" data-a="elegir" data-v="' + esc(v.id) + '">' +
    '<button class="escuchar" data-a="oir" data-v="' + esc(v.id) + '" aria-label="Escuchar">' + ico('bocina') + '</button>' +
    '<div class="txt"><b>' + esc(v.nombre) + '</b><span>' + esc(region(v.idioma)) + '</span></div>' +
    '<span class="insignia q' + v.calidad + '">' + CALIDAD[v.calidad] + '</span><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></div>';
  const listaVoces = idi => {
    let lista = candidatas(idi, A.genero);
    let h = '';
    if (!lista.length) {
      lista = candidatas(idi, null);
      h += '<p class="nota">' + (lista.length ? 'No hay voces de ' + (A.genero === 'f' ? 'mujer' : 'hombre') + ' en ' + nombreIdioma(idi).toLowerCase() + ' en tu iPhone. Estas son las que hay:'
        : 'Tu iPhone no tiene voces en ' + nombreIdioma(idi).toLowerCase() + '. Descárgalas en Ajustes › Accesibilidad › Contenido leído › Voces.') + '</p>';
    }
    return h + '<div class="lista">' + lista.map(v => filaVoz(v, vozPara(idi, A.genero))).join('') + '</div>';
  };
  const expresion = () => {
    const nT = L.nTachados || 0;
    return '<div class="etq" style="margin-top:18px">Texto tachado</div>' + segmento([['avisa', 'Avisar'], ['omite', 'Saltarlo'], ['normal', 'Leer normal']], A.tachado || 'avisa', 'tachado') +
      '<p class="nota" style="margin-top:-6px">' + ({ avisa: 'Antes de lo tachado la voz dice «tachado:», como los lectores de pantalla.', omite: 'Lo tachado no se lee, solo se ve.', normal: 'Lo tachado se lee como el resto.' }[A.tachado || 'avisa']) +
      (nT ? ' Este libro tiene ' + nT + (nT === 1 ? ' oración' : ' oraciones') + ' con tachado.' : ' Este libro no tiene texto tachado (en PDF no lo puedo ver).') + '</p>';
  };
  const pintar = () => {
    if (modo) {
      return '<button class="fila" data-a="modo" data-v="" style="margin-bottom:6px">' + ico('atras') + '<div class="txt"><b>Voz para palabras en ' + nombreIdioma(modo).toLowerCase() + '</b>' +
        '<span>En este libro hay ' + (L.cuenta[modo] || 0) + ' pedazos en ' + nombreIdioma(modo).toLowerCase() + '</span></div></button>' +
        segmento([['f', 'Mujer'], ['m', 'Hombre']], A.genero, 'genero') + listaVoces(modo);
    }
    const idi = idiomaLibro();
    const opciones = IDIOMAS_DETECTABLES.slice();
    if (!opciones.includes(idi)) opciones.push(idi);
    const chipsIdioma = '<div class="etq">Idioma del libro</div><div class="chips-lin">' + opciones.map(k => '<button data-a="idioma" data-v="' + k + '" aria-pressed="' + (k === idi) + '">' + nombreIdioma(k) + '</button>').join('') + '</div>';
    const motorSeg = ia.disponible ? segmento([['ia', 'Voz de IA'], ['iphone', 'Voces del iPhone']], A.motor, 'motor') : '';
    if (ia.disponible && A.motor === 'ia') {
      if (!ia.instalado) return motorSeg + tarjetaIA();
      const ids = A.genero === 'm' ? [5, 6, 7, 8, 9] : [0, 1, 2, 3, 4], sel = vozIAActual();
      return motorSeg + segmento([['f', 'Mujer'], ['m', 'Hombre']], A.genero, 'genero') +
        '<div class="lista">' + ids.map(sid => '<div class="fila' + (sid === sel ? ' sel' : '') + '" role="button" data-a="ia-elegir" data-v="' + sid + '">' +
          '<button class="escuchar" data-a="ia-oir" data-v="' + sid + '" aria-label="Escuchar">' + ico('bocina') + '</button>' +
          '<div class="txt"><b>' + NOMBRES_IA[sid] + '</b><span>Voz de IA · sin internet</span></div>' +
          '<span class="insignia q3">IA</span><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></div>').join('') + '</div>' +
        chipsIdioma + '<div class="etq" style="margin-top:18px">Palabras en otros idiomas</div>' +
        '<button class="fila" data-a="mezcla"><div class="txt"><b>Decirlas con su acento</b><span>' +
        (A.mezcla ? 'Prendido: en un libro en inglés, «Palo Alto» se dice en español' : 'Apagado: todo se lee con el acento del libro, de corrido') + '</span></div>' +
        '<span class="interruptor' + (A.mezcla ? ' on' : '') + '"><i></i></span></button>' +
        '<p class="nota" style="margin-top:-6px">' + (A.mezcla
          ? 'Las palabras o frases en otro idioma las dice esta misma voz con el acento de ese idioma (se ven subrayadas). Si los nombres te suenan raro, apágalo.'
          : 'La voz no cambia de acento: los nombres y frases en otro idioma se leen igual que el resto del libro.') + '</p>' + expresion();
    }
    let h = motorSeg + segmento([['f', 'Mujer'], ['m', 'Hombre']], A.genero, 'genero');
    h += '<div class="etq">Idioma del libro</div><div class="chips-lin">' + opciones.map(k => '<button data-a="idioma" data-v="' + k + '" aria-pressed="' + (k === idi) + '">' + nombreIdioma(k) + '</button>').join('') + '</div>';
    h += listaVoces(idi);
    // Otros idiomas
    const otros = [...new Set(IDIOMAS_DETECTABLES.concat(L.usados || []))].filter(l => l !== idi);
    const resumen = (L.usados || []).filter(l => l !== idi).map(l => L.cuenta[l] + ' en ' + nombreIdioma(l).toLowerCase()).join(' y ');
    h += '<div class="etq" style="margin-top:18px">Palabras en otros idiomas</div>' +
      '<button class="fila" data-a="mezcla"><div class="txt"><b>Pronunciarlas bien</b><span>' +
      (A.mezcla ? (resumen ? 'Encontré ' + resumen : 'No encontré frases en otro idioma') : 'Apagado: todo se lee en ' + nombreIdioma(idi).toLowerCase()) + '</span></div>' +
      '<span class="interruptor' + (A.mezcla ? ' on' : '') + '"><i></i></span></button>';
    if (A.mezcla) h += segmento([['misma', 'Misma voz'], ['voz', 'Voz del idioma']], A.pronuncia, 'pronuncia') +
      '<p class="nota" style="margin-top:-6px">' + (A.pronuncia === 'misma'
        ? (idi === 'es' ? 'La voz del libro las dice bien pronunciadas («weekend» suena «uíkend»). Si no conoce una palabra, la dice la voz de su idioma:' : 'Con la misma voz solo funciona en libros en español; aquí se usa la voz de cada idioma:')
        : 'Las dice una voz de ese idioma, con su acento:') + '</p>';
    if (A.mezcla) h += '<div class="lista">' + otros.map(l => {
      const v = voces.find(x => x.id === vozPara(l, A.genero));
      return '<button class="fila" data-a="modo" data-v="' + l + '"><div class="txt"><b>' + nombreIdioma(l) + '</b><span>' + (v ? esc(v.nombre) + ' · ' + esc(region(v.idioma)) : 'Sin voz instalada') + '</span></div>' +
        '<svg class="ico" viewBox="0 0 24 24" style="transform:rotate(180deg);opacity:.5">' + IC.atras + '</svg></button>';
    }).join('') + '</div>';
    h += expresion();
    h += '<p class="nota">¿Suena muy robótica? En el iPhone ve a <b>Ajustes › Accesibilidad › Contenido leído › Voces</b>, elige el idioma y descarga una voz <b>Mejorada</b> o <b>Premium</b>. Se bajan una sola vez y después funcionan sin internet. Al regresar aquí ya te aparecen.</p>';
    return h;
  };
  const muestra = v => (v.idioma || '').startsWith('en') ? 'Hi, I\'m ' + v.nombre + '. This is how your book will sound.'
    : (v.idioma || '').startsWith('fr') ? 'Bonjour, je suis ' + v.nombre + '. Voici comment sonnera votre livre.'
    : (v.idioma || '').startsWith('pt') ? 'Olá, eu sou ' + v.nombre + '. Assim vai soar o seu livro.' : 'Hola, soy ' + v.nombre + '. Así sonaría tu libro.';
  const aplicar = () => { if (est.cargado === L.meta.id) Voz.config(configVoz()); pintarChips(); };
  const muestraIA = 'Hola, soy tu voz para leer. Así sonaría tu libro, y también puedo decir c\'est la vie.';
  const hv = hoja({
    titulo: 'Voz', cuerpo: pintar(),
    alAccion: async (a, el, h) => {
      if (a === 'genero') {
        moverSegmento(el); A.genero = el.dataset.v;
        if (A.vozIA != null && (A.vozIA < 5) !== (A.genero === 'f')) A.vozIA = A.genero === 'f' ? 0 : 5;
        guardarAj(); aplicar(); setTimeout(() => h.poner(pintar()), 260);
      }
      else if (a === 'motor') { moverSegmento(el); A.motor = el.dataset.v; guardarAj(); aplicar(); setTimeout(() => h.poner(pintar()), 260); }
      else if (a === 'ia-bajar') { ia.descargando = true; Voz.iaDescargar(); h.poner(pintar()); }
      else if (a === 'ia-oir') { Voz.iaProbar({ voz: +el.dataset.v, texto: muestraIA, idioma: idiomaLibro(), vel: A.vel }); }
      else if (a === 'ia-elegir') {
        A.vozIA = +el.dataset.v; guardarAj(); aplicar(); vibrar();
        h.el.querySelectorAll('.fila[data-a=ia-elegir]').forEach(f => f.classList.toggle('sel', f === el));
        if (!est.sonando) Voz.iaProbar({ voz: A.vozIA, texto: muestraIA, idioma: idiomaLibro(), vel: A.vel });
      }
      else if (a === 'modo') { modo = el.dataset.v; h.poner(pintar()); h.cuerpo.scrollTop = 0; }
      else if (a === 'idioma') {
        L.meta.idioma = el.dataset.v; DB.guardarLibro(L.meta).catch(() => {});
        h.poner(pintar());
        await recargarMotor(); aplicar(); h.poner(pintar());
      }
      else if (a === 'mezcla') {
        A.mezcla = !A.mezcla; guardarAj();
        el.querySelector('.interruptor').classList.toggle('on', A.mezcla);
        if (A.mezcla) await Promise.all([cargarDiccionarios(), cargarPronunciacion()]);
        await recargarMotor(); aplicar();
        setTimeout(() => h.poner(pintar()), 250);
      }
      else if (a === 'tachado') { moverSegmento(el); A.tachado = el.dataset.v; guardarAj(); await recargarMotor(); aplicar(); setTimeout(() => h.poner(pintar()), 250); }
      else if (a === 'pronuncia') { moverSegmento(el); A.pronuncia = el.dataset.v; guardarAj(); await recargarMotor(); aplicar(); setTimeout(() => h.poner(pintar()), 250); }
      else if (a === 'oir') { const v = voces.find(x => x.id === el.dataset.v); if (v) Voz.probar({ voz: v.id, texto: muestra(v), vel: A.vel }); }
      else if (a === 'elegir') {
        const v = voces.find(x => x.id === el.dataset.v); if (!v) return;
        const idi = modo || idiomaLibro();
        const g = v.genero === 'f' || v.genero === 'm' ? v.genero : A.genero;
        A.voces[idi + '-' + g] = v.id; if (!modo) A.genero = g; guardarAj(); aplicar();
        h.el.querySelectorAll('.fila[data-a=elegir]').forEach(f => f.classList.toggle('sel', f === el));
        if (!est.sonando) Voz.probar({ voz: v.id, texto: muestra(v), vel: A.vel });
      }
    }
  });
  hv.el.addEventListener('refrescar', () => hv.poner(pintar()));
  // Por si el usuario bajó voces nuevas en Ajustes del iPhone
  Voz.voces().then(v => { if (v && v.length) voces = v; }).catch(() => {});
}

function tarjetaIA() {
  const pct = Math.round(ia.hecho / Math.max(1, ia.total) * 100);
  return '<div class="tarjeta-ia" data-ia-refrescar><div class="ondas-ia"><i></i><i></i><i></i><i></i><i></i></div>' +
    '<b>Voces de IA que suenan como persona</b><p>10 voces (5 de mujer y 5 de hombre). Funcionan <b>sin internet</b> y la misma voz dice bien lo que esté en inglés o francés.</p>' +
    (ia.descargando
      ? '<div class="barra" style="height:6px"><i data-ia-barra style="width:' + pct + '%"></i></div><p class="nota" data-ia-texto style="text-align:center">' + Math.round(ia.hecho / 1048576) + ' de ' + Math.round((ia.total || 145e6) / 1048576) + ' MB</p><p class="nota" style="text-align:center">Puedes seguir usando la app mientras baja.</p>'
      : '<button class="boton" data-a="ia-bajar" style="width:100%;justify-content:center">Descargar voces (145 MB)</button><p class="nota" style="text-align:center">Se bajan una sola vez. Mejor con Wi-Fi.</p>') + '</div>';
}

function hojaPresentarIA() {
  A.avisoIA = true; guardarAj();
  const h = hoja({ titulo: 'Voces nuevas', cuerpo: tarjetaIA() + '<button class="boton sec" data-a="cerrar" style="width:100%;justify-content:center;margin-top:8px">Ahora no</button>', alAccion: (a, el, hh) => {
    if (a === 'ia-bajar') { ia.descargando = true; Voz.iaDescargar(); hh.poner(tarjetaIA() + '<button class="boton sec" data-a="cerrar" style="width:100%;justify-content:center;margin-top:8px">Listo</button>'); }
  } });
  h.el.addEventListener('refrescar', () => { if (ia.instalado) { h.cerrar(); toast('¡Listas las voces de IA! Escoge la tuya en «Voz».'); } });
}

// Velocidad
function hojaVelocidad() {
  const ppm = v => Math.round(165 * v);
  const fmt = fmtVel;
  const pres = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];
  const cuerpo = () => '<div class="valor-grande" id="v-val">' + fmt(A.vel) + '×</div><div class="valor-sub" id="v-sub">unas ' + ppm(A.vel) + ' palabras por minuto</div>' +
    '<div class="pasos"><button class="redondo" data-a="menos">−</button><input type="range" class="rango" id="v-rng" min="0.5" max="3" step="0.05" value="' + A.vel + '"><button class="redondo" data-a="mas">+</button></div>' +
    '<div class="chips-lin" style="justify-content:center">' + pres.map(p => '<button data-a="pre" data-v="' + p + '" aria-pressed="' + (Math.abs(A.vel - p) < 0.01) + '">' + fmt(p) + '×</button>').join('') + '</div>';
  const h = hoja({ titulo: 'Velocidad', cuerpo: cuerpo(), alAccion: (a, el) => {
    if (a === 'pre') poner(+el.dataset.v, true);
    if (a === 'menos') poner(Math.round((A.vel - 0.05) * 100) / 100, true);
    if (a === 'mas') poner(Math.round((A.vel + 0.05) * 100) / 100, true);
  } });
  const rng = h.el.querySelector('#v-rng');
  const pintarR = () => rng.style.setProperty('--p', ((rng.value - 0.5) / 2.5 * 100) + '%');
  let tCfg;
  function poner(v, aplicarYa) {
    v = Math.min(3, Math.max(0.5, v)); A.vel = v; rng.value = v; pintarR();
    h.el.querySelector('#v-val').textContent = fmt(v) + '×';
    h.el.querySelector('#v-sub').textContent = 'unas ' + ppm(v) + ' palabras por minuto';
    h.el.querySelectorAll('[data-a=pre]').forEach(b => b.setAttribute('aria-pressed', Math.abs(+b.dataset.v - v) < 0.01));
    guardarAj(); pintarChips(); pintarProgreso();
    clearTimeout(tCfg); tCfg = setTimeout(() => Voz.config({ vel: A.vel }), aplicarYa ? 150 : 500);
  }
  pintarR();
  rng.addEventListener('input', () => poner(+rng.value, false));
}

// Temporizador para dormir
function hojaDormir() {
  const finCap = () => {
    const sig = L.caps.find(c => c.i > est.i);
    if (sig) return sig.i - 1;
    if (L.caps.length) return L.ors.length - 1;
    const pg = paginaDe(est.i);
    if (pg) { const k = L.ors.findIndex((o, j) => j > est.i && L.par[o.p].pg > pg); return k > 0 ? k - 1 : L.ors.length - 1; }
    return Math.min(L.ors.length - 1, parrafoVecino(1) - 1);
  };
  const nombreFin = L.caps.length ? 'Al terminar el capítulo' : L.meta.tipo === 'pdf' ? 'Al terminar la página' : 'Al terminar el párrafo';
  const ops = [[0, 'Apagado'], [5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos'], [30, '30 minutos'], [45, '45 minutos'], [60, '1 hora'], ['cap', nombreFin]];
  const actual = () => est.pararEn != null ? 'cap' : est.fin > Date.now() ? 'min' : 0;
  const cuerpo = () => (est.fin > Date.now() ? '<p class="nota" style="margin-top:0">Se pausa en <b>' + Math.ceil((est.fin - Date.now()) / 60000) + ' min</b>.</p>' : '') +
    '<div class="lista">' + ops.map(o => {
      const sel = (o[0] === 0 && actual() === 0) || (o[0] === 'cap' && actual() === 'cap');
      return '<button class="fila' + (sel ? ' sel' : '') + '" data-a="t" data-v="' + o[0] + '"><div class="txt"><b>' + o[1] + '</b></div><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></button>';
    }).join('') + '</div>';
  hoja({ titulo: 'Dejar de leer', cuerpo: cuerpo(), alAccion: async (a, el, h) => {
    const v = el.dataset.v;
    await asegurarCargado();
    if (v === 'cap') { const r = await Voz.temporizador({ min: 0, finIndice: finCap() }); est.fin = 0; est.pararEn = finCap(); toast(nombreFin.replace('Al', 'Se pausa al')); }
    else { const min = +v; const r = await Voz.temporizador({ min }); est.fin = (r && r.fin) || (min ? Date.now() + min * 60000 : 0); est.pararEn = null; if (min) toast('Se pausa en ' + (min >= 60 ? '1 hora' : min + ' minutos')); }
    pintarChips(); h.cerrar();
  } });
}

// Índice
function hojaIndice() {
  const c = capituloDe(est.i);
  let cuerpo = '';
  if (L.caps.length) {
    cuerpo = '<div class="lista">' + L.caps.map((x, k) => '<button class="fila n' + Math.min(x.n, 1) + (c === x ? ' sel' : '') + '" data-a="ir" data-v="' + x.i + '"><div class="txt"><b>' + esc(x.t) + '</b></div>' +
      '<span class="num">' + Math.round(x.i / Math.max(1, L.ors.length - 1) * 100) + ' %</span><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></button>').join('') + '</div>';
  } else if (L.meta.tipo === 'pdf') {
    const pgAct = paginaDe(est.i), n = L.meta.paginas || L.par[L.par.length - 1].pg;
    cuerpo = '<div class="busca"><input type="number" inputmode="numeric" id="ir-pg" min="1" max="' + n + '" placeholder="Ir a la página (1 a ' + n + ')"><button class="boton" data-a="ir-pg">Ir</button></div><div class="lista">';
    const vistas = new Set();
    L.par.forEach((p, k) => {
      if (vistas.has(p.pg)) return; vistas.add(p.pg);
      const i = L.primera[k]; if (i >= L.ors.length) return;
      cuerpo += '<button class="fila' + (p.pg === pgAct ? ' sel' : '') + '" data-a="ir" data-v="' + i + '"><div class="txt"><b>Página ' + p.pg + '</b><span>' + esc(L.ors[i].t.slice(0, 70)) + '</span></div><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></button>';
    });
    cuerpo += '</div>';
  } else {
    cuerpo = '<p class="nota" style="margin-top:0">Este libro no trae capítulos. Puedes saltar a una parte:</p><div class="lista">';
    for (let k = 0; k < 20; k++) {
      const i = Math.round(k / 20 * (L.ors.length - 1));
      cuerpo += '<button class="fila' + (est.i >= i && est.i < Math.round((k + 1) / 20 * (L.ors.length - 1)) ? ' sel' : '') + '" data-a="ir" data-v="' + i + '"><div class="txt"><b>' + (k * 5) + ' %</b><span>' + esc(L.ors[i].t.slice(0, 70)) + '</span></div><svg class="ico marca" viewBox="0 0 24 24">' + IC.check + '</svg></button>';
    }
    cuerpo += '</div>';
  }
  const h = hoja({ titulo: 'Índice', cuerpo, alAccion: (a, el, hh) => {
    if (a === 'ir') { irA(+el.dataset.v); hh.cerrar(); }
    if (a === 'ir-pg') {
      const n = +hh.el.querySelector('#ir-pg').value;
      const k = L.par.findIndex(p => p.pg >= n);
      if (k >= 0) { irA(Math.min(L.primera[k], L.ors.length - 1)); hh.cerrar(); } else toast('Esa página no tiene texto');
    }
  } });
  setTimeout(() => { const s = h.el.querySelector('.fila.sel'); if (s) s.scrollIntoView({ block: 'center' }); }, 60);
}

// Letra y colores
function hojaTexto() {
  const cuerpo = '<div class="temas">' + [['oscuro', 'Oscuro'], ['sepia', 'Sepia'], ['claro', 'Claro'], ['negro', 'Negro']].map(t => '<button class="t-' + t[0] + '" data-a="tema" data-v="' + t[0] + '" aria-pressed="' + (A.tema === t[0]) + '" aria-label="' + t[1] + '">Aa</button>').join('') + '</div>' +
    '<div class="etq">Tamaño de letra</div><div class="pasos"><button class="redondo" data-a="letra" data-v="-1" style="font-size:14px">A</button><input type="range" class="rango" id="t-rng" min="14" max="34" step="1" value="' + A.letra + '"><button class="redondo" data-a="letra" data-v="1" style="font-size:21px">A</button></div>' +
    '<div class="etq">Letra</div>' + segmento([['serif', '<span style="font-family:var(--serif)">Con remates</span>'], ['sans', 'Sin remates']], A.fuente, 'fuente') +
    '<div class="etq">Espacio entre líneas</div>' + segmento([['1.45', 'Junto'], ['1.62', 'Normal'], ['1.85', 'Amplio']], String(A.inter), 'inter');
  const h = hoja({ titulo: 'Letra y colores', cuerpo, alAccion: (a, el) => {
    if (a === 'tema') { A.tema = el.dataset.v; h.el.querySelectorAll('[data-a=tema]').forEach(b => b.setAttribute('aria-pressed', b === el)); }
    if (a === 'letra') { A.letra = Math.min(34, Math.max(14, A.letra + +el.dataset.v)); rng.value = A.letra; pintarR(); }
    if (a === 'fuente') { moverSegmento(el); A.fuente = el.dataset.v; }
    if (a === 'inter') { moverSegmento(el); A.inter = +el.dataset.v; }
    guardarAj(); aplicarTexto(); const sp = spanDe(est.i); if (sp && seguir) llevar(sp, true);
  } });
  const rng = h.el.querySelector('#t-rng');
  const pintarR = () => rng.style.setProperty('--p', ((rng.value - 14) / 20 * 100) + '%');
  pintarR();
  rng.addEventListener('input', () => { A.letra = +rng.value; pintarR(); guardarAj(); aplicarTexto(); });
}

// Opciones de un libro
function menuLibro(id) {
  const b = libros.find(x => x.id === id); if (!b) return;
  let confirmar = false;
  const cuerpo = '<div style="display:flex;gap:14px;align-items:center;margin-bottom:14px"><div style="width:56px">' + portadaHtml(b) + '</div><div><b style="font-size:17px">' + esc(b.titulo) + '</b>' +
    '<div class="nota" style="margin:4px 0 0">' + (b.tipo || '').toUpperCase() + (b.paginas ? ' · ' + b.paginas + ' páginas' : '') + ' · ' + tiempo((b.total || 0) / LPS) + ' de audio</div></div></div>' +
    '<div class="lista" style="margin-bottom:10px">' +
    '<button class="fila" data-a="leer">' + ico('play') + '<div class="txt"><b>' + (b.abierto ? 'Seguir escuchando' : 'Empezar a escuchar') + '</b></div></button>' +
    '<button class="fila" data-a="terminado">' + ico('check') + '<div class="txt"><b>' + (terminado(b) ? 'Marcar como no terminado' : 'Marcar como terminado') + '</b></div></button>' +
    '<button class="fila" data-a="colecciones">' + ico('coleccion') + '<div class="txt"><b>Agregar a colección</b><span>' + (colecciones.filter(c => c.libros.includes(b.id)).map(c => c.nombre).join(', ') || 'En ninguna todavía') + '</span></div></button>' +
    '<button class="fila" data-a="editar">' + ico('editar') + '<div class="txt"><b>Editar título y autor</b></div></button></div>' +
    '<div class="etq">Idioma del libro</div>' + segmento(IDIOMAS_DETECTABLES.map(l => [l, nombreIdioma(l)]), b.idioma, 'idioma') +
    '<div class="lista">' + (b.tipo === 'txt' ? '' : !b.md5 ? '<p class="nota">Para sincronizarlo con el Kindle, quítalo y vuelve a agregarlo (se agregó antes de que existiera la sincronización).</p>'
      : '<button class="fila" data-a="kindle">' + ico('libro') + '<div class="txt"><b>Sincronizar con el Kindle</b><span>' + (Sync.conectado() ? 'Trae o guarda el avance en KOReader' : 'Primero conecta KOReader en Ajustes') + '</span></div></button>') +
    '<button class="fila" data-a="inicio">' + ico('inicio') + '<div class="txt"><b>Empezar desde el inicio</b></div></button>' +
    '<button class="fila peligro" data-a="borrar">' + ico('basura') + '<div class="txt"><b id="b-txt">Quitar de la biblioteca</b></div></button></div>';
  hoja({ titulo: 'Libro', cuerpo, alAccion: async (a, el, h) => {
    if (a === 'leer') { h.cerrar(); abrirLector(id); return; }
    if (a === 'terminado') {
      b.terminado = !terminado(b);
      if (!b.terminado && (b.pct || 0) >= 0.99) b.pct = 0.98;
      await DB.guardarLibro(b); h.cerrar(); pintarBiblio(); vibrar();
      toast(b.terminado ? 'Marcado como terminado' : 'Marcado como no terminado');
      return;
    }
    if (a === 'colecciones') { h.cerrar(); setTimeout(() => hojaColeccionesDe(b), 300); return; }
    if (a === 'editar') { h.cerrar(); setTimeout(() => hojaEditarLibro(b), 300); return; }
    if (a === 'idioma') {
      moverSegmento(el); b.idioma = el.dataset.v; await DB.guardarLibro(b);
      if (L && L.meta.id === id) { await recargarMotor(); if (est.cargado === id) Voz.config(configVoz()); }
      toast('Se leerá en ' + nombreIdioma(b.idioma).toLowerCase());
    }
    if (a === 'kindle') {
      h.cerrar();
      if (!Sync.conectado()) { hojaAjustes(); return; }
      await abrirLector(id, true);
      setTimeout(() => revisarKindle(true), 600);
      return;
    }
    if (a === 'inicio') {
      b.pos = { i: 0, t: Date.now(), c: 0 }; b.pct = 0; await DB.guardarLibro(b);
      if (L && L.meta.id === id) { est.i = 0; if (est.cargado === id) await Voz.saltar(0); }
      h.cerrar(); pintarBiblio(); toast('Listo: empieza desde el inicio');
    }
    if (a === 'borrar' || a === 'borrar-nube') {
      if (a === 'borrar' && !confirmar) {
        confirmar = true;
        if (Sync.conectado() && b.archivo && b.subido) {
          el.outerHTML = '<button class="fila peligro" data-a="borrar">' + ico('basura') + '<div class="txt"><b>Quitar solo de este iPhone</b><span>Sigue en tu servidor; no se vuelve a bajar solo</span></div></button>' +
            '<button class="fila peligro" data-a="borrar-nube">' + ico('basura') + '<div class="txt"><b>Quitar también de tu servidor</b><span>El Kindle ya no lo verá en la nube (si ya lo bajó, ahí se queda)</span></div></button>';
        } else el.querySelector('#b-txt').textContent = 'Toca otra vez para quitarlo';
        return;
      }
      if (b.archivo) {
        if (a === 'borrar-nube') { try { await Sync.borrarLibro(b.archivo); } catch (e) { /* sin conexión */ } marcarIgnorado(b.archivo, false); }
        else marcarIgnorado(b.archivo, true);
      }
      if (L && L.meta.id === id) { if (est.cargado === id) await Voz.detener(); L = null; est.cargado = ''; est.sonando = false; }
      await DB.borrar(id); libros = libros.filter(x => x.id !== id);
      colecciones.forEach(c => { c.libros = c.libros.filter(x => x !== id); }); guardarColecciones();
      h.cerrar(); pintarBiblio(); toast('Libro quitado');
    }
  } });
}

// Ajustes generales
async function hojaAjustes() {
  const uso = await DB.espacio();
  const mb = uso ? (uso / 1048576).toFixed(1) + ' MB' : '';
  const nv = g => voces.filter(v => (v.idioma || '').startsWith('es') && v.genero === g).length;
  const kindle = () => {
    let h = '<div class="etq" style="margin-top:22px">Kindle · KOReader</div>';
    if (!Sync.conectado()) {
      h += '<p class="nota" style="margin-top:0">Usa la misma cuenta de <b>Sincronización de progreso</b> de KOReader para que el avance de cada libro pase entre el Kindle y el iPhone. Es gratis.</p>' +
        '<div class="campos"><input id="ko-u" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Usuario" value="' + esc(Sync.cfg.usuario || '') + '">' +
        '<input id="ko-c" type="password" autocomplete="current-password" placeholder="Contraseña">' +
        '<details><summary>Servidor</summary><input id="ko-s" autocapitalize="none" spellcheck="false" value="' + esc(Sync.cfg.servidor || SERVIDOR_KOREADER) + '"></details></div>' +
        '<p class="nota" id="ko-msj" style="min-height:1.2em;color:#FF8A7A"></p>' +
        '<div style="display:flex;gap:10px"><button class="boton" data-a="ko-entrar" style="flex:1;justify-content:center">Iniciar sesión</button><button class="boton sec" data-a="ko-crear" style="flex:1;justify-content:center">Crear cuenta</button></div>';
    } else {
      h += '<div class="lista"><div class="fila"><div class="txt"><b>Conectado como ' + esc(Sync.cfg.usuario) + '</b><span>' + esc(Sync.cfg.servidor.replace(/^https?:\/\//, '')) + '</span></div><svg class="ico" viewBox="0 0 24 24" style="color:#5BBE73">' + IC.check + '</svg></div>' +
        '<button class="fila" data-a="ko-auto"><div class="txt"><b>Sincronizar solo</b><span>Al abrir un libro te pregunta si quieres ir a donde vas en el Kindle, y guarda tu avance mientras escuchas (también con la pantalla bloqueada)</span></div><span class="interruptor' + (Sync.cfg.auto ? ' on' : '') + '"><i></i></span></button>' +
        '<button class="fila" data-a="ko-libros"><div class="txt"><b>Pasar libros entre iPhone y Kindle</b><span>Lo que agregas aquí se sube a tu servidor, y lo que subes desde el Kindle se baja solo aquí</span></div><span class="interruptor' + (Sync.cfg.libros ? ' on' : '') + '"><i></i></span></button>' +
        (Sync.cfg.libros ? '<button class="fila" data-a="ko-bib">' + ico('libro') + '<div class="txt"><b>Sincronizar libros ahora</b></div></button>' : '') + '</div>' +
        '<div class="etq">Cómo reconoce los libros (igual que en KOReader)</div>' + segmento([['binario', 'Por contenido'], ['nombre', 'Por nombre']], Sync.cfg.metodo, 'ko-metodo') +
        '<button class="fila peligro" data-a="ko-salir"><div class="txt"><b>Cerrar sesión</b></div></button>';
    }
    const srv = esc((Sync.cfg.servidor || SERVIDOR_KOREADER).replace(/\/+$/, ''));
    h += '<p class="nota"><b>Avance en el Kindle:</b> abre un libro › menú de arriba › <b>herramientas (llave)</b> › <b>Sincronización de progreso</b>. En «Servidor de sincronización personalizado» pon <b>' + srv + '</b> e <b>inicia sesión</b> con el mismo usuario. Deja «Coincidencia de documentos» en <b>Binario</b>.</p>' +
      (srv.indexOf('koreader.rocks') < 0 ? '<p class="nota"><b>Libros en el Kindle:</b> en la pantalla de archivos › menú de arriba › <b>herramientas (llave)</b> › <b>Almacenamiento en la nube</b> › <b>+</b> › <b>WebDAV</b>. Dirección: <b>' + srv + '/libros</b>, con tu mismo usuario y contraseña. Dentro, en el menú, «<b>Sync settings</b>» elige una carpeta del Kindle, y «<b>Sync now</b>» baja los libros nuevos. Para mandar uno del Kindle al iPhone usa «<b>Upload file</b>».</p>' +
        '<p class="nota"><b>Colecciones del Kindle:</b> con el plugin «Mi Lector» para KOReader, en el Kindle tocas <b>herramientas › Mi Lector › Sincronizar ahora</b> y aquí aparecen tus colecciones en Biblioteca, con sus libros listos para bajar. Ese mismo botón también baja al Kindle los libros nuevos del iPhone. Al abrir un libro en el Kindle con Wi-Fi, el plugin te pregunta si quieres ir a donde vas en el iPhone.</p>' : '');
    return h;
  };
  const cuerpo = () => (ia.disponible ? '<div class="etq">Voces de IA</div>' + (ia.instalado ? '<p class="nota" style="margin-top:0">Instaladas · ' + (A.motor === 'ia' ? 'en uso: <b>' + NOMBRES_IA[vozIAActual()] + '</b>' : 'ahora usas las voces del iPhone') + '. Cámbiala desde el botón Voz del reproductor.</p>' : tarjetaIA()) : '') +
    '<div class="etq">Voz que prefieres</div>' + segmento([['f', 'Mujer'], ['m', 'Hombre']], A.genero, 'genero') +
    '<p class="nota">En español tienes ' + nv('f') + ' voces de mujer y ' + nv('m') + ' de hombre. Puedes cambiar la voz de cada libro desde el reproductor.</p>' +
    kindle() +
    '<p class="nota" style="margin-top:22px"><b>Funciona sin internet.</b> Los libros se guardan en tu iPhone' + (mb ? ' (ocupan ' + mb + ')' : '') + ' y la voz es la del propio iPhone. Solo la sincronización con el Kindle usa internet.</p>' +
    '<p class="nota">Para voces más naturales: <b>Ajustes › Accesibilidad › Contenido leído › Voces</b> y descarga las que digan «Mejorada» o «Premium».</p>' +
    '<p class="nota" style="text-align:center;margin-top:22px">Mi Lector ' + VERSION + '</p>';
  hoja({ titulo: 'Ajustes', cuerpo: cuerpo(), alAccion: async (a, el, h) => {
    if (a === 'genero') { moverSegmento(el); A.genero = el.dataset.v; guardarAj(); if (L && est.cargado === L.meta.id) Voz.config(configVoz()); }
    if (a === 'ko-entrar' || a === 'ko-crear') {
      const u = h.el.querySelector('#ko-u').value.trim(), c = h.el.querySelector('#ko-c').value, srv = h.el.querySelector('#ko-s').value.trim();
      const msj = h.el.querySelector('#ko-msj');
      if (!u || !c) { msj.textContent = 'Escribe usuario y contraseña.'; return; }
      msj.style.color = 'var(--tenue)'; msj.textContent = a === 'ko-crear' ? 'Creando la cuenta…' : 'Entrando…';
      try {
        await Sync.entrar({ servidor: srv, usuario: u, contrasena: c, crear: a === 'ko-crear' });
        toast('Conectado con KOReader'); vibrar();
        h.poner(cuerpo());
        if (L) { pasarAvance(); subirAvance(true); }
        sincronizarBiblioteca(true);
      } catch (e) {
        msj.style.color = '#FF8A7A';
        msj.textContent = { existe: 'Ese usuario ya existe. Si es tuyo, usa «Iniciar sesión».', clave: 'Usuario o contraseña incorrectos.', servidor: 'El servidor respondió con un error. Revisa la dirección.', red: 'No pude conectarme. Revisa tu internet o la dirección del servidor.' }[e.message] || 'No se pudo conectar.';
      }
    }
    if (a === 'ko-libros') { Sync.cfg.libros = !Sync.cfg.libros; Sync.guardar(); el.querySelector('.interruptor').classList.toggle('on', Sync.cfg.libros); setTimeout(() => h.poner(cuerpo()), 250); if (Sync.cfg.libros) sincronizarBiblioteca(true); }
    if (a === 'ko-bib') sincronizarBiblioteca(true);
    if (a === 'ko-auto') { Sync.cfg.auto = !Sync.cfg.auto; Sync.guardar(); el.querySelector('.interruptor').classList.toggle('on', Sync.cfg.auto); pasarAvance(); }
    if (a === 'ko-metodo') { moverSegmento(el); Sync.cfg.metodo = el.dataset.v; Sync.guardar(); pasarAvance(); }
    if (a === 'ko-salir') { Sync.salir(); pasarAvance(); h.poner(cuerpo()); toast('Sesión de KOReader cerrada'); }
  } });
}

iniciar();
window.miLector = { libro: () => L, ajustes: () => A }; // para revisar desde la consola
