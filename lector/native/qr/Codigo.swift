import Foundation
import UIKit

/// Qué trae un QR y qué se puede hacer con él. Lo usan la app y la extensión que mira la pantalla.
struct LecturaQR {
    let texto: String
    let categoria: String      // define los botones de la notificación
    let titulo: String         // título de la notificación
    let cuerpo: String         // lo que se lee en la notificación
    let accion: String         // nombre de la acción principal ("Abrir en Safari", "Llamar"...)
    let url: URL?              // a dónde manda el toque (Safari, Teléfono, Mapas...)
    let copia: String          // lo que se copia solo
    var copia2: String? = nil  // segunda cosa para copiar (nombre de la red Wi-Fi)
    var urlMensaje: URL? = nil // enviar mensaje a un teléfono
}

enum MiQR {
    static let prefijo = "MIQR"
    static let categoria = "MIQR_CODIGO"   // avisos de la versión anterior
    static let claveTexto = "texto"

    // Identificadores de los botones de la notificación
    static let abrir = "MIQR_ABRIR"
    static let accionCopiar = "MIQR_COPIAR"
    static let copiar2 = "MIQR_COPIAR2"
    static let mensaje = "MIQR_MENSAJE"

    /// Botones que aparecen al mantener presionada la notificación, por tipo de QR.
    /// (id, título, ¿abre algo?). "Copiar" no abre ninguna app.
    static let botones: [String: [(String, String, Bool)]] = [
        "MIQR_ENLACE":   [(abrir, "Abrir en Safari", true), (accionCopiar, "Copiar enlace", false)],
        "MIQR_APP":      [(abrir, "Abrir", true), (accionCopiar, "Copiar", false)],
        "MIQR_WIFI":     [(abrir, "Ir a Wi-Fi", true), (accionCopiar, "Copiar contraseña", false), (copiar2, "Copiar nombre de la red", false)],
        "MIQR_TELEFONO": [(abrir, "Llamar", true), (mensaje, "Enviar mensaje", true), (accionCopiar, "Copiar número", false)],
        "MIQR_CORREO":   [(abrir, "Escribir correo", true), (accionCopiar, "Copiar correo", false)],
        "MIQR_SMS":      [(abrir, "Enviar mensaje", true), (accionCopiar, "Copiar número", false)],
        "MIQR_MAPA":     [(abrir, "Abrir en Mapas", true), (accionCopiar, "Copiar coordenadas", false)],
        "MIQR_TEXTO":    [(abrir, "Buscar en Safari", true), (accionCopiar, "Copiar texto", false)],
        "MIQR_DATOS":    [(accionCopiar, "Copiar todo", false)],
    ]

    static func leer(_ bruto: String) -> LecturaQR {
        let t = bruto.trimmingCharacters(in: .whitespacesAndNewlines)
        let may = t.uppercased()

        // Wi-Fi
        if let w = wifi(t) {
            return LecturaQR(texto: bruto, categoria: "MIQR_WIFI", titulo: "Wi-Fi: \(w.red)",
                             cuerpo: w.clave.map { "Contraseña: \($0) (ya está copiada)" } ?? "Red sin contraseña",
                             accion: "Ir a Wi-Fi", url: URL(string: "App-prefs:WIFI"),
                             copia: w.clave ?? w.red, copia2: w.red)
        }
        // Teléfono
        if may.hasPrefix("TEL:") {
            let n = String(t.dropFirst(4))
            return LecturaQR(texto: bruto, categoria: "MIQR_TELEFONO", titulo: "Teléfono", cuerpo: n,
                             accion: "Llamar", url: URL(string: "tel:" + limpio(n)), copia: n,
                             urlMensaje: URL(string: "sms:" + limpio(n)))
        }
        // Mensaje: "sms:num" o "SMSTO:num:texto"
        if may.hasPrefix("SMSTO:") || may.hasPrefix("SMS:") {
            let resto = t.drop(while: { $0 != ":" }).dropFirst()
            let partes = resto.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
            let n = partes.first.map(String.init) ?? ""
            let msg = partes.count > 1 ? String(partes[1]) : ""
            var u = "sms:" + limpio(n)
            if !msg.isEmpty, let m = msg.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) { u += "&body=" + m }
            return LecturaQR(texto: bruto, categoria: "MIQR_SMS", titulo: "Mensaje a \(n)",
                             cuerpo: msg.isEmpty ? n : msg, accion: "Enviar mensaje", url: URL(string: u), copia: n)
        }
        // Correo: "mailto:" o "MATMSG:TO:..;SUB:..;BODY:..;;"
        if may.hasPrefix("MAILTO:"), let u = URL(string: t) {
            let correo = String(t.dropFirst(7)).components(separatedBy: "?").first ?? ""
            return LecturaQR(texto: bruto, categoria: "MIQR_CORREO", titulo: "Correo", cuerpo: correo,
                             accion: "Escribir correo", url: u, copia: correo)
        }
        if may.hasPrefix("MATMSG:") {
            let c = campos(String(t.dropFirst(7)))
            let para = c["TO"] ?? ""
            var comps = URLComponents()
            comps.scheme = "mailto"
            comps.path = para
            var q: [URLQueryItem] = []
            if let s = c["SUB"], !s.isEmpty { q.append(URLQueryItem(name: "subject", value: s)) }
            if let b = c["BODY"], !b.isEmpty { q.append(URLQueryItem(name: "body", value: b)) }
            if !q.isEmpty { comps.queryItems = q }
            return LecturaQR(texto: bruto, categoria: "MIQR_CORREO", titulo: "Correo", cuerpo: para,
                             accion: "Escribir correo", url: comps.url, copia: para)
        }
        // Ubicación: "geo:lat,lon"
        if may.hasPrefix("GEO:") {
            let coords = String(t.dropFirst(4)).components(separatedBy: "?").first ?? ""
            let ll = coords.split(separator: ",").prefix(2).joined(separator: ",")
            return LecturaQR(texto: bruto, categoria: "MIQR_MAPA", titulo: "Ubicación", cuerpo: ll,
                             accion: "Abrir en Mapas", url: URL(string: "https://maps.apple.com/?ll=\(ll)&q=\(ll)"), copia: ll)
        }
        // Contacto o evento: se copia completo
        if may.hasPrefix("BEGIN:VCARD") || may.hasPrefix("MECARD:") || may.hasPrefix("BEGIN:VEVENT") || may.hasPrefix("BEGIN:VCALENDAR") {
            let nombre = may.hasPrefix("MECARD:") ? campos(String(t.dropFirst(7)))["N"] : linea(t, "FN:") ?? linea(t, "SUMMARY:")
            let esEvento = may.contains("VEVENT")
            return LecturaQR(texto: bruto, categoria: "MIQR_DATOS", titulo: esEvento ? "Evento" : "Contacto",
                             cuerpo: (nombre ?? "") + " (copiado)", accion: "Copiar todo", url: nil, copia: t)
        }
        // Enlaces web (con o sin https://)
        if let u = web(t) {
            return LecturaQR(texto: bruto, categoria: "MIQR_ENLACE", titulo: u.host ?? "Enlace", cuerpo: t,
                             accion: "Abrir en Safari", url: u, copia: u.absoluteString)
        }
        // Enlaces a otras apps (spotify:, whatsapp:, otpauth:...)
        if !t.contains(" "), !t.contains("\n"), let u = URL(string: t), let s = u.scheme, s.count > 1, t.contains(":") {
            return LecturaQR(texto: bruto, categoria: "MIQR_APP", titulo: "Abrir en otra app", cuerpo: t,
                             accion: "Abrir", url: u, copia: t)
        }
        // Texto: se copia y se puede buscar en Safari
        let busqueda = t.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        return LecturaQR(texto: bruto, categoria: "MIQR_TEXTO", titulo: "Texto del QR (copiado)", cuerpo: t,
                         accion: "Buscar en Safari", url: URL(string: "https://www.google.com/search?q=" + busqueda), copia: t)
    }

    // MARK: Último QR encontrado
    // La extensión lo deja en un portapapeles privado (solo lo ven Mi Lector y su extensión),
    // para que al tocar "Go to Application" Mi Lector lo abra en Safari al instante.
    private static let privado = "io.github.marii0.milector.qr"

    static func guardarPendiente(id: String, texto: String) {
        let datos: [String: Any] = ["id": id, "texto": texto, "fecha": Date().timeIntervalSince1970]
        guard let json = try? JSONSerialization.data(withJSONObject: datos),
              let tablero = UIPasteboard(name: UIPasteboard.Name(privado), create: true) else { return }
        tablero.setData(json, forPasteboardType: "public.json")
    }

    static func leerPendiente() -> (id: String, texto: String, fecha: Date)? {
        guard let tablero = UIPasteboard(name: UIPasteboard.Name(privado), create: false),
              let json = tablero.data(forPasteboardType: "public.json"),
              let d = try? JSONSerialization.jsonObject(with: json) as? [String: Any],
              let id = d["id"] as? String, let texto = d["texto"] as? String,
              let f = d["fecha"] as? Double else { return nil }
        return (id, texto, Date(timeIntervalSince1970: f))
    }

    static func borrarPendiente() {
        UIPasteboard(name: UIPasteboard.Name(privado), create: false)?.items = []
    }

    /// Enlace web: "https://...", "www.algo.com" o "algo.com/ruta".
    static func web(_ t: String) -> URL? {
        guard !t.isEmpty, !t.contains(" "), !t.contains("\n") else { return nil }
        if let u = URL(string: t), let s = u.scheme?.lowercased(), s == "http" || s == "https" { return u }
        if let d = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue),
           let r = d.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)),
           r.range.length == (t as NSString).length,
           let u = r.url, let s = u.scheme?.lowercased(), s == "http" || s == "https" {
            return u
        }
        return nil
    }

    /// Lo que se puede abrir (para la ventana de la app).
    static func enlace(_ texto: String) -> URL? {
        let l = leer(texto)
        return l.categoria == "MIQR_TEXTO" || l.categoria == "MIQR_WIFI" ? nil : l.url
    }

    /// Datos de un QR de Wi-Fi ("WIFI:T:WPA;S:Red;P:clave;;").
    static func wifi(_ texto: String) -> (red: String, clave: String?)? {
        guard texto.uppercased().hasPrefix("WIFI:") else { return nil }
        let c = campos(String(texto.dropFirst(5)))
        guard let red = c["S"], !red.isEmpty else { return nil }
        let clave = c["P"].flatMap { $0.isEmpty ? nil : $0 }
        return (red, clave)
    }

    /// Texto corto para el historial.
    static func resumen(_ texto: String) -> String {
        if let w = wifi(texto) {
            return w.clave.map { "Wi-Fi «\(w.red)» · contraseña: \($0)" } ?? "Wi-Fi «\(w.red)» (sin contraseña)"
        }
        return texto
    }

    // "CLAVE:valor;CLAVE:valor;;" con \; escapado
    private static func campos(_ s: String) -> [String: String] {
        var r: [String: String] = [:]
        var actual = ""
        var escapado = false
        for c in s + ";" {
            if escapado { actual.append(c); escapado = false; continue }
            if c == "\\" { escapado = true; continue }
            if c == ";" {
                if let i = actual.firstIndex(of: ":") {
                    let k = String(actual[..<i]).uppercased()
                    if r[k] == nil { r[k] = String(actual[actual.index(after: i)...]) }
                }
                actual = ""
                continue
            }
            actual.append(c)
        }
        return r
    }

    private static func linea(_ t: String, _ clave: String) -> String? {
        t.components(separatedBy: .newlines).first { $0.uppercased().hasPrefix(clave) }.map { String($0.dropFirst(clave.count)) }
    }

    private static func limpio(_ n: String) -> String {
        n.filter { "+0123456789".contains($0) }
    }
}
