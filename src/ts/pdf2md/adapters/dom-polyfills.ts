import { safePositiveDiv } from '../../utils/safe-math';

// Node.js / worker_threads 環境向けの最小 DOM 型ポリフィル（pdfjs-dist の初期化前に読み込む、DD-PDF2MD-040）

declare const require: ((id: string) => any) | undefined;
declare const process: any;

// Node 20 初期マイナー版向けの process.getBuiltinModule ポリフィル
if (typeof process !== 'undefined' && process && typeof process.getBuiltinModule !== 'function' && typeof require === 'function') {
  const req = require;
  process.getBuiltinModule = (id: string) => req(id);
}

type Mat6 = [number, number, number, number, number, number];

function mul6(m1: Mat6, m2: Mat6): Mat6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

if (typeof (globalThis as Record<string, unknown>).DOMMatrix === 'undefined') {
  class MinimalDOMMatrix {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
    is2D = true;

    constructor(init?: number[] | Float32Array | Float64Array | MinimalDOMMatrix) {
      if (init) {
        if (Array.isArray(init) || ArrayBuffer.isView(init)) {
          const arr = init as ArrayLike<number>;
          if (arr.length >= 6) {
            this.a = Number(arr[0]);
            this.b = Number(arr[1]);
            this.c = Number(arr[2]);
            this.d = Number(arr[3]);
            this.e = Number(arr[4]);
            this.f = Number(arr[5]);
          }
        } else if (typeof init === 'object' && 'a' in init) {
          this.a = init.a;
          this.b = init.b;
          this.c = init.c;
          this.d = init.d;
          this.e = init.e;
          this.f = init.f;
        }
      }
    }

    get m11(): number { return this.a; }
    set m11(v: number) { this.a = v; }
    get m12(): number { return this.b; }
    set m12(v: number) { this.b = v; }
    get m21(): number { return this.c; }
    set m21(v: number) { this.c = v; }
    get m22(): number { return this.d; }
    set m22(v: number) { this.d = v; }
    get m41(): number { return this.e; }
    set m41(v: number) { this.e = v; }
    get m42(): number { return this.f; }
    set m42(v: number) { this.f = v; }

    get isIdentity(): boolean {
      return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0;
    }

    private toTuple(): Mat6 {
      return [this.a, this.b, this.c, this.d, this.e, this.f];
    }

    private setTuple(m: Mat6): this {
      [this.a, this.b, this.c, this.d, this.e, this.f] = m;
      return this;
    }

    multiplySelf(other?: MinimalDOMMatrix | number[]): this {
      const o = other instanceof MinimalDOMMatrix ? other : new MinimalDOMMatrix(other);
      return this.setTuple(mul6(this.toTuple(), o.toTuple()));
    }

    preMultiplySelf(other?: MinimalDOMMatrix | number[]): this {
      const o = other instanceof MinimalDOMMatrix ? other : new MinimalDOMMatrix(other);
      return this.setTuple(mul6(o.toTuple(), this.toTuple()));
    }

    multiply(other?: MinimalDOMMatrix | number[]): MinimalDOMMatrix {
      return new MinimalDOMMatrix(this).multiplySelf(other);
    }

    translateSelf(tx = 0, ty = 0): this {
      return this.multiplySelf(new MinimalDOMMatrix([1, 0, 0, 1, tx, ty]));
    }

    translate(tx = 0, ty = 0): MinimalDOMMatrix {
      return new MinimalDOMMatrix(this).translateSelf(tx, ty);
    }

    scaleSelf(scaleX = 1, scaleY?: number, _scaleZ?: number, originX = 0, originY = 0): this {
      const sy = scaleY === undefined ? scaleX : scaleY;
      if (originX !== 0 || originY !== 0) {
        this.translateSelf(originX, originY);
      }
      this.multiplySelf(new MinimalDOMMatrix([scaleX, 0, 0, sy, 0, 0]));
      if (originX !== 0 || originY !== 0) {
        this.translateSelf(-originX, -originY);
      }
      return this;
    }

    scale(scaleX = 1, scaleY?: number, scaleZ?: number, originX = 0, originY = 0): MinimalDOMMatrix {
      return new MinimalDOMMatrix(this).scaleSelf(scaleX, scaleY, scaleZ, originX, originY);
    }

    invertSelf(): this {
      const det = this.a * this.d - this.b * this.c;
      if (!det || !Number.isFinite(det)) {
        this.a = Number.NaN;
        this.b = Number.NaN;
        this.c = Number.NaN;
        this.d = Number.NaN;
        this.e = Number.NaN;
        this.f = Number.NaN;
        return this;
      }
      // safe-div: det は直前で非ゼロ有限値であることを検証済み
      const invDet = 1 / det;
      const na = this.d * invDet;
      const nb = -this.b * invDet;
      const nc = -this.c * invDet;
      const nd = this.a * invDet;
      const ne = (this.c * this.f - this.d * this.e) * invDet;
      const nf = (this.b * this.e - this.a * this.f) * invDet;
      return this.setTuple([na, nb, nc, nd, ne, nf]);
    }

    inverse(): MinimalDOMMatrix {
      return new MinimalDOMMatrix(this).invertSelf();
    }

    transformPoint(point?: { x?: number; y?: number }): { x: number; y: number; z: number; w: number } {
      const x = point?.x ?? 0;
      const y = point?.y ?? 0;
      return {
        x: this.a * x + this.c * y + this.e,
        y: this.b * x + this.d * y + this.f,
        z: 0,
        w: 1,
      };
    }
  }

  (globalThis as Record<string, unknown>).DOMMatrix = MinimalDOMMatrix;
}

if (typeof (globalThis as Record<string, unknown>).ImageData === 'undefined') {
  class MinimalImageData {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8ClampedArray;

    constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, maybeHeight?: number) {
      if (typeof dataOrWidth === 'number') {
        this.width = dataOrWidth;
        this.height = widthOrHeight;
        this.data = new Uint8ClampedArray(this.width * this.height * 4);
      } else {
        this.data = dataOrWidth;
        this.width = widthOrHeight;
        this.height = maybeHeight ?? Math.floor(safePositiveDiv(dataOrWidth.length, 4 * widthOrHeight, 0));
      }
    }
  }

  (globalThis as Record<string, unknown>).ImageData = MinimalImageData;
}

if (typeof (globalThis as Record<string, unknown>).Path2D === 'undefined') {
  class MinimalPath2D {
    addPath(_path?: unknown, _transform?: unknown): void {}
    closePath(): void {}
    moveTo(_x: number, _y: number): void {}
    lineTo(_x: number, _y: number): void {}
    bezierCurveTo(_cp1x: number, _cp1y: number, _cp2x: number, _cp2y: number, _x: number, _y: number): void {}
    quadraticCurveTo(_cpx: number, _cpy: number, _x: number, _y: number): void {}
    rect(_x: number, _y: number, _w: number, _h: number): void {}
  }

  (globalThis as Record<string, unknown>).Path2D = MinimalPath2D;
}
