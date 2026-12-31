--[[
Mi Lector para KOReader.

Usa el mismo servidor y la misma cuenta de "Sincronización de progreso" (kosync) para:
  1. Mandar tus colecciones (nombres, libros, si ya los terminaste) a /libros/.milector/colecciones.json
  2. Subir a /libros/kindle/ los libros que están en tus colecciones, para que el iPhone los pueda bajar
  3. Bajar a una carpeta del Kindle los libros que mandaste desde el iPhone (/libros/)
  4. Al abrir un libro, preguntar si quieres ir a donde vas en el iPhone

Se usa desde: menú de herramientas (llave) › Mi Lector › Sincronizar ahora,
o con un gesto/botón (acción "Mi Lector: sincronizar").
--]]
local DataStorage = require("datastorage")
local Dispatcher = require("dispatcher")
local DocSettings = require("docsettings")
local Event = require("ui/event")
local InfoMessage = require("ui/widget/infomessage")
local LuaSettings = require("luasettings")
local NetworkMgr = require("ui/network/manager")
local UIManager = require("ui/uimanager")
local WidgetContainer = require("ui/widget/container/widgetcontainer")
local filemanagerutil = require("apps/filemanager/filemanagerutil")
local http = require("socket.http")
local json = require("json")
local lfs = require("libs/libkoreader-lfs")
local logger = require("logger")
local ltn12 = require("ltn12")
local socket = require("socket")
local socketutil = require("socketutil")
local util = require("util")
local _ = require("gettext")

local MiLector = WidgetContainer:extend{
    name = "milector",
    is_doc_only = false,
}

local EXTENSIONES = { pdf = true, epub = true, txt = true }
-- Versión del plugin. Al sincronizar revisa si hay una más nueva en GitHub y se actualiza solo.
local VERSION = 4
local URL_PLUGIN = "https://raw.githubusercontent.com/Marii0/apps/main/lector/kindle/milector.koplugin/main.lua"

function MiLector:init()
    self.ajustes = G_reader_settings:readSetting("milector") or {}
    if self.ajustes.subir_colecciones == nil then self.ajustes.subir_colecciones = true end
    if self.ajustes.avance == nil then self.ajustes.avance = true end
    self:onDispatcherRegisterActions()
    self.ui.menu:registerToMainMenu(self)
end

function MiLector:guardarAjustes()
    G_reader_settings:saveSetting("milector", self.ajustes)
end

function MiLector:onDispatcherRegisterActions()
    Dispatcher:registerAction("milector_sync", { category = "none", event = "MiLectorSync", title = _("Mi Lector: sincronizar"), general = true })
end

function MiLector:carpetaDestino()
    return self.ajustes.carpeta or (filemanagerutil.getHomeFolder() .. "/Mi Lector")
end

function MiLector:addToMainMenu(menu_items)
    menu_items.milector = {
        text = _("Mi Lector"),
        sorting_hint = "tools",
        sub_item_table = {
            {
                text = _("Sincronizar ahora"),
                keep_menu_open = true,
                callback = function() self:sincronizar(true) end,
            },
            {
                text = _("Ir a donde voy en el iPhone"),
                enabled_func = function() return self.ui.document ~= nil end,
                callback = function() NetworkMgr:runWhenOnline(function() self:revisarAvance(true) end) end,
            },
            {
                text = _("Preguntar al abrir un libro si voy en otra parte en el iPhone"),
                checked_func = function() return self.ajustes.avance end,
                callback = function() self.ajustes.avance = not self.ajustes.avance; self:guardarAjustes() end,
            },
            {
                text_func = function() return _("Carpeta para libros del iPhone: ") .. self:carpetaDestino() end,
                keep_menu_open = true,
                callback = function(touchmenu_instance)
                    local PathChooser = require("ui/widget/pathchooser")
                    UIManager:show(PathChooser:new{
                        select_file = false,
                        path = filemanagerutil.getHomeFolder(),
                        onConfirm = function(ruta)
                            self.ajustes.carpeta = ruta
                            self:guardarAjustes()
                            if touchmenu_instance then touchmenu_instance:updateItems() end
                        end,
                    })
                end,
            },
            {
                text = _("Subir al servidor los libros de mis colecciones"),
                checked_func = function() return self.ajustes.subir_colecciones end,
                callback = function() self.ajustes.subir_colecciones = not self.ajustes.subir_colecciones; self:guardarAjustes() end,
            },
            {
                text = _("Sincronizar solo al conectarse a Wi-Fi"),
                checked_func = function() return self.ajustes.auto == true end,
                callback = function() self.ajustes.auto = not self.ajustes.auto; self:guardarAjustes() end,
            },
        },
    }
end

-- Cuenta y servidor: los mismos de "Sincronización de progreso"
function MiLector:cuenta()
    local cfg
    local ok, s = pcall(function() return LuaSettings:open(DataStorage:getSettingsDir() .. "/kosync.lua"):readSetting("settings") end)
    if ok and type(s) == "table" and s.username then cfg = s end
    if not cfg then cfg = G_reader_settings:readSetting("kosync") end
    if not cfg or not cfg.username or not cfg.userkey or not cfg.custom_server then return nil end
    return {
        base = cfg.custom_server:gsub("/+$", "") .. "/libros",
        servidor = cfg.custom_server:gsub("/+$", ""),
        cabeceras = { ["x-auth-user"] = cfg.username, ["x-auth-key"] = cfg.userkey },
        -- "Sincronización automática" de KOReader: si está prendida, él ya pregunta al abrir
        auto = cfg.auto_sync == true,
        por_nombre = cfg.checksum_method == 1,
    }
end

local function pedir(c, metodo, ruta, extra)
    extra = extra or {}
    local headers = {}
    for k, v in pairs(c.cabeceras) do headers[k] = v end
    for k, v in pairs(extra.headers or {}) do headers[k] = v end
    local sink = {}
    socketutil:set_timeout(extra.espera or socketutil.FILE_BLOCK_TIMEOUT, extra.espera and extra.espera * 2 or socketutil.FILE_TOTAL_TIMEOUT)
    local code, resp_headers, status = socket.skip(1, http.request{
        url = extra.url or (c.base .. ruta),
        method = metodo,
        headers = headers,
        source = extra.source,
        sink = extra.sink or ltn12.sink.table(sink),
    })
    socketutil:reset_timeout()
    if type(code) ~= "number" then
        logger.warn("MiLector:", metodo, ruta, status or code)
        return nil, nil
    end
    return code, table.concat(sink)
end

-- Lista una carpeta del servidor: { [nombre] = tamaño }
local function listar(c, carpeta)
    local data = [[<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>]]
    local code, res = pedir(c, "PROPFIND", carpeta, {
        headers = { ["Depth"] = "1", ["Content-Type"] = "application/xml", ["Content-Length"] = #data },
        source = ltn12.source.string(data),
    })
    if code == 404 then return {} end
    if code ~= 207 then return nil end
    local lista = {}
    for item in res:gmatch("<[^>]*response[^>]*>(.-)</[^>]*response>") do
        local href = item:match("<[^>]*href[^>]*>(.-)</[^>]*href>")
        local es_carpeta = item:find("<[^>]*collection") ~= nil
        if href and not es_carpeta then
            local nombre = util.urlDecode(href:match("([^/]+)$") or "")
            lista[nombre] = tonumber(item:match("<[^>]*getcontentlength[^>]*>(%d+)<")) or 0
        end
    end
    return lista
end

local function codificar(nombre)
    return util.urlEncode(nombre)
end

-- Colecciones de KOReader con el estado de cada libro
local function leerColecciones()
    local ReadCollection = require("readcollection")
    ReadCollection:_read()
    local salida, archivos = {}, {}
    for nombre, coll in pairs(ReadCollection.coll or {}) do
        -- Marcada como lista: si queda vacía, el JSON sale [] y no {}
        local libros = setmetatable({}, { __jsontype = "array" })
        for ruta, item in pairs(coll) do
            local archivo = ruta:match("([^/]+)$")
            local ext = (archivo:match("%.([^.]+)$") or ""):lower()
            if EXTENSIONES[ext] then
                local estado, porcentaje
                if DocSettings:hasSidecarFile(ruta) then
                    local ds = DocSettings:open(ruta)
                    local resumen = ds:readSetting("summary")
                    estado = resumen and resumen.status
                    porcentaje = ds:readSetting("percent_finished")
                end
                table.insert(libros, { archivo = archivo, orden = item.order or 0, estado = estado, porcentaje = porcentaje, tam = lfs.attributes(ruta, "size") })
                archivos[archivo] = ruta
            end
        end
        table.sort(libros, function(a, b) return (a.orden or 0) < (b.orden or 0) end)
        local ajustes = ReadCollection.coll_settings and ReadCollection.coll_settings[nombre] or {}
        table.insert(salida, { nombre = nombre, orden = ajustes.order or 0, libros = libros })
    end
    table.sort(salida, function(a, b) return (a.orden or 0) < (b.orden or 0) end)
    return salida, archivos
end

-- Historial de KOReader: los últimos libros abiertos, estén o no en una colección
local function leerHistorial(archivos, maximo)
    local ok, ReadHistory = pcall(require, "readhistory")
    local salida = setmetatable({}, { __jsontype = "array" })
    if not ok or not ReadHistory then return salida end
    if ReadHistory.reload then pcall(function() ReadHistory:reload() end) end
    for _i, item in ipairs(ReadHistory.hist or {}) do
        if #salida >= (maximo or 30) then break end
        local ruta = item.file
        if ruta and lfs.attributes(ruta, "mode") == "file" then
            local archivo = ruta:match("([^/]+)$")
            local ext = (archivo:match("%.([^.]+)$") or ""):lower()
            if EXTENSIONES[ext] then
                local estado, porcentaje
                if DocSettings:hasSidecarFile(ruta) then
                    local ds = DocSettings:open(ruta)
                    local resumen = ds:readSetting("summary")
                    estado = resumen and resumen.status
                    porcentaje = ds:readSetting("percent_finished")
                end
                table.insert(salida, { archivo = archivo, fecha = item.time, estado = estado, porcentaje = porcentaje, tam = lfs.attributes(ruta, "size") })
                archivos[archivo] = ruta
            end
        end
    end
    return salida
end

function MiLector:aviso(texto, tiempo)
    if self.mensaje then UIManager:close(self.mensaje) end
    self.mensaje = InfoMessage:new{ text = texto, timeout = tiempo }
    UIManager:show(self.mensaje)
    UIManager:forceRePaint()
end

function MiLector:sincronizar(interactivo)
    NetworkMgr:runWhenOnline(function()
        local ok, err = pcall(function() self:hacerSincronizacion(interactivo) end)
        if not ok then
            logger.err("MiLector:", err)
            if interactivo then self:aviso(_("Mi Lector: algo falló al sincronizar.\n") .. tostring(err)) end
        end
    end)
end

function MiLector:hacerSincronizacion(interactivo)
    local c = self:cuenta()
    if not c then
        if interactivo then
            self:aviso(_("Primero entra a Sincronización de progreso, pon tu servidor personalizado e inicia sesión."))
        end
        return
    end
    if interactivo then self:aviso(_("Mi Lector: revisando tu servidor…")) end

    pedir(c, "MKCOL", "/.milector")
    pedir(c, "MKCOL", "/kindle")

    -- 1) Colecciones y libros del Kindle → servidor
    local colecciones, archivos = leerColecciones()
    local recientes = leerHistorial(archivos, 30)
    local subidos, fallos = 0, 0
    if self.ajustes.subir_colecciones then
        local remotos = listar(c, "/kindle/") or {}
        local pendientes = {}
        for archivo, ruta in pairs(archivos) do
            local tam = lfs.attributes(ruta, "size")
            if tam and remotos[archivo] ~= tam then table.insert(pendientes, { archivo = archivo, ruta = ruta, tam = tam }) end
        end
        for i, p in ipairs(pendientes) do
            if interactivo then self:aviso(string.format(_("Subiendo libro %d de %d:\n%s"), i, #pendientes, p.archivo)) end
            local fh = io.open(p.ruta, "rb")
            if fh then
                local code = pedir(c, "PUT", "/kindle/" .. codificar(p.archivo), {
                    headers = { ["Content-Length"] = p.tam, ["Content-Type"] = "application/octet-stream" },
                    source = ltn12.source.file(fh),
                })
                if code and code >= 200 and code < 300 then subidos = subidos + 1 else fallos = fallos + 1 end
            end
        end
    end
    local cuerpo = json.encode({ dispositivo = "Kindle", fecha = os.time(), colecciones = colecciones, recientes = recientes })
    pedir(c, "PUT", "/.milector/colecciones.json", {
        headers = { ["Content-Length"] = #cuerpo, ["Content-Type"] = "application/json" },
        source = ltn12.source.string(cuerpo),
    })

    -- 2) Libros mandados desde el iPhone → carpeta del Kindle
    local bajados = 0
    local remotos = listar(c, "/")
    if remotos then
        local destino = self:carpetaDestino()
        if lfs.attributes(destino, "mode") ~= "directory" then lfs.mkdir(destino) end
        for nombre, tam in pairs(remotos) do
            local ext = (nombre:match("%.([^.]+)$") or ""):lower()
            local local_path = destino .. "/" .. nombre
            if EXTENSIONES[ext] and lfs.attributes(local_path, "size") ~= tam then
                if interactivo then self:aviso(_("Bajando del iPhone:\n") .. nombre) end
                local temporal = local_path .. ".bajando"
                local fh = io.open(temporal, "wb")
                if fh then
                    local code = pedir(c, "GET", "/" .. codificar(nombre), { sink = ltn12.sink.file(fh) })
                    if code == 200 then
                        os.rename(temporal, local_path)
                        bajados = bajados + 1
                    else
                        os.remove(temporal)
                        fallos = fallos + 1
                    end
                end
            end
        end
    end

    if bajados > 0 then
        local FileManager = require("apps/filemanager/filemanager")
        if FileManager.instance then FileManager.instance:onRefresh() end
    end
    local partes = { string.format(#colecciones == 1 and _("%d colección enviada al iPhone") or _("%d colecciones enviadas al iPhone"), #colecciones) }
    if subidos > 0 then table.insert(partes, string.format(subidos == 1 and _("%d libro subido") or _("%d libros subidos"), subidos)) end
    if bajados > 0 then table.insert(partes, string.format(bajados == 1 and _("%d libro nuevo del iPhone en «%s»") or _("%d libros nuevos del iPhone en «%s»"), bajados, self:carpetaDestino())) end
    if fallos > 0 then table.insert(partes, string.format(_("%d no se pudieron pasar"), fallos)) end
    if interactivo or bajados > 0 then self:aviso("Mi Lector:\n" .. table.concat(partes, "\n"), 6) end
    self.ultima = os.time()
    local ok, err = pcall(function() self:actualizarPlugin(URL_PLUGIN) end)
    if not ok then logger.warn("MiLector: no se pudo revisar actualización", err) end
end

-- Baja la versión nueva del plugin (si la hay) y reemplaza main.lua. Se usa al reiniciar KOReader.
function MiLector:actualizarPlugin(url)
    if not self.path or self.actualizado then return false end
    local sink = {}
    socketutil:set_timeout(socketutil.LARGE_BLOCK_TIMEOUT or 10, socketutil.LARGE_TOTAL_TIMEOUT or 30)
    local code = socket.skip(1, http.request{ url = url, method = "GET", sink = ltn12.sink.table(sink) })
    socketutil:reset_timeout()
    if code ~= 200 then return false end
    local nuevo = table.concat(sink)
    local v = tonumber(nuevo:match("local VERSION = (%d+)"))
    if not v or v <= VERSION then return false end
    -- Solo si es de verdad el plugin y se puede cargar
    if not nuevo:find("function MiLector:hacerSincronizacion", 1, true) or not loadstring(nuevo) then return false end
    local destino = self.path .. "/main.lua"
    local f = io.open(destino .. ".nuevo", "wb")
    if not f then return false end
    f:write(nuevo)
    f:close()
    if not os.rename(destino .. ".nuevo", destino) then os.remove(destino .. ".nuevo"); return false end
    self.actualizado = true
    self:aviso(_("Mi Lector se actualizó.\nReinicia KOReader para usar la versión nueva."), 8)
    return true
end

-- ---------- Avance: ir a donde vas en el iPhone ----------

function MiLector:huellaLibro(c)
    if c.por_nombre then
        local archivo = self.ui.document.file:match("([^/]+)$")
        return archivo and require("ffi/sha2").md5(archivo)
    end
    return self.ui.doc_settings:readSetting("partial_md5_checksum") or util.partialMD5(self.ui.document.file)
end

function MiLector:porcentajeAqui()
    local m = self.ui.document.info.has_pages and self.ui.paging or self.ui.rolling
    return m and m:getLastPercent() or 0
end

function MiLector:irAlAvance(d)
    if self.ui.link then pcall(function() self.ui.link:addCurrentLocationToStack() end) end -- para poder regresar
    local doc, p = self.ui.document, d.progress
    if doc.info.has_pages and tonumber(p) then
        self.ui:handleEvent(Event:new("GotoPage", tonumber(p)))
    elseif not doc.info.has_pages and type(p) == "string" and p:sub(1, 1) == "/" and doc:isXPointerInDocument(p) then
        self.ui:handleEvent(Event:new("GotoXPointer", p))
    else
        self.ui:handleEvent(Event:new("GotoPercent", d.percentage * 100))
    end
end

function MiLector:revisarAvance(interactivo)
    if not self.ui.document or self.preguntando then return end
    if not interactivo and not self.ajustes.avance then return end
    local c = self:cuenta()
    if not c then
        if interactivo then self:aviso(_("Primero entra a Sincronización de progreso, pon tu servidor personalizado e inicia sesión.")) end
        return
    end
    if not interactivo and (c.auto or not NetworkMgr:isOnline()) then return end
    local huella = self:huellaLibro(c)
    if not huella then return end
    local code, res = pedir(c, "GET", "", {
        url = c.servidor .. "/syncs/progress/" .. huella,
        headers = { ["Accept"] = "application/vnd.koreader.v1+json" },
        espera = 5,
    })
    if code ~= 200 then
        if interactivo then self:aviso(_("Mi Lector: no pude conectarme con tu servidor."), 4) end
        return
    end
    local ok, d = pcall(json.decode, res)
    if not ok or type(d) ~= "table" or not tonumber(d.percentage) or d.device ~= "Mi Lector" then
        if interactivo then self:aviso(_("El iPhone no ha mandado un avance más nuevo de este libro."), 4) end
        return
    end
    d.percentage = tonumber(d.percentage)
    local aqui, momento = self:porcentajeAqui(), tonumber(d.timestamp) or 0
    if math.abs(aqui - d.percentage) < 0.003 then
        if interactivo then self:aviso(_("Ya van parejos con el iPhone."), 3) end
        return
    end
    if not interactivo then
        -- Ya leíste aquí después que en el iPhone, o ya te lo había preguntado
        if momento <= (self.leido or 0) or momento <= (self.ui.doc_settings:readSetting("milector_visto") or 0) then return end
    end
    local ConfirmBox = require("ui/widget/confirmbox")
    self.preguntando = true
    local function listo()
        self.preguntando = false
        self.ui.doc_settings:saveSetting("milector_visto", momento)
    end
    UIManager:show(ConfirmBox:new{
        text = string.format(_("En el iPhone vas en %.1f %%.\nAquí vas en %.1f %%."), d.percentage * 100, aqui * 100),
        ok_text = _("Ir a donde voy en el iPhone"),
        cancel_text = _("Seguir aquí"),
        ok_callback = function() listo(); self:irAlAvance(d) end,
        cancel_callback = listo,
    })
end

function MiLector:programarAvance(segundos)
    if not self.ui.document then return end
    self.tarea_avance = self.tarea_avance or function()
        local ok, err = pcall(function() self:revisarAvance(false) end)
        if not ok then logger.warn("MiLector: avance", err) end
    end
    UIManager:unschedule(self.tarea_avance)
    UIManager:scheduleIn(segundos, self.tarea_avance)
end

function MiLector:onReaderReady()
    self.leido = self.ui.doc_settings:readSetting("milector_leido") or 0
    self.pagina = self.ui:getCurrentPage()
    self:programarAvance(1)
end

function MiLector:onResume()
    self:programarAvance(4)
end

-- Cuándo pasaste página aquí por última vez (abrir el libro no cuenta)
function MiLector:onPageUpdate(pagina)
    if not self.pagina or not pagina or pagina == self.pagina then return end
    self.pagina = pagina
    self.leido = os.time()
end

function MiLector:onSaveSettings()
    if self.ui.document and self.leido and self.leido > 0 then self.ui.doc_settings:saveSetting("milector_leido", self.leido) end
end

function MiLector:onCloseDocument()
    if self.tarea_avance then UIManager:unschedule(self.tarea_avance) end
end

function MiLector:onMiLectorSync()
    self:sincronizar(true)
    return true
end

function MiLector:onNetworkConnected()
    self:programarAvance(2)
    if self.ajustes.auto and (not self.ultima or os.time() - self.ultima > 600) then
        UIManager:scheduleIn(3, function() self:sincronizar(false) end)
    end
end

return MiLector
