/* Pantallas y acciones de la app.
   Cada pantalla es una función que devuelve { cab, html, pie, tabs }: el encabezado y el pie quedan
   fijos y solo el contenido de en medio se desliza. Los botones llevan data-a="accion" y se atienden
   en el objeto "acciones" al final. */
(function () {
  const G = window.GYM, S = G.Store, Gen = G.Gen, D = G.Drive, A = G.Audio, P = G.Prog;
  const $ = s => document.querySelector(s);
  const app = $('#app'), cab = $('#cab'), vista = $('#vista'), pie = $('#pie'), tabs = $('#tabs'), hoja = $('#hoja'), toastEl = $('#toast');
  const DIAS = Gen.DIAS, LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const CACHE_FOTOS = 'gym-img-v1';
  const st = () => S.state;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // ui.ej = { dia, i, editar } cuando se está viendo un ejercicio.
  const ui = { tab: 'hoy', dia: null, verDia: null, mes: null, enc: null, plan: null, ej: null, pick: null, alConfirmar: null, grupo: '', pop: null, pg: { modo: 'sem', met: 'ent', musc: 'sem' }, pe: null };

  // ---------- Utilidades ----------
  function reloj(seg) { seg = Math.max(0, Math.round(seg)); return String(Math.floor(seg / 60)).padStart(2, '0') + ':' + String(seg % 60).padStart(2, '0'); }
  function unidad() { return st().settings.unidad === 'kg' ? 'kg' : 'lb'; }
  // Cada ejercicio puede ir en libras o kilos; si no se ha elegido, usa la unidad de Ajustes.
  function uni(it) { return it && (it.u === 'kg' || it.u === 'lb') ? it.u : unidad(); }
  // Cardio: el tiempo siempre va en minutos y la distancia en millas o kilómetros, según Ajustes.
  function distancia() { const d = st().settings.distancia; return d === 'km' || d === 'mi' ? d : unidad() === 'kg' ? 'km' : 'mi'; }
  function udi(it) { return it && (it.ud === 'km' || it.ud === 'mi') ? it.ud : distancia(); }
  function minDe(reps) { const m = /(\d+(?:[.,]\d+)?)\s*(s|seg)?/.exec(reps || ''); if (!m) return ''; const n = parseFloat(m[1].replace(',', '.')); return String(m[2] ? Math.round(n / 6) / 10 : n); }
  // Una serie de la rutina, tal como se guarda en el registro del día.
  function serieReg(x) { const o = { kg: x.peso || '', reps: x.reps || '', tipo: x.tipo }; if (x.dist) o.dist = x.dist; return o; }
  // Al cambiar entre millas y kilómetros se convierten las distancias de las rutinas; lo ya registrado guarda su propia unidad.
  function convertirDist(de, a) {
    const k = de === a ? 1 : a === 'km' ? 1.609344 : 1 / 1.609344, s = st();
    const pasa = r => { if (!r) return; [r.dias, r.temp && r.temp.dias].forEach(ds => { if (ds) Object.keys(ds).forEach(d => (ds[d].items || []).forEach(it => { if (it.ud) return; it.series.forEach(x => { if (x.dist) x.dist = String(Math.round(P.num(x.dist) * k * 100) / 100); }); })); }); };
    pasa(s.routine); s.rutinas.lista.forEach(e => pasa(e.guardada && e.guardada.routine));
  }
  function hace(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'hace un momento';
    if (m < 60) return 'hace ' + m + ' min';
    if (m < 60 * 24) return 'hace ' + Math.round(m / 60) + ' h';
    return 'el ' + new Date(ts).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
  }
  function registro(f) { const r = st().logs[f]; return r && !r.borrado ? r : null; }
  function porTiempo(reps) { return /\d\s*(s|min)\b/.test(reps || ''); }
  function miniFoto(e) {
    const f = S.fotos(e);
    return f.length ? '<img class="mini-foto" loading="lazy" alt="" src="' + esc(f[0]) + '">' : '<span class="mini-foto">' + esc((e.nombre || '?').charAt(0)) + '</span>';
  }
  function fotoGrande(e) {
    const f = S.fotos(e);
    return '<div class="foto' + (f.length === 3 ? ' n3' : '') + '">' + (f.length ? f.map(u => '<img alt="" src="' + esc(u) + '">').join('') : '<span class="sin">Sin foto</span>') + '</div>';
  }
  // "4 series, 10 repeticiones, 50 lb" (como resumen de un ejercicio de la rutina)
  function resumenItem(it) {
    const se = it.series || [], n = se.filter(x => x.tipo !== 'c').length || se.length;
    if (!se.length) return 'Sin series';
    if (porTiempo(se[0].reps)) return (se.length > 1 ? se.length + ' × ' : '') + se[0].reps + (se[0].dist ? ', ' + se[0].dist + ' ' + udi(it) : '');
    const reps = se.map(x => x.reps).filter(Boolean), pesos = se.map(x => x.peso).filter(Boolean);
    const igual = a => a.every(x => x === a[0]);
    let t = n + (n === 1 ? ' serie' : ' series');
    if (reps.length) t += ', ' + (igual(reps) ? reps[0] : Math.min.apply(null, reps.map(Number)) + ' a ' + Math.max.apply(null, reps.map(Number))) + ' repeticiones';
    if (pesos.length) t += ', ' + (igual(pesos) ? pesos[0] : 'hasta ' + Math.max.apply(null, pesos.map(Number))) + ' ' + uni(it);
    return t;
  }
  let toastT = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }
  // El verde de los selectores (Semanas/Meses, Solo esta semana/Todas…) se desliza de una opción a otra en vez de saltar.
  const DESLIZA = '.seg, .dias-opc';
  const cajaDe = b => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight });
  function medirSegs(raiz) { const m = {}; raiz.querySelectorAll(DESLIZA).forEach(s => { const b = s.querySelector('[aria-pressed="true"]'), k = s.querySelector('button'); if (b && k) m[k.dataset.a] = cajaDe(b); }); return m; }
  function deslizarSegs(raiz, antes) {
    raiz.querySelectorAll(DESLIZA).forEach(s => {
      const b = s.querySelector('[aria-pressed="true"]'), k = s.querySelector('button'); if (!b || !k) return;
      const i = document.createElement('i'), de = antes[k.dataset.a], a = cajaDe(b);
      const pon = o => { i.style.width = o.w + 'px'; i.style.height = o.h + 'px'; i.style.transform = 'translate(' + o.x + 'px,' + o.y + 'px)'; };
      i.className = 'seg-ind'; s.insertBefore(i, s.firstChild); s.classList.add('con-ind');
      if (de && (de.x !== a.x || de.y !== a.y || de.w !== a.w) && !quieto) { i.style.transition = 'none'; pon(de); void i.offsetWidth; i.style.transition = ''; }
      pon(a);
    });
  }
  // Cambios en la misma pantalla (entrar a editar, abrir un bloque): la pantalla se transforma en vez de parpadear.
  function suave(fn) {
    if (!document.startViewTransition || quieto) { fn(); return; }
    // Mientras dura el cambio, el encabezado de vidrio no desenfoca: se recorta lo que pasa por debajo para que no se vea.
    app.style.setProperty('--cab-h', (cab.hidden ? 0 : cab.offsetHeight) + 'px'); app.classList.add('vt');
    const fin = () => app.classList.remove('vt');
    try { const t = document.startViewTransition(fn); t.finished.then(fin, fin); } catch (e) { fin(); fn(); }
  }
  // Segunda hoja, encima de la que ya está abierta: la de atrás se queda en su lugar, un poco más lejos.
  function abrir2(html) {
    let c = $('#hoja2');
    if (c) { const h = c.firstElementChild, y = h.scrollTop; h.innerHTML = html; h.scrollTop = y; return; }
    c = document.createElement('div'); c.id = 'hoja2';
    c.innerHTML = '<div class="hoja" role="dialog" aria-modal="true">' + html + '</div>';
    hoja.parentNode.appendChild(c); hoja.classList.add('atras');
  }
  function cerrar2() {
    const c = $('#hoja2'); hoja.classList.remove('atras');
    if (!c) return;
    c.removeAttribute('id'); c.classList.add('hoja2', 'sale'); setTimeout(() => c.remove(), quieto ? 0 : 240);
  }
  // Con ui.misma la hoja abierta cambia su contenido sin volver a subir desde abajo.
  function abrir(html) {
    const h = hoja.firstElementChild;
    if (ui.misma && !hoja.hidden && h) { const y = h.scrollTop, antes = medirSegs(h); h.innerHTML = html; h.scrollTop = y; deslizarSegs(h, antes); }
    else { hoja.innerHTML = '<div class="hoja" role="dialog" aria-modal="true">' + html + '</div>'; hoja.hidden = false; deslizarSegs(hoja.firstElementChild, {}); }
    ui.misma = false;
  }
  function cerrar() { const c2 = $('#hoja2'); if (c2) c2.remove(); hoja.classList.remove('atras'); hoja.hidden = true; hoja.innerHTML = ''; ui.pick = null; ui.pickDe = null; ui.regEd = null; ui.alConfirmar = null; if (ui.ia && !ui.ia.cargando) ui.ia = null; }
  function cabHoja(titulo, sub) {
    return '<div class="hoja-cab"><div><h2>' + esc(titulo) + '</h2>' + (sub ? '<p class="tenue chico">' + esc(sub) + '</p>' : '') + '</div><button class="cerrar" data-a="cerrar" aria-label="Cerrar">✕</button></div>';
  }
  // Aviso corto al centro de la pantalla, con un solo botón.
  function alerta(titulo, texto) {
    const v = $('#alerta'); if (v) v.remove();
    const d = document.createElement('div'); d.id = 'alerta'; d.dataset.a = 'alerta-ok';
    d.innerHTML = '<div class="alerta" role="alertdialog" aria-modal="true"><b>' + esc(titulo) + '</b><p>' + esc(texto) + '</p><button class="btn" data-a="alerta-ok">OK</button></div>';
    app.parentNode.appendChild(d);
  }
  function confirmar(titulo, texto, boton, fn, peligro) {
    abrir(cabHoja(titulo) + '<p class="tenue">' + esc(texto) + '</p><div class="pila" style="margin-top:18px"><button class="btn ' + (peligro ? 'peligro' : 'primario') + '" data-a="confirmar">' + esc(boton) + '</button><button class="btn" data-a="cerrar">Cancelar</button></div>');
    ui.alConfirmar = fn;
  }

  // ---------- Dibujo general ----------
  function pantalla() {
    const s = st();
    if (ui.enc) return vEncuesta();
    if (ui.plan) return vPlan();
    if (!s.profile || !s.routine) return vBienvenida();
    if (ui.ej) return vEjercicio();
    asegurarRutinas();
    return ({ hoy: vHoy, rutina: vRutinas, cal: vCalendario, prog: vProgreso, ajustes: vAjustes })[ui.tab]();
  }
  // Al cambiar de pantalla, el contenido entra con un movimiento corto: 'der', 'izq', 'arr', 'aba' o 'fade'.
  const ANIMS = ['a-der', 'a-izq', 'a-arr', 'a-aba', 'a-fade', 'a-tder', 'a-tizq', 'a-cab', 'a-lento'];
  const quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function animar(el, tipo) { ANIMS.forEach(c => el.classList.remove(c)); void el.offsetWidth; el.classList.add('a-' + tipo); }
  // Copia de la pantalla que se va: se queda un instante debajo de la nueva para que el cambio no sea un corte.
  function fantasma(tipo, y) {
    if (quieto) return;
    app.querySelectorAll('.fantasma').forEach(n => n.remove());
    const f = vista.cloneNode(true);
    f.removeAttribute('id'); f.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    f.className = 'fantasma f-' + tipo + (vista.classList.contains('sin-cab') ? ' sin-cab' : ''); f.setAttribute('aria-hidden', 'true');
    f.style.top = vista.offsetTop + 'px'; f.style.height = vista.offsetHeight + 'px';
    vista.after(f); f.scrollTop = y;
    setTimeout(() => f.remove(), 420);
  }
  // Vibración corta del teléfono (solo en la app instalada).
  function toque(tipo) {
    try {
      const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; if (!H) return;
      if (tipo === 'listo') H.notification({ type: 'SUCCESS' }); else if (tipo === 'sel') H.selectionChanged(); else H.impact({ style: tipo === 'fuerte' ? 'MEDIUM' : 'LIGHT' });
    } catch (e) { /* sin vibración */ }
  }
  // El contenido empieza debajo del encabezado de vidrio. Su alto puede cambiar después de dibujar
  // (al abrir la app el margen de la isla llega un instante tarde), así que se vuelve a medir cada vez que cambia.
  let conCab = false;
  function acolchar() { const v = conCab ? (cab.offsetHeight + 4) + 'px' : ''; if (vista.style.paddingTop !== v) vista.style.paddingTop = v; }
  if (window.ResizeObserver) { const ro = new ResizeObserver(acolchar); try { ro.observe(cab, { box: 'border-box' }); } catch (e) { ro.observe(cab); } }
  window.addEventListener('resize', acolchar); window.addEventListener('pageshow', acolchar);
  function render(conservar, anim) {
    const y = vista.scrollTop, segs = conservar ? medirSegs(vista) : {}, p = pantalla();
    if (!conservar && /^(der|izq|arr|aba)$/.test(anim || '')) fantasma(anim, y);
    cab.innerHTML = p.cab || ''; cab.hidden = !p.cab;
    conCab = !!p.cab; acolchar();
    vista.innerHTML = p.html;
    pie.innerHTML = p.pie || ''; pie.hidden = !p.pie;
    tabs.hidden = !p.tabs;
    app.classList.toggle('con-tabs', !!p.tabs); app.classList.toggle('con-pie', !!p.pie);
    vista.classList.toggle('sin-cab', !p.cab);
    if (p.tabs) dibujarTabs();
    vista.scrollTop = conservar ? y : 0;
    deslizarSegs(vista, segs);
    if (!conservar) { animar(vista, anim || 'fade'); if (p.cab) animar(cab, 'cab'); if (p.pie) animar(pie, 'fade'); }
    ui.pop = null;
    if (p.tabs && ui.tab === 'ajustes') contarFotos();
    if (ui.ej) { prepararRueda(); pintarTimer(); }
  }
  const ICONOS = {
    hoy: '<path d="M3 9v6M6.5 6.5v11M17.5 6.5v11M21 9v6M6.5 12h11"/>',
    rutina: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    prog: '<path d="M4 19h16M7 15v-4M12 15V6M17 15v-7"/>',
    ajustes: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'
  };
  const TABS = [['rutina', 'Rutina'], ['cal', 'Calendario'], ['hoy', 'Hoy'], ['prog', 'Progreso'], ['ajustes', 'Ajustes']];
  const posTab = v => TABS.findIndex(t => t[0] === v);
  // Las pestañas se dibujan una sola vez; después solo se mueve la pastilla que marca la que está abierta.
  function dibujarTabs() {
    if (!tabs.firstChild) tabs.innerHTML = '<i class="ind"><b></b></i>' + TABS.map(t => '<button data-a="tab" data-v="' + t[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICONOS[t[0]] + '</svg>' + t[1] + '</button>').join('');
    const i = posTab(ui.tab);
    tabs.querySelectorAll('button').forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    tabs.querySelector('.ind').style.transform = 'translateX(' + (i * 100) + '%)';
  }

  // ---------- Bienvenida ----------
  function vBienvenida() {
    return {
      html: '<section class="bienvenida"><div class="disco" aria-hidden="true"></div><h1>Tu rutina, hecha a tu medida</h1>' +
        '<p>Contesta unas preguntas y armo tu semana de gym, o sáltalas y arma tu rutina a tu gusto. Todo se puede cambiar después.</p></section>',
      pie: '<div class="pila"><button class="btn primario" data-a="encuesta">Empezar la encuesta</button>' +
        '<button class="btn" data-a="manual">Armar mi rutina yo mismo</button>' +
        '<button class="liga centro" data-a="recuperar">Ya tengo datos en Google Drive</button></div>'
    };
  }
  // ---------- Varias rutinas, una por objetivo ----------
  const OBJ_N = { musculo: 'Ganar músculo', grasa: 'Bajar grasa', fuerza: 'Ganar fuerza', salud: 'Salud y condición' };
  const nuevoId = () => 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  // La primera vez, la rutina que ya tenías se vuelve la primera de la lista.
  function asegurarRutinas() {
    const s = st(), r = s.rutinas;
    if (!s.profile || !s.routine || (r.lista.length && r.lista.some(x => x.id === r.actual))) return;
    // Sin rutinas a propósito (las borraste todas): no se inventa una, salvo que ya haya ejercicios otra vez.
    if (r.sin) { if (!Object.keys(s.routine.dias).some(d => s.routine.dias[d].items.length)) return; delete r.sin; }
    if (!r.lista.length) { const id = nuevoId(); r.lista.push({ id, nombre: s.profile.plan && s.profile.plan.manual ? 'Mi rutina' : (OBJ_N[s.profile.encuesta.objetivo] || 'Mi rutina'), objetivo: s.profile.encuesta.objetivo || 'musculo', creada: Date.now() }); r.base = id; r.actual = id; }
    else r.actual = (r.lista.find(x => !x.guardada) || r.lista[0]).id;
    S.tocar('rutinas');
  }
  const rutinaEnUso = () => st().rutinas.lista.find(x => x.id === st().rutinas.actual);
  function guardarEnUso() {
    const s = st(), e = rutinaEnUso();
    if (e) e.guardada = { routine: s.routine, encuesta: s.profile.encuesta, plan: s.profile.plan };
  }
  function usarRutina(id) {
    const s = st(), t = s.rutinas.lista.find(x => x.id === id);
    if (!t || id === s.rutinas.actual) return !!t;
    if (s.active) { toast('Termina o cancela el entrenamiento antes de cambiar de rutina'); return false; }
    if (!t.guardada) return false;
    pararTimer(true); guardarEnUso();
    s.routine = t.guardada.routine; s.profile.encuesta = t.guardada.encuesta; s.profile.plan = t.guardada.plan; delete t.guardada;
    Gen.normalizar(s.routine); s.rutinas.actual = id;
    S.tocar('profile'); S.tocar('routine'); S.tocar('rutinas');
    return true;
  }
  // Deja lista una rutina nueva y en uso; quien llama pone después su contenido (vacía o la de la encuesta).
  function estrenarRutina(nombre, objetivo) {
    const s = st(), id = nuevoId();
    guardarEnUso();
    s.rutinas.lista.push({ id, nombre, objetivo, creada: Date.now() }); s.rutinas.actual = id; delete s.rutinas.sin;
    return id;
  }
  function abrirEncuesta(nueva) {
    const p = st().profile, base = { nombre: '', dias: [], molestias: [], zonas: [] };
    ui.nueva = nueva;
    ui.enc = { i: 0, r: p ? Object.assign(base, JSON.parse(JSON.stringify(p.encuesta))) : base };
    delete ui.enc.r.manual;
    if (nueva) ui.enc.r.objetivo = nueva.objetivo;
    cerrar(); render();
  }
  function vRutinas() {
    const s = st(), r = s.rutinas;
    const filas = r.lista.map(x => {
      const uso = x.id === r.actual, dias = uso ? s.routine.dias : x.guardada.routine.dias, n = Object.keys(dias).filter(d => dias[d].items.length).length;
      return '<div class="fila rut' + (uso ? ' uso' : '') + '"><button class="fila-in" data-a="rut-usar" data-id="' + esc(x.id) + '" aria-pressed="' + uso + '"><span class="cuerpo"><b>' + esc(x.nombre) + '</b><span>' + (uso ? '<em>En uso</em> · ' : '') + esc(OBJ_N[x.objetivo] || 'Rutina propia') + ' · ' + (n ? n + (n === 1 ? ' día' : ' días') : 'sin ejercicios') + '</span></span></button>' +
        '<button class="redondo mini" data-a="rut-menu" data-id="' + esc(x.id) + '" aria-label="Nombre y objetivo de ' + esc(x.nombre) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg></button>' +
        (uso ? '<button class="redondo mini ir" data-a="rut-abrir" data-id="' + esc(x.id) + '" aria-label="Ver los ejercicios de ' + esc(x.nombre) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' : '') + '</div>';
    }).join('');
    return {
      cab: '<div class="cab-fila"><h1>Rutinas</h1>' + (r.lista.length ? botonIA('semana') : '') + '</div>',
      html: (r.lista.length ? '<div class="rutinas">' + filas + '</div>' : '<p class="vacio">No tienes ninguna rutina. Crea una cuando quieras; tu calendario y tus entrenamientos guardados siguen ahí.</p>') + '<button class="btn' + (r.lista.length ? '' : ' primario') + '" style="margin-top:14px" data-a="rut-nueva">Nueva rutina</button>',
      tabs: true
    };
  }
  function hojaNueva() {
    ui.objNueva = ui.objNueva || 'fuerza';
    abrir(cabHoja('Nueva rutina', 'Tu rutina actual se queda guardada en la lista') +
      '<label class="campo" style="margin-top:0"><span>Nombre</span><input id="rn-nombre" maxlength="30" placeholder="Por ejemplo: Fuerza"></label>' +
      '<p class="campo-t">Objetivo</p><div class="chips envuelve">' + Object.keys(OBJ_N).map(k => '<button class="chip" data-a="rn-obj" data-v="' + k + '" aria-pressed="' + (k === ui.objNueva) + '">' + OBJ_N[k] + '</button>').join('') + '</div>' +
      '<div class="pila" style="margin-top:18px"><button class="btn primario" data-a="rn-encuesta">Armarla con la encuesta</button><button class="btn" data-a="rn-vacia">Empezar vacía</button></div>');
  }
  function hojaRutina(id) {
    const e = st().rutinas.lista.find(x => x.id === id) || rutinaEnUso(), varias = st().rutinas.lista.length > 1;
    ui.objNueva = e.objetivo; ui.rutId = e.id;
    abrir(cabHoja('Nombre y objetivo') +
      '<label class="campo" style="margin-top:0"><span>Nombre</span><input id="rn-nombre" maxlength="30" value="' + esc(e.nombre) + '"></label>' +
      '<p class="campo-t">Objetivo</p><div class="chips envuelve">' + Object.keys(OBJ_N).map(k => '<button class="chip" data-a="rn-obj" data-v="' + k + '" aria-pressed="' + (k === e.objetivo) + '">' + OBJ_N[k] + '</button>').join('') + '</div>' +
      '<label class="campo"><span>Cuenta desde</span><input id="rn-desde" type="date" max="' + S.hoy() + '" value="' + (e.creada ? S.fechaISO(new Date(e.creada)) : S.hoy()) + '"></label>' +
      '<p class="tenue chico" style="margin-top:10px">Desde esa fecha el calendario marca los días que tocaban y no entrenaste. El objetivo decide las series y repeticiones que se ponen al agregar o reemplazar ejercicios.</p>' +
      '<div class="pila" style="margin-top:14px"><button class="btn primario" data-a="rn-guardar">Guardar</button>' + '<button class="btn peligro" data-a="rn-eliminar">Eliminar esta rutina</button></div>');
  }

  function rutinaVacia() {
    const dias = {};
    for (let d = 1; d <= 7; d++) dias[d] = { nombre: 'Descanso', items: [] };
    return { updatedAt: Date.now(), dias };
  }

  // ---------- Encuesta ----------
  const PREG = [
    { k: 'nombre', t: '¿Cómo te llamas?', sub: 'Así se va a llamar tu carpeta en Google Drive.', tipo: 'texto' },
    { k: 'objetivo', t: '¿Qué quieres lograr?', tipo: 'uno', ops: [['musculo', 'Ganar músculo', 'Subir masa muscular'], ['grasa', 'Bajar grasa', 'Perder peso y definir'], ['fuerza', 'Ganar fuerza', 'Levantar más peso'], ['salud', 'Salud y condición', 'Moverte mejor y sentirte bien']] },
    { k: 'nivel', t: '¿Cuánta experiencia tienes con pesas?', tipo: 'uno', ops: [['principiante', 'Voy empezando', 'Menos de 6 meses'], ['intermedio', 'Intermedio', 'De 6 meses a 2 años entrenando seguido'], ['avanzado', 'Avanzado', 'Más de 2 años entrenando seguido'], ['regreso', 'Regreso después de una pausa', 'Ya entrenaba, pero llevo meses sin ir']] },
    { k: 'dias', t: '¿Qué días puedes entrenar?', sub: 'Marca todos los que tengas libres. Yo elijo los mejores para tu objetivo.', tipo: 'dias' },
    { k: 'minutos', t: '¿Cuánto tiempo tienes por sesión?', sub: 'Contando el calentamiento.', tipo: 'uno', ops: [[30, '30 minutos'], [45, '45 minutos'], [60, '1 hora'], [75, '1 hora y cuarto'], [90, 'Hora y media o más']] },
    { k: 'equipo', t: '¿Dónde vas a entrenar?', tipo: 'uno', ops: [['completo', 'Gimnasio completo', 'Barras, mancuernas, máquinas y poleas'], ['basico', 'Gimnasio básico', 'Mancuernas y algunas máquinas'], ['casa', 'En casa con mancuernas', ''], ['nada', 'Sin equipo', 'Solo con el peso del cuerpo']] },
    { k: 'cardio', t: '¿Quieres incluir cardio?', sub: 'Puedes combinarlo con cualquier objetivo.', tipo: 'uno', ops: [['auto', 'Lo que convenga a mi objetivo', ''], ['final', 'Sí, al final de cada sesión', '10 a 15 minutos después de las pesas'], ['dias', 'Sí, en días aparte', 'Uno o dos días solo de cardio'], ['no', 'No, solo pesas', '']] },
    { k: 'cardioTipo', t: '¿Qué cardio prefieres?', tipo: 'uno', si: r => r.cardio !== 'no', ops: [['cualquiera', 'Me da igual', ''], ['trote', 'Trotar', ''], ['caminata', 'Caminar', ''], ['bici', 'Bicicleta', ''], ['eliptica', 'Elíptica', '']] },
    { k: 'molestias', t: '¿Tienes alguna molestia que deba cuidar?', sub: 'Dejo fuera los ejercicios que más cargan esa zona. Si no tienes ninguna, sigue adelante.', tipo: 'varios', ops: [['rodillas', 'Rodillas'], ['hombros', 'Hombros'], ['espalda', 'Espalda baja']] },
    { k: 'zonas', t: '¿Qué zonas quieres trabajar más?', sub: 'Opcional. Les doy un poco más de trabajo.', tipo: 'varios', ops: [['pecho', 'Pecho'], ['espalda', 'Espalda'], ['hombros', 'Hombros'], ['brazos', 'Brazos'], ['piernas', 'Piernas'], ['gluteos', 'Glúteos'], ['abdomen', 'Abdomen']] },
    { k: 'cuerpo', t: 'Unos datos más', sub: 'Opcionales. Sirven para ajustar el cardio y los descansos.', tipo: 'cuerpo' }
  ];
  function aplica(i) { const p = PREG[i]; return !p.si || p.si(ui.enc.r); }
  function vEncuesta() {
    const i = ui.enc.i, p = PREG[i], r = ui.enc.r;
    let cuerpo = '', siguiente = true;
    if (p.tipo === 'texto') cuerpo = '<label class="campo"><input id="enc-texto" maxlength="30" autocomplete="given-name" placeholder="Tu nombre" value="' + esc(r[p.k] || '') + '"></label>';
    else if (p.tipo === 'uno') {
      siguiente = false;
      cuerpo = p.ops.map(o => '<button class="opcion" data-a="enc-uno" data-v="' + o[0] + '" aria-pressed="' + (String(r[p.k]) === String(o[0])) + '"><b>' + o[1] + '</b>' + (o[2] ? '<span>' + o[2] + '</span>' : '') + '</button>').join('');
    } else if (p.tipo === 'dias') {
      cuerpo = '<div class="dias-sel">' + LETRAS.map((l, d) => '<button data-a="enc-dia" data-v="' + d + '" aria-label="' + DIAS[d] + '" aria-pressed="' + (r.dias.indexOf(d) >= 0) + '">' + l + '</button>').join('') + '</div>' +
        '<p class="tenue chico" style="margin-top:12px">' + (r.dias.length ? r.dias.length + (r.dias.length === 1 ? ' día marcado' : ' días marcados') : 'Marca al menos un día') + '</p>';
    } else if (p.tipo === 'varios') {
      cuerpo = p.ops.map(o => '<button class="opcion" data-a="enc-varios" data-v="' + o[0] + '" aria-pressed="' + (r[p.k].indexOf(o[0]) >= 0) + '"><b>' + o[1] + '</b></button>').join('');
    } else {
      cuerpo = '<div class="tres"><label class="campo"><span>Edad</span><input id="enc-edad" inputmode="numeric" value="' + esc(r.edad || '') + '"></label>' +
        '<label class="campo"><span>Peso (kg)</span><input id="enc-peso" inputmode="decimal" value="' + esc(r.peso || '') + '"></label>' +
        '<label class="campo"><span>Estatura (cm)</span><input id="enc-estatura" inputmode="numeric" value="' + esc(r.estatura || '') + '"></label></div>';
    }
    const visibles = PREG.map((x, n) => n).filter(aplica), pos = visibles.indexOf(i) + 1;
    return {
      cab: '<div class="enc-cab"><button class="liga" data-a="enc-atras">Atrás</button><div class="avance"><i style="width:' + Math.round(100 * pos / visibles.length) + '%"></i></div><span class="chico tenue">' + pos + ' de ' + visibles.length + '</span></div>',
      html: '<section class="enc"><h1>' + p.t + '</h1>' + (p.sub ? '<p class="sub">' + p.sub + '</p>' : '<div style="height:14px"></div>') + cuerpo + '</section>',
      pie: siguiente ? '<button class="btn primario" data-a="enc-sig">' + (i === PREG.length - 1 ? 'Ver mi plan' : 'Siguiente') + '</button>' : ''
    };
  }
  function encAvanza() {
    let i = ui.enc.i + 1;
    while (i < PREG.length && !aplica(i)) i++;
    if (i < PREG.length) { ui.enc.i = i; render(false, 'der'); return; }
    const r = ui.enc.r;
    ui.plan = { r, ops: Gen.opciones(r), sel: 0 }; ui.enc = null; render(false, 'der');
  }

  // ---------- Opciones de plan ----------
  function vPlan() {
    const p = ui.plan;
    return {
      cab: '<div class="enc-cab"><button class="liga" data-a="plan-atras">Cambiar respuestas</button></div>',
      html: '<section class="enc"><h1>Tu plan, ' + esc(p.r.nombre) + '</h1><p class="sub">Para ' + Gen.OBJ[p.r.objetivo] + '. Elige la opción que mejor te acomode; después puedes cambiar lo que quieras.</p>' +
        p.ops.map((o, i) => '<button class="plan" data-a="plan-sel" data-v="' + i + '" aria-pressed="' + (i === p.sel) + '"><span class="etq">' + o.etiqueta + '</span><h2>' + o.titulo + '</h2><ul>' +
          o.detalle.map(d => '<li>' + esc(d) + '</li>').join('') + '</ul><div class="medidor"><span>Frente al plan ideal</span><div class="avance"><i style="width:' + o.pct + '%"></i></div><b>' + o.cerca + '</b></div></button>').join('') +
        '<p class="aviso" style="margin-top:16px">Si tienes una lesión o dolor, consulta a un médico o fisioterapeuta antes de empezar.</p></section>',
      pie: '<button class="btn primario" data-a="plan-crear">Crear mi rutina</button>'
    };
  }

  // ---------- Sesión de entrenamiento ----------
  // No hay un orden obligatorio: cualquier serie de cualquier ejercicio se puede marcar cuando sea.
  function sesion(crear, dia) {
    const s = st();
    if (!s.active && crear) {
      const d = s.routine.dias[dia];
      // Un día de esta semana que ya pasó se registra en su fecha; hoy y los que vienen, en la de hoy.
      const fd = fechaDeSemana(dia), fecha = fd < S.hoy() ? fd : S.hoy();
      s.active = { fecha, dia, nombre: d.items.length ? d.nombre : 'Entrenamiento', inicio: Date.now(), hechos: {} };
      // Memoria del día: si hoy ya se guardó parte de este entrenamiento, esas series salen marcadas y se sigue con las que faltan.
      const previo = regRutina(fecha);
      if (previo) d.items.forEach(it => {
        const g = (previo.items || []).find(y => y.uid ? y.uid === it.uid : y.ex === it.ex), n = g ? (g.sets || []).length : 0;
        if (n) { s.active.hechos[it.uid] = it.series.map((x, i) => i < n); s.active.retoma = true; }
      });
      A.preparar(); A.permiso(); A.pantalla(true); S.guardar();
    }
    return s.active;
  }
  // Los ejercicios cambiados "solo por hoy" vuelven a ser los de siempre al terminar o cancelar.
  function regresarTemporales(a) {
    if (!a || !a.temp) return;
    const s = st();
    Object.keys(s.routine.dias).forEach(d => { const l = s.routine.dias[d].items; l.forEach((it, i) => {
      if (!a.temp[it.uid]) return;
      const o = JSON.parse(a.temp[it.uid]);
      o.hist = [it.ex].concat(o.hist || []).filter((x, k, t) => x !== o.ex && t.indexOf(x) === k).slice(0, 6);
      l[i] = o;
    }); });
    a.temp = null; S.tocar('routine');
  }
  function cancelarEntrenamiento() {
    const s = st(), a = s.active; if (!a) return;
    pararTimer(true); A.pantalla(false); regresarTemporales(a);
    s.active = null; S.guardar(); ui.ej = null; ui.tab = 'hoy'; ui.verDia = null; render(); toast('Entrenamiento cancelado. No se guardó nada.');
  }
  function hecho(uid, i) { const a = st().active; return !!(a && a.hechos[uid] && a.hechos[uid][i]); }
  function avance() {
    const a = st().active; let n = 0;
    if (a) Object.keys(a.hechos).forEach(u => a.hechos[u].forEach(x => { if (x) n++; }));
    return n;
  }
  function terminar() {
    const s = st(), a = s.active;
    if (!a) return;
    const items = []; let seg = 0, n = 0;
    Object.keys(s.routine.dias).forEach(d => s.routine.dias[d].items.forEach(it => {
      const h = a.hechos[it.uid] || [], sets = it.series.filter((x, i) => h[i]).map(serieReg), delDia = +d === +a.dia;
      // Los ejercicios del día se guardan aunque no se hayan hecho, para saber qué tanto se completó.
      if (sets.length || delDia) items.push({ rid: s.rutinas.actual, uid: it.uid, ex: it.ex, nombre: S.ejercicio(it.ex).nombre, u: uni(it), ud: udi(it), plan: delDia ? it.series.length : sets.length, sets });
      n += sets.length;
      // Minutos: solo cuentan los ejercicios con todas sus series hechas (tiempo estimado, con descansos).
      if (sets.length && sets.length >= it.series.length) seg += Gen.minutosItem(it) * 60;
    }));
    pararTimer(true); A.pantalla(false);
    regresarTemporales(a);
    s.active = null;
    if (!n) { S.guardar(); render(); toast('No marcaste ninguna serie'); return; }
    const min = Math.round(seg / 60), prev = registro(a.fecha), juntos = (prev ? prev.items || [] : []).map(x => Object.assign({ rid: prev.rid || s.rutinas.base }, x));
    // Si ya había algo guardado ese día, lo nuevo se suma al mismo ejercicio en vez de repetirlo.
    items.forEach(x => {
      const o = juntos.find(y => y.rid === x.rid && (y.uid ? y.uid === x.uid : y.ex === x.ex));
      if (!o) { juntos.push(x); return; }
      // Al retomar, lo marcado ya incluye lo de antes: se reemplaza en vez de sumarse.
      if (a.retoma) { if (x.sets.length >= (o.sets || []).length) o.sets = x.sets; o.plan = Math.max(x.plan, o.sets.length); o.uid = o.uid || x.uid; return; }
      if (!o.plan) o.plan = Math.max((o.sets || []).length, x.plan);
      o.sets = (o.sets || []).concat(x.sets); o.uid = o.uid || x.uid;
    });
    const tot = totalesReg(juntos);
    s.logs[a.fecha] = { fecha: a.fecha, rid: s.rutinas.actual, nombre: a.nombre, u: unidad(), min: a.retoma ? Math.max(min, prev ? prev.min || 0 : 0) : (prev ? prev.min || 0 : 0) + min, items: juntos, plan: tot.plan, hechas: tot.hechas, updatedAt: Date.now() };
    S.tocar('logs'); ui.ej = null; ui.tab = 'hoy'; ui.verDia = null; render();
    const av = avanceReg(s.logs[a.fecha]), hechos = items.filter(x => x.sets.length).length;
    abrir(cabHoja('Entrenamiento guardado') + '<div class="resumen"><div><b>' + n + '</b><span>series</span></div><div><b>' + duracion(min) + '</b><span>tiempo</span></div><div><b>' + hechos + '</b><span>' + (hechos === 1 ? 'ejercicio' : 'ejercicios') + '</span></div></div><p class="tenue">Completaste el ' + av.pct + '% del día: ' + av.hechas + ' de ' + av.plan + ' series. Ya quedó marcado en tu calendario.</p><div style="margin-top:18px"><button class="btn primario" data-a="cerrar">Listo</button></div>');
    sincronizar(false);
  }

  // ---------- Descanso (va en la misma pantalla del ejercicio) ----------
  let tickT = null;
  function corriendo() { return st().timer.fin > 0; }
  // Tarjeta del descanso en la pantalla de bloqueo del iPhone (app instalada, iOS 16.2 o más nuevo).
  // iOS la quita sola cuando termina el descanso; con 0 segundos se quita de inmediato.
  function tarjeta(seg) {
    try {
      const L = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Descanso; if (!L) return;
      if (!seg) { L.parar().catch(() => {}); return; }
      const it = itemActual(), a = st().active, h = it && a && a.hechos[it.uid] ? a.hechos[it.uid] : [], e = it ? S.ejercicio(it.ex) : null, f = e ? (S.fotos(e)[0] || '') : '', c = st().settings;
      L.iniciar({ segundos: seg, nombre: e ? e.nombre : 'Descanso', imagen: /img\/dib\//.test(f) ? f.replace(/^.*\//, '').replace(/\.png$/, '') : '',
        serie: h.filter(Boolean).length, total: it ? it.series.length : 0, sonido: !!c.sonido, cuenta: !!c.cuenta, silencio: !!c.enSilencio, tarjeta: c.tarjeta !== false }).catch(() => {});
    } catch (e) { /* sin tarjeta */ }
  }
  // Al volver a la app: si desde la pantalla de bloqueo quitaron o reiniciaron el descanso, el reloj de la app se pone igual.
  function sincronizarMotor() {
    try {
      const L = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Descanso; if (!L || !L.estado) return;
      L.estado().then(r => {
        const t = st().timer, fin = Math.round((r && r.fin) || 0);
        if (!fin && t.fin > Date.now() + 1500) pararTimer(true);
        else if (fin && Math.abs(fin - t.fin) > 1500) { t.fin = fin; if (r.total) t.total = r.total; S.guardar(); if (!tickT) tickT = setInterval(tick, 200); pintarTimer(); }
      }).catch(() => {});
    } catch (e) { /* sin puente */ }
  }
  function iniciarTimer(seg, texto) {
    const t = st().timer;
    t.total = seg; t.fin = Date.now() + seg * 1000; S.guardar();
    A.programar(seg, texto); tarjeta(seg);
    if (!tickT) tickT = setInterval(tick, 200);
    pintarTimer();
  }
  function pararTimer(silencio) {
    const t = st().timer;
    clearInterval(tickT); tickT = null;
    t.fin = 0; S.guardar();
    if (silencio) A.cancelar();
    tarjeta(0);
    pintarTimer();
  }
  function tick() {
    const t = st().timer;
    if (!t.fin) { clearInterval(tickT); tickT = null; return; }
    const ms = t.fin - Date.now();
    if (ms > 0) { pintarTimer(); return; }
    // En la app nativa, si acabó hace rato, la notificación ya sonó: no repetir el pitido.
    const yaAviso = A.nativo && -ms > 2500;
    clearInterval(tickT); tickT = null; t.fin = 0; S.guardar();   // la tarjeta la quita el iPhone al sonar el final
    if (yaAviso) A.cancelar();
    else if (!A.sonoATiempo()) A.ahora();
    else { A.quitarAviso(); if (navigator.vibrate) navigator.vibrate([200, 100, 200]); }
    pintarTimer();
    const fila = $('#t-fila');
    if (fila) { fila.classList.add('listo'); setTimeout(() => { const f = $('#t-fila'); if (f) f.classList.remove('listo'); }, 1800); }
    else toast('Descanso terminado');
  }
  // Actualiza solo el reloj y su botón, sin redibujar la pantalla (para no cerrar el teclado).
  function pintarTimer() {
    const r = $('#t-reloj'), b = $('#t-btn'), it = itemActual();
    if (!r || !it) return;
    const t = st().timer, on = t.fin > 0;
    r.textContent = reloj(on ? Math.ceil((t.fin - Date.now()) / 1000) : it.rest);
    r.classList.toggle('on', on);
    if (!b) return;
    b.textContent = on ? 'Parar' : 'Iniciar';
    b.classList.toggle('parar', on);
  }

  // ---------- Hoy ----------
  function fechaDeSemana(d) { const h = new Date(); h.setDate(h.getDate() - (S.diaSemana(h) - 1) + (d - 1)); return S.fechaISO(h); }
  function estadoSync() {
    const m = st().sync;
    if (!D.configurado()) return '<span class="punto"></span>Guardado en este teléfono';
    if (!m.conectado) return '<span class="punto"></span>Guardado en este teléfono. Conecta Google Drive en Ajustes';
    if (m.pendiente) return '<span class="punto pend"></span>Guardado en el teléfono. Se sube a Drive cuando haya internet';
    return '<span class="punto ok"></span>Copia en Drive al día' + (m.ultima ? ', ' + hace(m.ultima) : '');
  }
  function filaItem(it, accion, i) {
    const e = S.ejercicio(it.ex), h = (st().active && st().active.hechos[it.uid]) || [], g = !st().active && ui.regDia && accion === 'ej-abrir' ? (ui.regDia.items || []).find(y => y.uid ? y.uid === it.uid : y.ex === it.ex) : null, n = g ? Math.min((g.sets || []).length, it.series.length) : h.filter(Boolean).length;
    return '<button class="fila-in" data-a="' + accion + '" data-v="' + i + '">' + miniFoto(e) + '<span class="cuerpo"><b>' + esc(e.nombre) + '</b><span>' + esc(resumenItem(it)) + '</span></span>' +
'</button>' + (n && accion === 'ej-abrir' ? '<i class="avance-l ' + (n >= it.series.length ? 'v' : n / it.series.length <= 0.25 ? 'r' : 'a') + '" aria-label="' + n + ' de ' + it.series.length + ' series"></i>' : '');
  }
  // ---------- Hoy: la semana, bloques y mover días ----------
  const DESCANSO = () => ({ nombre: 'Descanso', items: [] });
  // Qué tanto se hizo de un entrenamiento guardado: series hechas contra las planeadas. Los de antes no traen el dato y cuentan como completos.
  function avanceReg(r) {
    if (!r || !r.plan) return { pct: 100, nivel: 'v', sabe: false };
    const pct = Math.min(100, Math.round(100 * (r.hechas || 0) / r.plan));
    return { pct, nivel: pct < 25 ? 'r' : pct < 75 ? 'a' : 'v', hechas: r.hechas || 0, plan: r.plan, sabe: true };
  }
  function totalesReg(items) {
    let plan = 0, hechas = 0;
    items.forEach(it => { const n = (it.sets || []).length, p = it.plan || n; plan += p; hechas += Math.min(n, p); });
    return { plan, hechas };
  }
  // Un día puede traer dos entrenamientos juntos: cada ejercicio dice de cuál es en "b".
  function bloques(items) {
    const l = [], idx = {};
    items.forEach((it, i) => { const k = it.b || ''; if (!(k in idx)) { idx[k] = l.length; l.push({ nombre: k, is: [] }); } l[idx[k]].is.push(i); });
    return l;
  }
  // Series hechas de un grupo de ejercicios: las del entrenamiento en curso o, si no hay, las ya guardadas ese día.
  function hechasDe(items, is, reg) {
    let n = 0, t = 0;
    is.forEach(i => {
      const it = items[i]; t += it.series.length;
      if (reg) { const g = (reg.items || []).find(y => y.uid ? y.uid === it.uid : y.ex === it.ex); n += g ? Math.min((g.sets || []).length, it.series.length) : 0; }
      else it.series.forEach((x, k) => { if (hecho(it.uid, k)) n++; });
    });
    return { n, t };
  }
  // Cambios "solo esta semana": se guarda cómo estaban los días y el lunes siguiente regresan solos.
  function guardarSemana(ds) {
    const r = st().routine, dom = fechaDeSemana(7);
    if (!r.temp || r.temp.hasta !== dom) r.temp = { hasta: dom, dias: {} };
    ds.forEach(d => { if (!r.temp.dias[d]) r.temp.dias[d] = JSON.parse(JSON.stringify(r.dias[d])); });
  }
  function regresarSemana() {
    const r = st().routine; if (!r || !r.temp) return;
    const ahora = {};
    Object.keys(r.dias).forEach(d => r.dias[d].items.forEach(it => { ahora[it.uid] = it; }));
    Object.keys(r.temp.dias).forEach(d => {
      const o = r.temp.dias[d];
      // Cada ejercicio vuelve a su día, pero con las series y pesos que tenga ahora.
      o.items = o.items.map(it => { const n = ahora[it.uid]; if (!n) return it; const c = Object.assign({}, n); if (it.b) c.b = it.b; else delete c.b; return c; });
      r.dias[d] = o;
    });
    delete r.temp; S.tocar('routine');
  }
  function vencerSemana() { const r = st().routine; if (r && r.temp && S.hoy() > r.temp.hasta && !st().active) regresarSemana(); }
  // blq: nombre del bloque a mover cuando el día junta dos entrenamientos; vacío = el día completo.
  function moverDia(de, a, modo, alcance, blq) {
    const s = st(), r = s.routine, dias = r.dias;
    if (s.active) { toast('Termina o cancela el entrenamiento antes de mover días'); return false; }
    if (alcance === 'semana') guardarSemana([de, a]); else delete r.temp;
    let O = dias[de], resto = DESCANSO(); const D = dias[a];
    if (blq) {
      const mios = O.items.filter(it => (it.b || '') === blq), otros = O.items.filter(it => (it.b || '') !== blq), nombres = bloques(otros).map(x => x.nombre);
      if (nombres.length === 1) otros.forEach(it => { delete it.b; });
      mios.forEach(it => { delete it.b; });
      resto = { nombre: nombres.filter(Boolean).join(' + ') || 'Entrenamiento', items: otros }; O = { nombre: blq, items: mios };
    }
    if (!D.items.length) { dias[a] = O; dias[de] = resto; }
    else if (modo === 'cambiar' && !blq) { dias[a] = O; dias[de] = D; }
    else {
      D.items.forEach(it => { if (!it.b) it.b = D.nombre; }); O.items.forEach(it => { if (!it.b) it.b = O.nombre; });
      dias[a] = { nombre: D.nombre + ' + ' + O.nombre, items: D.items.concat(O.items) }; dias[de] = resto;
    }
    S.tocar('routine'); return true;
  }
  function hojaMover(d) {
    const dias = st().routine.dias, o = dias[d], bl = bloques(o.items);
    if (!ui.mov || ui.mov.de !== d) ui.mov = { de: d, a: 0, modo: 'juntar', alcance: 'semana', blq: '' };
    const m = ui.mov, ocupado = m.a && dias[m.a].items.length > 0, que = m.blq || o.nombre, n = m.blq ? o.items.filter(it => it.b === m.blq).length : o.items.length;
    const seg = (a, v, t, act, off) => '<button data-a="' + a + '" data-v="' + esc(v) + '" aria-pressed="' + (act === v) + '"' + (off ? ' disabled' : '') + '>' + esc(t) + '</button>';
    abrir(cabHoja('Mover ' + que, DIAS[d - 1] + ', ' + n + (n === 1 ? ' ejercicio' : ' ejercicios')) +
      (bl.length > 1 ? '<p class="campo-t" style="margin-top:0">¿Qué mueves?</p><div class="dias-opc una">' + [['', 'Todo el día']].concat(bl.map(b => [b.nombre, b.nombre])).map(x => '<button data-a="mov-blq" data-v="' + esc(x[0]) + '" aria-pressed="' + (m.blq === x[0]) + '"><b>' + esc(x[1]) + '</b></button>').join('') + '</div>' : '') +
      '<p class="campo-t"' + (bl.length > 1 ? '' : ' style="margin-top:0"') + '>¿A qué día?</p><div class="dias-opc">' + DIAS.map((n, i) => i + 1 === d ? '' : '<button data-a="mov-a" data-v="' + (i + 1) + '" aria-pressed="' + (m.a === i + 1) + '"><b>' + n + '</b><span>' + esc(dias[i + 1].items.length ? dias[i + 1].nombre : 'Descanso') + '</span></button>').join('') + '</div>' +
      // Este renglón siempre está, para que la hoja no brinque al elegir un día libre u ocupado.
      '<p class="campo-t">' + (ocupado ? 'Ese día ya tiene ' + esc(dias[m.a].nombre) : m.a ? 'Ese día está libre' : 'Si ese día ya tiene entrenamiento') + '</p><div class="seg ancho' + (ocupado ? '' : ' apagado') + '">' + seg('mov-modo', 'juntar', 'Juntar los dos', m.blq ? 'juntar' : m.modo, !ocupado) + seg('mov-modo', 'cambiar', 'Intercambiarlos', m.blq ? 'juntar' : m.modo, !ocupado || !!m.blq) + '</div>' +
      '<p class="campo-t">¿Por cuánto tiempo?</p><div class="seg ancho">' + seg('mov-alc', 'semana', 'Solo esta semana', m.alcance) + seg('mov-alc', 'siempre', 'Todas las semanas', m.alcance) + '</div>' +
      '<p class="tenue chico" style="margin-top:10px">' + (m.alcance === 'semana' ? 'El lunes tu rutina vuelve a como estaba.' : st().routine.temp ? 'Esta semana ya tiene cambios: la semana se queda como esté ahora, todas las semanas.' : 'El cambio se queda en tu rutina.') + '</p>' +
      '<div style="margin-top:16px"><button class="btn primario" data-a="mov-ok"' + (m.a ? '' : ' disabled') + '>Mover</button></div>');
  }
  function hojaDiaVacio(d) {
    const hay = Object.keys(st().routine.dias).some(k => st().routine.dias[k].items.length);
    abrir(cabHoja(DIAS[d - 1] + ' está libre', 'Ármalo tú o pídeselo a la IA') +
      '<div class="pila"><button class="btn primario" data-a="vacio-yo" data-v="' + d + '">Agregar ejercicios</button><button class="btn" data-a="vacio-ia" data-v="' + d + '">' + ESTRELLA.replace('<svg', '<svg class="ico-btn"') + 'Armarlo con IA</button></div>' +
      (hay ? '<p class="tenue chico" style="margin-top:12px">Para traer aquí el entrenamiento de otro día, deja presionado ese día y elige a dónde moverlo.</p>' : ''));
  }
  const ASA = '<button class="asa" data-arr="ej" aria-label="Mantén y arrastra para cambiar el orden"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14"/></svg></button>';
  // El registro de ese día, solo si es de la rutina en uso: cada rutina lleva su propia semana.
  function regRutina(f) { const r = registro(f); return r && S.deRutina(r) ? S.soloRutina(r) : null; }
  function vHoy() {
    vencerSemana(); ui.regDia = null;
    if (!st().rutinas.lista.length) return { cab: '<div class="cab-fila"><h1>Hoy</h1></div>', html: '<p class="vacio">Todavía no tienes una rutina.</p><div class="pila"><button class="btn primario" data-a="rut-nueva">Crear rutina</button></div>', tabs: true };
    const s = st(), hoyN = S.diaSemana(), ed = !!ui.dia, ver = ui.dia || ui.verDia || hoyN, dia = s.routine.dias[ver], a = s.active, items = dia.items;
    let h = '<div class="semana">' + LETRAS.map((l, i) => {
      const d = i + 1, f = fechaDeSemana(d), listo = regRutina(f), plan = s.routine.dias[d].items.length > 0;
      return '<button data-a="hoy-dia" data-v="' + d + '" class="' + (d === ver ? 'sel ' : '') + (d === hoyN ? 'hoy ' : '') + (listo ? 'hecho ' + avanceReg(listo).nivel : plan ? 'toca' : '') + '" aria-label="' + DIAS[i] + (listo ? ', entrenado al ' + avanceReg(listo).pct + ' por ciento' : plan ? ', toca entrenar' : ', descanso') + '"><span>' + l + '</span><b>' + (+f.slice(8)) + '</b><i></i></button>';
    }).join('') + '</div>';
    if (ed) {
      // Editar sin salir de Hoy: el nombre se escribe arriba y los ejercicios se ordenan con las rayitas.
      if (s.routine.temp) h += '<p class="aviso-sem">Semana cambiada: el lunes vuelve a tu rutina normal.</p>';
      h += items.length ? '<div class="lista-cab"><div><h2>Ejercicios</h2><p class="tenue chico">' + items.length + ' ejercicios, unos ' + duracion(Gen.minutosDia(items)) + '</p></div><span class="pildora hueco" aria-hidden="true">Iniciar</span></div><div class="tarjeta lista-ej">' + items.map((it, i) => '<div class="fila desl" data-fila="' + i + '"><div class="fila-acc"><button data-a="fila-cambiar" data-v="' + i + '"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7H5M9 3L5 7l4 4M4 17h15M15 13l4 4-4 4"/></svg></i><span>Reemplazar</span></button><button class="rojo" data-a="fila-quitar" data-v="' + i + '"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg></i><span>Eliminar</span></button></div><div class="fila-cont">' + filaItem(it, 'ej-abrir-ed', i) + ASA + '</div></div>').join('') + '</div><p class="tenue chico" style="margin-top:12px">Desliza un ejercicio hacia la izquierda para reemplazarlo o eliminarlo. Tócalo para cambiar sus series y arrastra las rayitas para ordenarlos.</p>'
        : '<p class="vacio">Este día es de descanso. Agrega un ejercicio para convertirlo en día de entrenamiento.</p>';
      return {
        cab: '<div class="cab-fila"><input class="titulo-ed" data-c="dia-nombre" maxlength="50" value="' + esc(items.length ? dia.nombre : '') + '" placeholder="' + (items.length ? 'Nombre del día' : 'Descanso') + '" aria-label="Nombre de este día"' + (items.length ? '' : ' disabled') + '><button class="pildora" data-a="rut-volver">Listo</button></div>',
        html: h, pie: '<button class="btn primario" data-a="it-agregar">Agregar ejercicio</button>', tabs: true
      };
    }
    if (s.routine.temp) h += '<p class="aviso-sem">Semana cambiada: el lunes vuelve a tu rutina normal. <button class="liga" data-a="sem-deshacer">Deshacer</button></p>';
    if (items.length) {
      const bl = bloques(items), reg = regRutina(fechaDeSemana(ver)), av = reg ? avanceReg(reg) : null;
      ui.regDia = a ? null : reg;
      h += '<div class="lista-cab"><div><h2>Ejercicios</h2><p class="tenue chico">' + items.length + ' ejercicios, unos ' + duracion(Gen.minutosDia(items)) + (a ? ', ' + avance() + ' series hechas' : '') + '</p></div>' +
        (a ? '<span class="dos-pild"><button class="pildora gris" data-a="ent-cancelar">Cancelar</button><button class="pildora parar" data-a="ent-terminar">Terminar</button></span>' : '<button class="pildora' + (av && av.pct >= 100 ? ' gris' : '') + '" data-a="ent-empezar" data-v="' + ver + '">' + (ver > hoyN ? 'Iniciar' : !reg ? (ver < hoyN ? 'Registrar' : 'Iniciar') : av.pct >= 100 ? 'Hecho ✓' : 'Continuar') + '</button>') + '</div>';
      if (bl.length > 1) {
        // Dos entrenamientos en el día: un bloque abierto a la vez; al completar uno se abre el siguiente.
        const guardado = a ? null : reg, completo = k => { const x = hechasDe(items, bl[k].is, guardado); return x.n >= x.t; }, mio = ui.blq && ui.blq.dia === ver ? ui.blq.k : null, cerrados = mio === -1;
        // Abierto: el que tocaste; si ya lo completaste (o no has tocado ninguno), el primero que falte. Tocar el abierto cierra todos.
        let ab = cerrados ? -1 : mio != null && bl[mio] ? mio : bl.findIndex((b, k) => !completo(k));
        if (!cerrados && ab < 0) ab = 0;
        ui.blqAb = ab;
        h += bl.map((b, k) => {
          const x = hechasDe(items, b.is, guardado), sub = b.is.map(i => items[i]), fin = x.n >= x.t, pct = x.t ? x.n / x.t : 0, niv = !x.n ? '' : pct < .25 ? ' r' : pct < .75 ? ' a' : ' v';
          return '<div class="tarjeta bloque' + (k === ab ? ' abierto' : '') + (fin ? ' listo' : '') + '"><button class="blq-cab" data-a="blq" data-v="' + k + '" aria-expanded="' + (k === ab) + '"><span class="blq-n' + niv + '">' + (fin ? '✓' : k + 1) + '</span><span class="cuerpo"><b>' + esc(b.nombre || 'Otros ejercicios') + '</b><span>' + sub.length + (sub.length === 1 ? ' ejercicio' : ' ejercicios') + ', unos ' + duracion(Gen.minutosDia(sub)) + (x.n ? ' · ' + x.n + ' de ' + x.t + ' series' : '') + '</span></span><span class="chev">›</span></button>' +
            (k === ab ? '<div class="lista-ej">' + b.is.map(i => '<div class="fila">' + filaItem(items[i], 'ej-abrir', i) + '</div>').join('') + '</div>' : '') + '</div>';
        }).join('');
      } else h += '<div class="tarjeta lista-ej">' + items.map((it, i) => '<div class="fila">' + filaItem(it, 'ej-abrir', i) + '</div>').join('') + '</div>';
      if (!a && ver < hoyN) h += '<p class="tenue chico" style="margin-top:12px">Este día ya pasó: lo que marques se guarda en su fecha, no en la de hoy.</p>';
      if (av && !a) h += '<p class="tenue chico" style="margin-top:12px">' + (av.sabe ? 'Registrado: ' + av.hechas + ' de ' + av.plan + ' series, el ' + av.pct + '%.' : 'Este día ya está registrado.') + '</p>';
    } else {
      h += '<p class="vacio">' + (ver === hoyN ? 'Hoy toca descansar. El descanso también es parte del plan.' : 'Día de descanso.') + '</p>' +
        (a ? '<button class="btn" data-a="ent-terminar">Terminar el entrenamiento en curso</button>' : '<div class="pila"><button class="btn" data-a="vacio-yo" data-v="' + ver + '">Agregar ejercicios</button><button class="btn" data-a="vacio-ia" data-v="' + ver + '">' + ESTRELLA.replace('<svg', '<svg class="ico-btn"') + 'Armarlo con IA</button></div>');
    }
    return {
      cab: '<div class="cab-fila"><h1>' + esc(items.length ? dia.nombre : 'Descanso') + '</h1><button class="redondo mini" data-a="hoy-menu" data-v="' + ver + '" aria-label="Opciones de este día"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button></div>',
      html: h + '<p class="estado-sync">' + estadoSync() + '</p>', tabs: true
    };
  }

  // ---------- Un ejercicio: series, descanso, notas ----------
  function itemActual() { return ui.ej && st().routine ? st().routine.dias[ui.ej.dia].items[ui.ej.i] : null; }
  function copiaItem() { const it = itemActual(), a = st().active; return JSON.stringify({ it, h: a && a.hechos[it.uid] ? a.hechos[it.uid] : null }); }
  function finEdicion() { const sale = ui.ej.salir; if (sale) ui.ej = null; else { ui.ej.editar = false; ui.ej.rueda = false; ui.ej.copia = null; } if (sale) render(false, 'izq'); else suave(() => render(true)); }
  function numeroSerie(se, i) { let n = 0; for (let k = 0; k <= i; k++) if (se[k].tipo !== 'c') n++; return n; }
  function vEjercicio() {
    const x = ui.ej, dia = st().routine.dias[x.dia], it = dia.items[x.i];
    if (!it) { ui.ej = null; return pantalla(); }
    const e = S.ejercicio(it.ex), ed = x.editar, cardio = e.tipo === 'k', a = st().active;
    const porLado = e.lado && !cardio ? '<small>Por ' + esc(e.lado) + '</small>' : '';
    let h = '<section class="ej' + (ed ? ' editando' : '') + '"><div class="ej-img">' + fotoGrande(e) + G.Musculos.figura(e) + (e.lado ? '<button class="lado-ico" data-a="ej-lado" aria-label="Se hace primero con un lado y luego con el otro"></button>' : '') + '</div>' +
      '<div class="ej-titulo"><h1>' + esc(e.nombre) + '</h1><button class="info" data-a="ej-info" aria-label="Cómo se hace">i</button></div>';
    h += '<h2 class="sub-t">Series</h2><div class="tarjeta' + (cardio ? ' cardio' : '') + '"><div class="st-cab' + (porLado ? ' doble' : '') + '"><span></span><span>' + (cardio ? 'Tiempo (min)' : 'Repeticiones' + porLado) + '</span>' + (cardio ? '<button class="st-uni" data-a="ej-dist" aria-label="Cambiar entre millas y kilómetros">Distancia (<b>' + udi(it) + '</b>)</button>' : '<button class="st-uni" data-a="ej-unidad" aria-label="Cambiar entre libras y kilos">Peso (<b>' + uni(it) + '</b>)' + porLado + '</button>') + (ed ? '<span></span>' : '') + '</div>';
    h += it.series.map((se, i) => {
      const ok = hecho(it.uid, i), texto = !/^\d*$/.test(se.reps || '');
      return '<div class="st-fila' + (ok && !ed ? ' hecha' : '') + (se.tipo === 'c' ? ' cal' : '') + '" data-fila="' + i + '"><span class="st-izq">' +
        (ed ? '<button class="menos" data-a="se-quitar" data-v="' + i + '" aria-label="Quitar serie">−</button>' : '') +
        '<button class="circ' + (se.tipo === 'c' ? ' cal' : '') + (ok && !ed ? ' ok' : '') + (ui.pop === i ? ' pop' : '') + '" data-a="se-circ" data-v="' + i + '" aria-label="' + (ed ? 'Cambiar tipo de serie' : 'Marcar serie') + '">' + (se.tipo === 'c' ? 'C' : numeroSerie(it.series, i)) + '</button></span>' +
        (cardio ? (ed ? '<input class="num" data-c="se-min" data-v="' + i + '" value="' + esc(minDe(se.reps)) + '" inputmode="none" data-tec="1" placeholder="–" aria-label="Minutos">'
            : '<button class="num ro' + (minDe(se.reps) ? '' : ' vacio') + '" data-a="num-editar" data-c="se-min" data-v="' + i + '" aria-label="Minutos">' + esc(minDe(se.reps) || '–') + '</button>')
          : ed ? '<input class="num' + (texto && String(se.reps).length > 7 ? ' txt' : '') + '" data-c="se-reps" data-v="' + i + '" value="' + esc(se.reps) + '" ' + (texto ? '' : 'inputmode="none" data-tec="1"') + ' aria-label="Repeticiones">'
          : '<button class="num ro' + (texto && String(se.reps).length > 7 ? ' txt' : '') + '" data-a="num-editar" data-c="se-reps" data-v="' + i + '" aria-label="Repeticiones">' + esc(se.reps || '–') + '</button>') +
        (cardio ? (ed ? '<input class="num" data-c="se-dist" data-v="' + i + '" value="' + esc(se.dist || '') + '" inputmode="none" data-tec="1" placeholder="–" aria-label="Distancia">'
            : '<button class="num ro' + (se.dist ? '' : ' vacio') + '" data-a="num-editar" data-c="se-dist" data-v="' + i + '" aria-label="Distancia">' + esc(se.dist || '–') + '</button>')
          : ed ? '<input class="num" data-c="se-peso" data-v="' + i + '" value="' + esc(se.peso) + '" inputmode="none" data-tec="1" placeholder="–" aria-label="Peso">'
          : '<button class="num ro' + (se.peso ? '' : ' vacio') + '" data-a="num-editar" data-c="se-peso" data-v="' + i + '" aria-label="Peso">' + esc(se.peso || '–') + '</button>') +
        (ed ? '<button class="asa" data-arr="serie" aria-label="Mantén y arrastra para cambiar el orden"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14"/></svg></button>' : '') + '</div>';
    }).join('');
    if (ed) h += '<button class="st-agregar" data-a="se-agregar"><span>+</span>Agregar nueva serie</button>' +
      '<p class="tenue chico st-nota">Toca el círculo para marcar una serie como calentamiento (C). Arrastra las rayitas para cambiar el orden.</p>';
    h += '<div class="st-desc" id="t-fila"><span>Descanso</span><button class="t-reloj' + (x.rueda ? ' abierta' : '') + '" id="t-reloj" data-a="' + (ed ? 't-rueda' : 'num-editar') + '" data-c="rest" aria-label="Tiempo de descanso">' + reloj(it.rest) + '</button>' +
      (ed ? '<span class="t-hueco"></span><span></span>' : '<button class="pildora suave" id="t-btn" data-a="t-toggle">Iniciar</button>') + '</div>' + (x.rueda ? rueda(it.rest) : '') + '</div>';
    if (!ed && !cardio) h += filaSugerencia(it, e);
    // Las notas solo se escriben en modo Editar; fuera de él se leen.
    h += '<h2 class="sub-t">Notas</h2>' + (ed ? '<textarea class="notas" data-c="ej-nota" maxlength="300" placeholder="Por ejemplo: asiento en la posición 4, 2 repeticiones de reserva">' + esc(it.nota || '') + '</textarea>'
      : '<p class="notas lectura' + (it.nota ? '' : ' vacia') + '">' + esc(it.nota || '') + '</p>');
    const ico = d => '<span class="ico"><svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg></span>';
    if (ed) h += (x.salir ? '<button class="fila-liga" data-a="it-cambiar">' + ico('<path d="M7 9h11l-3-3M17 15H6l3 3"/>') + '<span>Reemplazar ejercicio</span></button>' : '') +
      '<button class="fila-liga" data-a="ej-editar" data-id="' + esc(it.ex) + '">' + ico('<path d="M5 19l1-4L16 5l3 3L9 18z"/>') + '<span>Cambiar nombre, tips o imagen</span></button>' +
      '<button class="quitar-ej" data-a="it-quitar">Quitar ejercicio de este día</button>';
    else h += '<button class="fila-liga" data-a="ej-progreso">' + ico('<path d="M5 16l4-4 3 3 6-7M14 8h4v4"/>') + '<span>Progreso del ejercicio</span><span class="chev">›</span></button>';
    h += '</section>';
    const cuenta = '<span class="cuenta">' + (x.i + 1) + ' de ' + dia.items.length + '</span>';
    return {
      cab: ed ? '<div class="ej-cab ed"><button class="pildora gris" data-a="ej-cancelar">Cancelar</button>' + cuenta + '<button class="pildora" data-a="ej-guardar-ed">Guardar</button></div>'
        : '<div class="ej-cab"><button class="redondo" data-a="ej-volver" aria-label="Volver"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>' + cuenta +
          '<span class="flechas"><button data-a="ej-mover" data-v="-1" aria-label="Ejercicio anterior"' + (x.i === 0 ? ' disabled' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button><button data-a="ej-mover" data-v="1" aria-label="Ejercicio siguiente"' + (x.i === dia.items.length - 1 ? ' disabled' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></span>' +
          '<button class="redondo" data-a="ej-menu" aria-label="Más opciones"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button></div>',
      html: h,
      pie: ed ? '' : (a ? '<div class="flota-dos"><button class="flota gris" data-a="ent-cancelar">Cancelar</button><button class="flota gris" data-a="ent-terminar">Terminar entrenamiento</button></div>' : '<button class="flota" data-a="ent-empezar" data-v="' + x.dia + '">Comienza a entrenar</button>')
    };
  }

  // Peso sugerido: sale de la última vez que se hizo el ejercicio. Solo aparece si cambia algo.
  function filaSugerencia(it, e) {
    const normales = it.series.filter(x => x.tipo !== 'c'), vacias = normales.some(x => !x.peso), sg = P.sugerir(it, uni(it));
    if (!sg) return vacias && e.equipo !== 'cuerpo' ? '<p class="st-sug solo"><span>Sin historial de este ejercicio. Empieza con un peso que te deje 2 repeticiones de sobra.</span></p>' : '';
    if (!vacias && !normales.some(x => P.num(x.peso) < P.num(sg.peso))) return '';
    const cuando = P.corta(sg.fecha), antes = sg.antes + ' ' + sg.uAntes + ' × ' + sg.reps;
    return '<p class="st-sug"><span><b>Peso sugerido: ' + esc(sg.peso) + ' ' + uni(it) + '</b>' + (sg.subir ? 'Completaste ' + esc(antes) + ' el ' + cuando + '. Toca subir.' : 'El ' + cuando + ' hiciste ' + esc(antes) + '.') + '</span><button class="pildora suave" data-a="sug-usar" data-v="' + esc(sg.peso) + '">Usar</button></p>';
  }

  // ---------- Ruedita para el tiempo de descanso (máximo 5 minutos) ----------
  const PASO_R = 32, MAX_DESC = 300;
  function rueda(seg) {
    const col = (k, vals) => '<div class="rueda-col" data-k="' + k + '"><i></i>' + vals.map(v => '<button data-a="rueda-ir" data-v="' + v + '">' + String(v).padStart(2, '0') + '</button>').join('') + '<i></i></div>';
    const mins = [0, 1, 2, 3, 4, 5], segs = []; for (let i = 0; i < 60; i += 5) segs.push(i);
    return '<div class="rueda" id="rueda" data-m="' + Math.floor(seg / 60) + '" data-s="' + Math.round((seg % 60) / 5) + '"><div class="rueda-banda"></div>' + col('m', mins) + '<span class="rueda-pts">:</span>' + col('s', segs) + '</div>';
  }
  let ruedaT = null;
  function prepararRueda() {
    const r = $('#rueda'); if (!r) return;
    r.querySelectorAll('.rueda-col').forEach(c => {
      c.scrollTop = (+r.dataset[c.dataset.k]) * PASO_R;
      c.addEventListener('scroll', () => { clearTimeout(ruedaT); ruedaT = setTimeout(leerRueda, 90); }, { passive: true });
    });
    marcarRueda();
  }
  function marcarRueda() {
    document.querySelectorAll('#rueda .rueda-col').forEach(c => { const i = Math.round(c.scrollTop / PASO_R); c.querySelectorAll('button').forEach((b, k) => b.classList.toggle('sel', k === i)); });
  }
  function leerRueda() {
    const it = itemActual(), cm = $('#rueda [data-k="m"]'), cs = $('#rueda [data-k="s"]');
    if (!it || !cm || !cs) return;
    const m = Math.max(0, Math.min(5, Math.round(cm.scrollTop / PASO_R)));
    let s = Math.max(0, Math.min(11, Math.round(cs.scrollTop / PASO_R))) * 5;
    if (m === 5 && s > 0) { s = 0; cs.scrollTo({ top: 0, behavior: 'smooth' }); }
    marcarRueda();
    const seg = Math.min(MAX_DESC, m * 60 + s);
    if (seg === it.rest) return;
    it.rest = seg; S.tocar('routine');
    // Si el descanso ya va corriendo, sigue con el tiempo nuevo.
    if (corriendo()) { if (seg > 0) iniciarTimer(seg, 'Sigue: ' + S.ejercicio(it.ex).nombre); else pararTimer(true); }
    pintarTimer();
  }

  // ---------- Rutina ----------
  // ---------- Rutina con IA ----------
  const IA = G.IA;
  const ESTRELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.6 4.9 3.1 7.4 8 8-4.9.6-7.4 3.1-8 8-.6-4.9-3.1-7.4-8-8 4.9-.6 7.4-3.1 8-8z"/><path class="chica" d="M19 15.5c.25 2 1.25 3 3.25 3.25-2 .25-3 1.25-3.25 3.25-.25-2-1.25-3-3.25-3.25 2-.25 3-1.25 3.25-3.25z"/></svg>';
  function botonIA(alcance) { return '<button class="ia-btn" data-a="ia-abrir" data-v="' + alcance + '" aria-label="Armar con inteligencia artificial">' + ESTRELLA + '</button>'; }
  function hojaIAConfig() {
    const c = IA.config(), p = c.proveedor;
    abrir(cabHoja('Ajustes de IA', 'La clave se guarda solo en este teléfono') +
      '<div class="seg ancho" role="group">' + Object.keys(IA.PROVEEDORES).map(k => '<button data-a="ia-prov" data-v="' + k + '" aria-pressed="' + (k === p) + '">' + IA.PROVEEDORES[k].nombre.split(' ')[0] + (IA.PROVEEDORES[k].gratis ? ' · gratis' : '') + '</button>').join('') + '</div>' +
      '<p class="tenue chico" style="margin-top:12px">' + (p === 'gemini'
        ? 'Gemini tiene un nivel gratis: entras con tu cuenta de Google a Google AI Studio, creas una clave y la pegas aquí. No pide tarjeta. En el nivel gratis, Google puede usar lo que le mandas para mejorar sus productos.'
        : 'Claude cobra por uso: cada rutina cuesta unos centavos de dólar de saldo que recargas en la consola de Anthropic. Tu suscripción de Claude no sirve aquí; es una cuenta aparte.') + '</p>' +
      '<p style="margin-top:8px"><a class="liga" href="' + IA.PROVEEDORES[p].clave + '" target="_blank" rel="noopener">Conseguir mi clave de ' + IA.PROVEEDORES[p].nombre.split(' ')[0] + '</a></p>' +
      '<label class="campo"><span>Clave</span><input id="ia-clave" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Pega aquí tu clave" value="' + esc(c.claves[p] || '') + '"></label>' +
      '<div class="pila" style="margin-top:18px"><button class="btn primario" data-a="ia-guardar">Guardar y cargar modelos</button>' +
      (c.claves[p] ? '<button class="btn peligro" data-a="ia-borrar-clave">Borrar la clave</button>' : '') + '</div>');
  }
  // Si todavía no hay clave de IA, primero se abre la hoja para ponerla.
  function abrirIA(alcance, dia) {
    ui.ia = { alcance, dia, diaBase: alcance === 'dia' ? dia : 0, pedido: '', usarPerfil: true, actual: false };
    if (IA.listo()) hojaIA(); else hojaIAConfig();
  }
  function hojaIA() {
    const x = ui.ia, c = IA.config(), p = c.proveedor, mods = c.modelos[p] || [], enc = st().profile && st().profile.encuesta;
    if (x.cargando) { abrir('<div class="ia-cargando"><div class="ia-gira">' + ESTRELLA + '</div><h2>Armando tu rutina…</h2><p class="tenue">Puede tardar de 10 segundos a un minuto, según el esfuerzo.</p></div>'); return; }
    if (x.resultado) {
      const r = x.resultado;
      abrir(cabHoja(x.alcance === 'dia' ? 'Propuesta para el ' + DIAS[x.dia - 1].toLowerCase() : 'Propuesta para tu semana', IA.PROVEEDORES[p].nombre.split(' ')[0] + ' · ' + (mods.find(m => m.id === c.modelo[p]) || { nombre: c.modelo[p] }).nombre) +
        (r.explicacion ? '<p class="ia-expl">' + esc(r.explicacion) + '</p>' : '') +
        '<div class="tarjeta lista-ej">' + Object.keys(r.dias).sort().map(d => {
          const y = r.dias[d];
          return '<div class="fila"><span class="cuerpo"><b>' + DIAS[d - 1] + (y.items.length ? ' · ' + esc(y.nombre) : '') + '</b><span>' +
            (y.items.length ? esc(y.items.map(it => S.ejercicio(it.ex).nombre + ' ' + it.series.length + '×' + it.series[it.series.length - 1].reps).join(', ')) : 'Descanso') + '</span></span></div>';
        }).join('') + '</div>' +
        (r.quitados.length ? '<p class="tenue chico" style="margin-top:10px">Quité ' + r.quitados.length + ' ejercicio(s) que la IA propuso y que no están en la app o no van con tus molestias.</p>' : '') +
        '<div class="pila" style="margin-top:18px"><button class="btn primario" data-a="ia-usar">Usar esta rutina</button><button class="btn" data-a="ia-otra">Pedir otra versión</button></div>');
      return;
    }
    abrir(cabHoja(x.alcance === 'dia' ? 'Armar el ' + DIAS[x.dia - 1].toLowerCase() + ' con IA' : 'Armar tu semana con IA', 'La IA elige solo entre los ejercicios de la app') +
      (x.diaBase ? '<div class="seg ancho"><button data-a="ia-alc" data-v="dia" aria-pressed="' + (x.alcance === 'dia') + '">Solo el ' + DIAS[x.diaBase - 1].toLowerCase() + '</button><button data-a="ia-alc" data-v="semana" aria-pressed="' + (x.alcance !== 'dia') + '">Toda la semana</button></div><p class="tenue chico" style="margin:8px 0 14px">' + (x.alcance === 'dia' ? 'La IA ve tu semana y arma este día con lo que le falta. Si para tu objetivo conviene repartir mejor los demás días, elige Toda la semana.' : 'La IA parte de tu rutina actual y ajusta los días que haga falta.') + '</p>' : '') +
      '<label class="campo" style="margin-top:0"><span>¿Qué quieres?</span><textarea id="ia-pedido" maxlength="600" placeholder="Por ejemplo: quiero ganar músculo pero también trotar 2 días; me duele un poco el hombro derecho; tengo 70 minutos.">' + esc(x.pedido || '') + '</textarea></label>' +
      (enc && !enc.manual ? '<label class="interruptor"><span>Usar mis datos de la encuesta<small>Objetivo, nivel, días, tiempo, equipo, molestias, edad y medidas</small></span><input type="checkbox" id="ia-perfil"' + (x.usarPerfil !== false ? ' checked' : '') + '></label>' : '') +
      '<label class="interruptor"><span>Partir de mi rutina actual<small>Para pedir cambios en lugar de una rutina nueva</small></span><input type="checkbox" id="ia-actual"' + (x.actual ? ' checked' : '') + '></label>' +
      '<div class="ia-ajustes"><label class="campo"><span>Modelo</span><select id="ia-modelo">' + (mods.length ? mods.map(m => '<option value="' + esc(m.id) + '"' + (m.id === c.modelo[p] ? ' selected' : '') + '>' + esc(m.nombre) + '</option>').join('') : '<option value="">Cargando modelos…</option>') + '</select></label>' +
      '<div class="campo"><span>Esfuerzo</span><div class="seg ancho">' + Object.keys(IA.ESFUERZO).map(k => '<button data-a="ia-esfuerzo" data-v="' + k + '" aria-pressed="' + (k === c.esfuerzo) + '">' + IA.ESFUERZO[k] + '</button>').join('') + '</div></div></div>' +
      '<p class="tenue chico">Más esfuerzo = piensa más y tarda más' + (p === 'claude' ? ' (y cuesta un poco más)' : '') + '. Usando ' + IA.PROVEEDORES[p].nombre + '. <button class="liga" data-a="ia-config">Cambiar</button></p>' +
      '<div style="margin-top:16px"><button class="btn primario" data-a="ia-generar">' + ESTRELLA.replace('<svg', '<svg class="ico-btn"') + 'Generar rutina</button></div>');
    if (!mods.length) cargarModelos(false);
  }
  async function cargarModelos(avisar) {
    const c = IA.config(), p = c.proveedor;
    try {
      const l = await IA.modelos(p, c.claves[p]);
      const c2 = IA.config(); c2.modelos[p] = l;
      if (!l.some(m => m.id === c2.modelo[p])) c2.modelo[p] = l.length ? l[0].id : '';
      IA.guardar(c2);
      if (ui.ia && !hoja.hidden) hojaIA();
      if (avisar) toast(l.length + ' modelos disponibles');
    } catch (e) {
      toast(e.message === 'sin-internet' ? 'Sin internet' : e.message);
      if (ui.ia && !hoja.hidden && !avisar) hojaIAConfig();
    }
  }
  function leerHojaIA() {
    const x = ui.ia, t = $('#ia-pedido'), pf = $('#ia-perfil'), ac = $('#ia-actual'), m = $('#ia-modelo');
    if (t) x.pedido = t.value.trim();
    if (pf) x.usarPerfil = pf.checked;
    if (ac) x.actual = ac.checked;
    if (m && m.value) { const c = IA.config(); c.modelo[c.proveedor] = m.value; IA.guardar(c); }
  }

  // ---------- Elegir, ver y editar ejercicios ----------
  function listaPick() {
    const q = (($('#pick-q') || {}).value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const l = S.todos().filter(e => (!ui.grupo || e.grupo === ui.grupo) && (!q || e.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').indexOf(q) >= 0));
    return l.length ? l.map(e => '<button class="fila" data-a="pick-ok" data-id="' + esc(e.id) + '">' + miniFoto(e) + '<span class="cuerpo"><b>' + esc(e.nombre) + '</b><span>' + (G.GRUPOS[e.grupo] || '') + '</span></span></button>').join('') : '<p class="vacio">No hay ejercicios con ese nombre. Puedes crear el tuyo.</p>';
  }
  function recomendados() {
    const ref = ui.ej || ui.pickDe, it = ref && st().routine ? st().routine.dias[ref.dia].items[ref.i] : null; if (!it) return '';
    const enc = st().profile.encuesta, l = P.alternativas(it, st().routine.dias[ref.dia]);
    const a = st().active, orig = a && a.temp && a.temp[it.uid] ? JSON.parse(a.temp[it.uid]) : null;
    const antes = (orig ? [orig.ex] : []).concat(it.hist || [], orig ? orig.hist || [] : []).filter((x, k, t) => x !== it.ex && t.indexOf(x) === k).slice(0, 5);
    const usados = antes.length ? '<h3 class="pick-t">Ya usaste aquí</h3><div class="tarjeta lista-ej recs">' + antes.map(id => { const e = S.ejercicio(id); return '<div class="fila"><button class="fila-in" data-a="pick-ok" data-id="' + esc(id) + '">' + miniFoto(e) + '<span class="cuerpo"><b>' + esc(e.nombre) + '</b><span>' + (orig && orig.ex === id ? 'El de tu rutina' : 'Lo cambiaste antes') + '</span></span></button></div>'; }).join('') + '</div>' : '';
    if (!l.length) return usados;
    return usados + '<h3 class="pick-t">Recomendados</h3><p class="tenue chico">Trabajan lo mismo que ' + esc(S.ejercicio(it.ex).nombre) + '. Las repeticiones se ponen solas según tu objetivo.</p><div class="tarjeta lista-ej recs">' + l.map(x => {
      const e = x.e, m = G.Musculos.texto(e).p.join(', '), n = Gen.nuevoItem(e, enc, ref.i);
      return '<div class="fila"><button class="fila-in" data-a="pick-ok" data-id="' + esc(e.id) + '">' + miniFoto(e) + '<span class="cuerpo"><b>' + esc(e.nombre) + '</b><span>' + esc([m, P.equipo(e)].filter(Boolean).join(' · ')) + (x.conEquipo ? '' : ' · fuera de tu equipo') + '</span></span><span class="hechas">' + n.series.length + ' × ' + esc(n.series[0].reps) + '</span></button></div>';
    }).join('') + '</div><h3 class="pick-t">Todos los ejercicios</h3>';
  }
  function hojaPick(modo) {
    abrir(cabHoja(modo === 'cambiar' ? 'Reemplazar ejercicio' : 'Agregar ejercicio') + (modo === 'cambiar' ? recomendados() : '') +
      '<label class="campo" style="margin-top:0"><input id="pick-q" data-c="pick-q" type="search" placeholder="Buscar ejercicio"></label>' +
      '<div class="chips" style="margin-top:10px"><button class="chip" data-a="pick-g" data-v="" aria-pressed="' + (!ui.grupo) + '">Todos</button>' + Object.keys(G.GRUPOS).filter(g => g !== 'otro').map(g => '<button class="chip" data-a="pick-g" data-v="' + g + '" aria-pressed="' + (ui.grupo === g) + '">' + G.GRUPOS[g] + '</button>').join('') + '</div>' +
      '<div class="lista" id="pick-lista">' + listaPick() + '</div><div style="margin-top:16px"><button class="btn" data-a="ej-nuevo">Crear un ejercicio propio</button></div>');
    ui.pick = { modo };
  }
  function ponerEjercicio(id) {
    if (ui.pick && ui.pick.modo === 'log') {
      const f = ui.pick.fecha, dS = S.diaSemana(new Date(f + 'T12:00:00')), n = DIAS[dS - 1].toLowerCase(), e0 = S.ejercicio(id);
      ui.pick = null; agregarAlRegistro(f, id); render(true);
      abrir(cabHoja('Agregado: ' + e0.nombre, '¿Lo dejo también en tu rutina?') + '<div class="pila"><button class="btn primario" data-a="cal-ver" data-v="' + f + '">Solo ese día</button><button class="btn" data-a="cal-a-rutina" data-v="' + f + '" data-id="' + esc(id) + '">También los ' + n + (/s$/.test(n) ? '' : 's') + ', de ahora en adelante</button></div>');
      return;
    }
    // ref: el ejercicio abierto o, si se reemplaza desde la lista en modo editar, la fila que se deslizó.
    const ref = ui.ej || (ui.pickDe ? Object.assign({ salir: true }, ui.pickDe) : null);
    const nDia = ref ? ref.dia : ui.dia, d = st().routine.dias[nDia], e = S.ejercicio(id), pick = ui.pick || { modo: 'agregar' };
    if (pick.modo === 'cambiar' && ref) {
      // El ejercicio nuevo llega con sus series y repeticiones según el objetivo; el peso lo pones tú.
      const it = d.items[ref.i];
      if (it && it.ex !== id) {
        // Al cambiar de ejercicio desde el entrenamiento se pregunta si es solo por hoy o para siempre.
        if (!ref.salir && !pick.alcance) {
          abrir(cabHoja('Cambiar por ' + e.nombre, 'En lugar de ' + S.ejercicio(it.ex).nombre) + '<div class="pila"><button class="btn primario" data-a="cambio-alcance" data-v="hoy" data-id="' + esc(id) + '">Solo hoy</button><button class="btn" data-a="cambio-alcance" data-v="siempre" data-id="' + esc(id) + '">De ahora en adelante</button></div>' +
            '<p class="tenue chico" style="margin-top:12px">Solo hoy: al terminar o cancelar el entrenamiento, tu rutina vuelve a tener ' + esc(S.ejercicio(it.ex).nombre) + '. De ahora en adelante: el cambio se queda en tu rutina.</p>');
          ui.pick = pick; return;
        }
        const hoy = pick.alcance === 'hoy';
        let a = st().active;
        if (hoy) { a = sesion(true, ref.dia); a.temp = a.temp || {}; if (!a.temp[it.uid]) a.temp[it.uid] = JSON.stringify(it); }
        else {
          it.hist = [it.ex].concat(it.hist || []).filter((x, k, t) => x !== id && t.indexOf(x) === k).slice(0, 6);
          if (a && a.temp) delete a.temp[it.uid];
        }
        const n = Gen.nuevoItem(e, st().profile.encuesta, ref.i);
        if (e.tipo === 'k') { n.series = [{ reps: '15 min', peso: '', tipo: 'n' }]; n.rest = 0; n.nota = ''; }
        it.ex = id; it.series = n.series; it.rest = n.rest; it.nota = n.nota;
        if (a) delete a.hechos[it.uid];
        S.tocar('routine'); cerrar(); if (ui.ej) render(false, 'fade'); else render(true);
        toast((hoy ? 'Solo por hoy: ' : 'Listo: ') + e.nombre + ', ' + resumenItem(it));
        return;
      }
    } else {
      if (!d.items.length && (!d.nombre || d.nombre === 'Descanso')) d.nombre = 'Entrenamiento';
      const it = Gen.nuevoItem(e, st().profile.encuesta, d.items.length);
      if (e.tipo === 'k') { it.series = [{ reps: '15 min', peso: '', tipo: 'n' }]; it.rest = 0; it.nota = ''; }
      if (d.items.length && d.items[d.items.length - 1].b) it.b = d.items[d.items.length - 1].b;
      d.items.push(it);
    }
    S.tocar('routine'); cerrar(); render(true);
  }
  function hojaEjercicio(id) {
    const e = S.ejercicio(id), m = G.Musculos.texto(e);
    abrir(cabHoja(e.nombre, G.GRUPOS[e.grupo] || '') + fotoGrande(e) +
      (m.p.length ? '<div class="musc-info">' + G.Musculos.figura(e) + '<div><p><b>Principales</b>' + esc(m.p.join(', ')) + '</p>' + (m.s.length ? '<p><b>Secundarios</b>' + esc(m.s.join(', ')) + '</p>' : '') + '</div></div>' : '') +
      ((e.tips || []).length ? '<ul class="tips-l">' + e.tips.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '<p class="tenue" style="margin-top:12px">Todavía no tiene tips. Agrega los tuyos.</p>') +
      '<div style="margin-top:18px"><button class="btn" data-a="ej-editar" data-id="' + esc(id) + '">Cambiar nombre, tips o imagen</button></div>');
  }
  function hojaEditarEj(id) {
    const e = id ? S.ejercicio(id) : { nombre: '', grupo: ui.grupo || 'pecho', tips: [] };
    const propio = !id || !G.EX[id], pick = ui.pick;
    abrir(cabHoja(id ? 'Editar ejercicio' : 'Ejercicio nuevo') +
      '<label class="campo" style="margin-top:0"><span>Nombre</span><input id="ej-nombre" maxlength="60" value="' + esc(e.nombre) + '"></label>' +
      (propio ? '<label class="campo"><span>Zona</span><select id="ej-grupo">' + Object.keys(G.GRUPOS).map(g => '<option value="' + g + '"' + (e.grupo === g ? ' selected' : '') + '>' + G.GRUPOS[g] + '</option>').join('') + '</select></label>' : '') +
      '<label class="campo"><span>Tips, uno por renglón</span><textarea id="ej-tips">' + esc((e.tips || []).join('\n')) + '</textarea></label>' +
      '<label class="interruptor" style="margin-top:14px"><span>Se hace por lado<small>Primero un lado del cuerpo y luego el otro; muestra el círculo mitad y mitad</small></span><input type="checkbox" id="ej-lado"' + (e.lado ? ' checked' : '') + '></label>' +
      '<label class="campo"><span>Imagen propia (opcional)</span><input id="ej-foto" type="file" accept="image/*"></label>' +
      '<div class="pila" style="margin-top:18px"><button class="btn primario" data-a="ej-guardar" data-id="' + esc(id || '') + '">Guardar ejercicio</button>' +
      (id && propio ? '<button class="btn peligro" data-a="ej-borrar" data-id="' + esc(id) + '">Borrar ejercicio</button>' : '') +
      (id && !propio && st().custom.cambios[id] ? '<button class="btn" data-a="ej-restaurar" data-id="' + esc(id) + '">Volver al original</button>' : '') + '</div>');
    ui.pick = id ? null : pick;
  }
  function reducirFoto(archivo) {
    return new Promise(res => {
      if (!archivo) return res(null);
      const img = new Image(), url = URL.createObjectURL(archivo);
      img.onload = () => {
        const k = Math.min(1, 560 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.6));
      };
      img.onerror = () => { URL.revokeObjectURL(url); res(null); };
      img.src = url;
    });
  }
  // ---------- Progreso de un ejercicio (solo se abre desde el ejercicio) ----------
  const fechaLarga = f => new Date(f + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
  function hojaProgreso(id) {
    const e = S.ejercicio(id), it = itemActual(), u = it && it.ex === id ? uni(it) : unidad(), l = P.deEjercicio(id, u), h = S.historial(id);
    if (!l.length) { abrir(cabHoja('Progreso', e.nombre) + '<p class="tenue">Aquí va a aparecer una gráfica con tu avance cada vez que hagas este ejercicio.</p>'); return; }
    const conPeso = l.some(x => x.max > 0), conReps = l.some(x => x.reps > 0);
    const METS = [];
    if (conPeso) METS.push(['max', 'Peso máximo'], ['vol', 'Volumen']);
    if (conReps) METS.push(['reps', 'Repeticiones']);
    if (!conPeso && !conReps) METS.push(['tiempo', 'Tiempo']);
    if (!ui.pe || ui.pe.id !== id || !METS.some(m => m[0] === ui.pe.met)) ui.pe = { id, met: METS[0][0] };
    const met = ui.pe.met, ult = l.slice(-16);
    const uni2 = { max: u, vol: u, reps: 'repeticiones', tiempo: /min/.test((h[0].sets[0] || {}).reps || '') ? 'min' : 's' }[met];
    const datos = ult.map(x => ({ etq: P.corta(x.fecha), v: x[met], n: P.fmt(x[met]), u: uni2, t: fechaLarga(x.fecha) + (met === 'max' && x.repsMax ? ' · ' + x.repsMax + ' repeticiones' : '') }));
    const fin = datos[datos.length - 1], mejor = l.reduce((a, x) => (x.max > a.max ? x : a), l[0]), primero = ult[0][met], cambio = fin.v - primero;
    let tiles = '<div><b>' + l.length + '</b><span>' + (l.length === 1 ? 'vez' : 'veces') + '</span></div>';
    if (conPeso) tiles = '<div><b>' + P.fmt(mejor.max) + '<small> ' + u + '</small></b><span>mejor peso, ' + P.corta(mejor.fecha) + '</span></div>' + tiles;
    if (ult.length > 1 && primero > 0) tiles += '<div><b>' + (cambio > 0 ? '+' : cambio < 0 ? '−' : '') + P.fmt(Math.abs(cambio)) + '</b><span>' + (met === 'max' || met === 'vol' ? u + ' ' : '') + 'desde ' + P.corta(ult[0].fecha) + '</span></div>';
    abrir(cabHoja('Progreso', e.nombre) + '<div class="resumen">' + tiles + '</div>' +
      (METS.length > 1 ? '<div class="seg ancho graf-met">' + METS.map(m => '<button data-a="pe-met" data-v="' + m[0] + '" aria-pressed="' + (m[0] === met) + '">' + m[1] + '</button>').join('') + '</div>' : '') +
      '<div class="tarjeta graf"><p class="g-lect"><b class="g-n">' + fin.n + '</b> <span class="g-u">' + fin.u + '</span><span class="g-t">' + fin.t + '</span></p>' + P.linea(datos, { sel: datos.length - 1, titulo: METS.find(m => m[0] === met)[1] + ' de ' + e.nombre }) + '</div>' +
      (met === 'vol' ? '<p class="tenue chico" style="margin-top:8px">Volumen: peso × repeticiones, sumando todas las series del día.</p>' : '') +
      '<h3 class="pick-t">Historial</h3><div class="lista">' + h.slice(0, 30).map(r => '<div class="fila"><span class="cuerpo"><b>' + fechaLarga(r.fecha) + '</b><span>' + r.sets.map(x => esc((x.kg ? x.kg + ' ' + (r.u || unidad()) + ' × ' : '') + (x.reps || '✓') + (x.dist ? ', ' + x.dist + ' ' + (r.ud || distancia()) : ''))).join(', ') + '</span></span></div>').join('') + '</div>');
  }

  // ---------- Progreso general ----------
  // Figura del cuerpo: cada músculo se pinta más fuerte entre más series le tocaron en el periodo.
  const PER_M = { sem: 'Esta semana', ant: 'Semana pasada', mes: '4 semanas' };
  function masDias(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return S.fechaISO(d); }
  function series(n) { return P.fmt(n) + (n === 1 ? ' serie' : ' series'); }
  function tarjetaMusculos() {
    const hoy = S.hoy(), lun = P.lunes(hoy), per = ui.pg.musc;
    const r = per === 'ant' ? [masDias(lun, -7), masDias(lun, -1)] : per === 'mes' ? [masDias(hoy, -27), hoy] : [lun, hoy];
    const m = P.porMusculo(r[0], r[1]), top = m.lista[0];
    ui.musc = m.lista;
    return '<div class="sub-fila"><h2 class="sub-t">Músculos trabajados</h2><button class="info chica" data-a="aj-info" data-n="Músculos trabajados" data-t="Entre más fuerte el color, más series le tocaron a ese músculo en el periodo. El músculo principal de un ejercicio cuenta la serie entera y el secundario, media. No cuenta el calentamiento. Toca un músculo para ver su número" aria-label="Cómo se lee">i</button></div>' +
      '<div class="tarjeta musc"><div class="seg ancho">' + Object.keys(PER_M).map(k => '<button data-a="pg-musc" data-v="' + k + '" aria-pressed="' + (k === per) + '">' + PER_M[k] + '</button>').join('') + '</div>' +
      G.Musculos.mapa(m.niveles) +
      '<p class="musc-lect" id="musc-lect">' + (top ? 'Lo más trabajado: <b>' + esc(top.nombre) + '</b>, ' + series(top.n) : 'Sin entrenamientos ' + (per === 'sem' ? 'esta semana todavía' : 'en este periodo')) + '</p>' +
      '<div class="musc-escala" aria-hidden="true"><span>Menos</span><i class="e1"></i><i class="e2"></i><i class="e3"></i><i class="e4"></i><span>Más</span></div>' +
      (top ? '<div class="zonas">' + m.lista.slice(0, 8).map((g, i) => '<div class="zona"><span>' + esc(g.nombre) + '</span><span class="z-pista"><i style="width:' + Math.max(3, Math.round(100 * g.n / m.max)) + '%;animation-delay:' + (i * 40) + 'ms"></i></span><b>' + P.fmt(g.n) + '</b></div>').join('') + '</div>' : '') + '</div>';
  }
  const MET = { ent: ['Entrenamientos', 'entrenamientos'], series: ['Series', 'series'], vol: ['Volumen', ''], min: ['Minutos', 'min'] };
  function vProgreso() {
    const s = st(), u = unidad(), pg = ui.pg, e = estadisticas(true), varias = s.rutinas.lista.length > 1;
    const cabP = '<h1>Progreso</h1>' + (varias && rutinaEnUso() ? '<p class="tenue chico">De tu rutina ' + esc(rutinaEnUso().nombre) + '</p>' : '');
    const total = Object.keys(s.logs).filter(f => registro(f) && S.deRutina(registro(f))).length;
    if (!total) return { cab: cabP, html: '<p class="vacio">' + (varias ? 'Todavía no hay entrenamientos con esta rutina.' : 'Todavía no hay entrenamientos guardados.') + ' Cuando termines el primero, aquí vas a ver tus gráficas por semana y por mes.</p>', tabs: true };
    const sem = P.general('sem', u), esta = sem[sem.length - 1], plan = Object.keys(s.routine.dias).filter(d => s.routine.dias[d].items.length).length;
    const ult4 = sem.slice(-5, -1), prom = ult4.reduce((a, c) => a + c.ent, 0) / 4;
    const cubos = pg.modo === 'mes' ? P.general('mes', u) : sem, met = pg.met;
    const datos = cubos.map(c => ({ etq: c.etq, v: c[met], n: P.fmt(c[met]), u: met === 'vol' ? u : met === 'ent' && c.ent === 1 ? 'entrenamiento' : MET[met][1], t: c.largo }));
    const fin = datos[datos.length - 1], marcas = P.marcas();
    let h = '<div class="resumen"><div><b>' + esta.ent + (plan ? '<small> de ' + plan + '</small>' : '') + '</b><span>esta semana</span></div><div><b>' + P.fmt(prom) + '</b><span>promedio semanal</span></div><div><b>' + e.racha + '</b><span>' + (e.racha === 1 ? 'semana seguida' : 'semanas seguidas') + '</span></div></div>';
    h += '<div class="seg ancho graf-met">' + Object.keys(MET).map(k => '<button data-a="pg-met" data-v="' + k + '" aria-pressed="' + (k === met) + '">' + MET[k][0] + '</button>').join('') + '</div>';
    h += '<div class="tarjeta graf"><div class="g-arriba"><p class="g-lect"><b class="g-n">' + fin.n + '</b> <span class="g-u">' + fin.u + '</span><span class="g-t">' + fin.t + '</span></p>' +
      '<span class="seg quieto"><button data-a="pg-modo" data-v="sem" aria-pressed="' + (pg.modo !== 'mes') + '">Semanas</button><button data-a="pg-modo" data-v="mes" aria-pressed="' + (pg.modo === 'mes') + '">Meses</button></span></div>' +
      P.barras(datos, { sel: datos.length - 1, entero: met !== 'vol', titulo: MET[met][0] + (pg.modo === 'mes' ? ' por mes' : ' por semana') }) + '</div>';
    if (met === 'vol') h += '<p class="tenue chico" style="margin-top:8px">Volumen: peso × repeticiones de todas tus series, en ' + (u === 'kg' ? 'kilos' : 'libras') + '.</p>';
    h += tarjetaMusculos();
    if (marcas.length) h += '<h2 class="sub-t">Mejores marcas del mes</h2><div class="tarjeta lista-ej">' + marcas.map(m => '<div class="fila"><span class="cuerpo"><b>' + esc(m.nombre) + '</b><span>' + P.corta(m.fecha) + ' · antes ' + P.fmt(m.antes) + ' ' + m.u + '</span></span><span class="hechas todas">' + P.fmt(m.peso) + ' ' + m.u + '</span></div>').join('') + '</div>';
    h += '<p class="tenue chico" style="margin-top:16px">El avance de cada ejercicio está dentro del ejercicio, en "Progreso del ejercicio".</p>';
    return { cab: cabP, html: h, tabs: true };
  }

  // ---------- Calendario ----------
  function estadisticas(soloRutina) {
    const fechas = Object.keys(st().logs).filter(f => registro(f) && (!soloRutina || S.deRutina(registro(f)))), hoy = new Date();
    const pref = S.fechaISO(hoy).slice(0, 7);
    const lunes = f => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - (S.diaSemana(d) - 1)); return S.fechaISO(d); };
    const semanas = {}; fechas.forEach(f => { semanas[lunes(f)] = 1; });
    let racha = 0; const c = new Date(lunes(S.fechaISO(hoy)) + 'T12:00:00');
    if (!semanas[S.fechaISO(c)]) c.setDate(c.getDate() - 7);
    while (semanas[S.fechaISO(c)]) { racha++; c.setDate(c.getDate() - 7); }
    let mejor = 0, seguidas = 0, previa = null;
    Object.keys(semanas).sort().forEach(k => {
      seguidas = previa && masDias(previa, 7) === k ? seguidas + 1 : 1; previa = k;
      if (seguidas > mejor) mejor = seguidas;
    });
    // El cumplimiento cuenta desde que existe la rutina en la app (o desde el primer entrenamiento, si no hay fecha).
    const enUso = st().rutinas.lista.find(x => x.id === st().rutinas.actual);
    return { mes: fechas.filter(f => f.slice(0, 7) === pref).length, racha, mejor, total: fechas.length, primera: enUso && enUso.creada ? S.fechaISO(new Date(enUso.creada)) : fechas.sort()[0] || '' };
  }
  // Números de un mes para el calendario: de todas las rutinas juntas.
  function resumenMes(y, m, primera) {
    const pref = S.fechaISO(new Date(y, m, 1)).slice(0, 7), u = unidad(), hoyISO = S.hoy(), ult = new Date(y, m + 1, 0).getDate();
    let ent = 0, min = 0, nSeries = 0, vol = 0, plan = 0;
    for (let d = 1; d <= ult; d++) {
      const dia = new Date(y, m, d), f = S.fechaISO(dia), r = registro(f);
      // Tocaba: un día pasado con entrenamiento en la rutina. Hoy solo cuenta cuando ya se entrenó.
      if (r || (primera && f >= primera && f < hoyISO && st().routine.dias[S.diaSemana(dia)].items.length)) plan++;
      if (!r) continue;
      ent++; min += Math.round(r.min || 0);
      (r.items || []).forEach(it => (it.sets || []).forEach(x => {
        if (x.tipo === 'c') return;
        nSeries++;
        if (P.soloNumero(x.reps)) vol += P.conv(P.num(x.kg), it.u || r.u || 'lb', u) * P.num(x.reps);
      }));
    }
    return { ent, min, series: nSeries, vol: Math.round(vol), plan, u };
  }
  // Dos datos generales para el calendario: el día de la semana en que más se entrena y lo que dura una sesión.
  function datosGenerales() {
    const porDia = [0, 0, 0, 0, 0, 0, 0]; let min = 0, conMin = 0, n = 0;
    Object.keys(st().logs).forEach(f => { const r = registro(f); if (!r) return; n++; porDia[S.diaSemana(new Date(f + 'T12:00:00')) - 1]++; if (r.min) { min += Math.round(r.min); conMin++; } });
    if (!n) return '';
    const mejor = porDia.indexOf(Math.max(...porDia));
    return '<div class="dos-datos"><div class="tarjeta"><span>Tu día más constante</span><b>' + DIAS[mejor] + '</b><small>' + porDia[mejor] + (porDia[mejor] === 1 ? ' entrenamiento' : ' entrenamientos') + '</small></div>' +
      '<div class="tarjeta"><span>Sesión promedio</span><b>' + (conMin ? duracion(Math.round(min / conMin)) : '–') + '</b><small>' + (conMin ? 'en ' + conMin + (conMin === 1 ? ' sesión' : ' sesiones') : 'sin tiempos todavía') + '</small></div></div>';
  }
  function duracion(min) { min = Math.round(min || 0); return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : ''); }
  function tarjetaMes(y, m, primera) {
    const r = resumenMes(y, m, primera), pct = r.plan ? Math.min(100, Math.round(100 * r.ent / r.plan)) : 0, C = 2 * Math.PI * 25;
    return '<div class="tarjeta mes-res"><div class="mr-arriba"><svg class="anillo" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25"/>' + (pct ? '<circle class="a" cx="32" cy="32" r="25" stroke-dasharray="' + (C * pct / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 32 32)"/>' : '') + '<text x="32" y="37" text-anchor="middle">' + (r.plan ? pct + '%' : '–') + '</text></svg>' +
      '<div><b>Cumplimiento de ' + MESES[m].toLowerCase() + '</b><span>' + (r.plan ? r.ent + ' de ' + r.plan + (r.plan === 1 ? ' día que tocaba' : ' días que tocaban') : 'Todavía no hay días que contar') + '</span></div></div>' +
      '<div class="mr-datos"><div><b>' + (r.min ? duracion(r.min) : '0 min') + '</b><span>entrenando</span></div><div><b>' + P.fmt(r.series) + '</b><span>series</span></div><div><b>' + P.fmt(r.vol) + '<small> ' + r.u + '</small></b><span>levantado</span></div></div></div>';
  }
  function vCalendario() {
    const hoy = new Date(), m = ui.mes || { y: hoy.getFullYear(), m: hoy.getMonth() }, e = estadisticas(), hoyISO = S.hoy();
    const primero = new Date(m.y, m.m, 1), hueco = S.diaSemana(primero) - 1, total = new Date(m.y, m.m + 1, 0).getDate();
    let celdas = LETRAS.map(l => '<span class="dsem">' + l + '</span>').join('');
    for (let i = 0; i < hueco; i++) celdas += '<span class="dia fuera"></span>';
    for (let d = 1; d <= total; d++) {
      const f = S.fechaISO(new Date(m.y, m.m, d)), plan = f >= hoyISO && st().routine.dias[S.diaSemana(new Date(m.y, m.m, d))].items.length > 0;
      celdas += '<button class="dia ' + (registro(f) ? 'hecho ' + avanceReg(registro(f)).nivel + ' ' : '') + (plan ? 'toca ' : '') + (!registro(f) && f < hoyISO && e.primera && f >= e.primera && st().routine.dias[S.diaSemana(new Date(m.y, m.m, d))].items.length ? 'falto ' : '') + (f === hoyISO ? 'es-hoy ' : '') + (f > hoyISO ? 'futuro' : '') + '" data-a="cal-dia" data-v="' + f + '">' + d + '<i></i></button>';
    }
    return {
      cab: '<div class="cab-fila"><h1>Calendario</h1><button class="info chica" data-a="cal-info" aria-label="Cómo leer el calendario">i</button></div>',
      html: '<div class="resumen"><div><b>' + e.racha + '</b><span>' + (e.racha === 1 ? 'semana seguida' : 'semanas seguidas') + '</span></div><div><b>' + e.mejor + '</b><span>mejor racha</span></div><div><b>' + e.total + '</b><span>en total</span></div></div>' +
        '<div class="mes-cab"><button data-a="cal-mes" data-v="-1" aria-label="Mes anterior">‹</button><h2>' + MESES[m.m] + ' ' + m.y + '</h2><button data-a="cal-mes" data-v="1" aria-label="Mes siguiente">›</button></div>' +
        '<div class="mes">' + celdas + '</div>' + tarjetaMes(m.y, m.m, e.primera) + datosGenerales(),
      tabs: true
    };
  }
  function anillo(pct, nivel, chico) {
    const C = 2 * Math.PI * 25;
    return '<svg class="anillo ' + nivel + (chico ? ' chico' : '') + '" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25"/>' + (pct ? '<circle class="a" cx="32" cy="32" r="25" stroke-dasharray="' + (C * pct / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 32 32)"/>' : '') + '<text x="32" y="38" text-anchor="middle">' + (chico && pct >= 100 ? '✓' : pct + (chico ? '' : '%')) + '</text></svg>';
  }
  // "4 series de 8 rep con 60 lb", "1 de 4 series de 8 rep" o, si cambiaron, la lista de cada serie.
  function loHecho(it, r) {
    const sets = it.sets || [], n = sets.length, plan = it.plan || n, u = it.u || r.u || 'kg', ud = it.ud || distancia();
    if (!n) return 'No lo hiciste';
    const igual = sets.every(x => (x.reps || '') === (sets[0].reps || '') && (x.kg || '') === (sets[0].kg || '') && (x.dist || '') === (sets[0].dist || ''));
    const rep = x => !x.reps ? '' : P.soloNumero(x.reps) ? x.reps + ' rep' : x.reps;
    const cuantas = n < plan ? n + ' de ' + plan + ' series' : n + (n === 1 ? ' serie' : ' series');
    if (igual) return cuantas + (rep(sets[0]) ? ' de ' + rep(sets[0]) : '') + (sets[0].kg ? ' con ' + sets[0].kg + ' ' + u : '') + (sets[0].dist ? ', ' + sets[0].dist + ' ' + ud : '');
    return cuantas + ': ' + sets.map(x => (x.kg ? x.kg + ' ' + u + ' × ' : '') + (x.reps || '✓') + (x.dist ? ' en ' + x.dist + ' ' + ud : '')).join(', ');
  }
  function registrarDia(f, d) {
    const s = st(), dia = s.routine.dias[d];
    const items = dia.items.map(it => ({ rid: s.rutinas.actual, uid: it.uid, ex: it.ex, nombre: S.ejercicio(it.ex).nombre, u: uni(it), ud: udi(it), plan: it.series.length, sets: it.series.map(serieReg) })), t = totalesReg(items);
    s.logs[f] = { fecha: f, rid: s.rutinas.actual, nombre: dia.items.length ? dia.nombre : 'Entrenamiento', u: unidad(), min: Gen.minutosDia(dia.items), items, plan: t.plan, hechas: t.hechas, updatedAt: Date.now() };
    S.tocar('logs');
  }
  function agregarAlRegistro(f, id) {
    const s = st(), e = S.ejercicio(id), it = Gen.nuevoItem(e, s.profile.encuesta, 0), r = registro(f) || { fecha: f, rid: s.rutinas.actual, nombre: 'Entrenamiento', u: unidad(), min: 0, items: [], plan: 0 }, nuevo = !registro(f);
    if (e.tipo === 'k') it.series = [{ reps: '15 min', peso: '', tipo: 'n' }];
    r.items = (r.items || []).concat([{ rid: s.rutinas.actual, ex: id, nombre: e.nombre, u: unidad(), ud: distancia(), plan: it.series.length, sets: it.series.map(x => ({ kg: '', reps: x.reps || '', tipo: x.tipo })) }]);
    if (nuevo || r.plan) { const t = totalesReg(r.items); r.plan = t.plan; r.hechas = t.hechas; }
    r.min = Math.round((r.min || 0) + Gen.minutosItem(it)); r.updatedAt = Date.now(); s.logs[f] = r; S.tocar('logs');
  }
  function hojaFecha(f) {
    const d = new Date(f + 'T12:00:00'), r = registro(f), dS = S.diaSemana(d), dias = st().routine.dias, dia = dias[dS], lista = st().rutinas.lista;
    const titulo = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    let h = cabHoja(titulo.charAt(0).toUpperCase() + titulo.slice(1), r ? r.nombre + (r.min ? ', ' + duracion(r.min) : '') : '');
    if (r) {
      const av = avanceReg(r), grupos = [], idx = {};
      (r.items || []).forEach((it, k) => { const id = S.ridItem(it, r); if (!(id in idx)) { idx[id] = grupos.length; grupos.push({ id, ks: [] }); } grupos[idx[id]].ks.push(k); });
      if (av.sabe) h += '<div class="reg-res">' + anillo(av.pct, av.nivel) + '<div><b>' + (av.pct >= 100 ? 'Entrenamiento completo' : 'Completaste el ' + av.pct + '%') + '</b><span>' + av.hechas + ' de ' + av.plan + ' series</span></div></div>';
      // Si ese día hubo ejercicios de dos rutinas, cada una va en su propio recuadro.
      h += grupos.map(g => {
        const ru = lista.find(x => x.id === g.id);
        const conCab = lista.length > 1 || grupos.length > 1, cerrado = !!(conCab && ui.regCerr && ui.regCerr[g.id]);
        return (conCab ? '<button class="grp-cab' + (cerrado ? '' : ' abierto') + '" data-a="reg-grp" data-id="' + esc(g.id) + '" aria-expanded="' + !cerrado + '"><span>Rutina ' + esc(ru ? ru.nombre : 'eliminada') + ' · ' + g.ks.length + (g.ks.length === 1 ? ' ejercicio' : ' ejercicios') + '</span><i class="chev">›</i></button>' : '') +
          '<div class="pleg' + (cerrado ? ' cerrado' : '') + '"><div class="pleg-in"><div class="tarjeta lista-ej reg">' + g.ks.map(k => {
          const it = r.items[k], e = S.ejercicio(it.ex), n = (it.sets || []).length, q = it.plan || n, pct = q ? Math.min(100, Math.round(100 * n / q)) : 0;
          return '<button class="fila" data-a="reg-ej" data-v="' + f + '" data-k="' + k + '">' + miniFoto(e) + '<span class="cuerpo"><b>' + esc(it.nombre || e.nombre) + '</b><span>' + esc(loHecho(it, r)) + '</span></span>' + anillo(pct, pct < 25 ? 'r' : pct < 75 ? 'a' : 'v', true) + '</button>';
        }).join('') + '</div></div></div>';
      }).join('') + (r.items && r.items.length ? '<p class="tenue chico" style="margin-top:10px">Toca un ejercicio para marcar sus series o corregir los números.</p>' : '<p class="tenue">Este día está marcado, pero sin ejercicios.</p>') +
        '<div class="pila" style="margin-top:16px"><button class="btn" data-a="cal-agregar" data-v="' + f + '">Agregar un ejercicio que hice</button><button class="btn peligro" data-a="cal-borrar" data-v="' + f + '">Marcar como no entrenado</button></div>';
    } else if (f > S.hoy()) {
      h += '<p class="tenue">' + (dia.items.length ? 'Ese día toca: ' + esc(dia.nombre) + '.' : 'Ese día toca descanso.') + '</p>';
    } else {
      const otros = Object.keys(dias).some(k => +k !== dS && dias[k].items.length);
      h += '<p class="tenue">Sin registro este día.' + (dia.items.length ? ' Tocaba: ' + esc(dia.nombre) + '.' : ' Tocaba descanso.') + ' ¿Qué hiciste?</p><div class="pila" style="margin-top:16px">' +
        (dia.items.length ? '<button class="btn primario" data-a="cal-marcar" data-v="' + f + '" data-d="' + dS + '">Lo que tocaba: ' + esc(dia.nombre) + '</button>' : '') +
        (otros ? '<button class="btn' + (dia.items.length ? '' : ' primario') + '" data-a="cal-otro" data-v="' + f + '">El entrenamiento de otro día</button>' : '') +
        '<button class="btn" data-a="cal-agregar" data-v="' + f + '">Otros ejercicios: los elijo yo</button></div>';
    }
    abrir(h);
  }
  // Un ejercicio de un día ya guardado: se marcan sus series y se corrigen repeticiones y peso.
  function hojaRegEj(f, k) {
    const r = registro(f), it = r.items[k], e = S.ejercicio(it.ex), u = it.u || r.u || unidad(), cardio = e.tipo === 'k', ud = it.ud || distancia();
    if (!ui.regEd || ui.regEd.f !== f || ui.regEd.k !== k) {
      let base = null; const dias = st().routine.dias;
      Object.keys(dias).forEach(d => dias[d].items.forEach(x => { if (it.uid ? x.uid === it.uid : x.ex === it.ex) base = base || x; }));
      const sets = it.sets || [], n = Math.max(it.plan || 0, sets.length, 1);
      ui.regEd = { f, k, cardio, filas: Array.from({ length: n }, (_, i) => { const g = sets[i], b = base ? base.series[Math.min(i, base.series.length - 1)] : null, ult = sets[sets.length - 1], reps = g ? g.reps : b ? b.reps : ult ? ult.reps : ''; return cardio ? { on: !!g, reps: minDe(reps), kg: g ? g.dist || '' : b && ud === udi(base) ? b.dist || '' : '' } : { on: !!g, reps, kg: g ? g.kg : b ? b.peso || '' : ult ? ult.kg : '' }; }) };
    }
    const fl = ui.regEd.filas, hechas = fl.filter(x => x.on).length;
    abrir2(cabHoja(it.nombre || e.nombre, hechas + ' de ' + fl.length + ' series hechas').replace('data-a="cerrar" aria-label="Cerrar">✕', 'data-a="reg-volver" aria-label="Volver al día">✕') +
      '<div class="reg-ed"><div class="reg-cab"><span></span><span>' + (cardio ? 'Tiempo (min)' : 'Repeticiones') + '</span><span>' + (cardio ? 'Distancia (' + ud + ')' : 'Peso (' + u + ')') + '</span></div>' + fl.map((x, i) =>
        '<div class="reg-fila"><button class="circ' + (x.on ? ' ok' : '') + '" data-a="re-on" data-v="' + i + '" aria-pressed="' + x.on + '" aria-label="Serie ' + (i + 1) + (x.on ? ', hecha' : ', sin hacer') + '">' + (i + 1) + '</button>' +
        '<input data-c="re-reps" data-v="' + i + '" inputmode="numeric" maxlength="' + (cardio ? 4 : 8) + '" value="' + esc(x.reps || '') + '" placeholder="–" aria-label="' + (cardio ? 'Minutos' : 'Repeticiones') + ' de la serie ' + (i + 1) + '">' +
        '<input data-c="re-kg" data-v="' + i + '" inputmode="decimal" maxlength="7" value="' + esc(x.kg || '') + '" placeholder="–" aria-label="' + (cardio ? 'Distancia' : 'Peso') + ' de la serie ' + (i + 1) + '"></div>').join('') + '</div>' +
      '<div class="pila" style="margin-top:16px"><button class="btn" data-a="re-todas">' + (hechas === fl.length ? 'Desmarcar todas' : 'Marcar todas') + '</button><button class="btn primario" data-a="re-ok">Guardar</button><button class="btn peligro" data-a="re-quitar">Quitar de este día</button></div>');
  }
  function guardarRegEj(quitar) {
    const x = ui.regEd, r = registro(x.f), it = r.items[x.k];
    if (quitar) r.items.splice(x.k, 1);
    else if (x.cardio) {
      // Cardio: el primer número son minutos y el segundo la distancia.
      it.sets = x.filas.filter(y => y.on).map(y => { const m = minDe(String(y.reps || '')), d = String(y.kg || '').trim().replace(',', '.'), o = { kg: '', reps: m ? m + ' min' : '', tipo: 'n' }; if (P.num(d)) o.dist = d; return o; });
      it.plan = x.filas.length; it.ud = it.ud || distancia();
    } else { it.sets = x.filas.filter(y => y.on).map(y => ({ kg: String(y.kg || '').trim().replace(',', '.'), reps: String(y.reps || '').trim(), tipo: 'n' })); it.plan = x.filas.length; }
    const t = totalesReg(r.items); r.plan = t.plan; r.hechas = t.hechas; r.updatedAt = Date.now();
    S.tocar('logs'); ui.regEd = null; cerrar2(); render(true); ui.misma = true; hojaFecha(x.f);
  }

  // ---------- Ajustes ----------
  function interruptor(k, titulo, sub) {
    return '<label class="interruptor"><span>' + titulo + '</span>' + (sub ? '<button type="button" class="info chica" data-a="aj-info" data-n="' + esc(titulo) + '" data-t="' + esc(sub) + '" aria-label="Qué hace">i</button>' : '') + '<input type="checkbox" data-c="aj-toggle" data-k="' + k + '"' + (st().settings[k] ? ' checked' : '') + '></label>';
  }
  function vAjustes() {
    const s = st(), p = s.profile, m = s.sync;
    let drive;
    if (!D.configurado()) drive = '<p>Falta el ID de cliente de Google en el archivo js/config.js. Mientras tanto, todo se guarda en este teléfono.</p>';
    else if (!m.conectado) drive = '<p>Conéctate para guardar una copia en tu Drive, dentro de la carpeta ' + esc(G.CONFIG.CARPETA_DRIVE) + ' / ' + esc(p.nombre) + '.</p><div style="margin-top:12px"><button class="btn primario" data-a="dr-conectar">Conectar con Google</button></div>';
    else drive = '<p>' + (m.correo ? 'Conectado como ' + esc(m.correo) + '. ' : 'Conectado. ') + (m.ultima ? 'Última copia ' + hace(m.ultima) + '.' : 'Todavía no se sube ninguna copia.') + (m.pendiente ? ' Hay cambios por subir.' : '') + '</p><div class="pila" style="margin-top:12px"><button class="btn" data-a="dr-sync">Sincronizar ahora</button><button class="liga" data-a="dr-salir">Desconectar</button></div>';
    const plan = p.plan && p.plan.manual ? 'Rutina armada por ti.' : 'Objetivo: ' + Gen.OBJ[p.encuesta.objetivo] + '. Plan de ' + esc(p.plan.titulo) + ', unos ' + p.plan.minutos + ' min por sesión.';
    const u = unidad();
    return {
      cab: '<h1>Ajustes</h1>',
      html: '<div class="pila-g">' +
        '<section class="grupo sin-linea"><h2>' + esc(p.nombre) + '</h2><p>' + plan + '</p><div style="margin-top:12px"><button class="btn" data-a="aj-encuesta">' + (p.plan && p.plan.manual ? 'Hacer la encuesta' : 'Volver a hacer la encuesta') + '</button></div></section>' +
        '<section class="grupo"><h2>Entrenamiento</h2><div class="interruptor"><span>Unidad de peso</span><button type="button" class="info chica" data-a="aj-info" data-n="Unidad de peso" data-t="Es la unidad para los ejercicios nuevos. En cada ejercicio la cambias tocando Peso (lb) o Peso (kg)" aria-label="Qué hace">i</button><span class="seg"><button data-a="aj-unidad" data-v="lb" aria-pressed="' + (u === 'lb') + '">lb</button><button data-a="aj-unidad" data-v="kg" aria-pressed="' + (u === 'kg') + '">kg</button></span></div>' +
        '<div class="interruptor"><span>Unidad de distancia</span><button type="button" class="info chica" data-a="aj-info" data-n="Unidad de distancia" data-t="Para el cardio: millas o kilómetros. Al cambiarla, las distancias de tus rutinas se convierten solas" aria-label="Qué hace">i</button><span class="seg"><button data-a="aj-dist" data-v="mi" aria-pressed="' + (distancia() === 'mi') + '">mi</button><button data-a="aj-dist" data-v="km" aria-pressed="' + (distancia() === 'km') + '">km</button></span></div>' +
        interruptor('autoDescanso', 'Iniciar el descanso al marcar una serie', 'Si lo apagas, el descanso solo empieza cuando tocas Iniciar') + '</section>' +
        '<section class="grupo"><h2>Rutina con IA</h2><p>' + (IA.listo() ? 'Conectada con ' + IA.PROVEEDORES[IA.config().proveedor].nombre + '.' : 'Opcional. Toca la estrellita en la pantalla Rutina para armar o ajustar tu semana con Gemini (gratis) o Claude.') + '</p><div style="margin-top:12px"><button class="btn" data-a="ia-config-aj">' + (IA.listo() ? 'Cambiar clave o servicio' : 'Configurar la IA') + '</button></div></section>' +
        '<section class="grupo"><h2>Google Drive</h2>' + drive + '</section>' +
        '<section class="grupo"><h2>Pitido del descanso</h2>' + interruptor('sonido', 'Sonar al terminar el descanso', 'Al acabar el descanso suena un aviso y el teléfono vibra') + interruptor('cuenta', 'Avisar 3, 2, 1 antes', 'Tres pitidos cortos en los últimos 3 segundos y uno más largo al terminar') + interruptor('enSilencio', 'Sonar aunque el iPhone esté en silencio', 'El aviso suena aunque tengas el interruptor de silencio puesto. Se mezcla con lo que estés escuchando') + '<div style="margin-top:8px"><button class="btn" data-a="aj-probar">Probar el pitido</button></div></section>' +
        '<section class="grupo"><h2>Pantalla</h2>' + interruptor('pantalla', 'Mantener la pantalla encendida al entrenar', D.nativo ? 'Si bloqueas el iPhone, el aviso llega como notificación con sonido' : 'Con el iPhone bloqueado el pitido no puede sonar') +
          (D.nativo ? interruptor('tarjeta', 'Mostrar el descanso en la pantalla de bloqueo', 'Aparece debajo de lo que estés escuchando y se quita sola al terminar. Necesita iOS 16.2 o más nuevo') : '') + '</section>' +
        '<section class="grupo"><h2>Uso sin internet</h2><p id="aj-fotos">Revisando dibujos guardados…</p>' + (D.nativo ? '' : '<div style="margin-top:12px"><button class="btn" data-a="aj-fotos">Descargar todos los dibujos</button></div>') + '</section>' +
        
        '<section class="grupo"><h2>Tus datos</h2><div class="pila"><button class="btn" data-a="aj-texto">Exportar mi rutina como texto</button><button class="btn" data-a="aj-importar">Importar una rutina de texto</button><button class="btn" data-a="aj-exportar">Descargar una copia completa</button><button class="btn peligro" data-a="aj-borrar">Borrar todo de este teléfono</button></div></section></div>',
      tabs: true
    };
  }
  // ---------- Rutina como texto: para compartirla o pasarla de otra app ----------
  // Formato: una línea por día ("Lunes: Torso A") y una por ejercicio ("1. Press de banca: 4 x 8, 55 lb, descanso 2:00").
  function rutinaTexto() {
    const s = st(), l = [(s.profile.plan && s.profile.plan.titulo) || 'Mi rutina', ''];
    DIAS.forEach((nombre, i) => {
      const d = s.routine.dias[i + 1]; if (!d.items.length) return;
      l.push(nombre + ': ' + d.nombre);
      d.items.forEach((it, k) => {
        const e = S.ejercicio(it.ex), n = it.series.filter(x => x.tipo !== 'c'), c = it.series.length - n.length, reps = n.map(x => x.reps), pesos = n.map(x => x.peso).filter(Boolean);
        const igual = t => t.every(x => x === t[0]);
        let t = (k + 1) + '. ' + e.nombre + ': ' + (reps.length ? (igual(reps) ? n.length + ' x ' + reps[0] : reps.join(', ')) : '');
        if (pesos.length) t += ', ' + (igual(pesos) && pesos.length === n.length ? pesos[0] : pesos.join('/')) + ' ' + uni(it);
        const dists = n.map(x => x.dist).filter(Boolean); if (dists.length) t += ', ' + (igual(dists) ? dists[0] : dists.join('/')) + ' ' + udi(it);
        if (it.rest) t += ', descanso ' + reloj(it.rest).replace(/^0/, '');
        if (c) t += ', ' + c + ' de calentamiento';
        if (it.nota && it.nota.trim()) t += ', nota: ' + it.nota.trim().replace(/\s*\n\s*/g, ' / ');
        l.push(t);
      });
      l.push('');
    });
    return l.join('\n').trim();
  }
  function hojaTexto() {
    abrir(cabHoja('Mi rutina en texto', 'Para mandarla por mensaje o guardarla en tus notas') + '<textarea id="tx" class="notas texto" readonly>' + esc(rutinaTexto()) + '</textarea>' +
      '<div class="pila" style="margin-top:12px"><button class="btn primario" data-a="tx-copiar">Copiar</button>' + (navigator.share ? '<button class="btn" data-a="tx-compartir">Compartir</button>' : '') + '</div>');
  }
  function hojaImportar() {
    abrir(cabHoja('Importar una rutina', 'Pega el texto: una línea por día y una por ejercicio') + '<textarea id="tx" class="notas texto" placeholder="Martes: Pierna&#10;1. Prensa de piernas: 4 x 11, 130 lb, descanso 1:30&#10;2. Jalón al pecho: 4 x 10, 65 lb"></textarea>' +
      '<p class="tenue chico" style="margin:8px 2px 12px">Lo que importes reemplaza toda la rutina en uso: los días que no vengan en el texto quedan como descanso. Si un ejercicio no está en la lista de la app, se crea como ejercicio tuyo.</p><button class="btn primario" data-a="tx-importar">Importar</button>');
  }
  const sinAcentos = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function importarTexto(texto) {
    const s = st(), dias = {}, todos = S.todos(); let d = 0, nuevos = 0, n = 0;
    String(texto || '').split(/\r?\n/).forEach(linea => {
      const t = linea.trim(); if (!t) return;
      const md = /^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s*[:\-–]?\s*(.*)$/i.exec(t);
      if (md) { d = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'].indexOf(sinAcentos(md[1])) + 1; dias[d] = { nombre: md[2].trim() || DIAS[d - 1], items: [] }; return; }
      const me = /^(?:\d+[.)]\s*|[-•*]\s*)?([^:]+?)(?::\s*(.*))?$/.exec(t);
      if (!d || !me || !me[1].trim()) return;
      // Al final de la linea puede venir una nota; se separa antes de leer series y pesos para que sus numeros no se confundan.
      let resto = me[2] || ''; const mn = /(?:^|,\s*)notas?:\s*(.*)$/i.exec(resto); if (mn) resto = resto.slice(0, mn.index);
      const nombre = me[1].trim(), clave = sinAcentos(nombre);
      let e = todos.find(x => sinAcentos(x.nombre) === clave) || todos.find(x => sinAcentos(x.nombre).indexOf(clave) >= 0 || clave.indexOf(sinAcentos(x.nombre)) >= 0);
      if (!e) { e = { id: 'p' + Date.now().toString(36) + (nuevos++), nombre, grupo: 'otro', tips: [], tipo: 'i', foto: '', propio: true }; s.custom.items.push(e); todos.push(e); }
      const sx = /(\d+)\s*(?:x|×|series?\s*(?:de|,)?)\s*(\d+(?:\s*-\s*\d+)?(?:\s*(?:min|s|seg))?)/i.exec(resto), lista = !sx && /^\s*(\d+(?:\s*,\s*\d+)+)/.exec(resto);
      const mp = /(\d+(?:[.,]\d+)?(?:\/\d+(?:[.,]\d+)?)*)\s*(lbs?|kg|kilos?|libras?)(?![a-zó])/i.exec(resto), mdi = /(\d+(?:[.,]\d+)?(?:\/\d+(?:[.,]\d+)?)*)\s*(mi|millas?|km|kil[oó]metros?)(?![a-zó])/i.exec(resto), mr = /descanso\s*(\d+):(\d{2})/i.exec(resto) || /descanso\s*(\d+)\s*(s|seg|min)/i.exec(resto), mc = /(\d+)\s*de\s*calentamiento/i.exec(resto), mt = /^\s*(\d+\s*min)/i.exec(resto);
      const reps = lista ? lista[1].split(',').map(x => x.trim()) : sx ? Array(Math.min(12, +sx[1])).fill(sx[2].replace(/\s+/g, ' ').replace(/^(\d+)\s*-\s*(\d+)$/, '$2')) : mt ? [mt[1]] : ['10', '10', '10'];
      const pesos = mp ? mp[1].replace(/,/g, '.').split('/') : [];
      const it = { uid: Gen.uid(), ex: e.id, rest: mr ? (mr[2] && /^\d{2}$/.test(mr[2]) ? +mr[1] * 60 + +mr[2] : /min/i.test(mr[2]) ? +mr[1] * 60 : +mr[1]) : (mt ? 0 : 90), nota: mn ? mn[1].trim().slice(0, 300) : '', series: [] };
      if (mp) it.u = /^k/i.test(mp[2]) ? 'kg' : 'lb';
      for (let k = 0; k < (mc ? Math.min(4, +mc[1]) : 0); k++) it.series.push({ reps: reps[0], peso: '', tipo: 'c' });
      reps.forEach((r, k) => it.series.push({ reps: r, peso: pesos.length ? (pesos[k] || pesos[pesos.length - 1]) : '', tipo: 'n' }));
      // Distancia del cardio: si viene en la otra unidad, se convierte a la de Ajustes.
      if (mdi) { const ds = mdi[1].replace(/,/g, '.').split('/'), de = /^k/i.test(mdi[2]) ? 'km' : 'mi', f = de === distancia() ? 1 : de === 'km' ? 1 / 1.609344 : 1.609344; it.series.forEach((x, k) => { if (x.tipo !== 'c') x.dist = String(Math.round(P.num(ds[Math.min(k, ds.length - 1)]) * f * 100) / 100); }); }
      it.rest = Math.min(MAX_DESC, it.rest);
      dias[d].items.push(it); n++;
    });
    const lista = Object.keys(dias).filter(k => dias[k].items.length);
    if (!lista.length) { toast('No encontré días ni ejercicios en ese texto'); return; }
    if (s.active) { toast('Termina o cancela el entrenamiento antes de importar'); return; }
    // La rutina importada sustituye a la que había: los días que no vienen en el texto quedan de descanso.
    for (let k = 1; k <= 7; k++) s.routine.dias[k] = dias[k] && dias[k].items.length ? { nombre: dias[k].nombre, items: dias[k].items } : DESCANSO();
    delete s.routine.temp;
    if (nuevos) S.tocar('custom');
    S.tocar('routine'); cerrar(); ui.tab = 'hoy'; ui.dia = null; ui.verDia = +lista[0]; render();
    toast(n + ' ejercicios en ' + lista.length + (lista.length === 1 ? ' día' : ' días') + (nuevos ? ', ' + nuevos + ' nuevos' : ''));
  }
  function urlsFotos() { const u = {}; G.EXERCISES.forEach(e => S.fotos(e).forEach(x => { u[x] = 1; })); return Object.keys(u); }
  async function contarFotos() {
    const el = $('#aj-fotos'); if (!el) return;
    const total = urlsFotos().length;
    if (D.nativo) { el.textContent = 'Los ' + total + ' dibujos vienen dentro de la app. Todo funciona sin internet.'; return; }
    if (!('caches' in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) { el.textContent = 'El modo sin internet se activa cuando la app está publicada en su dirección https e instalada.'; return; }
    try { const c = await caches.open(CACHE_FOTOS), n = (await c.keys()).length; if ($('#aj-fotos')) $('#aj-fotos').textContent = n >= total ? 'Los ' + total + ' dibujos están guardados. Todo funciona sin internet.' : n + ' de ' + total + ' dibujos guardados. Descárgalos con wifi para no gastar datos.'; } catch (e) { el.textContent = ''; }
  }
  let bajando = false;
  async function bajarFotos(manual) {
    if (bajando || !navigator.serviceWorker || !navigator.serviceWorker.controller) { if (manual) toast('Disponible cuando la app esté publicada e instalada'); return; }
    if (!navigator.onLine) { if (manual) toast('Sin internet'); return; }
    bajando = true;
    const urls = urlsFotos(); let i = 0, ok = 0;
    async function obrero() { while (i < urls.length) { const u = urls[i++]; try { const r = await fetch(u); if (r.ok) ok++; } catch (e) { /* se reintenta después */ } const el = $('#aj-fotos'); if (el) el.textContent = 'Descargando dibujos: ' + i + ' de ' + urls.length; } }
    await Promise.all([obrero(), obrero(), obrero(), obrero()]);
    bajando = false;
    if (ok === urls.length) localStorage.setItem('gym.fotos', '1');
    if (manual) toast(ok === urls.length ? 'Dibujos guardados' : 'Faltaron ' + (urls.length - ok) + ' dibujos. Intenta de nuevo');
    contarFotos();
  }

  // ---------- Google Drive ----------
  function ocupado() { return !hoja.hidden || ui.enc || ui.plan || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || ''); }
  async function sincronizar(manual) {
    const r = await D.sincronizar();
    if (r.ok) {
      if (!ocupado() && (r.cambio || (!ui.ej && (ui.tab === 'hoy' || ui.tab === 'ajustes')))) render(true);
      if (manual) toast('Copia en Drive actualizada');
      return;
    }
    if (!manual) return;
    if (r.motivo === 'sin-permiso') { D.entrar(!!st().sync.correo, 'sync'); return; }
    toast(r.motivo === 'sin-internet' ? 'Sin internet. Se sube sola cuando te conectes' : r.motivo === 'sin-configurar' ? 'Falta configurar Google Drive' : 'No se pudo subir a Drive. Intenta más tarde');
  }
  function automatico() {
    const s = st();
    if (!s.profile || !D.configurado() || !navigator.onLine) return;
    if (D.listo()) { if (s.sync.pendiente || !s.sync.ultima) sincronizar(false); }
    else if (D.puedeRenovarSolo() && !ocupado() && !ui.ej) D.entrar(true, 'sync');
  }
  async function alVolverDeGoogle(v) {
    if (!v.ok) {
      if (/interaction_required|login_required|consent_required|account_selection_required/.test(v.error || '')) { st().sync.conectado = false; S.guardar(); render(true); toast('Vuelve a conectar tu cuenta de Google en Ajustes'); }
      else if (v.error === 'access_denied') toast('No se dio permiso para usar Google Drive');
      else toast('No se pudo conectar con Google');
      return;
    }
    if (v.despues === 'recuperar') {
      try {
        const l = await D.perfiles();
        if (!l.length) { toast('No encontré datos de la app en ese Drive'); return; }
        ui.perfiles = l;
        abrir(cabHoja('¿De quién son los datos?', 'Carpetas encontradas en tu Drive') + '<div class="lista">' + l.map((c, i) => '<button class="fila" data-a="rec-ok" data-v="' + i + '"><span class="cuerpo"><b>' + esc(c.name) + '</b></span></button>').join('') + '</div>');
      } catch (e) { toast('No se pudo leer Google Drive'); }
      return;
    }
    render(true); sincronizar(true);
  }

  // ---------- Acciones ----------
  const acciones = {
    tab(el) {
      const antes = ui.ej ? -1 : posTab(ui.tab), v = el.dataset.v, igual = !ui.ej && !ui.dia && v === ui.tab;
      ui.tab = v; ui.dia = null; ui.verDia = null; ui.ej = null;
      render(false, igual ? 'fade' : posTab(v) >= antes ? 'tder' : 'tizq');
      const ind = tabs.querySelector('.ind b');
      if (!igual && ind.animate && !quieto) ind.animate([{ scale: '1 1' }, { scale: '1.22 .86', offset: .45 }, { scale: '1 1' }], { duration: 340, easing: 'ease-out' });
      toque('sel');
    },
    // Al tocar una columna o un punto de una gráfica, arriba se lee su valor (sin redibujar la pantalla).
    graf(el) {
      const g = el.closest('.graf'); if (!g) return;
      g.querySelectorAll('.g-col.sel').forEach(c => c.classList.remove('sel')); el.classList.add('sel');
      g.querySelector('.g-n').textContent = el.dataset.n; g.querySelector('.g-u').textContent = el.dataset.u; g.querySelector('.g-t').textContent = el.dataset.t;
    },
    'pg-met'(el) { ui.pg.met = el.dataset.v; render(true); },
    'pg-modo'(el) { ui.pg.modo = el.dataset.v; render(true); },
    'pg-musc'(el) { ui.pg.musc = el.dataset.v; render(true); },
    musc(el) {
      const k = el.dataset.k, g = (ui.musc || []).find(x => x.k === k), svg = el.closest('svg');
      svg.querySelectorAll('.sel').forEach(x => x.classList.remove('sel'));
      svg.querySelectorAll('[data-k="' + k + '"]').forEach(x => x.classList.add('sel'));
      $('#musc-lect').innerHTML = '<b>' + esc(G.Musculos.NOMBRE[k]) + '</b>: ' + (g ? series(g.n) : 'sin series en este periodo');
      toque('ligero');
    },
    'cal-marcar'(el) {
      const f = el.dataset.v, dF = S.diaSemana(new Date(f + 'T12:00:00')), d = +el.dataset.d || dF, nom = st().routine.dias[d].nombre, n = DIAS[dF - 1].toLowerCase();
      registrarDia(f, d); render(true);
      if (d === dF || st().active) { cerrar(); toast('Día marcado'); return; }
      // Hizo el entrenamiento de otro día: se pregunta si así se queda la rutina.
      abrir(cabHoja('Día marcado', '¿Quieres que ' + nom + ' sea los ' + n + (/s$/.test(n) ? '' : 's') + ' de ahora en adelante?') +
        '<div class="pila"><button class="btn primario" data-a="cal-fijar" data-de="' + d + '" data-para="' + dF + '">Sí, cambiar mi rutina</button><button class="btn" data-a="cerrar">No, solo fue esa vez</button></div>' +
        (st().routine.dias[dF].items.length ? '<p class="tenue chico" style="margin-top:12px">Ese día ya tiene ' + esc(st().routine.dias[dF].nombre) + ': los dos se intercambian.</p>' : ''));
    },
    'cal-fijar'(el) { if (moverDia(+el.dataset.de, +el.dataset.para, 'cambiar', 'siempre')) { cerrar(); render(true); toast('Rutina cambiada'); } },
    'cal-otro'(el) {
      const f = el.dataset.v, dF = S.diaSemana(new Date(f + 'T12:00:00')), dias = st().routine.dias;
      abrir(cabHoja('¿Cuál hiciste?', 'Se marca completo en ese día') + '<div class="lista">' + DIAS.map((n, i) => i + 1 === dF || !dias[i + 1].items.length ? '' : '<button class="fila" data-a="cal-marcar" data-v="' + f + '" data-d="' + (i + 1) + '"><span class="cuerpo"><b>' + esc(dias[i + 1].nombre) + '</b><span>' + n + ', ' + dias[i + 1].items.length + ' ejercicios</span></span><span class="chev">›</span></button>').join('') + '</div>');
    },
    'cal-ver'(el) { ui.misma = true; hojaFecha(el.dataset.v); },
    'cal-a-rutina'(el) {
      const f = el.dataset.v, d = st().routine.dias[S.diaSemana(new Date(f + 'T12:00:00'))], e = S.ejercicio(el.dataset.id), it = Gen.nuevoItem(e, st().profile.encuesta, d.items.length);
      if (e.tipo === 'k') { it.series = [{ reps: '15 min', peso: '', tipo: 'n' }]; it.rest = 0; it.nota = ''; }
      if (!d.items.length && (!d.nombre || d.nombre === 'Descanso')) d.nombre = 'Entrenamiento';
      if (d.items.length && d.items[d.items.length - 1].b) it.b = d.items[d.items.length - 1].b;
      d.items.push(it); S.tocar('routine'); render(true); ui.misma = true; hojaFecha(f); toast(e.nombre + ' queda en tu rutina');
    },
    'reg-ej'(el) { ui.regEd = null; hojaRegEj(el.dataset.v, +el.dataset.k); },
    'reg-volver'() { ui.regEd = null; cerrar2(); },
    'reg-grp'(el) {
      // Se pliega en su lugar, sin volver a dibujar la hoja, para que el cambio de alto sea suave.
      ui.regCerr = ui.regCerr || {}; const c = ui.regCerr[el.dataset.id] = !ui.regCerr[el.dataset.id];
      el.classList.toggle('abierto', !c); el.setAttribute('aria-expanded', !c); el.nextElementSibling.classList.toggle('cerrado', c); toque('sel');
    },
    're-on'(el) { const x = ui.regEd.filas[+el.dataset.v]; x.on = !x.on; hojaRegEj(ui.regEd.f, ui.regEd.k); toque(x.on ? 'fuerte' : 'suave'); },
    're-todas'() { const fl = ui.regEd.filas, todas = fl.every(x => x.on); fl.forEach(x => { x.on = !todas; }); hojaRegEj(ui.regEd.f, ui.regEd.k); },
    're-ok'() { guardarRegEj(false); toast('Guardado'); },
    're-quitar'() { guardarRegEj(true); },
    'cal-agregar'(el) { const f = el.dataset.v; hojaPick('agregar'); ui.pick = { modo: 'log', fecha: f }; },
    // Hoy: menú del día, editar ahí mismo, mover y bloques
    'hoy-menu'(el) {
      const d = +el.dataset.v, tiene = st().routine.dias[d].items.length > 0, m = document.createElement('div');
      const op = (a, ico, t) => '<button role="menuitem" data-a="' + a + '" data-v="' + d + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ico + '</svg>' + t + '</button>';
      m.id = 'menu'; m.innerHTML = '<div class="menu" role="menu">' +
        op('hoy-editar', '<path d="M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/>', 'Editar este día') +
        op('menu-ia', '<path d="M12 3c.7 5 3 7.300 8 8-5 .7-7.300 3-8 8-.7-5-3-7.300-8-8 5-.7 7.300-3 8-8z"/>', 'Armar con IA') +
        (tiene ? op('hoy-mover', '<path d="M20 7H4M8 3L4 7l4 4M4 17h16M16 13l4 4-4 4"/>', 'Mover a otro día') + op('rut-descanso', '<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z"/>', 'Dejar como descanso') : '') + '</div>';
      document.body.appendChild(m);
    },
    'menu-ia'(el) { ui.verDia = +el.dataset.v; abrirIA('dia', +el.dataset.v); },
    'hoy-mover'(el) { ui.mov = null; hojaMover(+el.dataset.v); },
    'mov-a'(el) { ui.mov.a = +el.dataset.v; ui.misma = true; hojaMover(ui.mov.de); },
    'mov-modo'(el) { ui.mov.modo = el.dataset.v; ui.misma = true; hojaMover(ui.mov.de); },
    'mov-blq'(el) { ui.mov.blq = el.dataset.v; ui.misma = true; hojaMover(ui.mov.de); },
    'mov-alc'(el) { ui.mov.alcance = el.dataset.v; ui.misma = true; hojaMover(ui.mov.de); },
    'mov-ok'() {
      const m = ui.mov, nom = m.blq || st().routine.dias[m.de].nombre;
      if (!m.a || !moverDia(m.de, m.a, m.modo, m.alcance, m.blq)) return;
      cerrar(); ui.mov = null; ui.dia = null; ui.blq = null; ui.verDia = m.a; render(true);
      toast(nom + ' pasa al ' + DIAS[m.a - 1].toLowerCase() + (m.alcance === 'semana' ? ', solo esta semana' : ''));
    },
    'sem-deshacer'() { if (st().active) { toast('Termina o cancela el entrenamiento antes'); return; } regresarSemana(); ui.blq = null; render(true); toast('Tu semana volvió a como estaba'); },
    blq(el) { const k = +el.dataset.v; ui.blq = { dia: ui.verDia || S.diaSemana(), k: ui.blqAb === k ? -1 : k }; suave(() => render(true)); toque('sel'); },
    'vacio-yo'(el) { const d = +el.dataset.v; ui.verDia = d; ui.dia = d; render(true); hojaPick('agregar'); },
    'vacio-ia'(el) { ui.verDia = +el.dataset.v; abrirIA('dia', +el.dataset.v); },
    'desc-borrar'(el) {
      const d = +el.dataset.v;
      confirmar('¿Borrar los ejercicios del ' + DIAS[d - 1].toLowerCase() + '?', 'Se quitan de tu rutina, todas las semanas. Lo que ya entrenaste sigue en el calendario.', 'Borrar ejercicios', () => {
        if (st().active) { toast('Termina o cancela el entrenamiento antes'); return; }
        st().routine.dias[d] = DESCANSO(); S.tocar('routine'); ui.dia = null; render(true); toast(DIAS[d - 1] + ' queda como descanso');
      }, true);
    },
    'cal-info'() {
      abrir(cabHoja('Cómo leer el calendario') + '<div class="leyenda"><span><i></i>Entrenaste: verde si hiciste 75% o más de las series</span><span><i class="am"></i>Amarillo: entre 25% y 75%</span><span><i class="ro"></i>Rojo: menos de 25%</span><span><i class="p"></i>Día que toca entrenar según tu rutina</span><span><i class="p fa"></i>Tocaba y no hay registro</span><span><i class="h"></i>Hoy</span></div>' +
        '<p class="tenue chico" style="margin-top:14px">Toca cualquier día para ver lo que hiciste o marcarlo. El cumplimiento compara los días que entrenaste con los que tocaban en ese mes: cuenta desde la fecha de tu rutina (se cambia en los tres puntos de la rutina), y el día de hoy cuenta hasta que lo entrenas.</p>');
    },
    'pe-met'(el) { const y = hoja.firstChild.scrollTop; ui.pe.met = el.dataset.v; hojaProgreso(ui.pe.id); hoja.firstChild.style.animation = 'none'; hoja.firstChild.scrollTop = y; },
    'sug-usar'(el) {
      const it = itemActual(), v = el.dataset.v;
      it.series.forEach(x => { if (x.tipo !== 'c' && (!x.peso || P.num(x.peso) < P.num(v))) x.peso = v; });
      S.tocar('routine'); render(true); toast('Peso puesto en ' + v + ' ' + uni(it));
    },
    cerrar() { cerrar(); },
    confirmar() { const f = ui.alConfirmar; cerrar(); if (f) f(); },

    encuesta() { abrirEncuesta(null); },
    // Rutinas
    'rut-usar'(el) {
      const id = el.dataset.id;
      if (id === st().rutinas.actual || !usarRutina(id)) return;
      suave(() => render(true)); toque('sel');
    },
    'rut-abrir'(el) {
      const id = el.dataset.id, e = st().rutinas.lista.find(x => x.id === id);
      if (id !== st().rutinas.actual) { if (!usarRutina(id)) return; toast('Ahora usas la rutina ' + e.nombre); }
      ui.tab = 'hoy'; ui.dia = null; ui.verDia = null; ui.ej = null; render(false, 'lento');
    },
    'rut-menu'(el) { hojaRutina(el.dataset.id); },
    'rut-nueva'() { if (st().active) { toast('Termina o cancela el entrenamiento antes de crear otra rutina'); return; } hojaNueva(); },
    'rn-obj'(el) { ui.objNueva = el.dataset.v; el.parentNode.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); },
    'rn-encuesta'() { abrirEncuesta({ nombre: $('#rn-nombre').value.trim() || OBJ_N[ui.objNueva], objetivo: ui.objNueva }); },
    'rn-vacia'() {
      const s = st(), nombre = $('#rn-nombre').value.trim() || OBJ_N[ui.objNueva], enc = Object.assign({}, s.profile.encuesta, { objetivo: ui.objNueva, manual: true });
      pararTimer(true); estrenarRutina(nombre, ui.objNueva);
      s.routine = rutinaVacia(); s.profile.encuesta = enc; s.profile.plan = { titulo: nombre, minutos: enc.minutos || 60, manual: true };
      S.tocar('profile'); S.tocar('routine'); S.tocar('rutinas');
      cerrar(); ui.tab = 'hoy'; ui.dia = null; ui.verDia = null; render(false, 'der'); toast('Rutina creada. Elige un día y toca Editar');
    },
    'rn-guardar'() {
      const s = st(), e = s.rutinas.lista.find(x => x.id === ui.rutId) || rutinaEnUso(), uso = e.id === s.rutinas.actual, nombre = $('#rn-nombre').value.trim();
      const datos = uso ? s.profile : e.guardada;
      if (nombre) e.nombre = nombre;
      const desde = $('#rn-desde') && $('#rn-desde').value;
      if (desde && desde <= S.hoy()) e.creada = new Date(desde + 'T12:00:00').getTime();
      e.objetivo = ui.objNueva;
      if (datos && datos.encuesta) datos.encuesta.objetivo = ui.objNueva;
      if (datos && datos.plan && datos.plan.manual) datos.plan.titulo = e.nombre;
      if (uso) S.tocar('profile');
      S.tocar('rutinas'); cerrar(); render(true);
    },
    'rn-eliminar'() {
      const r = st().rutinas, e = r.lista.find(x => x.id === ui.rutId) || rutinaEnUso();
      confirmar('¿Eliminar esta rutina?', 'Se borra la rutina ' + e.nombre + '. Sus entrenamientos siguen en el calendario, pero ya no aparecen en Progreso.', 'Eliminar rutina', () => {
        let aviso = 'Rutina eliminada';
        if (e.id === r.actual) {
          const otra = r.lista.find(x => x.id !== e.id);
          if (st().active) { toast('Termina o cancela el entrenamiento antes de eliminar la rutina'); return; }
          if (otra) { if (!usarRutina(otra.id)) return; aviso += '. Ahora usas ' + otra.nombre; }
          // Era la última: la app se queda sin rutinas hasta que crees otra.
          else { pararTimer(true); st().routine = rutinaVacia(); r.actual = ''; r.sin = true; S.tocar('routine'); }
        }
        r.lista = r.lista.filter(x => x.id !== e.id); if (r.base === e.id) r.base = '';
        S.tocar('rutinas'); ui.dia = null; render(); toast(aviso);
      }, true);
    },
    manual() {
      abrir(cabHoja('Arma tu rutina', 'Empiezas con la semana vacía y agregas lo que quieras') +
        '<label class="campo" style="margin-top:0"><span>¿Cómo te llamas?</span><input id="man-nombre" maxlength="30" autocomplete="given-name" placeholder="Tu nombre"></label>' +
        '<div style="margin-top:18px"><button class="btn primario" data-a="manual-ok">Crear mi semana</button></div>');
    },
    'manual-ok'() {
      const nombre = $('#man-nombre').value.trim();
      if (!nombre) { toast('Escribe tu nombre'); return; }
      const s = st();
      s.profile = { nombre, encuesta: { nombre, objetivo: 'musculo', nivel: 'intermedio', dias: [], minutos: 60, equipo: 'completo', molestias: [], zonas: [], manual: true }, plan: { titulo: 'Rutina propia', minutos: 60, manual: true }, updatedAt: Date.now() };
      s.routine = rutinaVacia();
      cerrar(); ui.tab = 'hoy'; S.tocar('profile'); S.tocar('routine'); render(); toast('Elige un día y toca Editar para agregar ejercicios');
    },
    recuperar() { if (!D.entrar(false, 'recuperar')) toast('Google Drive todavía no está configurado'); },
    'rec-ok'(el) {
      const c = ui.perfiles[+el.dataset.v]; cerrar();
      D.recuperar(c).then(ok => { if (ok) { render(); toast('Datos recuperados'); } else toast('Esa carpeta no tiene datos'); }).catch(() => toast('No se pudo leer Google Drive'));
    },
    'enc-atras'() {
      let i = ui.enc.i - 1;
      while (i >= 0 && !aplica(i)) i--;
      if (i < 0) { ui.enc = null; ui.nueva = null; } else ui.enc.i = i;
      render(false, 'izq');
    },
    'enc-uno'(el) { const p = PREG[ui.enc.i]; ui.enc.r[p.k] = p.k === 'minutos' ? +el.dataset.v : el.dataset.v; encAvanza(); },
    'enc-dia'(el) { const d = +el.dataset.v, l = ui.enc.r.dias, i = l.indexOf(d); if (i >= 0) l.splice(i, 1); else l.push(d); render(true); },
    'enc-varios'(el) { const l = ui.enc.r[PREG[ui.enc.i].k], v = el.dataset.v, i = l.indexOf(v); if (i >= 0) l.splice(i, 1); else l.push(v); render(true); },
    'enc-sig'() {
      const p = PREG[ui.enc.i], r = ui.enc.r;
      if (p.tipo === 'texto') { const v = $('#enc-texto').value.trim(); if (!v) { toast('Escribe tu nombre'); return; } r[p.k] = v; }
      if (p.tipo === 'dias' && !r.dias.length) { toast('Marca al menos un día'); return; }
      if (p.tipo === 'cuerpo') { r.edad = $('#enc-edad').value.trim(); r.peso = $('#enc-peso').value.trim().replace(',', '.'); r.estatura = $('#enc-estatura').value.trim(); }
      encAvanza();
    },
    'plan-atras'() { ui.enc = { i: PREG.length - 1, r: ui.plan.r }; ui.plan = null; render(); },
    'plan-sel'(el) { ui.plan.sel = +el.dataset.v; render(true); },
    'plan-crear'() {
      const p = ui.plan, op = p.ops[p.sel], s = st();
      const crear = () => {
        // Rutina nueva: la anterior se guarda en la lista. Si no, la encuesta rehace la rutina en uso.
        if (ui.nueva) { pararTimer(true); estrenarRutina(ui.nueva.nombre, p.r.objetivo); }
        else if (rutinaEnUso()) rutinaEnUso().objetivo = p.r.objetivo;
        ui.nueva = null; S.tocar('rutinas');
        if (s.profile && s.profile.nombre !== p.r.nombre) { s.sync.carpeta = null; s.sync.archivo = null; }
        s.profile = { nombre: p.r.nombre, encuesta: p.r, plan: { id: op.id, titulo: op.titulo, minutos: op.minutos, pct: op.pct, dias: op.dias }, updatedAt: Date.now() };
        s.routine = Gen.construir(p.r, op); s.active = null;
        ui.plan = null; ui.tab = 'hoy'; ui.verDia = null; ui.ej = null;
        S.tocar('profile'); S.tocar('routine'); render(); toast('Rutina lista. Cámbiala como quieras');
      };
      const tiene = s.routine && Object.keys(s.routine.dias).some(d => s.routine.dias[d].items.length);
      if (tiene && !ui.nueva) confirmar('¿Reemplazar tu rutina?', 'La rutina nueva sustituye a la actual. Tu calendario no se borra.', 'Reemplazar rutina', crear); else crear();
    },

    // Hoy y entrenamiento
    'hoy-dia'(el) { ui.verDia = +el.dataset.v; if (ui.dia) ui.dia = ui.verDia; render(true); },
    'hoy-editar'(el) { ui.dia = +el.dataset.v; ui.verDia = ui.dia; vista.classList.add('ed-entra'); setTimeout(() => vista.classList.remove('ed-entra'), 700); suave(() => render(true)); },
    'ent-empezar'(el) {
      const d = +el.dataset.v; sesion(true, d);
      const abre = !ui.ej;
      if (abre) ui.ej = { dia: d, i: 0, editar: false };
      render(!abre, 'der');
    },
    'ent-cancelar'() { confirmar('¿Cancelar el entrenamiento?', 'No se guarda nada de hoy: las series que marcaste se desmarcan y no cuenta en el calendario.', 'Cancelar entrenamiento', cancelarEntrenamiento, true); },
    'ent-terminar'() { confirmar('¿Terminar el entrenamiento?', 'Se guardan en el calendario las series que marcaste.', 'Guardar y terminar', terminar); },

    // Pantalla de un ejercicio
    'ej-abrir'(el) { ui.ej = { dia: ui.verDia || S.diaSemana(), i: +el.dataset.v, editar: false }; render(false, 'der'); },
    'ej-abrir-ed'(el) { ui.ej = { dia: ui.dia, i: +el.dataset.v, editar: true, salir: true }; ui.ej.copia = copiaItem(); render(false, 'der'); },
    'ej-volver'() { ui.ej = null; render(false, 'izq'); },
    'ej-mover'(el) { const n = st().routine.dias[ui.ej.dia].items.length, i = ui.ej.i + (+el.dataset.v); if (i >= 0 && i < n) { ui.ej.i = i; ui.ej.rueda = false; render(false, +el.dataset.v > 0 ? 'aba' : 'arr'); } },
    'ej-menu'() {
      const m = document.createElement('div');
      m.id = 'menu'; m.innerHTML = '<div class="menu" role="menu">' +
        '<button role="menuitem" data-a="ej-modo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/></svg>Editar</button>' +
        '<button role="menuitem" data-a="menu-cambiar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7H4M8 3L4 7l4 4M4 17h16M16 13l4 4-4 4"/></svg>Reemplazar ejercicio</button></div>';
      document.body.appendChild(m);
    },
    'menu-cambiar'() { hojaPick('cambiar'); },
    // Fuera de "Editar" los números no se cambian: al tocarlos sale un botoncito "Editar" encima.
    'num-editar'(el) {
      quitarBurbuja();
      const b = document.createElement('button'), r = el.getBoundingClientRect(), v = vista.getBoundingClientRect();
      b.className = 'burbuja'; b.dataset.a = 'num-ir'; b.dataset.c = el.dataset.c; b.dataset.v = el.dataset.v || ''; b.textContent = 'Editar';
      b.style.left = (r.left + r.width / 2 - v.left) + 'px'; b.style.top = (r.top - v.top + vista.scrollTop - 4) + 'px';
      vista.appendChild(b); toque('sel');
      clearTimeout(burT); burT = setTimeout(quitarBurbuja, 2800);
    },
    'num-ir'(el) {
      const c = el.dataset.c, v = el.dataset.v; quitarBurbuja();
      ui.ej.editar = true; ui.ej.rueda = c === 'rest'; ui.ej.copia = copiaItem(); render(false, 'fade');
      const o = c === 'rest' ? $('#t-fila') : vista.querySelector('input[data-c="' + c + '"][data-v="' + v + '"]');
      if (o && c !== 'rest') o.focus(); else if (o) o.scrollIntoView({ block: 'center' });
    },
    'ej-modo'() { ui.ej.editar = true; ui.ej.rueda = false; ui.ej.copia = copiaItem(); suave(() => render(true)); },
    'ej-guardar-ed'() { S.tocar('routine'); finEdicion(); toast('Cambios guardados'); },
    'ej-cancelar'() {
      // Deja el ejercicio como estaba antes de tocar "Editar".
      const c = JSON.parse(ui.ej.copia), d = st().routine.dias[ui.ej.dia], a = st().active;
      d.items[ui.ej.i] = c.it;
      if (a) { if (c.h) a.hechos[c.it.uid] = c.h; else delete a.hechos[c.it.uid]; }
      S.tocar('routine'); finEdicion();
    },
    'ej-lado'() { alerta('Ejecución de los lados izquierdo y derecho', 'Este icono indica que el ejercicio debe ejecutarse primero con un lado del cuerpo y luego con el otro.'); },
    'alerta-ok'() { const a = $('#alerta'); if (a) a.remove(); },
    'ej-info'() { hojaEjercicio(itemActual().ex); },
    'ej-progreso'() { hojaProgreso(itemActual().ex); },
    'se-circ'(el) {
      const it = itemActual(), i = +el.dataset.v;
      if (ui.ej.editar) { it.series[i].tipo = it.series[i].tipo === 'c' ? 'n' : 'c'; S.tocar('routine'); render(true); return; }
      const a = sesion(true, ui.ej.dia), h = a.hechos[it.uid] || (a.hechos[it.uid] = []);
      h[i] = !h[i]; S.guardar(); ui.pop = h[i] ? i : null; if (h[i]) ui.blq = null; render(true); toque(h[i] ? 'fuerte' : 'suave');
      if (h[i] && st().settings.autoDescanso && it.rest > 0) iniciarTimer(it.rest, 'Sigue: ' + S.ejercicio(it.ex).nombre);
    },
    'se-agregar'() {
      const it = itemActual(), u = it.series[it.series.length - 1];
      it.series.push(u ? Object.assign({ reps: u.reps, peso: u.peso, tipo: 'n' }, u.dist ? { dist: u.dist } : {}) : { reps: '10', peso: '', tipo: 'n' });
      S.tocar('routine'); render(true);
    },
    'se-quitar'(el) {
      const it = itemActual(), i = +el.dataset.v, a = st().active;
      it.series.splice(i, 1);
      if (a && a.hechos[it.uid]) a.hechos[it.uid].splice(i, 1);
      S.tocar('routine'); render(true);
    },
    't-toggle'() {
      const it = itemActual();
      if (corriendo()) { pararTimer(true); return; }
      if (!it.rest) { toast('Toca el tiempo para ponerle descanso'); return; }
      A.preparar(); A.permiso();
      // Iniciar el descanso da por hecha la siguiente serie pendiente, en orden.
      const a = sesion(true, ui.ej.dia), h = a.hechos[it.uid] || (a.hechos[it.uid] = []), i = it.series.findIndex((x, k) => !h[k]);
      if (i >= 0) { h[i] = true; S.guardar(); ui.pop = i; ui.blq = null; render(true); toque('fuerte'); }
      iniciarTimer(it.rest, 'Sigue: ' + S.ejercicio(it.ex).nombre);
    },
    't-rueda'() { ui.ej.rueda = !ui.ej.rueda; render(true); },
    'rueda-ir'(el) { const c = el.parentNode; c.scrollTo({ top: [].indexOf.call(c.querySelectorAll('button'), el) * PASO_R, behavior: 'smooth' }); },
    'ej-dist'() { const it = itemActual(); it.ud = udi(it) === 'mi' ? 'km' : 'mi'; S.tocar('routine'); render(true); toast('Este ejercicio ahora va en ' + (it.ud === 'km' ? 'kilómetros' : 'millas')); },
    'ej-unidad'() { const it = itemActual(); it.u = uni(it) === 'lb' ? 'kg' : 'lb'; S.tocar('routine'); render(true); toast('Este ejercicio ahora va en ' + (it.u === 'kg' ? 'kilos' : 'libras')); },
    'it-cambiar'() { hojaPick('cambiar'); },
    'fila-cambiar'(el) { ui.pickDe = { dia: ui.dia, i: +el.dataset.v }; hojaPick('cambiar'); },
    'fila-quitar'(el) {
      const d = st().routine.dias[ui.dia], it = d.items[+el.dataset.v]; if (!it) return;
      const nombre = S.ejercicio(it.ex).nombre, a = st().active;
      d.items.splice(+el.dataset.v, 1); if (!d.items.length) d.nombre = 'Descanso';
      if (a) delete a.hechos[it.uid];
      S.tocar('routine'); render(true); toast(nombre + ' eliminado de este día'); toque('fuerte');
    },
    'it-quitar'() {
      const d = st().routine.dias[ui.ej.dia];
      confirmar('¿Quitar este ejercicio?', 'Se quita de ' + DIAS[ui.ej.dia - 1].toLowerCase() + ' con todas sus series.', 'Quitar ejercicio', () => {
        d.items.splice(ui.ej.i, 1); if (!d.items.length) d.nombre = 'Descanso';
        ui.ej = null; S.tocar('routine'); render();
      }, true);
    },

    // IA
    'ia-abrir'(el) { abrirIA(el.dataset.v, ui.dia || ui.verDia || S.diaSemana()); },
    'ia-alc'(el) { leerHojaIA(); ui.ia.alcance = el.dataset.v; if (el.dataset.v === 'semana') ui.ia.actual = true; ui.misma = true; hojaIA(); },
    'ia-config-aj'() { ui.ia = null; hojaIAConfig(); },
    'ia-config'() { leerHojaIA(); hojaIAConfig(); },
    'ia-prov'(el) { const c = IA.config(); c.proveedor = el.dataset.v; IA.guardar(c); ui.misma = true; hojaIAConfig(); },
    'ia-guardar'() {
      const c = IA.config(), v = $('#ia-clave').value.trim();
      if (!v) { toast('Pega tu clave'); return; }
      c.claves[c.proveedor] = v; c.modelos[c.proveedor] = []; IA.guardar(c);
      if (ui.ia) { hojaIA(); } else { cerrar(); cargarModelos(true); }
    },
    'ia-borrar-clave'() { const c = IA.config(); delete c.claves[c.proveedor]; c.modelos[c.proveedor] = []; IA.guardar(c); hojaIAConfig(); toast('Clave borrada'); },
    'ia-esfuerzo'(el) { leerHojaIA(); const c = IA.config(); c.esfuerzo = el.dataset.v; IA.guardar(c); ui.misma = true; hojaIA(); },
    async 'ia-generar'() {
      leerHojaIA();
      const x = ui.ia, s = st(), enc = s.profile && s.profile.encuesta;
      x.cargando = true; hojaIA();
      try {
        x.resultado = await IA.generar({ alcance: x.alcance, dia: x.dia, pedido: x.pedido, usarPerfil: !!(enc && !enc.manual && x.usarPerfil !== false), encuesta: enc,
          actual: x.actual || x.alcance === 'dia' ? IA.rutinaComoTexto(s.routine) : '' });
      } catch (e) { toast(e.message === 'sin-internet' ? 'Necesitas internet para usar la IA' : e.message); }
      x.cargando = false;
      if (ui.ia === x && !hoja.hidden) hojaIA();
    },
    'ia-otra'() { ui.ia.resultado = null; hojaIA(); },
    'ia-usar'() {
      const x = ui.ia, r = x.resultado, s = st();
      if (x.alcance === 'dia') {
        s.routine.dias[x.dia] = r.dias[x.dia] || { nombre: 'Descanso', items: [] };
      } else {
        for (let d = 1; d <= 7; d++) s.routine.dias[d] = r.dias[d] || { nombre: 'Descanso', items: [] };
        s.active = null;
      }
      if (x.alcance !== 'dia') { ui.tab = 'hoy'; ui.dia = null; ui.verDia = null; } else ui.verDia = x.dia;
      S.tocar('routine'); ui.ia = null; cerrar(); render(); toast('Rutina actualizada. Puedes cambiar lo que quieras');
    },

    // Rutina
    'rut-volver'() { ui.verDia = ui.dia; ui.dia = null; suave(() => render(true)); },
    'rut-descanso'(el) {
      const d = +(el && el.dataset.v) || ui.dia, dia = st().routine.dias[d];
      abrir(cabHoja('Dejar ' + DIAS[d - 1].toLowerCase() + ' como descanso', '¿Qué hago con ' + dia.nombre + '?') +
        '<div class="pila"><button class="btn primario" data-a="hoy-mover" data-v="' + d + '">Pasar los ejercicios a otro día</button><button class="btn peligro" data-a="desc-borrar" data-v="' + d + '">Borrarlos de la rutina</button></div>');
    },
    'rut-cambiar'() {
      abrir(cabHoja('Intercambiar ' + DIAS[ui.dia - 1].toLowerCase() + ' con') + '<div class="lista">' + DIAS.map((n, i) => i + 1 === ui.dia ? '' : '<button class="fila" data-a="rut-cambio" data-v="' + (i + 1) + '"><span class="cuerpo"><b>' + n + '</b><span>' + esc(st().routine.dias[i + 1].items.length ? st().routine.dias[i + 1].nombre : 'Descanso') + '</span></span></button>').join('') + '</div>');
    },
    'rut-cambio'(el) { const d = st().routine.dias, o = +el.dataset.v, t = d[ui.dia]; d[ui.dia] = d[o]; d[o] = t; S.tocar('routine'); ui.dia = o; cerrar(); render(); toast('Días intercambiados'); },
    'it-mover'(el) { const l = st().routine.dias[ui.dia].items, i = +el.dataset.v, j = i + (+el.dataset.d); if (j < 0 || j >= l.length) return; const t = l[i]; l[i] = l[j]; l[j] = t; S.tocar('routine'); render(true); },
    'it-agregar'() { hojaPick('agregar'); },
    'pick-g'(el) { ui.grupo = el.dataset.v; hoja.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === ui.grupo))); $('#pick-lista').innerHTML = listaPick(); },
    'pick-ok'(el) { ponerEjercicio(el.dataset.id); },
    'cambio-alcance'(el) { ui.pick = { modo: 'cambiar', alcance: el.dataset.v }; ponerEjercicio(el.dataset.id); },
    'ej-nuevo'() { hojaEditarEj(null); },
    'ej-editar'(el) { hojaEditarEj(el.dataset.id); },
    async 'ej-guardar'(el) {
      const id = el.dataset.id, nombre = $('#ej-nombre').value.trim(), c = st().custom;
      if (!nombre) { toast('Ponle nombre al ejercicio'); return; }
      const tips = $('#ej-tips').value.split('\n').map(t => t.trim()).filter(Boolean);
      const foto = await reducirFoto($('#ej-foto').files[0]);
      let nuevoId = null; const antes = id ? S.ejercicio(id).lado : '', lado = $('#ej-lado').checked ? ((id && G.EX[id] && G.EX[id].lado) || antes || 'lado') : '';
      if (!id) { nuevoId = 'p' + Date.now().toString(36); c.items.push({ id: nuevoId, nombre, grupo: $('#ej-grupo').value, tips, tipo: 'i', foto: foto || '', propio: true, lado }); }
      else if (!G.EX[id]) { const e = c.items.find(x => x.id === id); Object.assign(e, { nombre, grupo: $('#ej-grupo').value, tips, lado }); if (foto) e.foto = foto; }
      else { c.cambios[id] = Object.assign({}, c.cambios[id] || {}, { nombre, tips }); if (lado !== (G.EX[id].lado || '')) c.cambios[id].lado = lado; else delete c.cambios[id].lado; if (foto) c.cambios[id].foto = foto; }
      S.tocar('custom');
      if (nuevoId && ui.pick && (ui.dia || ui.ej)) { ponerEjercicio(nuevoId); toast('Ejercicio creado y agregado'); return; }
      cerrar(); render(true); toast('Ejercicio guardado');
    },
    'ej-borrar'(el) {
      const id = el.dataset.id;
      confirmar('¿Borrar este ejercicio?', 'También se quita de los días donde lo tengas.', 'Borrar ejercicio', () => {
        const s = st(); s.custom.items = s.custom.items.filter(x => x.id !== id);
        Object.keys(s.routine.dias).forEach(d => { const dia = s.routine.dias[d]; dia.items = dia.items.filter(x => x.ex !== id); if (!dia.items.length) dia.nombre = 'Descanso'; });
        ui.ej = null; S.tocar('custom'); S.tocar('routine'); render();
      }, true);
    },
    'ej-restaurar'(el) { delete st().custom.cambios[el.dataset.id]; S.tocar('custom'); cerrar(); render(true); toast('Ejercicio restaurado'); },

    // Calendario
    'cal-mes'(el) { const h = new Date(), m = ui.mes || { y: h.getFullYear(), m: h.getMonth() }, d = new Date(m.y, m.m + (+el.dataset.v), 1); ui.mes = { y: d.getFullYear(), m: d.getMonth() }; render(false, +el.dataset.v > 0 ? 'der' : 'izq'); },
    'cal-dia'(el) { ui.regCerr = {}; ui.regEd = null; hojaFecha(el.dataset.v); },
    'cal-borrar'(el) { const f = el.dataset.v; confirmar('¿Marcar como no entrenado?', 'Se quita la marca de ese día y las series que registraste ahí.', 'Quitar la marca', () => { st().logs[f] = { fecha: f, borrado: true, updatedAt: Date.now() }; S.tocar('logs'); render(true); toast('Día desmarcado'); }, true); },

    // Ajustes
    'aj-encuesta'() { acciones.encuesta(); },
    'aj-unidad'(el) { const d = distancia(); st().settings.unidad = el.dataset.v; st().settings.distancia = d; S.tocar('settings'); render(true); },
    'aj-dist'(el) { const de = distancia(), a = el.dataset.v; if (de === a) return; convertirDist(de, a); st().settings.distancia = a; S.tocar('routine'); S.tocar('rutinas'); S.tocar('settings'); render(true); },
    'aj-probar'() { const s = st().settings; if (!s.sonido) { toast('Activa primero el pitido'); return; }
      if (A.motor) { window.Capacitor.Plugins.Descanso.probar({ silencio: !!s.enSilencio }).catch(() => {}); return; } if (!A.ahora()) toast('Este navegador no puede reproducir el pitido'); },
    'aj-fotos'() { bajarFotos(true); },
    'aj-exportar'() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(S.paquete(), null, 2)], { type: 'application/json' }));
      a.download = 'gym-' + S.hoy() + '.json'; document.body.appendChild(a); a.click(); a.remove();
    },
    'aj-info'(el) { abrir(cabHoja(el.dataset.n) + '<p>' + esc(el.dataset.t) + '.</p>'); },
    'aj-texto'() { hojaTexto(); },
    'aj-importar'() { hojaImportar(); },
    'tx-copiar'() { const t = $('#tx'); t.select(); try { navigator.clipboard.writeText(t.value).then(() => toast('Copiado'), () => { document.execCommand('copy'); toast('Copiado'); }); } catch (e) { document.execCommand('copy'); toast('Copiado'); } },
    'tx-compartir'() { navigator.share({ title: 'Mi rutina', text: $('#tx').value }).catch(() => {}); },
    'tx-importar'() { importarTexto($('#tx').value); },
    'tec-listo'() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
    'aj-borrar'() { confirmar('¿Borrar todo de este teléfono?', 'Se borran tu rutina y tu calendario de este teléfono. Lo que ya esté en Google Drive se queda ahí.', 'Borrar todo', () => { pararTimer(true); D.salir(); S.borrarTodo(); ui.tab = 'hoy'; ui.ej = null; render(); }, true); },
    'dr-conectar'() { D.entrar(false, 'sync'); },
    'dr-sync'() { sincronizar(true); },
    'dr-salir'() { confirmar('¿Desconectar Google Drive?', 'Tus datos siguen en este teléfono y la copia de Drive no se borra.', 'Desconectar', () => { D.salir(); render(true); }); }
  };

  // Deslizar una fila hacia la izquierda (modo editar): aparecen Reemplazar y Eliminar.
  const ANCHO_ACC = 152; let desl = null, deslFin = 0;
  const cerrarDesl = salvo => document.querySelectorAll('.fila.desl.abierta').forEach(f => { if (f !== salvo) { f.classList.remove('abierta'); f.querySelector('.fila-cont').style.transform = ''; } });
  document.addEventListener('pointerdown', ev => {
    const f = ev.target.closest && ev.target.closest('.fila.desl');
    if (!f) { cerrarDesl(); return; }
    cerrarDesl(f);
    if (ev.target.closest('.asa') || ev.target.closest('.fila-acc')) return;
    desl = { f, c: f.querySelector('.fila-cont'), x: ev.clientX, y: ev.clientY, base: f.classList.contains('abierta') ? -ANCHO_ACC : 0, va: false, pos: 0 };
  });
  document.addEventListener('pointermove', ev => {
    if (!desl) return;
    const dx = ev.clientX - desl.x, dy = ev.clientY - desl.y;
    if (!desl.va) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; if (Math.abs(dy) > Math.abs(dx)) { desl = null; return; } desl.va = true; desl.f.classList.add('jala'); }
    desl.pos = Math.max(-ANCHO_ACC - 24, Math.min(0, desl.base + dx)); desl.c.style.transform = 'translateX(' + desl.pos + 'px)';
  });
  const soltarDesl = () => {
    if (!desl) return;
    if (desl.va) { const abre = desl.base ? desl.pos < -ANCHO_ACC + 22 : desl.pos < -22; desl.f.classList.remove('jala'); desl.f.classList.toggle('abierta', abre); desl.c.style.transform = abre ? 'translateX(' + (-ANCHO_ACC) + 'px)' : ''; deslFin = Date.now(); if (abre) toque('sel'); }
    desl = null;
  };
  document.addEventListener('pointerup', soltarDesl); document.addEventListener('pointercancel', soltarDesl);
  // Dejar presionado un día de la semana: mover su entrenamiento o armar un día libre.
  let largo = null;
  document.addEventListener('pointerdown', ev => {
    const b = ev.target.closest && ev.target.closest('.semana button'); if (!b || ui.dia || ui.ej) return;
    const d = +b.dataset.v, yo = { x: ev.clientX, y: ev.clientY, listo: false, suelta: 0 };
    yo.t = setTimeout(() => { yo.listo = true; toque('fuerte'); ui.verDia = d; ui.mov = null; render(true); if (st().routine.dias[d].items.length) hojaMover(d); else hojaDiaVacio(d); }, 480);
    largo = yo;
  });
  const sinLargo = () => { if (!largo) return; if (largo.listo) largo.suelta = Date.now(); else { clearTimeout(largo.t); largo = null; } };
  document.addEventListener('pointermove', ev => { if (largo && !largo.listo && Math.hypot(ev.clientX - largo.x, ev.clientY - largo.y) > 10) sinLargo(); });
  document.addEventListener('pointerup', sinLargo); document.addEventListener('pointercancel', sinLargo);
  document.addEventListener('click', ev => {
    // Soltar después de deslizar una fila no cuenta como toque; tocar una fila abierta solo la cierra.
    if (Date.now() - deslFin < 350) return;
    const abierta = ev.target.closest && ev.target.closest('.fila.desl.abierta'); if (abierta && !ev.target.closest('.fila-acc')) { cerrarDesl(); return; }
    // El toque que suelta una pulsación larga no cuenta como otro toque.
    if (largo && largo.listo) { const reciente = !largo.suelta || Date.now() - largo.suelta < 450; largo = null; if (reciente) return; }
    const menu = $('#menu'); if (menu) menu.remove();
    if (ev.target.id === 'hoja2') { acciones['reg-volver'](); return; }
    if (ev.target === hoja) { cerrar(); return; }
    const el = ev.target.closest('[data-a]');
    if (!el || el.disabled) return;
    const f = acciones[el.dataset.a];
    if (f) f(el, ev);
  });
  // Lo que se escribe se guarda al momento, sin redibujar (para no cerrar el teclado).
  document.addEventListener('input', ev => {
    const el = ev.target, c = el.dataset && el.dataset.c, it = itemActual();
    if (c === 'pick-q') $('#pick-lista').innerHTML = listaPick();
    else if (c === 'se-reps' && it) { it.series[+el.dataset.v].reps = el.value.trim(); S.guardar(); }
    else if (c === 'se-peso' && it) { it.series[+el.dataset.v].peso = el.value.trim().replace(',', '.'); S.guardar(); }
    else if (c === 'se-min' && it) { const v = el.value.trim(); it.series[+el.dataset.v].reps = v ? v + ' min' : ''; S.guardar(); }
    else if (c === 'se-dist' && it) { const v = el.value.trim().replace(',', '.'), se = it.series[+el.dataset.v]; if (v) se.dist = v; else delete se.dist; S.guardar(); }
    else if (c === 'ej-nota' && it) { it.nota = el.value; S.guardar(); }
    else if ((c === 're-reps' || c === 're-kg') && ui.regEd) ui.regEd.filas[+el.dataset.v][c === 're-kg' ? 'kg' : 'reps'] = el.value;
    else if (c === 'dia-nombre' && ui.dia) { const d = st().routine.dias[ui.dia]; if (d.items.length) { d.nombre = el.value.trim() || 'Entrenamiento'; S.guardar(); } }
  });
  document.addEventListener('change', ev => {
    const el = ev.target, c = el.dataset && el.dataset.c;
    if (c === 'aj-toggle') { st().settings[el.dataset.k] = el.checked; S.tocar('settings'); }
    else if (c === 'dia-nombre') { const d = st().routine.dias[ui.dia]; if (d.items.length) { d.nombre = el.value.trim() || 'Entrenamiento'; S.tocar('routine'); } }
    else if (/^se-(reps|peso|min|dist)$/.test(c) || c === 'ej-nota') S.tocar('routine');
  });
  // ---------- Teclado propio para repeticiones y peso (como el de la app de referencia) ----------
  const tec = document.createElement('div'); tec.id = 'tec'; tec.hidden = true;
  tec.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => '<button data-k="' + n + '" style="grid-area:k' + n + '">' + n + '</button>').join('') +
    '<button data-k="oc" style="grid-area:oc" aria-label="Cerrar teclado"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>' +
    '<span class="pm" style="grid-area:pm"><button data-k="-" aria-label="Restar">−</button><button data-k="+" aria-label="Sumar">+</button></span>' +
    '<button data-k="." style="grid-area:pt" aria-label="Punto decimal">.</button>' +
    '<button data-k="br" style="grid-area:br" aria-label="Borrar"><svg viewBox="0 0 24 24"><path d="M9 6h10a1 1 0 011 1v10a1 1 0 01-1 1H9l-5-6zM12 10l4 4M16 10l-4 4"/></svg></button>' +
    '<button data-k="sg" class="sig" style="grid-area:sg" aria-label="Siguiente"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>';
  app.appendChild(tec);
  let campo = null, fresco = false, sucio = false;
  function quitarTodas() { vista.querySelectorAll('.st-todas').forEach(n => n.remove()); }
  // Debajo de la serie que se está cambiando: un botón para poner ese mismo número en todas.
  function ponerTodas(el) {
    quitarTodas();
    const it = itemActual(), fila = el.closest('.st-fila');
    if (!it || !fila || it.series.length < 2 || !el.dataset.c) return;
    const d = document.createElement('div'); d.className = 'st-todas';
    d.innerHTML = '<button data-todas="1">Cambiar todas las series</button>';
    fila.after(d);
  }
  function aplicarTodas() {
    const el = campo || document.activeElement, it = itemActual();
    if (!it || !el || !el.dataset || !/^se-(reps|peso|min|dist)$/.test(el.dataset.c || '')) return;
    const c = el.dataset.c, k = c === 'se-peso' ? 'peso' : c === 'se-dist' ? 'dist' : 'reps', v = el.value.trim().replace(',', '.'), tipo = it.series[+el.dataset.v].tipo === 'c';
    it.series.forEach((se, i) => {
      if ((se.tipo === 'c') !== tipo) return;
      if (k === 'dist' && !v) delete se.dist; else se[k] = c === 'se-min' && v ? v + ' min' : v;
      const o = vista.querySelector('input[data-c="' + el.dataset.c + '"][data-v="' + i + '"]');
      if (o && o !== el) { o.value = v; o.classList.remove('cambia'); void o.offsetWidth; o.classList.add('cambia'); }
    });
    S.tocar('routine'); toque('fuerte'); fresco = true;
  }
  function tecAbrir(el) {
    campo = el; fresco = true; tec.hidden = false; app.classList.add('con-tec');
    tec.querySelector('[data-k="."]').disabled = !/^se-(peso|dist)$/.test(el.dataset.c);
    setTimeout(() => { if (campo === el) el.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' }); }, 80);
  }
  function tecCerrar() { campo = null; tec.hidden = true; app.classList.remove('con-tec'); }
  function tecla(k) {
    const el = campo; if (!el) return;
    let v = el.value;
    if (k === 'oc') { el.blur(); return; }
    if (k === 'sg') { const l = [...vista.querySelectorAll('input.num')], n = l[l.indexOf(el) + 1]; if (n) n.focus(); else el.blur(); toque('sel'); return; }
    if (k === 'br') v = fresco ? '' : v.slice(0, -1);
    else if (k === '+' || k === '-') {
      const paso = 1;   // de uno en uno: 1 lb, 1 kg o 1 repetición
      v = String(Math.round(Math.max(0, (parseFloat(v) || 0) + (k === '+' ? paso : -paso)) * 100) / 100);
    } else if (k === '.') { if (fresco || !v) v = '0.'; else if (v.indexOf('.') < 0) v += '.'; else return; }
    else { v = fresco || v === '0' ? k : v + k; if (v.length > 6) return; }
    fresco = false; sucio = true; el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true })); toque('suave');
  }
  // pointerdown + preventDefault: la tecla responde al instante y el número no pierde el foco.
  tec.addEventListener('pointerdown', ev => { ev.preventDefault(); const b = ev.target.closest('[data-k]'); if (b && !b.disabled) { b.classList.remove('pulso'); void b.offsetWidth; b.classList.add('pulso'); tecla(b.dataset.k); } });
  tec.addEventListener('mousedown', ev => ev.preventDefault());
  document.addEventListener('pointerdown', ev => { const b = ev.target.closest && ev.target.closest('[data-todas]'); if (b) { ev.preventDefault(); aplicarTodas(); } });
  document.addEventListener('mousedown', ev => { if (ev.target.closest && ev.target.closest('[data-todas]')) ev.preventDefault(); });
  document.addEventListener('focusin', ev => {
    const el = ev.target;
    if (!el.classList || !el.classList.contains('num')) return;
    ponerTodas(el);
    if (el.dataset.tec) tecAbrir(el); else if (campo) tecCerrar();
  });
  document.addEventListener('focusout', ev => {
    const el = ev.target;
    if (!el.classList || !el.classList.contains('num')) return;
    if (sucio) { sucio = false; el.dispatchEvent(new Event('change', { bubbles: true })); }
    setTimeout(() => { const a = document.activeElement; if (!a || !a.classList || !a.classList.contains('num')) { quitarTodas(); if (campo) tecCerrar(); } }, 0);
  });

  let burT = null;
  function quitarBurbuja() { clearTimeout(burT); vista.querySelectorAll('.burbuja').forEach(n => n.remove()); }
  document.addEventListener('click', ev => { if (!ev.target.closest || !ev.target.closest('.burbuja, [data-a="num-editar"]')) quitarBurbuja(); }, true);

  // ---------- Arrastrar para cambiar el orden (series y ejercicios) ----------
  let arr = null;
  function moverArr(ev) {
    if (!arr) return;
    if (ev) arr.y = ev.clientY;
    const dy = arr.y - arr.y0 + (vista.scrollTop - arr.s0), alto = arr.alto;
    arr.fila.style.transform = 'translateY(' + dy + 'px) scale(1.02)';
    const centro = arr.cy + dy; let a = arr.de;
    arr.centros.forEach((c, i) => { if (i < arr.de && centro < c) a = Math.min(a, i); if (i > arr.de && centro > c) a = Math.max(a, i); });
    if (a !== arr.a) { arr.a = a; toque('sel'); }
    arr.filas.forEach((f, i) => { if (f !== arr.fila) f.style.transform = arr.de < a && i > arr.de && i <= a ? 'translateY(' + (-alto) + 'px)' : arr.de > a && i >= a && i < arr.de ? 'translateY(' + alto + 'px)' : ''; });
  }
  function bordeArr() {
    if (!arr) return;
    const r = vista.getBoundingClientRect(), v = arr.y < r.top + 70 ? -9 : arr.y > r.bottom - 70 ? 9 : 0;
    if (v) { const y = vista.scrollTop; vista.scrollTop = y + v; if (vista.scrollTop !== y) moverArr(); }
    arr.raf = requestAnimationFrame(bordeArr);
  }
  function soltarArr(cancelar) {
    if (!arr) return;
    const o = arr; arr = null; cancelAnimationFrame(o.raf);
    o.cont.classList.remove('ordenando');
    if (!cancelar && o.a !== o.de) {
      const mueve = l => { l.splice(o.a, 0, l.splice(o.de, 1)[0]); };
      if (o.tipo === 'serie') { const it = itemActual(), act = st().active; mueve(it.series); if (act && act.hechos[it.uid]) { const h = act.hechos[it.uid]; while (h.length < it.series.length) h.push(false); mueve(h); } }
      else mueve(st().routine.dias[ui.dia].items);
      S.tocar('routine'); toque('fuerte'); render(true);
    } else { o.filas.forEach(f => { f.style.transform = ''; }); o.fila.classList.remove('arrastra'); }
  }
  document.addEventListener('pointerdown', ev => {
    const asa = ev.target.closest && ev.target.closest('.asa'); if (!asa || arr) return;
    const fila = asa.closest('[data-fila]'), cont = fila.parentNode, filas = [...cont.children].filter(n => n.hasAttribute('data-fila'));
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const rs = filas.map(f => f.getBoundingClientRect()), de = filas.indexOf(fila);
    arr = { tipo: asa.dataset.arr, fila, cont, filas, de, a: de, y0: ev.clientY, y: ev.clientY, s0: vista.scrollTop, alto: rs[de].height, cy: rs[de].top + rs[de].height / 2, centros: rs.map(r => r.top + r.height / 2) };
    cont.classList.add('ordenando'); fila.classList.add('arrastra');
    try { asa.setPointerCapture(ev.pointerId); } catch (e) { /* no importa */ }
    ev.preventDefault(); toque('fuerte'); arr.raf = requestAnimationFrame(bordeArr);
  });
  document.addEventListener('pointermove', ev => { if (arr) { ev.preventDefault(); moverArr(ev); } }, { passive: false });
  document.addEventListener('pointerup', () => soltarArr(false));
  document.addEventListener('pointercancel', () => soltarArr(true));
  // Para que los botones respondan al dedo (estado :active) también en iPhone.
  document.addEventListener('touchstart', () => {}, { passive: true });

  // Al tocar un número se selecciona completo, para escribir encima sin tener que borrar.
  let recien = null;
  document.addEventListener('focusin', ev => {
    const el = ev.target;
    if (!el.classList || !el.classList.contains('num')) return;
    recien = el; setTimeout(() => { try { el.select(); } catch (e) { /* no importa */ } }, 0);
  });
  document.addEventListener('click', ev => { if (ev.target === recien) { recien = null; try { ev.target.select(); } catch (e) { /* no importa */ } } });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !hoja.hidden) cerrar();
    if (ev.key === 'Enter' && ev.target.id === 'enc-texto') acciones['enc-sig']();
    if (ev.key === 'Enter' && ev.target.id === 'man-nombre') acciones['manual-ok']();
    if (ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('num')) ev.target.blur();
    // Con teclado físico (computadora) los números se comportan igual que con el teclado propio.
    if (campo && ev.target === campo && !ev.metaKey && !ev.ctrlKey && (/^[0-9.]$/.test(ev.key) || ev.key === 'Backspace')) { ev.preventDefault(); if (ev.key !== '.' || /^se-(peso|dist)$/.test(campo.dataset.c)) tecla(ev.key === 'Backspace' ? 'br' : ev.key); }
  });
  // Cuando sale el teclado, la app se encoge a lo que queda visible (en vez de que toda la ventana se mueva)
  // y se esconden el pie y las pestañas para dejar espacio.
  const alCampo = () => { const el = document.activeElement; if (el && /INPUT|TEXTAREA/.test(el.tagName) && vista.contains(el)) el.scrollIntoView({ block: 'center' }); };
  const conTeclado = (alto, hay) => {
    document.documentElement.style.setProperty('--alto', Math.round(alto) + 'px');
    app.classList.toggle('teclado', hay);
    if (hay) { alCampo(); setTimeout(alCampo, 120); setTimeout(alCampo, 380); }
    window.scrollTo(0, 0);
  };
  let nativo = false;   // en el iPhone el aviso del teclado llega de la app; en el navegador, del tamaño de la ventana
  if (window.visualViewport) {
    const vv = window.visualViewport;
    vv.addEventListener('resize', () => { if (!nativo) conTeclado(vv.height, vv.height < window.innerHeight - 120); });
    vv.addEventListener('scroll', () => window.scrollTo(0, 0));
  }
  // En la app del iPhone la ventana no se encoge sola cuando sale el teclado: se le quita su alto para que lo que escribes quede a la vista.
  try {
    const K = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Keyboard;
    if (K && K.addListener) {
      K.addListener('keyboardWillShow', info => { nativo = true; conTeclado(window.innerHeight - ((info && info.keyboardHeight) || 300), true); });
      K.addListener('keyboardDidShow', () => { alCampo(); });
      K.addListener('keyboardWillHide', () => { conTeclado(window.innerHeight, false); });
    }
  } catch (e) { /* navegador */ }
  // Al tocar un campo de texto, se acomoda a la vista aunque el aviso del teclado tarde.
  document.addEventListener('focusin', ev => { if (/TEXTAREA|INPUT/.test(ev.target.tagName) && ev.target.inputMode !== 'none') setTimeout(alCampo, 350); });
  document.addEventListener('focusout', () => setTimeout(() => window.scrollTo(0, 0), 60));
  // Sin zoom: ni con doble toque ni pellizcando (como una app normal).
  document.addEventListener('gesturestart', ev => ev.preventDefault());
  document.addEventListener('dblclick', ev => ev.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    sincronizarMotor();
    if (st().active) A.pantalla(true);
    if (corriendo()) tick(); else automatico();
  });
  window.addEventListener('online', automatico);

  // Subir a Drive unos segundos después de cada cambio (si hay permiso e internet).
  let syncT = null;
  S.alCambiar(() => { clearTimeout(syncT); syncT = setTimeout(() => { if (D.listo() && navigator.onLine && !st().active) sincronizar(false); }, 4000); });

  // ---------- Arranque ----------
  S.cargar();
  const vuelta = D.alVolver();
  D.alVolverNativo = alVolverDeGoogle;
  // El modo sin internet solo se activa en la dirección publicada (https), no al probar en la computadora,
  // para que al editar archivos en VS Code siempre veas la versión nueva. La app nativa no lo necesita.
  const esLocal = /^(localhost|127\.|\[::1\])/.test(location.hostname) && location.search.indexOf('sw=1') < 0;
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !esLocal && !D.nativo) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
      setTimeout(() => { if (!localStorage.getItem('gym.fotos')) bajarFotos(false); }, 2500);
    }).catch(e => console.warn('Sin modo offline:', e));
  }
  if (st().settings.tarjeta === undefined) st().settings.tarjeta = true;
  // Sin la barra de flechitas de Apple sobre el teclado: la app pone su propio botón "Listo".
  try { const K = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Keyboard; if (K && K.setAccessoryBarVisible) K.setAccessoryBarVisible({ isVisible: false }).catch(() => {}); } catch (e) { /* navegador */ }
  render();
  // Pantalla de carga: se queda un momento y se va con una transición.
  const carga = $('#carga');
  [120, 400, 1000, 2000].forEach(t => setTimeout(acolchar, t));
  if (carga) setTimeout(() => { carga.classList.add('fuera'); animar(vista, 'fade'); setTimeout(() => carga.remove(), 450); }, 1100);
  if (corriendo()) { if (st().timer.fin > Date.now()) tickT = setInterval(tick, 200); else { st().timer.fin = 0; S.guardar(); } }
  if (vuelta) alVolverDeGoogle(vuelta); else automatico();
})();
