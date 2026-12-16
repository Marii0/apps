import SwiftUI
import UserNotifications

@main
struct MiQRApp: App {
    @UIApplicationDelegateAdaptor(Delegado.self) private var delegado
    @Environment(\.scenePhase) private var fase

    var body: some Scene {
        WindowGroup {
            Inicio()
                .environmentObject(Historial.shared)
        }
        .onChange(of: fase) { f in
            if f == .active { Historial.shared.importarAvisos() }
        }
    }
}

final class Delegado: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let centro = UNUserNotificationCenter.current()
        centro.delegate = self
        let copiar = UNNotificationAction(identifier: MiQR.accionCopiar, title: "Copiar", options: [])
        centro.setNotificationCategories([
            UNNotificationCategory(identifier: MiQR.categoria, actions: [copiar],
                                   intentIdentifiers: [], options: [])
        ])
        centro.requestAuthorization(options: [.alert, .sound]) { _, _ in }
        return true
    }

    // Con la app abierta también se muestra el aviso.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
        if let t = notification.request.content.userInfo[MiQR.claveTexto] as? String {
            let id = notification.request.identifier
            Task { @MainActor in
                Historial.shared.marcarVisto(id)
                Historial.shared.agregar(t)
            }
        }
    }

    // Al tocar el aviso: si es enlace se abre directo; si no, se muestra en la app.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let aviso = response.notification.request
        guard let texto = aviso.content.userInfo[MiQR.claveTexto] as? String else {
            completionHandler(); return
        }
        let accion = response.actionIdentifier
        Task { @MainActor in
            Historial.shared.marcarVisto(aviso.identifier)
            let c = Historial.shared.agregar(texto, fecha: response.notification.date)
            if accion == MiQR.accionCopiar {
                UIPasteboard.general.string = MiQR.wifi(texto)?.clave ?? texto
            } else if accion == UNNotificationDefaultActionIdentifier {
                if let url = MiQR.enlace(texto) {
                    UIApplication.shared.open(url)
                } else {
                    Historial.shared.abierto = c
                }
            }
            completionHandler()
        }
    }
}
