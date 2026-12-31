// Revisa que cada tipo de QR se entienda bien. swiftc ../Codigo.swift main.swift -o prueba && ./prueba
import Foundation

var malas = 0
func es(_ qr: String, _ cat: String, url: String? = nil, url2: String? = nil, copia: String? = nil, archivo: String? = nil, linea: Int = #line) {
    let l = MiQR.leer(qr)
    func ve(_ que: String, _ hay: String?, _ quiero: String?) {
        guard let q = quiero, hay != q else { return }
        malas += 1
        print("MAL (línea \(linea)) \(que): «\(hay ?? "nada")», esperaba «\(q)»  ← \(qr.prefix(70))")
    }
    ve("tipo", l.categoria, "MIQR_" + cat)
    ve("url", l.url?.absoluteString, url); ve("url2", l.url2?.absoluteString, url2); ve("copia", l.copia, copia)
    if let a = archivo, l.archivo?.contenido.contains(a) != true { malas += 1; print("MAL (línea \(linea)) archivo sin «\(a)»: \(l.archivo?.contenido ?? "nada")") }
    if MiQR.botones[l.categoria] == nil { malas += 1; print("MAL (línea \(linea)) sin botones: \(l.categoria)") }
}
// Enlaces
es("https://www.mcantera.com/donar", "ENLACE", url: "https://www.mcantera.com/donar")
es("HTTPS://EJEMPLO.COM/A?b=1&c=2#x", "ENLACE", url: "https://EJEMPLO.COM/A?b=1&c=2#x")
es("www.ejemplo.mx", "ENLACE", url: "https://www.ejemplo.mx")
es("https://ejemplo.mx/menú del día", "TEXTO")
es("https://wa.me/526561234567?text=Hola%20t%C3%BA", "ENLACE", url: "https://wa.me/526561234567?text=Hola%20t%C3%BA")
es("MEBKM:TITLE:Sitio;URL:https\\://ejemplo.mx;;", "ENLACE", url: "https://ejemplo.mx")
// Teléfono
es("tel:+526561234567", "TELEFONO", url: "tel:+526561234567", url2: "sms:+526561234567", copia: "+526561234567")
es("TEL:(656) 123-4567", "TELEFONO", url: "tel:6561234567")
es("+52 656 123 4567", "TELEFONO", url: "tel:+526561234567")
es("6561234567", "TEXTO")
es("tel:*123#", "TEXTO")
// Mensajes
es("SMSTO:+526561234567:Hola & adiós", "SMS", url: "sms:+526561234567&body=Hola%20%26%20adi%C3%B3s", url2: "tel:+526561234567")
es("sms:6561234567?body=Hola%20t%C3%BA", "SMS", url: "sms:6561234567&body=Hola%20t%C3%BA")
es("sms:6561234567", "SMS", url: "sms:6561234567")
// Correo
es("mailto:a@b.com?subject=Hola%20mundo", "CORREO", url: "mailto:a@b.com?subject=Hola%20mundo", copia: "a@b.com")
es("MATMSG:TO:a@b.com;SUB:Hola;BODY:Uno dos;;", "CORREO", url: "mailto:a@b.com?subject=Hola&body=Uno%20dos")
es("a@b.com", "CORREO", url: "mailto:a@b.com")
// Ubicación
es("geo:31.6904,-106.4245", "MAPA", copia: "31.6904,-106.4245")
es("geo:0,0?q=31.6904,-106.4245(Mi casa)", "MAPA", copia: "31.6904,-106.4245")
es("geo:0,0?q=Av.+Tecnol%C3%B3gico+100", "MAPA", copia: "Av. Tecnológico 100")
es("GEO:31.69,-106.42,1100;u=35", "MAPA", copia: "31.69,-106.42")
let mapa = MiQR.leer("geo:31.6904,-106.4245")
if mapa.url?.absoluteString.hasPrefix("https://maps.apple.com/?ll=31.6904,-106.4245") != true { malas += 1; print("MAL mapa Apple: \(mapa.url?.absoluteString ?? "nada")") }
if mapa.url2?.absoluteString.contains("query=31.6904,-106.4245") != true { malas += 1; print("MAL mapa Google: \(mapa.url2?.absoluteString ?? "nada")") }
// Wi-Fi
es("WIFI:T:WPA;S:Mi Red;P:cla\\;ve\\:1;;", "WIFI", copia: "cla;ve:1")
es("WIFI:S:Abierta;T:nopass;;", "WIFI_ABIERTA", copia: "Abierta")
// Contacto y evento
es("BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lara;Mario\r\nTEL;TYPE=CELL:+526561234567\r\nEND:VCARD", "CONTACTO", copia: "Mario Lara\n+526561234567", archivo: "BEGIN:VCARD")
es("MECARD:N:Lara,Mario;TEL:6561234567;EMAIL:a@b.com;;", "CONTACTO", copia: "Mario Lara\n6561234567\na@b.com", archivo: "FN:Mario Lara")
es("BEGIN:VEVENT\nSUMMARY:Cena\nDTSTART:20261224T190000\nLOCATION:Casa\nEND:VEVENT", "EVENTO", copia: "Cena\n24/12/2026 19:00\nCasa", archivo: "BEGIN:VCALENDAR")
// Otras apps y texto
es("spotify:track:123", "APP", url: "spotify:track:123")
es("otpauth://totp/Correo:mario?secret=ABC", "APP")
if MiQR.leer("otpauth://totp/Correo:mario?secret=ABC").aviso.contains("ABC") { malas += 1; print("MAL: se ve la clave en el aviso") }
es("javascript:alert(1)", "TEXTO")
es("Hola: esto es texto", "TEXTO", copia: "Hola: esto es texto")
es("C++ & más", "TEXTO", url: "https://www.google.com/search?q=C%2B%2B%20%26%20m%C3%A1s")
print(malas == 0 ? "Todos los tipos de QR: bien" : "\(malas) mal")
exit(malas == 0 ? 0 : 1)
