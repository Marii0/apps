import UIKit
import ReplayKit
import Vision
import UserNotifications

/// Recibe la pantalla mientras está activa la "transmisión" (igual que Grabar pantalla),
/// busca QRs cuatro veces por segundo y, al encontrar uno, avisa con una notificación
/// y se detiene sola. No guarda ni envía ningún video.
class SampleHandler: RPBroadcastSampleHandler {

    private let peticion: VNDetectBarcodesRequest = {
        let r = VNDetectBarcodesRequest()
        r.symbologies = [.qr, .microQR]
        return r
    }()

    private let intervalo: CFAbsoluteTime = 0.25
    private let limite: CFAbsoluteTime = 120      // se apaga sola a los 2 minutos si no encuentra nada
    private var inicio: CFAbsoluteTime = 0
    private var ultimo: CFAbsoluteTime = 0
    private var terminado = false
    private let candado = NSLock()

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        inicio = CFAbsoluteTimeGetCurrent()
    }

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer,
                                      with sampleBufferType: RPSampleBufferType) {
        guard sampleBufferType == .video else { return }

        candado.lock()
        if terminado { candado.unlock(); return }
        let ahora = CFAbsoluteTimeGetCurrent()
        if inicio == 0 { inicio = ahora }
        if ahora - inicio > limite {
            terminado = true
            candado.unlock()
            terminar(con: [])
            return
        }
        if ahora - ultimo < intervalo { candado.unlock(); return }
        ultimo = ahora
        candado.unlock()

        guard let pixeles = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }

        let textos: [String] = autoreleasepool {
            let lector = VNImageRequestHandler(cvPixelBuffer: pixeles,
                                               orientation: orientacion(de: sampleBuffer),
                                               options: [:])
            do { try lector.perform([peticion]) } catch { return [] }
            var unicos: [String] = []
            for r in peticion.results ?? [] {
                if let t = r.payloadStringValue, !t.isEmpty, !unicos.contains(t) { unicos.append(t) }
            }
            return unicos
        }
        guard !textos.isEmpty else { return }

        candado.lock()
        if terminado { candado.unlock(); return }
        terminado = true
        candado.unlock()
        terminar(con: textos)
    }

    private func orientacion(de muestra: CMSampleBuffer) -> CGImagePropertyOrientation {
        if let n = CMGetAttachment(muestra, key: RPVideoSampleOrientationKey as CFString,
                                   attachmentModeOut: nil) as? NSNumber,
           let o = CGImagePropertyOrientation(rawValue: n.uint32Value) {
            return o
        }
        return .up
    }

    private func terminar(con textos: [String]) {
        // Se copia solo lo principal del primer QR (el enlace, la contraseña del Wi-Fi, el texto...).
        let ids = textos.prefix(3).map { _ in UUID().uuidString }
        if let primero = textos.first {
            UIPasteboard.general.string = MiQR.leer(primero).copia
            MiQR.guardarPendiente(id: ids[0], texto: primero)
        }
        let grupo = DispatchGroup()
        for (i, t) in textos.prefix(3).enumerated() {
            grupo.enter()
            avisar(t, id: ids[i]) { grupo.leave() }
        }
        _ = grupo.wait(timeout: .now() + 2)

        let mensaje: String
        if textos.isEmpty {
            mensaje = "No encontré ningún QR en 2 minutos."
        } else {
            let l = MiQR.leer(textos[0])
            mensaje = "Toca «Go to Application» para \(l.accion.lowercased()). También ya está copiado.\n\n" + l.cuerpo
        }
        let error = NSError(domain: "MiQR", code: textos.isEmpty ? 2 : 1,
                            userInfo: [NSLocalizedDescriptionKey: mensaje])
        finishBroadcastWithError(error)
    }

    private func avisar(_ texto: String, id: String, listo: @escaping () -> Void) {
        let l = MiQR.leer(texto)
        let c = UNMutableNotificationContent()
        c.title = l.titulo
        c.body = l.cuerpo
        c.subtitle = "Toca: \(l.accion) · Mantén presionado: más opciones"
        c.sound = .default
        c.categoryIdentifier = l.categoria
        c.threadIdentifier = "miqr"
        c.userInfo = [MiQR.claveTexto: texto]
        let aviso = UNNotificationRequest(identifier: id, content: c, trigger: nil)
        UNUserNotificationCenter.current().add(aviso) { _ in listo() }
    }
}
