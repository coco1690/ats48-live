#!/usr/bin/env python3
"""
ATS48 Live (PC) - Lee por Bluetooth BLE los datos que envia el ESP32
("codigo v1.7 BLE.txt"), los muestra en vivo y los guarda en CSV.

Requisitos:  Python 3.9+  y   pip install bleak
Uso:         python ats48_ble.py                 (busca "ATS48-Monitor")
             python ats48_ble.py --csv datos.csv  (archivo de registro)
             python ats48_ble.py --nombre ATS48-Bomba2
"""
import argparse
import asyncio
import csv
import json
import os
import sys
from datetime import datetime

from bleak import BleakClient, BleakScanner

SERVICE_UUID = "6e400001-a748-4c3b-9e2f-1c2d3e4f5a01"
DATA_UUID = "6e400002-a748-4c3b-9e2f-1c2d3e4f5a01"

COLUMNAS = ["fecha", "ok", "st", "i", "ltr", "thr", "cos", "kw", "pp", "h", "phe",
            "flt", "alm", "nlp", "line", "lft", "eta", "eti", "cmd", "err"]


def v(x, dec=None, unid=""):
    if x is None:
        return "--"
    return (f"{x:.{dec}f}" if dec is not None else str(x)) + unid


class Monitor:
    def __init__(self, ruta_csv):
        self.buffer = ""
        self.param = {}
        self.ruta_csv = ruta_csv
        nuevo = not os.path.exists(ruta_csv)
        self.f = open(ruta_csv, "a", newline="", encoding="utf-8")
        self.w = csv.DictWriter(self.f, fieldnames=COLUMNAS, extrasaction="ignore")
        if nuevo:
            self.w.writeheader()

    def al_recibir(self, _car, data: bytearray):
        self.buffer += data.decode("utf-8", errors="ignore")
        while "\n" in self.buffer:
            linea, self.buffer = self.buffer.split("\n", 1)
            linea = linea.strip()
            if not linea:
                continue
            try:
                self.procesar(json.loads(linea))
            except json.JSONDecodeError:
                pass

    def procesar(self, m):
        if m.get("t") == "p":
            self.param = m
            return
        if m.get("t") != "d":
            return
        m["fecha"] = datetime.now().isoformat(timespec="seconds")
        self.w.writerow(m)
        self.f.flush()
        self.mostrar(m)

    def mostrar(self, d):
        p = self.param
        os.system("cls" if os.name == "nt" else "clear")
        print(f"=== ATS48 Live (PC) ===   {d['fecha']}   CSV: {self.ruta_csv}")
        if not d.get("ok"):
            print(f"\n  SIN RESPUESTA DEL ATS48 por RS485  (errores Modbus: {d.get('err')})")
            return
        if d.get("flt"):
            print(f"\n  *** FALLA {p.get('fc', '')}: {p.get('ft', 'LFT ' + str(d.get('lft')))} ***")
            if p.get("fs"):
                print(f"      Que revisar: {p['fs']}")
        print(f"\n  Estado:      {d.get('st')}   {'ALARMA' if d.get('alm') else ''}  "
              f"{'LINE' if d.get('line') else 'LOCAL'}")
        print(f"  Corriente:   {v(d.get('i'), 1, ' A')}   (In {v(p.get('in'), 1, ' A')})")
        print(f"  Par:         {v(d.get('ltr'), None, ' %')}     Termico: {v(d.get('thr'), None, ' %')}")
        print(f"  Cos phi:     {v(d.get('cos'), 2)}       Potencia: {v(d.get('kw'), None, ' kW')} ({v(d.get('pp'), None, ' %')})")
        print(f"  Horas:       {v(d.get('h'), None, ' h')}")
        print("\n  Parametros:  ILT {} | TQ0 {} | STY {} | THP {} | TLS {} | PHL {}".format(
            v(p.get('ilt'), None, '%'), v(p.get('tq0'), None, '%'), p.get('sty', '--'),
            p.get('thp', '--'), p.get('tls', '--'), v(p.get('phl'), None, '%')))
        print(f"  Ultima falla: {p.get('fc', '--')} {p.get('ft', '')}")
        print(f"\n  ETA 0x{d.get('eta') or 0:x}  ETI 0x{d.get('eti') or 0:x}  CMD 0x{d.get('cmd') or 0:x}  "
              f"errores {d.get('err')}    (Ctrl+C para salir)")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--nombre", default="ATS48-Monitor")
    ap.add_argument("--csv", default="ats48_registro.csv")
    args = ap.parse_args()
    mon = Monitor(args.csv)

    while True:
        print(f"Buscando '{args.nombre}' ...")
        dev = await BleakScanner.find_device_by_name(args.nombre, timeout=10.0)
        if dev is None:
            print("No encontrado. Reintentando en 3 s (¿ESP32 encendido? ¿otro celular conectado?)")
            await asyncio.sleep(3)
            continue
        desconectado = asyncio.Event()
        try:
            async with BleakClient(dev, disconnected_callback=lambda _c: desconectado.set()) as cli:
                print(f"Conectado a {dev.name} ({dev.address})")
                await cli.start_notify(DATA_UUID, mon.al_recibir)
                await desconectado.wait()
                print("Desconectado. Reconectando...")
        except Exception as e:  # noqa: BLE001
            print(f"Error BLE: {e}. Reintentando en 3 s")
            await asyncio.sleep(3)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
