// Conexion Web Bluetooth (BLE) con el ESP32 "ATS48-Monitor"
// Los UUID deben coincidir con el firmware (codigo v1.7 BLE.txt / v1.8)
export const SERVICE_UUID = '6e400001-a748-4c3b-9e2f-1c2d3e4f5a01';
export const DATA_UUID = '6e400002-a748-4c3b-9e2f-1c2d3e4f5a01';
export const CMD_UUID = '6e400003-a748-4c3b-9e2f-1c2d3e4f5a01'; // ordenes (firmware v1.8+)
export const NOMBRE = 'ATS48-Monitor';

export const bleDisponible = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

export class ATS48Ble {
  constructor({ onMensaje, onEstado }) {
    this.onMensaje = onMensaje; // (obj) => void
    this.onEstado = onEstado;   // ('conectando'|'conectado'|'reconectando'|'desconectado', detalle) => void
    this.device = null;
    this.buffer = '';
    this.decoder = new TextDecoder();
    this.manual = false;        // true cuando el usuario pidio desconectar
    this.intentos = 0;
    this._onValor = this._onValor.bind(this);
    this._onDesconexion = this._onDesconexion.bind(this);
  }

  // Abre el selector de dispositivos (debe llamarse desde un toque del usuario)
  async elegirYConectar() {
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [SERVICE_UUID] }, { namePrefix: 'ATS48' }],
      optionalServices: [SERVICE_UUID],
    });
    await this._usar(device);
  }

  // Intenta reconectar a un equipo ya autorizado antes (si el navegador lo permite)
  async reconectarRecordado() {
    if (!navigator.bluetooth.getDevices) return false;
    const lista = await navigator.bluetooth.getDevices();
    const dev = lista.find((d) => (d.name || '').startsWith('ATS48'));
    if (!dev) return false;
    await this._usar(dev);
    return true;
  }

  async _usar(device) {
    if (this.device && this.device !== device) this.device.removeEventListener('gattserverdisconnected', this._onDesconexion);
    this.device = device;
    this.manual = false;
    device.addEventListener('gattserverdisconnected', this._onDesconexion);
    await this._conectarGatt();
  }

  async _conectarGatt() {
    this.onEstado(this.intentos ? 'reconectando' : 'conectando', this.device?.name);
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(SERVICE_UUID);
    const ch = await svc.getCharacteristic(DATA_UUID);
    try { this.cmd = await svc.getCharacteristic(CMD_UUID); } catch { this.cmd = null; } // firmware sin escritura
    this.buffer = '';
    ch.addEventListener('characteristicvaluechanged', this._onValor);
    await ch.startNotifications();
    this.intentos = 0;
    this.onEstado('conectado', this.device.name);
  }

  _onValor(ev) {
    this.buffer += this.decoder.decode(ev.target.value, { stream: true });
    let i;
    while ((i = this.buffer.indexOf('\n')) >= 0) {
      const linea = this.buffer.slice(0, i).trim();
      this.buffer = this.buffer.slice(i + 1);
      if (!linea) continue;
      try { this.onMensaje(JSON.parse(linea)); } catch { /* trozo incompleto o corrupto */ }
    }
    if (this.buffer.length > 4000) this.buffer = '';
  }

  async _onDesconexion() {
    if (this.manual) { this.onEstado('desconectado'); return; }
    // Reconexion automatica con espera creciente (1 s, 2 s, 4 s ... max 15 s)
    while (!this.manual && this.device) {
      this.intentos++;
      this.onEstado('reconectando', `intento ${this.intentos}`);
      await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** Math.min(this.intentos - 1, 4))));
      if (this.manual) break;
      try { await this._conectarGatt(); return; } catch { /* seguir intentando */ }
    }
    this.onEstado('desconectado');
  }

  get puedeEscribir() { return !!this.cmd && !!this.device?.gatt?.connected; }

  // Envia una orden de texto: "S ilt 350", "W" (grabar EEPROM), "R" (reset de falla).
  // La primera vez Android pide el PIN de emparejamiento del ESP32.
  async enviarOrden(texto) {
    if (!this.cmd) throw new Error('El firmware del ESP32 no acepta escritura (carga la v1.8)');
    await this.cmd.writeValueWithResponse(new TextEncoder().encode(texto));
  }

  desconectar() {
    this.manual = true;
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    else this.onEstado('desconectado');
  }
}
