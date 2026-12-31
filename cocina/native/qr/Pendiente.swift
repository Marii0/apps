import UIKit

/// El último QR encontrado viaja de la extensión a Mi Cocina por un portapapeles privado
/// (solo lo ven Mi Cocina y su extensión), para que al tocar "Go to Application"
/// Mi Cocina lo abra al instante en Safari, Teléfono, Mapas...
extension MiQR {
    private static let privado = "io.github.marii0.micocina.qr"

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
}
