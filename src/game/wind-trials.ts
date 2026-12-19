import { Crosswind } from './crosswind'

export function stilled<T>(still: boolean, run: () => T) {
  const blow = Crosswind.prototype.update
  if (still)
    Crosswind.prototype.update = function (this: Crosswind) {
      this.push = this.drift = this.gust = 0
      return this
    }
  try {
    return run()
  } finally {
    Crosswind.prototype.update = blow
  }
}
