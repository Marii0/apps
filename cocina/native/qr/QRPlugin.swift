// Lector de QRs de la pantalla dentro de Mi Cocina.
// El iconito de la cabecera (JavaScript) llama a QR.abrir() y se abre la ventana nativa.
import Foundation
import Capacitor
import SwiftUI
import UserNotifications

@objc(QRPlugin)
public class QRPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QRPlugin"
    public let jsName = "QR"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "abrir", returnType: CAPPluginReturnPromise)
    ]

    @objc func abrir(_ call: CAPPluginCall) {
        Task { @MainActor in
            QRAvisos.shared.mostrar()
            call.resolve()
        }
    }
}

final class QRHost: UIHostingController<AnyView> {}

/// Recibe las notificaciones de "Leer QR" y abre la ventana.
final class QRAvisos: NSObject, UNUserNotificationCenterDelegate {
    static let shared = QRAvisos()

    /// Se llama desde AppDelegate al arrancar, para no perder el toque de una notificación.
    func activar() {
        let centro = UNUserNotificationCenter.current()
        centro.delegate = self
        var categorias = Set<UNNotificationCategory>()
        for (id, botones) in MiQR.botones {
            let acciones = botones.map { b in
                UNNotificationAction(identifier: b.0, title: b.1, options: b.2 ? [.foreground] : [])
            }
            categorias.insert(UNNotificationCategory(identifier: id, actions: acciones, intentIdentifiers: [], options: []))
        }
        centro.setNotificationCategories(categorias)
        pedirPermiso()
        // Al entrar a Mi Cocina (por ejemplo con "Go to Application") se abre el QR recién encontrado.
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification,
                                               object: nil, queue: .main) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                Task { @MainActor in self?.revisarPendiente() }
            }
        }
    }

    /// Si hace menos de 3 minutos se encontró un QR que todavía no se usó, hace su acción (Safari, Llamar...).
    @MainActor
    func revisarPendiente() {
        if let p = MiQR.leerPendiente() {
            MiQR.borrarPendiente()
            if Date().timeIntervalSince(p.fecha) < 180, !QRHistorial.shared.yaVisto(p.id) {
                usar(id: p.id, texto: p.texto, fecha: p.fecha, accion: MiQR.abrir)
                UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [p.id])
                return
            }
        }
        // Respaldo: la notificación que llegó y no se tocó.
        UNUserNotificationCenter.current().getDeliveredNotifications { avisos in
            let reciente = avisos
                .filter { $0.request.content.categoryIdentifier.hasPrefix(MiQR.prefijo) && Date().timeIntervalSince($0.date) < 180 }
                .max { $0.date < $1.date }
            guard let a = reciente, let t = a.request.content.userInfo[MiQR.claveTexto] as? String else { return }
            let id = a.request.identifier
            let fecha = a.date
            Task { @MainActor in
                guard !QRHistorial.shared.yaVisto(id) else { return }
                self.usar(id: id, texto: t, fecha: fecha, accion: MiQR.abrir)
                UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
            }
        }
    }

    func pedirPermiso() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    /// Abre la ventana del lector de QR encima de Mi Cocina (si no está abierta ya).
    @MainActor
    func mostrar(_ codigo: QRCodigo? = nil, intento: Int = 0) {
        do {
            if let codigo { QRHistorial.shared.abierto = codigo }
            let ventana = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow } ?? UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }.first?.windows.first
            guard var arriba = ventana?.rootViewController else {
                // Recién abierta desde una notificación: espera a que cargue la app.
                if intento < 10 {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { Task { @MainActor in self.mostrar(codigo, intento: intento + 1) } }
                }
                return
            }
            while let p = arriba.presentedViewController {
                if p is QRHost { return }
                arriba = p
            }
            if arriba is QRHost { return }
            let host = QRHost(rootView: AnyView(EmptyView()))
            host.rootView = AnyView(
                QRVentana(cerrar: { [weak host] in host?.dismiss(animated: true) })
                    .environmentObject(QRHistorial.shared)
            )
            host.overrideUserInterfaceStyle = .light
            arriba.present(host, animated: true)
        }
    }

    // Con la app abierta también se muestra el aviso.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
        if let t = notification.request.content.userInfo[MiQR.claveTexto] as? String {
            let id = notification.request.identifier
            Task { @MainActor in
                QRHistorial.shared.marcarVisto(id)
                QRHistorial.shared.agregar(t)
            }
        }
    }

    // Al tocar el aviso se hace la acción principal (Safari, Llamar, Mapas...) sin mostrar nada de Mi Cocina.
    // "Copiar" funciona sin abrir ninguna app.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let aviso = response.notification.request
        guard let texto = aviso.content.userInfo[MiQR.claveTexto] as? String else {
            completionHandler(); return
        }
        let accion = response.actionIdentifier == UNNotificationDefaultActionIdentifier ? MiQR.abrir : response.actionIdentifier
        let fecha = response.notification.date
        Task { @MainActor in
            if let p = MiQR.leerPendiente(), p.id == aviso.identifier { MiQR.borrarPendiente() }
            self.usar(id: aviso.identifier, texto: texto, fecha: fecha, accion: accion)
            completionHandler()
        }
    }

    @MainActor
    func usar(id: String, texto: String, fecha: Date, accion: String) {
        QRHistorial.shared.marcarVisto(id)
        let c = QRHistorial.shared.agregar(texto, fecha: fecha)
        let l = MiQR.leer(texto)
        switch accion {
        case MiQR.accionCopiar:
            UIPasteboard.general.string = l.copia
        case MiQR.copiar2:
            UIPasteboard.general.string = l.copia2 ?? l.copia
        case MiQR.segunda:
            // "Enviar mensaje", "Llamar" o "Abrir en Google Maps", según el QR
            if let u = l.url2 { abrir(u, respaldo: c) } else { mostrar(c) }
        case MiQR.abrir:
            UIPasteboard.general.string = l.copia
            if let a = l.archivo {
                // Contacto o evento: lo enseña iOS, con su botón de agregar
                QRArchivo.shared.mostrar(a) { Task { @MainActor in QRAvisos.shared.mostrar(c) } }
            } else if let u = l.url {
                abrir(u, respaldo: c)
            } else {
                mostrar(c)
            }
        default:
            break
        }
    }

    /// Abre el enlace (Safari, Teléfono, Mapas, otra app...). Si nada lo puede abrir, enseña el QR en la ventana.
    @MainActor
    private func abrir(_ url: URL, respaldo: QRCodigo) {
        UIApplication.shared.open(url, options: [:]) { abrio in
            if !abrio { Task { @MainActor in self.mostrar(respaldo) } }
        }
    }

    /// La pantalla que está hasta arriba en este momento (para presentar algo encima).
    @MainActor
    func arriba() -> UIViewController? {
        let escenas = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let ventana = escenas.flatMap { $0.windows }.first { $0.isKeyWindow } ?? escenas.first?.windows.first
        guard var vc = ventana?.rootViewController else { return nil }
        while let presentada = vc.presentedViewController { vc = presentada }
        return vc
    }
}
