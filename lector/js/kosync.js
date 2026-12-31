// Sincronización del avance con KOReader (su "Sincronización de progreso").
// Habla con el mismo servidor que KOReader: guarda "este libro va en tal parte" y lo lee el otro aparato.
import { md5 } from './md5.js';

export const SERVIDOR_KOREADER = 'https://sync.koreader.rocks';
const LLAVE = 'milector.kosync';

function leer() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(LLAVE)) || {}; } catch (e) { c = {}; }
  if (!c.servidor) c.servidor = SERVIDOR_KOREADER;
  if (!c.dispositivo) c.dispositivo = md5(String(Date.now()) + Math.random()).toUpperCase();
  if (!c.metodo) c.metodo = 'binario';
  if (c.auto == null) c.auto = true;
  if (c.libros == null) c.libros = true;
  return c;
}

export const Sync = {
  cfg: leer(),
  guardar() { try { localStorage.setItem(LLAVE, JSON.stringify(this.cfg)); } catch (e) { /* lleno */ } },
  conectado() { return !!(this.cfg.usuario && this.cfg.clave); },

  async pedir(metodo, ruta, cuerpo, conClave = true) {
    const url = this.cfg.servidor.replace(/\/+$/, '') + ruta;
    const headers = { Accept: 'application/vnd.koreader.v1+json', 'Content-Type': 'application/json' };
    if (conClave) { headers['x-auth-user'] = this.cfg.usuario; headers['x-auth-key'] = this.cfg.clave; }
    const C = window.Capacitor;
    const H = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.CapacitorHttp;
    if (H) {
      // Desde el iPhone la petición sale por el lado nativo (el navegador interno bloquearía otros sitios).
      const r = await H.request({ url, method: metodo, headers, data: cuerpo || undefined, connectTimeout: 10000, readTimeout: 10000 });
      let datos = r.data;
      if (typeof datos === 'string') { try { datos = JSON.parse(datos || '{}'); } catch (e) { datos = {}; } }
      return { status: r.status, datos: datos || {} };
    }
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(url, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: ctl.signal });
      let datos = {};
      try { datos = await r.json(); } catch (e) { datos = {}; }
      return { status: r.status, datos };
    } finally { clearTimeout(t); }
  },

  // crear = true registra la cuenta nueva; si no, solo inicia sesión.
  async entrar({ servidor, usuario, contrasena, crear }) {
    const anterior = { ...this.cfg };
    this.cfg.servidor = (servidor || SERVIDOR_KOREADER).trim();
    this.cfg.usuario = usuario.trim();
    this.cfg.clave = md5(contrasena);
    try {
      if (crear) {
        const r = await this.pedir('POST', '/users/create', { username: this.cfg.usuario, password: this.cfg.clave }, false);
        if (r.status === 402) throw new Error('existe');
        if (r.status !== 201 && r.status !== 200) throw new Error('servidor');
      }
      const r = await this.pedir('GET', '/users/auth');
      if (r.status === 401) throw new Error('clave');
      if (r.status !== 200) throw new Error('servidor');
      this.guardar();
      return true;
    } catch (e) {
      this.cfg = anterior;
      throw e.message === 'existe' || e.message === 'clave' || e.message === 'servidor' ? e : new Error('red');
    }
  },
  salir() { delete this.cfg.usuario; delete this.cfg.clave; this.guardar(); },

  documento(libro) { return this.cfg.metodo === 'nombre' ? libro.md5Nombre : libro.md5; },

  async subir(libro, progreso, porcentaje) {
    const doc = this.documento(libro);
    if (!this.conectado() || !doc || progreso == null) return null;
    const r = await this.pedir('PUT', '/syncs/progress', {
      document: doc, progress: String(progreso), percentage: Math.round(porcentaje * 10000) / 10000,
      device: 'Mi Lector', device_id: this.cfg.dispositivo
    });
    if (r.status === 401) throw new Error('clave');
    if (r.status < 200 || r.status > 299) throw new Error('servidor');
    return r.datos || {};
  },

  // ---------- Biblioteca en tu servidor (carpeta /libros/, la misma que ve KOReader por WebDAV) ----------
  urlLibro(nombre, carpeta) { return this.cfg.servidor.replace(/\/+$/, '') + '/libros/' + (carpeta ? carpeta.split('/').map(encodeURIComponent).join('/') + '/' : '') + (nombre ? encodeURIComponent(nombre) : ''); },
  cabeceras(extra) { return Object.assign({ 'x-auth-user': this.cfg.usuario, 'x-auth-key': this.cfg.clave }, extra || {}); },
  nativo() { const C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.CapacitorHttp; },

  async listarLibros(carpeta) {
    const url = this.urlLibro('', carpeta), headers = this.cabeceras({ Depth: '1', 'Content-Type': 'application/xml' });
    const H = this.nativo();
    let status, texto;
    if (H) { const r = await H.request({ url, method: 'PROPFIND', headers, responseType: 'text', connectTimeout: 15000, readTimeout: 30000 }); status = r.status; texto = typeof r.data === 'string' ? r.data : ''; }
    else { const r = await fetch(url, { method: 'PROPFIND', headers }); status = r.status; texto = await r.text(); }
    if (status === 401) throw new Error('clave');
    if (status === 404 && carpeta) return [];
    if (status !== 207) throw new Error('servidor');
    const d = new DOMParser().parseFromString(texto, 'application/xml');
    const lista = [];
    Array.from(d.getElementsByTagNameNS('DAV:', 'response')).forEach(r => {
      const href = (r.getElementsByTagNameNS('DAV:', 'href')[0] || {}).textContent || '';
      if (r.getElementsByTagNameNS('DAV:', 'collection').length) return;
      const nombre = decodeURIComponent(href.split('/').pop());
      const tam = +((r.getElementsByTagNameNS('DAV:', 'getcontentlength')[0] || {}).textContent || 0);
      if (nombre) lista.push({ nombre, tam });
    });
    return lista;
  },

  async subirLibro(nombre, bytes) {
    const url = this.urlLibro(nombre), H = this.nativo();
    let status;
    if (H) {
      const r = await H.request({ url, method: 'PUT', headers: this.cabeceras({ 'Content-Type': 'application/octet-stream' }), data: aBase64(bytes), dataType: 'file', connectTimeout: 15000, readTimeout: 120000 });
      status = r.status;
    } else {
      status = (await fetch(url, { method: 'PUT', headers: this.cabeceras({ 'Content-Type': 'application/octet-stream' }), body: bytes })).status;
    }
    if (status === 401) throw new Error('clave');
    if (status < 200 || status > 299) throw new Error('servidor');
  },

  async leerJSON(ruta) {
    const url = this.cfg.servidor.replace(/\/+$/, '') + '/libros/' + ruta, H = this.nativo();
    if (H) {
      const r = await H.request({ url, method: 'GET', headers: this.cabeceras(), responseType: 'text', connectTimeout: 15000, readTimeout: 30000 });
      if (r.status !== 200) return null;
      return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    }
    const r = await fetch(url, { headers: this.cabeceras() });
    return r.status === 200 ? r.json() : null;
  },

  async bajarLibro(nombre, carpeta) {
    const url = this.urlLibro(nombre, carpeta), H = this.nativo();
    if (H) {
      const r = await H.request({ url, method: 'GET', headers: this.cabeceras(), responseType: 'arraybuffer', connectTimeout: 15000, readTimeout: 120000 });
      if (r.status !== 200) throw new Error('servidor');
      return deBase64(r.data);
    }
    const r = await fetch(url, { headers: this.cabeceras() });
    if (r.status !== 200) throw new Error('servidor');
    return new Uint8Array(await r.arrayBuffer());
  },

  async borrarLibro(nombre) {
    const url = this.urlLibro(nombre), H = this.nativo();
    if (H) await H.request({ url, method: 'DELETE', headers: this.cabeceras() });
    else await fetch(url, { method: 'DELETE', headers: this.cabeceras() });
  },

  async bajar(libro) {
    const doc = this.documento(libro);
    if (!this.conectado() || !doc) return null;
    const r = await this.pedir('GET', '/syncs/progress/' + doc);
    if (r.status === 401) throw new Error('clave');
    const d = r.datos || {};
    if (d.percentage == null || d.progress == null) return null;
    d.mio = d.device_id === this.cfg.dispositivo;
    return d;
  }
};

function aBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function deBase64(b64) {
  const s = atob(b64 || ''), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
