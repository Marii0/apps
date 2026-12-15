// Ajusta el proyecto de iOS que genera Capacitor: ícono, pantalla de inicio, modo claro, orientación, permisos de fotos y versión.
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), app = path.join(raiz, 'ios', 'App', 'App');

const plist = path.join(app, 'Info.plist');
let x = fs.readFileSync(plist, 'utf8');
const agrega = (clave, valor) => {
  if (x.indexOf('<key>' + clave + '</key>') >= 0) return;
  const fin = x.lastIndexOf('</dict>');
  x = x.slice(0, fin) + '\t<key>' + clave + '</key>\n\t<string>' + valor + '</string>\n' + x.slice(fin);
};
agrega('UIUserInterfaceStyle', 'Light');
// Para poner una foto propia a una receta (cámara o fototeca).
agrega('NSCameraUsageDescription', 'Para tomar la foto de tu receta.');
agrega('NSPhotoLibraryUsageDescription', 'Para elegir la foto de tu receta.');
// Solo vertical en iPhone
x = x.replace(/(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[\s\S]*?(<\/array>)/, '$1\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t$2');
// Versión: sale de package.json. SideStore la compara con la de fuente.json para ofrecer la actualización.
const version = require(path.join(raiz, 'package.json')).version, compilacion = process.env.GITHUB_RUN_NUMBER || '1';
x = x.replace(/(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]*(<\/string>)/, '$1' + version + '$2')
  .replace(/(<key>CFBundleVersion<\/key>\s*<string>)[^<]*(<\/string>)/, '$1' + compilacion + '$2');
fs.writeFileSync(plist, x);

const pbx = path.join(raiz, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
if (fs.existsSync(pbx)) {
  fs.writeFileSync(pbx, fs.readFileSync(pbx, 'utf8').replace(/MARKETING_VERSION = [^;]+;/g, 'MARKETING_VERSION = ' + version + ';')
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, 'CURRENT_PROJECT_VERSION = ' + compilacion + ';'));
}

const assets = path.join(app, 'Assets.xcassets');
const icono = path.join(assets, 'AppIcon.appiconset');
fs.readdirSync(icono).filter(f => f.endsWith('.png')).forEach(f => fs.copyFileSync(path.join(__dirname, 'icono-1024.png'), path.join(icono, f)));
const splash = path.join(assets, 'Splash.imageset');
if (fs.existsSync(splash)) fs.readdirSync(splash).filter(f => f.endsWith('.png')).forEach(f => fs.copyFileSync(path.join(__dirname, 'splash.png'), path.join(splash, f)));
console.log('Proyecto de iOS ajustado, versión ' + version);
