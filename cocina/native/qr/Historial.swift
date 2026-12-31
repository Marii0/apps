import SwiftUI
import UserNotifications

struct QRCodigo: Identifiable, Codable, Hashable {
    var id = UUID()
    var texto: String
    var fecha = Date()
}

/// Códigos leídos, guardados en el teléfono. También dice qué código mostrar en pantalla.
@MainActor
final class QRHistorial: ObservableObject {
    static let shared = QRHistorial()

    @Published private(set) var codigos: [QRCodigo] = []
    @Published var abierto: QRCodigo?

    private let clave = "qr.historial"
    private let claveVistos = "qr.avisosVistos"
    private var vistos: Set<String> = []

    private init() {
        let d = UserDefaults.standard
        if let datos = d.data(forKey: clave),
           let lista = try? JSONDecoder().decode([QRCodigo].self, from: datos) {
            codigos = lista
        }
        vistos = Set(d.stringArray(forKey: claveVistos) ?? [])
    }

    @discardableResult
    func agregar(_ texto: String, fecha: Date = Date()) -> QRCodigo {
        if let i = codigos.firstIndex(where: { $0.texto == texto }) {
            var c = codigos.remove(at: i)
            c.fecha = max(c.fecha, fecha)
            codigos.insert(c, at: 0)
            guardar()
            return c
        }
        let c = QRCodigo(texto: texto, fecha: fecha)
        codigos.insert(c, at: 0)
        if codigos.count > 100 { codigos.removeLast(codigos.count - 100) }
        guardar()
        return c
    }

    func borrar(_ c: QRCodigo) {
        codigos.removeAll { $0.id == c.id }
        guardar()
    }

    func borrarTodo() {
        codigos.removeAll()
        guardar()
    }

    /// Pasa al historial los QRs que llegaron como notificación y no se tocaron.
    func importarAvisos() {
        UNUserNotificationCenter.current().getDeliveredNotifications { avisos in
            let nuevos = avisos.compactMap { a -> (String, String, Date)? in
                guard a.request.content.categoryIdentifier.hasPrefix(MiQR.prefijo),
                      let t = a.request.content.userInfo[MiQR.claveTexto] as? String else { return nil }
                return (a.request.identifier, t, a.date)
            }
            Task { @MainActor in
                for (id, texto, fecha) in nuevos.sorted(by: { $0.2 < $1.2 }) where !self.vistos.contains(id) {
                    self.vistos.insert(id)
                    self.agregar(texto, fecha: fecha)
                }
                UserDefaults.standard.set(Array(self.vistos.suffix(300)), forKey: self.claveVistos)
            }
        }
    }

    func yaVisto(_ id: String) -> Bool { vistos.contains(id) }

    func marcarVisto(_ id: String) {
        vistos.insert(id)
        UserDefaults.standard.set(Array(vistos.suffix(300)), forKey: claveVistos)
    }

    private func guardar() {
        if let datos = try? JSONEncoder().encode(codigos) {
            UserDefaults.standard.set(datos, forKey: clave)
        }
    }
}
