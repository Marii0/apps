import SwiftUI
import PhotosUI
import UserNotifications

struct QRVentana: View {
    var cerrar: () -> Void = {}
    @EnvironmentObject private var historial: QRHistorial
    @StateObject private var lanzador = QRLanzador()
    @Environment(\.scenePhase) private var fase
    @Environment(\.openURL) private var abrirURL

    @State private var foto: PhotosPickerItem?
    @State private var leyendoFoto = false
    @State private var mensaje: String?
    @State private var ayuda = false
    @State private var avisosApagados = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) {
                    principal
                        .padding(.top, 36)
                        .padding(.bottom, 40)

                    if avisosApagados { avisoPermiso.padding(.bottom, 24) }

                    if !historial.codigos.isEmpty { recientes }
                }
                .padding(.horizontal, 22)
                .padding(.bottom, 40)
            }
            .background(Color(.systemBackground))
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Leer QR").font(.system(.headline, design: .rounded).weight(.semibold))
                }
                ToolbarItem(placement: .navigationBarLeading) {
                    Button { cerrar() } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 13, weight: .semibold))
                            .frame(width: 30, height: 30)
                            .background(Circle().fill(Color.primary.opacity(0.1)))
                    }
                    .accessibilityLabel("Cerrar")
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { ayuda = true } label: {
                        Image(systemName: "questionmark.circle")
                    }
                    .accessibilityLabel("Cómo se usa")
                }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
        .tint(.primary)
        .background(QRSelectorOculto(lanzador: lanzador).frame(width: 1, height: 1).opacity(0.02).allowsHitTesting(false))
        .sheet(item: $historial.abierto) { c in
            QRDetalle(codigo: c)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $ayuda) {
            QRAyuda().presentationDetents([.large])
        }
        .alert(mensaje ?? "", isPresented: Binding(get: { mensaje != nil }, set: { if !$0 { mensaje = nil } })) {
            Button("OK", role: .cancel) {}
        }
        .onChange(of: foto) { item in
            guard let item else { return }
            leer(item)
        }
        .onChange(of: fase) { f in
            if f == .active { revisarPermiso(); QRHistorial.shared.importarAvisos() }
        }
        .task {
            QRAvisos.shared.pedirPermiso()
            QRHistorial.shared.importarAvisos()
            revisarPermiso()
        }
    }

    // MARK: Botón grande

    private var principal: some View {
        VStack(spacing: 22) {
            Button { lanzador.iniciar() } label: {
                ZStack {
                    Circle().fill(Color.primary)
                    Image(systemName: "qrcode.viewfinder")
                        .font(.system(size: 66, weight: .light))
                        .foregroundStyle(Color(.systemBackground))
                }
                .frame(width: 176, height: 176)
            }
            .buttonStyle(QRHundir())
            .accessibilityLabel("Leer QR de la pantalla")

            VStack(spacing: 8) {
                Text("Leer QR de la pantalla")
                    .font(.system(.title3, design: .rounded).weight(.semibold))
                Text("Toca, elige Iniciar transmisión y ve a la app donde está el QR. Al encontrarlo te llega una notificación y se detiene sola.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }

            PhotosPicker(selection: $foto, matching: .images) {
                HStack(spacing: 8) {
                    if leyendoFoto { ProgressView().controlSize(.small) } else { Image(systemName: "photo") }
                    Text("Desde una captura")
                }
                .font(.subheadline.weight(.medium))
                .padding(.horizontal, 18)
                .padding(.vertical, 11)
                .overlay(Capsule().stroke(Color.primary.opacity(0.25), lineWidth: 1))
            }
            .buttonStyle(QRHundir())
        }
        .frame(maxWidth: .infinity)
    }

    private var avisoPermiso: some View {
        Button {
            if let u = URL(string: UIApplication.openSettingsURLString) { abrirURL(u) }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "bell.slash")
                VStack(alignment: .leading, spacing: 2) {
                    Text("Activa las notificaciones").font(.subheadline.weight(.semibold))
                    Text("Sin ellas no te puede avisar cuando encuentre el QR.")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
            }
            .padding(14)
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.primary, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    // MARK: QRHistorial

    private var recientes: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Recientes")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .textCase(.uppercase)
                Spacer()
                Menu {
                    Button("Borrar todo", role: .destructive) { withAnimation { historial.borrarTodo() } }
                } label: {
                    Image(systemName: "ellipsis").frame(width: 32, height: 24)
                }
            }
            VStack(spacing: 0) {
                ForEach(historial.codigos) { c in
                    QRFila(codigo: c)
                        .contentShape(Rectangle())
                        .onTapGesture { historial.abierto = c }
                        .contextMenu {
                            Button { UIPasteboard.general.string = c.texto } label: { Label("Copiar", systemImage: "doc.on.doc") }
                            Button(role: .destructive) { withAnimation { historial.borrar(c) } } label: { Label("Borrar", systemImage: "trash") }
                        }
                    if c.id != historial.codigos.last?.id { Divider() }
                }
            }
            .padding(.horizontal, 14)
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.primary.opacity(0.15), lineWidth: 1))
        }
    }

    // MARK: Acciones

    private func leer(_ item: PhotosPickerItem) {
        leyendoFoto = true
        Task { @MainActor in
            var textos: [String] = []
            if let datos = try? await item.loadTransferable(type: Data.self) {
                textos = await QRLectorImagen.leer(datos)
            }
            leyendoFoto = false
            foto = nil
            guard let primero = textos.first else {
                mensaje = "No encontré ningún QR en esa imagen."
                return
            }
            for t in textos.dropFirst().reversed() { historial.agregar(t) }
            historial.abierto = historial.agregar(primero)
        }
    }

    private func revisarPermiso() {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let apagado = s.authorizationStatus == .denied
            DispatchQueue.main.async { avisosApagados = apagado }
        }
    }
}

// MARK: - QRFila del historial

struct QRFila: View {
    let codigo: QRCodigo

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icono)
                .font(.system(size: 15, weight: .medium))
                .frame(width: 30, height: 30)
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.primary.opacity(0.2), lineWidth: 1))
            VStack(alignment: .leading, spacing: 2) {
                Text(MiQR.resumen(codigo.texto))
                    .font(.subheadline)
                    .lineLimit(1)
                Text(codigo.fecha, format: .relative(presentation: .named))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 11)
    }

    private var icono: String {
        switch MiQR.leer(codigo.texto).categoria {
        case "MIQR_WIFI", "MIQR_WIFI_ABIERTA": return "wifi"
        case "MIQR_ENLACE", "MIQR_APP": return "link"
        case "MIQR_TELEFONO": return "phone"
        case "MIQR_SMS": return "message"
        case "MIQR_CORREO": return "envelope"
        case "MIQR_MAPA": return "mappin"
        case "MIQR_CONTACTO": return "person.crop.rectangle"
        case "MIQR_EVENTO": return "calendar"
        default: return "text.alignleft"
        }
    }
}

// MARK: - QRDetalle de un código

struct QRDetalle: View {
    let codigo: QRCodigo
    @Environment(\.openURL) private var abrirURL
    @Environment(\.dismiss) private var cerrar
    @State private var copiado = false

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(tipo)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
                .textCase(.uppercase)
                .padding(.top, 28)

            ScrollView {
                if let w = MiQR.wifi(codigo.texto) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(w.red).font(.title2.weight(.semibold))
                        Text(w.clave.map { "Contraseña: \($0)" } ?? "Sin contraseña")
                            .font(.body.monospaced())
                    }
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    // De un contacto o evento se enseñan sus datos, no el código crudo
                    Text(lectura.archivo != nil ? lectura.copia : codigo.texto)
                        .font(.body)
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }

            VStack(spacing: 10) {
                if lectura.url != nil || lectura.archivo != nil {
                    Button { principal() } label: {
                        Text(lectura.accion).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(QRLleno())
                }
                if let segunda = lectura.accion2, let url2 = lectura.url2 {
                    Button {
                        abrirURL(url2)
                        cerrar()
                    } label: {
                        Text(segunda).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(QRContorno())
                }
                HStack(spacing: 10) {
                    Button {
                        UIPasteboard.general.string = lectura.copia
                        withAnimation { copiado = true }
                    } label: {
                        Label(copiado ? "Copiado" : (MiQR.wifi(codigo.texto)?.clave != nil ? "Copiar contraseña" : "Copiar"),
                              systemImage: copiado ? "checkmark" : "doc.on.doc")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(QRContorno())

                    ShareLink(item: codigo.texto) {
                        Image(systemName: "square.and.arrow.up").frame(width: 24)
                    }
                    .buttonStyle(QRContorno())
                }
            }
        }
        .padding(.horizontal, 22)
        .padding(.bottom, 16)
    }

    private var lectura: LecturaQR { MiQR.leer(codigo.texto) }

    private var tipo: String { lectura.titulo }

    /// La acción principal del QR: abrir en Safari, llamar, ver en Mapas, agregar el contacto...
    private func principal() {
        let l = lectura
        UIPasteboard.general.string = l.copia
        if let a = l.archivo {
            QRArchivo.shared.mostrar(a) {}
        } else if let url = l.url {
            abrirURL(url)
            cerrar()
        }
    }
}

// MARK: - QRAyuda

struct QRAyuda: View {
    @Environment(\.dismiss) private var cerrar

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    paso(1, "Agrega Grabar pantalla al Centro de control",
                         "Abre el Centro de control, mantén presionado un espacio vacío, toca Agregar un control y elige Grabación de pantalla. En iOS 17 o anterior: Ajustes > Centro de control.")
                    paso(2, "Ve a donde está el QR",
                         "El video, la foto o la página. Déjalo a la vista.")
                    paso(3, "Mantén presionado el botón de grabar",
                         "En el Centro de control, deja presionado el círculo de Grabación de pantalla, elige Leer QR y toca Iniciar transmisión.")
                    paso(4, "Espera el aviso",
                         "En cuanto el QR aparece, la transmisión se detiene sola y lo del QR ya queda copiado. Toca «Go to Application» (o la notificación) y te manda directo a Safari, o a Teléfono, Mensajes, Mapas o Correo, según el QR. Si mantienes presionada la notificación salen todas las opciones.")

                    Text("No se graba ni se envía nada: la app solo mira la pantalla para buscar el QR. Si en 2 minutos no encuentra ninguno, se apaga sola.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding(.top, 6)
                }
                .padding(22)
            }
            .navigationTitle("Cómo se usa")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Listo") { cerrar() } }
            }
        }
        .tint(.primary)
    }

    private func paso(_ n: Int, _ titulo: String, _ texto: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Text("\(n)")
                .font(.system(.subheadline, design: .rounded).weight(.bold))
                .foregroundStyle(Color(.systemBackground))
                .frame(width: 28, height: 28)
                .background(Circle().fill(Color.primary))
            VStack(alignment: .leading, spacing: 4) {
                Text(titulo).font(.subheadline.weight(.semibold))
                Text(texto).font(.subheadline).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

// MARK: - Estilos

struct QRHundir: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.6), value: configuration.isPressed)
    }
}

struct QRLleno: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(Color(.systemBackground))
            .padding(.vertical, 15)
            .background(Capsule().fill(Color.primary))
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct QRContorno: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium))
            .foregroundStyle(Color.primary)
            .padding(.vertical, 14)
            .padding(.horizontal, 16)
            .overlay(Capsule().stroke(Color.primary.opacity(0.3), lineWidth: 1))
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}
