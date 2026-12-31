import Foundation

/// Un contacto (.vcf) o un evento (.ics) que venía en el QR, listo para que iOS lo agregue.
struct ArchivoQR {
    let nombre: String        // con extensión: "Contacto.vcf", "Evento.ics"
    let contenido: String
}

/// Qué trae un QR y qué se puede hacer con él.
/// Lo usan la app, la extensión que mira la pantalla y las pruebas (por eso aquí solo va Foundation).
struct LecturaQR {
    let texto: String           // contenido completo del QR
    let categoria: String       // tipo de QR; define los botones de la notificación
    let titulo: String          // título de la notificación
    let cuerpo: String          // lo que se lee en la notificación y en el aviso
    let accion: String          // acción principal: "Abrir en Safari", "Llamar"...
    let copia: String           // lo que se copia solo
    let copiado: String         // cómo se le dice a lo copiado: "el enlace", "la contraseña"...
    var url: URL? = nil         // a dónde manda la acción principal (Safari, Teléfono, Mapas...)
    var accion2: String? = nil  // segunda acción: "Enviar mensaje", "Abrir en Google Maps"
    var url2: URL? = nil
    var copia2: String? = nil   // segunda cosa para copiar (el nombre de la red Wi-Fi)
    var archivo: ArchivoQR? = nil

    /// Texto para el aviso que sale al detenerse la transmisión.
    var aviso: String {
        let soloCuerpo = ["MIQR_ENLACE", "MIQR_APP", "MIQR_TEXTO"].contains(categoria)
        let detalle = cuerpo.count > 300 ? String(cuerpo.prefix(300)) + "…" : cuerpo
        return soloCuerpo ? detalle : titulo + "\n" + detalle
    }
}

enum MiQR {
    static let prefijo = "MIQR"
    static let claveTexto = "texto"

    // Botones de la notificación
    static let abrir = "MIQR_ABRIR"
    static let segunda = "MIQR_MENSAJE"      // segunda acción (se llama así desde que solo era "Enviar mensaje")
    static let accionCopiar = "MIQR_COPIAR"
    static let copiar2 = "MIQR_COPIAR2"

    /// Botones que aparecen al mantener presionada la notificación, por tipo de QR:
    /// (identificador, título, ¿abre algo?). Los de copiar no abren ninguna app.
    static let botones: [String: [(String, String, Bool)]] = [
        "MIQR_ENLACE":       [(abrir, "Abrir en Safari", true), (accionCopiar, "Copiar enlace", false)],
        "MIQR_APP":          [(abrir, "Abrir", true), (accionCopiar, "Copiar", false)],
        "MIQR_WIFI":         [(abrir, "Abrir Ajustes", true), (accionCopiar, "Copiar contraseña", false), (copiar2, "Copiar nombre de la red", false)],
        "MIQR_WIFI_ABIERTA": [(abrir, "Abrir Ajustes", true), (accionCopiar, "Copiar nombre de la red", false)],
        "MIQR_TELEFONO":     [(abrir, "Llamar", true), (segunda, "Enviar mensaje", true), (accionCopiar, "Copiar número", false)],
        "MIQR_SMS":          [(abrir, "Enviar mensaje", true), (segunda, "Llamar", true), (accionCopiar, "Copiar número", false)],
        "MIQR_CORREO":       [(abrir, "Escribir correo", true), (accionCopiar, "Copiar correo", false)],
        "MIQR_MAPA":         [(abrir, "Abrir en Mapas", true), (segunda, "Abrir en Google Maps", true), (accionCopiar, "Copiar ubicación", false)],
        "MIQR_CONTACTO":     [(abrir, "Agregar contacto", true), (accionCopiar, "Copiar datos", false)],
        "MIQR_EVENTO":       [(abrir, "Agregar al calendario", true), (accionCopiar, "Copiar datos", false)],
        "MIQR_TEXTO":        [(abrir, "Buscar en Safari", true), (accionCopiar, "Copiar texto", false)],
    ]

    // MARK: - Entender el QR

    static func leer(_ bruto: String) -> LecturaQR {
        let t = bruto.trimmingCharacters(in: .whitespacesAndNewlines)
        let may = t.uppercased()

        // Wi-Fi: "WIFI:T:WPA;S:Red;P:clave;;"
        if let w = wifi(t) {
            return LecturaQR(texto: bruto, categoria: w.clave == nil ? "MIQR_WIFI_ABIERTA" : "MIQR_WIFI",
                             titulo: "Wi-Fi: \(w.red)",
                             cuerpo: w.clave.map { "Contraseña: \($0)" } ?? "Red abierta, sin contraseña",
                             accion: "Abrir Ajustes", copia: w.clave ?? w.red,
                             copiado: w.clave == nil ? "el nombre de la red" : "la contraseña",
                             url: URL(string: "App-prefs:WIFI"), copia2: w.red)
        }
        // Teléfono: "tel:+52..."
        if may.hasPrefix("TEL:"), let l = telefono(String(t.dropFirst(4)), bruto) { return l }
        // Mensaje: "SMSTO:número:texto" o "sms:número?body=texto"
        if may.hasPrefix("SMSTO:") || may.hasPrefix("SMS:") || may.hasPrefix("MMSTO:") || may.hasPrefix("MMS:"),
           let l = sms(t, bruto) { return l }
        // Correo: "mailto:..." o "MATMSG:TO:..;SUB:..;BODY:..;;"
        if may.hasPrefix("MAILTO:") {
            let partes = String(t.dropFirst(7)).split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
            let para = String(partes.first ?? "")
            let extras = partes.count > 1 ? consulta(String(partes[1])).filter { ["subject", "body", "cc", "bcc"].contains($0.name) } : []
            return correo(para: para.removingPercentEncoding ?? para, extras: extras, bruto)
        }
        if may.hasPrefix("MATMSG:") {
            let c = campos(String(t.dropFirst(7)))
            var extras: [URLQueryItem] = []
            if let s = c["SUB"]?.first, !s.isEmpty { extras.append(URLQueryItem(name: "subject", value: s)) }
            if let b = c["BODY"]?.first, !b.isEmpty { extras.append(URLQueryItem(name: "body", value: b)) }
            return correo(para: c["TO"]?.first ?? "", extras: extras, bruto)
        }
        // Ubicación: "geo:lat,lon" (con o sin "?q=...")
        if may.hasPrefix("GEO:"), let l = geo(String(t.dropFirst(4)), bruto) { return l }
        // Contacto: vCard o MECARD
        if may.hasPrefix("BEGIN:VCARD") { return contacto(t, bruto) }
        if may.hasPrefix("MECARD:") { return contacto(mecardAVcard(String(t.dropFirst(7))), bruto) }
        // Evento de calendario
        if may.hasPrefix("BEGIN:VEVENT") || may.hasPrefix("BEGIN:VCALENDAR") { return evento(t, bruto) }
        // Marcador: "MEBKM:TITLE:..;URL:..;;"
        if may.hasPrefix("MEBKM:"), let u = campos(String(t.dropFirst(6)))["URL"]?.first, let w = web(u) {
            return enlaceWeb(w, bruto)
        }
        // Enlaces web (con o sin https://)
        if let u = web(t) { return enlaceWeb(u, bruto) }
        // Correo o teléfono sueltos
        if esCorreo(t) { return correo(para: t, extras: [], bruto) }
        if esTelefono(t), let l = telefono(t, bruto) { return l }
        // Enlaces que abren otra app (spotify:, whatsapp://, otpauth://...)
        if let u = otraApp(t) {
            // La clave de verificación en dos pasos (otpauth://) no se enseña en el aviso, solo de quién es.
            let secreto = (u.scheme ?? "").lowercased() == "otpauth"
            let cuenta = u.path.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
            return LecturaQR(texto: bruto, categoria: "MIQR_APP",
                             titulo: secreto ? "Código de verificación" : "Abrir en otra app",
                             cuerpo: secreto ? (cuenta.isEmpty ? "Clave para tu app de códigos" : "Clave de " + cuenta) : t,
                             accion: "Abrir", copia: t, copiado: secreto ? "la clave" : "el enlace", url: u)
        }
        // Texto: se copia y se puede buscar en Safari
        var buscar = URLComponents(string: "https://www.google.com/search")
        buscar?.queryItems = [URLQueryItem(name: "q", value: String(t.prefix(300)))]
        let consultaSegura = buscar?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        buscar?.percentEncodedQuery = consultaSegura
        return LecturaQR(texto: bruto, categoria: "MIQR_TEXTO", titulo: "Texto del QR", cuerpo: t,
                         accion: "Buscar en Safari", copia: t, copiado: "el texto", url: buscar?.url)
    }

    /// La acción con minúscula inicial, para decir "Toca ... para abrir en Safari".
    static func minuscula(_ s: String) -> String {
        s.prefix(1).lowercased() + String(s.dropFirst())
    }

    /// Texto corto para el historial.
    static func resumen(_ texto: String) -> String {
        if let w = wifi(texto) {
            return w.clave.map { "Wi-Fi «\(w.red)» · contraseña: \($0)" } ?? "Wi-Fi «\(w.red)» (sin contraseña)"
        }
        let l = leer(texto)
        switch l.categoria {
        case "MIQR_CONTACTO", "MIQR_EVENTO", "MIQR_MAPA", "MIQR_SMS": return l.titulo + ": " + l.cuerpo
        default: return l.cuerpo.isEmpty ? texto : l.cuerpo
        }
    }

    // MARK: - Wi-Fi

    /// Datos de un QR de Wi-Fi ("WIFI:T:WPA;S:Red;P:clave;;").
    static func wifi(_ texto: String) -> (red: String, clave: String?)? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard t.uppercased().hasPrefix("WIFI:") else { return nil }
        let c = campos(String(t.dropFirst(5)))
        let red = sinComillas(c["S"]?.first ?? "")
        guard !red.isEmpty else { return nil }
        let tipo = (c["T"]?.first ?? "").uppercased()
        let clave = sinComillas(c["P"]?.first ?? "")
        return (red, clave.isEmpty || tipo == "NOPASS" ? nil : clave)
    }

    // MARK: - Teléfono y mensajes

    private static func telefono(_ crudo: String, _ bruto: String) -> LecturaQR? {
        let visible = crudo.removingPercentEncoding ?? crudo
        // "tel:+52...;ext=22": lo que sigue al ";" no se marca
        let principal = String(visible.split(separator: ";", maxSplits: 1, omittingEmptySubsequences: false).first ?? "")
            .trimmingCharacters(in: CharacterSet(charactersIn: "/ \t"))
        // Los códigos con * o # (como *123#) no se pueden marcar desde un enlace
        guard !principal.contains("*"), !principal.contains("#") else { return nil }
        let n = marcable(principal)
        guard n.filter({ $0 != "+" }).count >= 3 else { return nil }
        return LecturaQR(texto: bruto, categoria: "MIQR_TELEFONO", titulo: "Teléfono", cuerpo: principal,
                         accion: "Llamar", copia: principal, copiado: "el número",
                         url: URL(string: "tel:" + n), accion2: "Enviar mensaje", url2: URL(string: "sms:" + n))
    }

    private static func sms(_ t: String, _ bruto: String) -> LecturaQR? {
        guard let dos = t.firstIndex(of: ":") else { return nil }
        let estiloTO = t[..<dos].uppercased().hasSuffix("TO")
        let resto = String(t[t.index(after: dos)...])
        var numero = resto
        var mensaje = ""
        if estiloTO {
            // SMSTO:número:mensaje
            if let i = resto.firstIndex(of: ":") {
                numero = String(resto[..<i])
                mensaje = String(resto[resto.index(after: i)...])
            }
        } else if let cuerpo = resto.range(of: "body=", options: .caseInsensitive),
                  let corte = resto.firstIndex(where: { "?&;".contains($0) }), corte < cuerpo.lowerBound {
            // sms:número?body=mensaje (también con "&body=" o ";body=")
            numero = String(resto[..<corte])
            var b = String(resto[cuerpo.upperBound...])
            if let fin = b.firstIndex(of: "&") { b = String(b[..<fin]) }
            mensaje = b.removingPercentEncoding ?? b
        } else if let corte = resto.firstIndex(where: { "?;".contains($0) }) {
            numero = String(resto[..<corte])
        } else if let i = resto.firstIndex(of: ":") {
            // sms:número:mensaje
            numero = String(resto[..<i])
            mensaje = String(resto[resto.index(after: i)...])
        }
        numero = numero.removingPercentEncoding ?? numero
        let primero = String(numero.split(separator: ",").first ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "/ \t"))
        let n = marcable(primero)
        guard n.filter({ $0 != "+" }).count >= 3 else { return nil }
        var u = "sms:" + n
        if !mensaje.isEmpty, let m = mensaje.addingPercentEncoding(withAllowedCharacters: seguros) { u += "&body=" + m }
        return LecturaQR(texto: bruto, categoria: "MIQR_SMS", titulo: "Mensaje para \(primero)",
                         cuerpo: mensaje.isEmpty ? primero : mensaje, accion: "Enviar mensaje",
                         copia: primero, copiado: "el número",
                         url: URL(string: u), accion2: "Llamar", url2: URL(string: "tel:" + n))
    }

    /// Solo dígitos y un "+" al inicio: lo que acepta el marcador.
    private static func marcable(_ n: String) -> String {
        var r = ""
        for c in n {
            if c == "+" {
                if r.isEmpty { r.append(c) }
            } else if let a = c.asciiValue, a >= 48, a <= 57 {
                r.append(c)
            }
        }
        return r
    }

    /// "+52 656 123 4567" suelto, sin "tel:". Pide el "+" para no confundir folios o códigos con teléfonos.
    private static func esTelefono(_ t: String) -> Bool {
        guard t.hasPrefix("+"), t.allSatisfy({ "+0123456789 ()-.".contains($0) }) else { return false }
        let digitos = t.filter { "0123456789".contains($0) }.count
        return digitos >= 8 && digitos <= 15
    }

    // MARK: - Correo

    private static func correo(para: String, extras: [URLQueryItem], _ bruto: String) -> LecturaQR {
        var c = URLComponents()
        c.scheme = "mailto"
        c.path = para
        if !extras.isEmpty { c.queryItems = extras }
        let asunto = extras.first { $0.name == "subject" }?.value ?? ""
        return LecturaQR(texto: bruto, categoria: "MIQR_CORREO", titulo: "Correo",
                         cuerpo: [para, asunto].filter { !$0.isEmpty }.joined(separator: " · "),
                         accion: "Escribir correo", copia: para, copiado: "el correo", url: c.url)
    }

    /// "nombre@dominio.com" suelto, sin "mailto:".
    private static func esCorreo(_ t: String) -> Bool {
        guard t.count <= 254, !t.contains("/"), !t.contains(":"),
              t.unicodeScalars.allSatisfy({ $0.value > 32 && $0.value < 127 }) else { return false }
        let p = t.split(separator: "@", omittingEmptySubsequences: false)
        return p.count == 2 && !p[0].isEmpty && p[1].contains(".") && !p[1].hasPrefix(".") && !p[1].hasSuffix(".")
    }

    // MARK: - Ubicación

    private static func geo(_ resto: String, _ bruto: String) -> LecturaQR? {
        let partes = resto.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        // "lat,lon,altura;u=35": solo importan lat y lon
        let primera = String(String(partes.first ?? "").split(separator: ";", maxSplits: 1, omittingEmptySubsequences: false).first ?? "")
        var punto = coordenadas(primera)
        var etiqueta: String? = nil
        var direccion: String? = nil
        if partes.count > 1,
           let q = consulta(String(partes[1]), masEsEspacio: true).first(where: { $0.name == "q" })?.value?.trimmingCharacters(in: .whitespaces),
           !q.isEmpty {
            // "?q=lat,lon(Etiqueta)" o "?q=una dirección"
            var sinEtiqueta = q
            if let abre = q.firstIndex(of: "("), q.hasSuffix(")") {
                etiqueta = String(q[q.index(after: abre)..<q.index(before: q.endIndex)])
                sinEtiqueta = String(q[..<abre])
            }
            if let p = coordenadas(sinEtiqueta) {
                punto = p
            } else {
                direccion = q
                etiqueta = nil
            }
        }
        var apple = URLComponents(string: "https://maps.apple.com/")
        var google = URLComponents(string: "https://www.google.com/maps/search/")
        let enCero = punto.map { $0.lat == 0 && $0.lon == 0 } ?? true
        if let d = direccion, enCero {
            // "geo:0,0?q=dirección": buscar la dirección
            apple?.queryItems = [URLQueryItem(name: "q", value: d)]
            google?.queryItems = [URLQueryItem(name: "api", value: "1"), URLQueryItem(name: "query", value: d)]
            return LecturaQR(texto: bruto, categoria: "MIQR_MAPA", titulo: "Ubicación", cuerpo: d,
                             accion: "Abrir en Mapas", copia: d, copiado: "la dirección",
                             url: apple?.url, accion2: "Abrir en Google Maps", url2: google?.url)
        }
        guard let p = punto else { return nil }
        let nombre = etiqueta ?? direccion
        apple?.queryItems = [URLQueryItem(name: "ll", value: p.texto), URLQueryItem(name: "q", value: nombre ?? "Ubicación del QR")]
        google?.queryItems = [URLQueryItem(name: "api", value: "1"), URLQueryItem(name: "query", value: p.texto)]
        return LecturaQR(texto: bruto, categoria: "MIQR_MAPA", titulo: "Ubicación",
                         cuerpo: nombre.map { "\($0) · \(p.texto)" } ?? p.texto,
                         accion: "Abrir en Mapas", copia: p.texto, copiado: "las coordenadas",
                         url: apple?.url, accion2: "Abrir en Google Maps", url2: google?.url)
    }

    private static func coordenadas(_ s: String) -> (lat: Double, lon: Double, texto: String)? {
        let n = s.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        guard n.count >= 2, let lat = Double(n[0]), let lon = Double(n[1]), abs(lat) <= 90, abs(lon) <= 180 else { return nil }
        return (lat, lon, n[0] + "," + n[1])
    }

    // MARK: - Contacto y evento

    private static func contacto(_ vcard: String, _ bruto: String) -> LecturaQR {
        let p = propiedades(vcard)
        func uno(_ k: String) -> String? { p.first { $0.nombre == k }?.valor }
        func todos(_ k: String) -> [String] { p.filter { $0.nombre == k }.map { $0.valor }.filter { !$0.isEmpty } }
        var nombre = sinEscapes(uno("FN") ?? "")
        if nombre.isEmpty, let n = uno("N") {
            // N:Apellido;Nombre;...
            let partes = n.components(separatedBy: ";").map { sinEscapes($0) }
            nombre = [partes.count > 1 ? partes[1] : "", partes.first ?? ""].filter { !$0.isEmpty }.joined(separator: " ")
        }
        let empresa = sinEscapes((uno("ORG") ?? "").replacingOccurrences(of: ";", with: " "))
        let telefonos = todos("TEL").map { $0.lowercased().hasPrefix("tel:") ? String($0.dropFirst(4)) : $0 }
        let correos = todos("EMAIL")
        let sitios = todos("URL").map { sinEscapes($0) }
        var lineas: [String] = []
        for l in [nombre, empresa] + telefonos + correos + sitios where !l.isEmpty && !lineas.contains(l) { lineas.append(l) }
        let visible = lineas.prefix(3).joined(separator: " · ")
        return LecturaQR(texto: bruto, categoria: "MIQR_CONTACTO", titulo: "Contacto",
                         cuerpo: visible.isEmpty ? "Sin nombre" : visible,
                         accion: "Agregar contacto", copia: lineas.isEmpty ? vcard : lineas.joined(separator: "\n"),
                         copiado: "los datos del contacto",
                         archivo: ArchivoQR(nombre: "Contacto.vcf", contenido: vcard))
    }

    /// "MECARD:N:Apellido,Nombre;TEL:..;EMAIL:..;;" convertido a vCard, que es lo que iOS sabe agregar.
    private static func mecardAVcard(_ cuerpo: String) -> String {
        let c = campos(cuerpo)
        func esc(_ s: String) -> String {
            s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: ";", with: "\\;")
                .replacingOccurrences(of: ",", with: "\\,").replacingOccurrences(of: "\n", with: "\\n")
        }
        let n = (c["N"]?.first ?? "").trimmingCharacters(in: .whitespaces)
        let partes = n.split(separator: ",", maxSplits: 1, omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespaces) }
        let apellido = partes.count > 1 ? partes[0] : ""
        let nombre = partes.count > 1 ? partes[1] : n
        var l = ["BEGIN:VCARD", "VERSION:3.0"]
        l.append("N:\(esc(apellido));\(esc(nombre));;;")
        l.append("FN:" + esc([nombre, apellido].filter { !$0.isEmpty }.joined(separator: " ")))
        for t in c["TEL"] ?? [] where !t.isEmpty { l.append("TEL:" + t) }
        for e in c["EMAIL"] ?? [] where !e.isEmpty { l.append("EMAIL:" + e) }
        for a in c["ADR"] ?? [] where !a.isEmpty { l.append("ADR:;;" + esc(a) + ";;;;") }
        for u in c["URL"] ?? [] where !u.isEmpty { l.append("URL:" + u) }
        if let o = c["ORG"]?.first, !o.isEmpty { l.append("ORG:" + esc(o)) }
        if let nota = c["NOTE"]?.first ?? c["MEMO"]?.first, !nota.isEmpty { l.append("NOTE:" + esc(nota)) }
        if let b = c["BDAY"]?.first, b.count == 8, b.allSatisfy({ "0123456789".contains($0) }) { l.append("BDAY:" + b) }
        l.append("END:VCARD")
        return l.joined(separator: "\r\n")
    }

    private static func evento(_ t: String, _ bruto: String) -> LecturaQR {
        let p = propiedades(t)
        func uno(_ k: String) -> String? { p.first { $0.nombre == k }?.valor }
        let nombre = sinEscapes(uno("SUMMARY") ?? "")
        let cuando = uno("DTSTART").map { fechaLegible($0) } ?? ""
        let lugar = sinEscapes(uno("LOCATION") ?? "")
        // iOS pide el evento dentro de un calendario, con UID y DTSTAMP.
        var lineas = t.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: "\n").filter { !$0.isEmpty }
        if let i = lineas.firstIndex(where: { $0.trimmingCharacters(in: .whitespaces).uppercased() == "BEGIN:VEVENT" }) {
            var extra: [String] = []
            if uno("UID") == nil { extra.append("UID:qr-" + huella(t) + "@micocina") }
            if uno("DTSTAMP") == nil {
                let d = (uno("DTSTART") ?? "").filter { "0123456789".contains($0) }
                extra.append("DTSTAMP:" + (d.count >= 14 ? String(d.prefix(8)) + "T" + String(d.dropFirst(8).prefix(6)) + "Z" : "20260101T000000Z"))
            }
            lineas.insert(contentsOf: extra, at: i + 1)
        }
        if !lineas.contains(where: { $0.trimmingCharacters(in: .whitespaces).uppercased() == "BEGIN:VCALENDAR" }) {
            lineas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mi Cocina//Leer QR//ES"] + lineas + ["END:VCALENDAR"]
        }
        let datos = [nombre, cuando, lugar].filter { !$0.isEmpty }
        return LecturaQR(texto: bruto, categoria: "MIQR_EVENTO", titulo: "Evento",
                         cuerpo: datos.isEmpty ? "Evento de calendario" : datos.joined(separator: " · "),
                         accion: "Agregar al calendario", copia: datos.isEmpty ? t : datos.joined(separator: "\n"),
                         copiado: "los datos del evento",
                         archivo: ArchivoQR(nombre: "Evento.ics", contenido: lineas.joined(separator: "\r\n") + "\r\n"))
    }

    /// "20261224T190000" como "24/12/2026 19:00".
    private static func fechaLegible(_ v: String) -> String {
        let d = Array(v.filter { "0123456789".contains($0) })
        guard d.count >= 8 else { return v }
        var s = String(d[6..<8]) + "/" + String(d[4..<6]) + "/" + String(d[0..<4])
        if d.count >= 12 { s += " " + String(d[8..<10]) + ":" + String(d[10..<12]) }
        return s
    }

    /// Líneas "NOMBRE;parámetros:valor" de un vCard o de un calendario (une las líneas partidas).
    static func propiedades(_ t: String) -> [(nombre: String, valor: String)] {
        var lineas: [String] = []
        for cruda in t.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n").components(separatedBy: "\n") {
            if let p = cruda.first, p == " " || p == "\t", !lineas.isEmpty {
                lineas[lineas.count - 1].append(contentsOf: cruda.dropFirst())
            } else {
                lineas.append(cruda)
            }
        }
        var r: [(nombre: String, valor: String)] = []
        for l in lineas {
            guard let i = l.firstIndex(of: ":") else { continue }
            var nombre = String(l[..<i])
            if let pc = nombre.firstIndex(of: ";") { nombre = String(nombre[..<pc]) }
            if let punto = nombre.lastIndex(of: ".") { nombre = String(nombre[nombre.index(after: punto)...]) }   // "item1.TEL"
            r.append((nombre: nombre.uppercased().trimmingCharacters(in: .whitespaces),
                      valor: String(l[l.index(after: i)...]).trimmingCharacters(in: .whitespaces)))
        }
        return r
    }

    // MARK: - Enlaces

    private static func enlaceWeb(_ u: URL, _ bruto: String) -> LecturaQR {
        LecturaQR(texto: bruto, categoria: "MIQR_ENLACE", titulo: u.host ?? "Enlace", cuerpo: u.absoluteString,
                  accion: "Abrir en Safari", copia: u.absoluteString, copiado: "el enlace", url: u)
    }

    /// Enlace web: "https://...", "HTTP://...", "www.algo.com" o "algo.com/ruta".
    static func web(_ texto: String) -> URL? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, t.rangeOfCharacter(from: .whitespacesAndNewlines) == nil else { return nil }
        if let r = t.range(of: "://") {
            // Con esquema (algunos QR lo traen en mayúsculas)
            let esquema = t[..<r.lowerBound].lowercased()
            guard esquema == "http" || esquema == "https" else { return nil }
            let normal = esquema + String(t[r.lowerBound...])
            let permitidos = CharacterSet.urlFragmentAllowed.union(CharacterSet(charactersIn: "%#"))
            guard let u = URL(string: normal) ?? URL(string: normal.addingPercentEncoding(withAllowedCharacters: permitidos) ?? ""),
                  let h = u.host, !h.isEmpty else { return nil }
            return u
        }
        // Sin esquema: solo si todo el texto es un enlace
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return nil }
        let todo = NSRange(t.startIndex..., in: t)
        guard let m = detector.firstMatch(in: t, options: [], range: todo),
              m.range.location == todo.location, m.range.length == todo.length,
              let s = m.url?.scheme?.lowercased(), s == "http" || s == "https" else { return nil }
        return URL(string: "https://" + t) ?? m.url
    }

    /// Esquemas sin "//" que abren apps conocidas.
    private static let esquemasSueltos: Set<String> = [
        "spotify", "music", "podcasts", "facetime", "facetime-audio", "skype", "sip", "tg", "viber", "whatsapp",
        "maps", "waze", "itms-apps", "itms-services", "shortcuts", "bitcoin", "bitcoincash", "ethereum", "litecoin",
        "lightning", "upi", "paypal", "magnet",
    ]

    /// Enlace que abre otra app: "esquema://..." o uno de los esquemas conocidos.
    private static func otraApp(_ t: String) -> URL? {
        guard t.rangeOfCharacter(from: .whitespacesAndNewlines) == nil,
              let i = t.firstIndex(of: ":"), i != t.startIndex else { return nil }
        let esquema = t[..<i].lowercased()
        let letras = "abcdefghijklmnopqrstuvwxyz"
        guard esquema.count >= 2, let primera = esquema.first, letras.contains(primera),
              esquema.allSatisfy({ letras.contains($0) || "0123456789+-.".contains($0) }) else { return nil }
        // Nunca se intenta abrir código ni archivos
        guard !["http", "https", "file", "javascript", "data", "about", "blob", "vbscript"].contains(esquema) else { return nil }
        guard t[t.index(after: i)...].hasPrefix("//") || esquemasSueltos.contains(esquema) else { return nil }
        return URL(string: t)
    }

    // MARK: - Piezas

    /// "CLAVE:valor;CLAVE:valor;;" (Wi-Fi, MECARD, MATMSG). Respeta "\;" y junta las claves repetidas.
    static func campos(_ s: String) -> [String: [String]] {
        var r: [String: [String]] = [:]
        var actual = ""
        var escapado = false
        for c in s + ";" {
            if escapado { actual.append(c); escapado = false; continue }
            if c == "\\" { escapado = true; continue }
            if c == ";" {
                if let i = actual.firstIndex(of: ":") {
                    let k = String(actual[..<i]).uppercased().trimmingCharacters(in: .whitespaces)
                    r[k, default: []].append(String(actual[actual.index(after: i)...]))
                }
                actual = ""
                continue
            }
            actual.append(c)
        }
        return r
    }

    /// "a=1&b=2" de un enlace, ya sin los %XX.
    private static func consulta(_ s: String, masEsEspacio: Bool = false) -> [URLQueryItem] {
        s.split(separator: "&").map { par in
            let kv = par.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
            var v = kv.count > 1 ? String(kv[1]) : ""
            if masEsEspacio { v = v.replacingOccurrences(of: "+", with: " ") }
            return URLQueryItem(name: String(kv[0]).lowercased(), value: v.removingPercentEncoding ?? v)
        }
    }

    private static func sinComillas(_ s: String) -> String {
        s.count >= 2 && s.hasPrefix("\"") && s.hasSuffix("\"") ? String(s.dropFirst().dropLast()) : s
    }

    /// Quita los escapes de vCard/calendario: "\," "\;" "\n".
    private static func sinEscapes(_ s: String) -> String {
        var r = ""
        var escapado = false
        for c in s {
            if escapado {
                r.append(c == "n" || c == "N" ? " " : c)
                escapado = false
            } else if c == "\\" {
                escapado = true
            } else {
                r.append(c)
            }
        }
        return r.trimmingCharacters(in: .whitespaces)
    }

    /// Caracteres que pueden ir tal cual en un enlace.
    private static let seguros = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

    /// Huella corta y estable de un texto (para identificar un evento).
    private static func huella(_ s: String) -> String {
        var h: UInt64 = 0xcbf29ce484222325
        for b in s.utf8 { h = (h ^ UInt64(b)) &* 0x100000001b3 }
        return String(h, radix: 16)
    }
}
