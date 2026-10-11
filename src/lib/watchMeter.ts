// Cuenta segundos REALMENTE vistos (no la posición): ignora saltos y retrocesos.
// Emite bloques de `chunk` segundos y, al salir de la página, el resto (≥ 1 s).
export class WatchMeter {
  private last: number | null = null;
  private acc = 0;
  private emit: (seconds: number) => void;
  private chunk: number;
  constructor(emit: (seconds: number) => void, chunk = 30) {
    this.emit = emit;
    this.chunk = chunk;
  }

  /** Llamar en cada timeupdate mientras reproduce. */
  tick(position: number) {
    if (this.last !== null) {
      const d = position - this.last;
      if (d > 0 && d <= 2) this.acc += d; // avance normal; >2 s o negativo = salto
    }
    this.last = position;
    while (this.acc >= this.chunk) {
      this.acc -= this.chunk;
      this.emit(this.chunk);
    }
  }

  /** Pausa, salto o fin: el próximo tick no cuenta el hueco. */
  reset() {
    this.last = null;
  }

  /** Al ocultar la página: envía lo acumulado. */
  flush() {
    const s = Math.floor(this.acc);
    if (s >= 1) {
      this.acc -= s;
      this.emit(s);
    }
  }
}
