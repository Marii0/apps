import Foundation

/// Lo que comparten la app y la extensión que mira la pantalla.
enum MiQR {
    static let categoria = "MIQR_CODIGO"
    static let accionCopiar = "MIQR_COPIAR"
    static let claveTexto = "texto"

    /// Esquemas que el iPhone sabe abrir directo.
    private static let esquemas: Set<String> = [
        "http", "https", "mailto", "tel", "sms", "facetime", "facetime-audio",
        "maps", "itms-apps", "itms-services", "whatsapp", "tg", "spotify", "youtube"
    ]

    /// Si el texto del QR es un enlace que se puede abrir, lo regresa.
    static func enlace(_ texto: String) -> URL? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !t.contains(" "), !t.contains("\n") else { return nil }
        if let u = URL(string: t), let s = u.scheme?.lowercased(), esquemas.contains(s) {
            return u
        }
        // "www.algo.com" sin https
        if t.lowercased().hasPrefix("www."), let u = URL(string: "https://" + t) {
            return u
        }
        return nil
    }

    /// Datos de un QR de Wi-Fi ("WIFI:T:WPA;S:Red;P:clave;;").
    static func wifi(_ texto: String) -> (red: String, clave: String?)? {
        guard texto.uppercased().hasPrefix("WIFI:") else { return nil }
        var campos: [String: String] = [:]
        var actual = ""
        var escapado = false
        for c in texto.dropFirst(5) {
            if escapado { actual.append(c); escapado = false; continue }
            if c == "\\" { escapado = true; continue }
            if c == ";" {
                if let i = actual.firstIndex(of: ":") {
                    campos[String(actual[..<i]).uppercased()] = String(actual[actual.index(after: i)...])
                }
                actual = ""
                continue
            }
            actual.append(c)
        }
        guard let red = campos["S"], !red.isEmpty else { return nil }
        let clave = campos["P"].flatMap { $0.isEmpty ? nil : $0 }
        return (red, clave)
    }

    /// Texto corto para la notificación y el historial.
    static func resumen(_ texto: String) -> String {
        if let w = wifi(texto) {
            return w.clave.map { "Wi-Fi «\(w.red)» · contraseña: \($0)" } ?? "Wi-Fi «\(w.red)» (sin contraseña)"
        }
        return texto
    }
}
