import UIKit
import QuickLook

/// Enseña el contacto (.vcf) o el evento (.ics) de un QR con la vista de iOS,
/// que ya trae "Crear contacto nuevo" o "Agregar al calendario". No pide permisos.
final class QRArchivo: NSObject, QLPreviewControllerDataSource {
    static let shared = QRArchivo()
    private var archivo: URL?

    /// `siFalla` se llama si iOS no puede enseñarlo (entonces se muestra el texto del QR).
    @MainActor
    func mostrar(_ a: ArchivoQR, intento: Int = 0, siFalla: @escaping () -> Void) {
        let carpeta = FileManager.default.temporaryDirectory.appendingPathComponent("leerqr", isDirectory: true)
        let destino = carpeta.appendingPathComponent(a.nombre)
        do {
            try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
            try a.contenido.write(to: destino, atomically: true, encoding: .utf8)
        } catch {
            siFalla()
            return
        }
        guard QLPreviewController.canPreview(destino as NSURL) else { siFalla(); return }
        guard let arriba = QRAvisos.shared.arriba() else {
            // Recién abierta la app: espera a que haya pantalla.
            if intento < 10 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                    Task { @MainActor in self.mostrar(a, intento: intento + 1, siFalla: siFalla) }
                }
            } else {
                siFalla()
            }
            return
        }
        archivo = destino
        let vista = QLPreviewController()
        vista.dataSource = self
        arriba.present(vista, animated: true)
    }

    func numberOfPreviewItems(in controller: QLPreviewController) -> Int {
        archivo == nil ? 0 : 1
    }

    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        (archivo ?? URL(fileURLWithPath: NSTemporaryDirectory())) as NSURL
    }
}
