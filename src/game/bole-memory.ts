export const boleNotes = { key: 'slow-voyage-boles', version: 1, kept: 96 }

interface NoteStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function boleKey(url: string, tile: number, season: string) {
  return `${url}|${tile}|${season}`
}

export class BoleMemory {
  private notes: Map<string, number> | null = null
  private changed = false

  constructor(
    private readonly store: NoteStore | null,
    private readonly maker = globalThis.navigator?.userAgent ?? '',
  ) {}

  measured(key: string, measure: () => number | null) {
    const notes = this.read()
    const known = notes.get(key)
    if (known !== undefined) return known
    const base = measure()
    if (base === null) return 0
    notes.set(key, base)
    this.changed = true
    return base
  }

  save() {
    if (!this.changed) return
    this.changed = false
    const notes = this.read()
    for (const key of notes.keys()) {
      if (notes.size <= boleNotes.kept) break
      notes.delete(key)
    }
    try {
      this.store?.setItem(
        boleNotes.key,
        JSON.stringify({ version: boleNotes.version, maker: this.maker, boles: [...notes] }),
      )
    } catch {}
  }

  private read() {
    if (this.notes) return this.notes
    const notes = new Map<string, number>()
    this.notes = notes
    try {
      const saved = JSON.parse(this.store?.getItem(boleNotes.key) ?? 'null')
      if (saved?.version !== boleNotes.version || saved.maker !== this.maker) return notes
      for (const [key, base] of saved.boles)
        if (typeof key === 'string' && typeof base === 'number' && base >= 0 && base < 1)
          notes.set(key, base)
    } catch {}
    return notes
  }
}
