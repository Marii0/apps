// La voz. En el iPhone usa el motor nativo (VozPlugin.swift): sigue leyendo con la pantalla bloqueada,
// responde a los audífonos y a la pantalla de bloqueo, y no necesita internet.
// En un navegador usa speechSynthesis, solo para probar.

const oyentes = {};
const emitir = (ev, d) => (oyentes[ev] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } });

const NOMBRES_F = /m[óo]nica|paulina|marisol|ang[ée]lica|isabela|soledad|francisca|esperanza|samantha|karen|moira|tessa|victoria|allison|ava|susan|zoe|fiona|kate|serena|veena|nicky|joelle|flo|grandma|sandy|shelley|helena|laura|elvira|dal[ií]a|sabina|lupe|pen[ée]lope|luc[ií]a|marta|paloma|carmen|amelie|anna|alice|luciana|joana|catarina|ximena|valeria|female|mujer/i;
const NOMBRES_M = /jorge|juan|diego|carlos|andr[ée]s|alex|daniel|fred|tom\b|aaron|arthur|gordon|rishi|oliver|eddy|grandpa|reed|rocko|ralph|albert|junior|enrique|miguel|pablo|[áa]lvaro|ra[úu]l|jaime|thomas|luca|felipe|male|hombre/i;
export function adivinarGenero(v) {
  if (v.genero === 'f' || v.genero === 'm') return v.genero;
  if (NOMBRES_F.test(v.nombre)) return 'f';
  if (NOMBRES_M.test(v.nombre)) return 'm';
  return '?';
}

function nativo() {
  const C = window.Capacitor;
  return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Voz ? C.Plugins.Voz : null;
}

// ---------- Motor nativo ----------
function motorNativo(P) {
  ['oracion', 'palabra', 'estado', 'temporizador', 'ia', 'avance'].forEach(ev => P.addListener(ev, d => emitir(ev, d)));
  return {
    nativa: true,
    voces: async () => ((await P.voces()).voces || []).map(v => ({ ...v, genero: adivinarGenero(v) })),
    cargar: d => P.cargar(d),
    reproducir: desde => P.reproducir(desde == null ? {} : { desde }),
    pausar: () => P.pausar(),
    continuar: () => P.continuar(),
    saltar: i => P.saltar({ i }),
    config: c => P.config(c),
    temporizador: t => P.temporizador(t),
    estado: () => P.estado(),
    posicion: libro => P.posicion({ libro }),
    avance: d => P.avance(d),
    probar: d => P.probar(d),
    detener: () => P.detener(),
    iaEstado: () => P.iaEstado(),
    iaDescargar: () => P.iaDescargar(),
    iaProbar: d => P.iaProbar(d)
  };
}

// ---------- Motor del navegador (para probar en la compu) ----------
function motorWeb() {
  const ss = window.speechSynthesis;
  const m = { libro: '', ors: [], dichos: {}, partes: {}, otras: {}, segs: [], seg: 0, i: 0, sonando: false, voz: '', vel: 1, tono: 1, u: null, reloj: null, fin: 0, pararEn: null, simulado: null };
  const vozDe = id => ss && ss.getVoices().find(v => v.voiceURI === id || v.name === id);
  const guardar = () => { try { localStorage.setItem('milector.pos.' + m.libro, JSON.stringify({ i: m.i, t: Date.now() })); } catch (e) { /* lleno */ } };
  const siguiente = () => {
    if (!m.sonando) return;
    if (m.pararEn != null && m.i >= m.pararEn) { m.pararEn = null; m.i = Math.min(m.i + 1, m.ors.length - 1); pausar(); emitir('temporizador', { fin: 0 }); return; }
    m.i++; guardar();
    if (m.i >= m.ors.length) { m.i = m.ors.length - 1; m.sonando = false; emitir('estado', { sonando: false, i: m.i, terminado: true }); return; }
    hablar();
  };
  // Parte la oración en pedazos: los que están en otro idioma los dice la voz de ese idioma.
  const armar = () => {
    const t = m.dichos[m.i] || m.ors[m.i], ps = m.partes[m.i], r = [];
    const agregar = (a, b, voz, s) => { if (b > a && /[\p{L}\p{N}]/u.test(t.slice(a, b))) r.push({ t: t.slice(a, b), o: a, voz, s }); };
    let pos = 0;
    (ps || []).forEach(([o, n, l, s]) => { const a = Math.max(o, pos), b = Math.min(o + n, t.length); if (a >= b) return; agregar(pos, a, m.voz); agregar(a, b, (l && m.otras[l]) || m.voz, s); pos = b; });
    agregar(pos, t.length, m.voz);
    m.segs = r.length ? r : [{ t, o: 0, voz: m.voz }]; m.seg = 0;
  };
  const decir = () => {
    const s = m.segs[m.seg], v = vozDe(s.voz);
    ss.cancel();
    const u = new SpeechSynthesisUtterance(s.t);
    u.voice = v; u.lang = v.lang; u.rate = s.s ? m.vel * 0.92 : m.vel; u.pitch = m.tono; if (s.s) u.volume = 0.45;
    u.onend = () => { if (u !== m.u) return; if (m.seg + 1 < m.segs.length) { m.seg++; decir(); } else siguiente(); };
    u.onboundary = e => { if (u === m.u && e.name === 'word') emitir('palabra', { i: m.i, ini: s.o + e.charIndex, len: e.charLength || ((/^\S+/.exec(s.t.slice(e.charIndex)) || [''])[0].length) }); };
    m.u = u;
    ss.speak(u);
  };
  const hablar = () => {
    clearTimeout(m.simulado);
    const texto = m.ors[m.i];
    emitir('oracion', { i: m.i });
    const v = vozDe(m.voz);
    if (!ss || !v) { // sin voces (navegador de prueba): simula el tiempo de lectura
      const yo = m.i;
      m.simulado = setTimeout(() => { if (m.i === yo) siguiente(); }, Math.max(400, texto.length * 45 / m.vel));
      return;
    }
    armar();
    decir();
  };
  const pausar = () => { m.sonando = false; m.u = null; clearTimeout(m.simulado); if (ss) ss.cancel(); guardar(); emitir('estado', { sonando: false, i: m.i }); };
  return {
    nativa: false,
    voces: () => new Promise(res => {
      if (!ss) return res([]);
      const listo = () => res(ss.getVoices().map(v => {
        const x = { id: v.voiceURI || v.name, nombre: v.name.replace(/^(Microsoft|Google)\s+/, '').replace(/\s*\(.*\)$/, '').replace(/ Online.*$/, ''), idioma: v.lang, calidad: /natural|premium|enhanced|online/i.test(v.name) ? 2 : 1 };
        x.genero = adivinarGenero(x); return x;
      }));
      if (ss.getVoices().length) listo();
      else { ss.onvoiceschanged = listo; setTimeout(listo, 1200); }
    }),
    cargar: async d => { try { if (localStorage.getItem('milector.prueba-ia')) window.__milectorCarga = d; } catch (e) { /* sin almacenamiento */ } m.libro = d.libro; m.ors = d.oraciones; m.partes = {}; (d.partes || []).forEach(p => { m.partes[p.i] = p.s; }); m.dichos = {}; (d.dichos || []).forEach(p => { m.dichos[p.i] = p.t; }); m.i = Math.min(m.i, m.ors.length - 1); },
    reproducir: async desde => { if (desde != null) m.i = desde; m.sonando = true; emitir('estado', { sonando: true, i: m.i }); hablar(); },
    pausar: async () => pausar(),
    continuar: async () => { m.sonando = true; emitir('estado', { sonando: true, i: m.i }); hablar(); },
    saltar: async i => { m.i = Math.max(0, Math.min(i, m.ors.length - 1)); guardar(); if (m.sonando) hablar(); else emitir('oracion', { i: m.i }); },
    config: async c => { if (c.voz != null) m.voz = c.voz; if (c.otras) m.otras = c.otras; if (c.vel) m.vel = c.vel; if (c.tono) m.tono = c.tono; if (m.sonando) hablar(); },
    temporizador: async t => {
      clearTimeout(m.reloj); m.fin = 0; m.pararEn = null;
      if (t.min > 0) { m.fin = Date.now() + t.min * 60000; m.reloj = setTimeout(() => { m.fin = 0; pausar(); emitir('temporizador', { fin: 0 }); }, t.min * 60000); }
      if (t.finIndice != null) m.pararEn = t.finIndice;
      return { fin: m.fin };
    },
    estado: async () => ({ libro: m.libro, i: m.i, sonando: m.sonando, fin: m.fin, pararEn: m.pararEn }),
    posicion: async libro => { try { return JSON.parse(localStorage.getItem('milector.pos.' + libro)) || {}; } catch (e) { return {}; } },
    probar: async d => {
      const v = vozDe(d.voz); if (!ss || !v) return;
      ss.cancel(); const u = new SpeechSynthesisUtterance(d.texto); u.voice = v; u.lang = v.lang; u.rate = d.vel || 1; ss.speak(u);
    },
    detener: async () => pausar(),
    iaEstado: async () => { const pr = localStorage.getItem('milector.prueba-ia'); return { instalado: pr === 'lista', disponible: !!pr, total: 145e6 }; },
    iaDescargar: async () => {},
    iaProbar: async () => {}
  };
}

const P = nativo();
export const Voz = Object.assign(P ? motorNativo(P) : motorWeb(), {
  on(ev, f) { (oyentes[ev] = oyentes[ev] || []).push(f); }
});
