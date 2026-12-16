// Lector de QRs de la pantalla dentro de Mi Lector.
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
        let copiar = UNNotificationAction(identifier: MiQR.accionCopiar, title: "Copiar", options: [])
        centro.setNotificationCategories([
            UNNotificationCategory(identifier: MiQR.categoria, actions: [copiar], intentIdentifiers: [], options: [])
        ])
    }

    func pedirPermiso() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    /// Abre la ventana del lector de QR encima de Mi Lector (si no está abierta ya).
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
            host.overrideUserInterfaceStyle = .dark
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

    // Al tocar el aviso: si es enlace se abre directo; si no, se abre la ventana con el texto.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let aviso = response.notification.request
        guard let texto = aviso.content.userInfo[MiQR.claveTexto] as? String else {
            completionHandler(); return
        }
        let accion = response.actionIdentifier
        let fecha = response.notification.date
        Task { @MainActor in
            QRHistorial.shared.marcarVisto(aviso.identifier)
            let c = QRHistorial.shared.agregar(texto, fecha: fecha)
            if accion == MiQR.accionCopiar {
                UIPasteboard.general.string = MiQR.wifi(texto)?.clave ?? texto
            } else if accion == UNNotificationDefaultActionIdentifier {
                if let url = MiQR.enlace(texto) {
                    UIApplication.shared.open(url)
                } else {
                    self.mostrar(c)
                }
            }
            completionHandler()
        }
    }
}
