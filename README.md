# ATS48 Live — monitor del ATS48 por Bluetooth

Tres piezas que trabajan juntas:

| Pieza | Dónde corre | Archivo |
|---|---|---|
| Firmware ESP32 con BLE | ESP32 | `codigo v1.8 BLE escritura.txt` (lectura + escritura) o `codigo v1.7 BLE.txt` (solo lectura) |
| App PWA (React) | Celular Android (Chrome) o PC | esta carpeta |
| Script Python | PC Windows / Linux / Mac | `python/ats48_ble.py` |

El ESP32 acepta **una conexión BLE a la vez**: o el celular o el PC.

## 1. Cargar el firmware
1. Abre `codigo v1.7 BLE.txt` en Arduino IDE (guárdalo como `.ino`).
2. Herramientas → Partition Scheme → **Huge APP (3MB No OTA)**.
3. Revisa arriba: `SLAVE_ID`, `RS485_BAUD`, `RS485_FORMAT`, `RS485_DE_RE`.
4. Sube. En el monitor serie debe salir `BLE listo: ATS48-Monitor`.

## 2. Publicar la PWA (necesita https)
La carpeta `dist/` ya está compilada. Opciones gratis:
- **Netlify Drop**: entra a app.netlify.com/drop y arrastra la carpeta `dist`.
- **Vercel** o **GitHub Pages**: sube el proyecto y usa `npm run build`.

Luego, en el celular Android, abre la URL en **Chrome** → menú ⋮ → **Instalar app**.
En iPhone usa el navegador **Bluefy** (Safari no tiene Web Bluetooth).

Para modificarla en tu PC: instala Node.js 18+, y en esta carpeta
`npm install` y `npm run dev` (Chrome permite Web Bluetooth en `http://localhost`).

Uso: toca **Conectar**, elige **ATS48-Monitor**. Si se cae la conexión, la app
reintenta sola. Hay un **modo demo** para ver la app sin el ESP32.

## Escritura (firmware v1.8)
- **Modificar parámetros**: In, ILT, TQ0, ACC, DEC, TLS, PHL, THP, STY. Solo con el motor parado.
  El ESP32 valida el rango, escribe, vuelve a leer y confirma.
- **Grabar en EEPROM**: sin esto, los cambios se pierden al apagar el ATS48.
- **Resetear falla**: aparece en el aviso de falla. Respeta el modo actual (LOCAL/LINE).
- **PIN**: la característica de órdenes exige emparejamiento cifrado. La primera vez Android
  pide el PIN (`BLE_PASSKEY`, por defecto 123456; **cámbialo** en el firmware).
  Para cambiar el PIN después, borra el emparejamiento en Ajustes → Bluetooth del celular.
- Órdenes de texto por la característica `6e400003-…`: `S <param> <valor>`, `W`, `R`.
  Respuesta por la de datos: `{"t":"r","ok":1,"msg":"..."}`.

## 3. Script Python (PC)
```
pip install bleak
python python/ats48_ble.py --csv registro.csv
```
Muestra los datos en vivo en la consola y guarda cada segundo una fila en el CSV
(se abre en Excel).

## Formato de los datos (JSON por BLE)
Cada mensaje es una línea JSON terminada en `\n`, enviada como notificaciones de la
característica `6e400002-a748-4c3b-9e2f-1c2d3e4f5a01` del servicio
`6e400001-a748-4c3b-9e2f-1c2d3e4f5a01`.
- `{"t":"d", ...}` cada segundo: `ok, st, eta, eti, cmd, flt, alm, nlp, line, i, ltr, thr, cos, kw, pp, h, phe, lft, err`
- `{"t":"p", ...}` al conectar y cada 10 s: `fw, in, ilt, tq0, sty, thp, tls, phl, fc, ft, fs`
