# Agrega al proyecto de Xcode que genera Capacitor el lector de QRs de la pantalla:
#   1. la ventana del lector (QRPlugin + vistas) dentro de la app, y
#   2. la extensión "Leer QR", que aparece al mantener presionado Grabar pantalla en el Centro de control.
# La extensión va dentro de Mi Cocina para no ocupar otro lugar de la firma gratuita de Apple.
# Corre después de "npx cap sync ios", porque ese paso reescribe capacitor.config.json.
require 'xcodeproj'
require 'json'
require 'fileutils'

aqui = File.join(File.expand_path(__dir__), 'qr')
dir = File.join(__dir__, '..', 'ios', 'App')

cfg = File.join(dir, 'App', 'capacitor.config.json')
j = JSON.parse(File.read(cfg))
j['packageClassList'] = ((j['packageClassList'] || []) + ['QRPlugin']).uniq
File.write(cfg, JSON.pretty_generate(j))

# Las notificaciones se atienden desde el arranque, para que al tocar una se abra el enlace.
delegado = File.join(dir, 'App', 'AppDelegate.swift')
d = File.read(delegado)
unless d.include?('QRAvisos')
  d = d.sub(/(didFinishLaunchingWithOptions[^{]*\{\n)/) { "#{$1}        QRAvisos.shared.activar()\n" }
  abort 'No pude enganchar QRAvisos en AppDelegate.swift' unless d.include?('QRAvisos')
  File.write(delegado, d)
end

proj = Xcodeproj::Project.open(File.join(dir, 'App.xcodeproj'))
app = proj.targets.find { |t| t.name == 'App' }
abort 'No encontré el destino App' unless app
if proj.targets.any? { |t| t.name == 'LeerQR' }
  puts 'El lector de QR ya estaba agregado'
  exit 0
end

# 1. Ventana dentro de la app (SwiftUI, iOS 16 o más nuevo)
grupo = proj.main_group['App']
refs = %w[Codigo.swift Detector.swift Pendiente.swift Archivo.swift Historial.swift Lectores.swift Ventana.swift QRPlugin.swift].map do |f|
  FileUtils.cp(File.join(aqui, f), File.join(dir, 'App', f))
  grupo.new_file(f)
end
app.add_file_references(refs)
app.build_configurations.each { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0' }

# 2. Extensión de transmisión de pantalla
xdir = File.join(dir, 'LeerQR')
FileUtils.mkdir_p(xdir)
fuentes = %w[SampleHandler.swift Codigo.swift Detector.swift Pendiente.swift]
fuentes.each { |f| FileUtils.cp(File.join(aqui, f), xdir) }
FileUtils.cp(File.join(aqui, 'Transmision-Info.plist'), File.join(xdir, 'Info.plist'))
x = proj.new_target(:app_extension, 'LeerQR', :ios, '16.0', nil, :swift)
x.frameworks_build_phase.clear
g = proj.main_group.new_group('LeerQR', 'LeerQR')
x.add_file_references(fuentes.map { |f| g.new_file(f) })
g.new_file('Info.plist')

base = app.build_configurations.first.build_settings
id_app = base['PRODUCT_BUNDLE_IDENTIFIER'] || 'io.github.marii0.micocina'
x.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = "#{id_app}.leerqr"
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = 'LeerQR/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['SDKROOT'] = 'iphoneos'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['SWIFT_VERSION'] = '5.0'
  s['MARKETING_VERSION'] = base['MARKETING_VERSION'] || '1.0'
  s['CURRENT_PROJECT_VERSION'] = base['CURRENT_PROJECT_VERSION'] || '1'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
end

# La extensión viaja dentro de la app (carpeta PlugIns)
app.add_dependency(x)
meter = app.new_copy_files_build_phase('Embed Foundation Extensions')
meter.symbol_dst_subfolder_spec = :plug_ins
archivo = meter.add_file_reference(x.product_reference, true)
archivo.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
despues = app.build_phases.index(app.resources_build_phase)
app.build_phases.move(meter, despues + 1) if despues

# Lector rápido de códigos (zxing-cpp, Apache 2.0), para la app y para la extensión
paquete = proj.new(Xcodeproj::Project::Object::XCRemoteSwiftPackageReference)
paquete.repositoryURL = 'https://github.com/zxing-cpp/zxing-cpp'
paquete.requirement = { 'kind' => 'exactVersion', 'version' => '3.2.2' }
proj.root_object.package_references << paquete
[app, x].each do |t|
  dep = proj.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
  dep.product_name = 'ZXingCpp'
  dep.package = paquete
  t.package_product_dependencies << dep
  b = proj.new(Xcodeproj::Project::Object::PBXBuildFile)
  b.product_ref = dep
  t.frameworks_build_phase.files << b
end

proj.save
puts "Lector de QR agregado: #{id_app}.leerqr, versión #{base['MARKETING_VERSION']}"
