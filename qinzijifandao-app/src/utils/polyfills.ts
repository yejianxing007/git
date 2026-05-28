// 微信小程序缺少 process 全局变量，Supabase SDK 间接依赖
if (typeof (globalThis as any).process === 'undefined') {
  ;(globalThis as any).process = {
    env: {},
    platform: '',
    setUncaughtExceptionCaptureCallback: () => {},
    setupUncaughtExceptionCapture: () => {},
  }
}

// 微信小程序缺少部分 Web API，Supabase SDK (gotrue-js) 内部依赖 Headers

class HeadersPolyfill implements Headers {
  #headers: Record<string, string>

  constructor(init?: HeadersInit) {
    this.#headers = {}
    if (!init) return
    if (init instanceof HeadersPolyfill || init instanceof Headers) {
      for (const [k, v] of init as Iterable<[string, string]>) {
        this.#headers[k.toLowerCase()] = v
      }
    } else if (Array.isArray(init)) {
      for (const [k, v] of init) {
        this.#headers[k.toLowerCase()] = v
      }
    } else {
      for (const [k, v] of Object.entries(init)) {
        this.#headers[k.toLowerCase()] = v
      }
    }
  }

  append(key: string, value: string): void {
    const lower = key.toLowerCase()
    const existing = this.#headers[lower]
    this.#headers[lower] = existing ? `${existing}, ${value}` : value
  }

  set(key: string, value: string): void {
    this.#headers[key.toLowerCase()] = value
  }

  get(key: string): string | null {
    return this.#headers[key.toLowerCase()] ?? null
  }

  has(key: string): boolean {
    return key.toLowerCase() in this.#headers
  }

  delete(key: string): void {
    delete this.#headers[key.toLowerCase()]
  }

  forEach(cb: (value: string, key: string, parent: Headers) => void, thisArg?: unknown): void {
    for (const [k, v] of Object.entries(this.#headers)) {
      cb.call(thisArg, v, k, this)
    }
  }

  *entries(): HeadersIterator<[string, string]> {
    for (const [k, v] of Object.entries(this.#headers)) {
      yield [k, v] as [string, string]
    }
  }

  *keys(): HeadersIterator<string> {
    for (const k of Object.keys(this.#headers)) {
      yield k
    }
  }

  *values(): HeadersIterator<string> {
    for (const v of Object.values(this.#headers)) {
      yield v
    }
  }

  [Symbol.iterator](): HeadersIterator<[string, string]> {
    return this.entries()
  }

  getSetCookie(): string[] {
    // WeChat mini-program 不使用 set-cookie，由 Supabase SDK 本地存储管理 session
    return []
  }
}

if (typeof globalThis !== 'undefined' && !globalThis.Headers) {
  ;(globalThis as Record<string, unknown>).Headers = HeadersPolyfill as unknown as typeof Headers
}
