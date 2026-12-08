/**
 * Ordered list of engine events. Every event is `{ seq, turn, type, ...payload }`.
 * `drain()` hands the renderer everything since the last drain; `all` keeps the full log
 * for replay and golden tests.
 */
export default class EventLog {
  constructor() {
    this.seq = 0;
    this.turn = 0;
    /** @type {object[]} */
    this.all = [];
    this.cursor = 0;
  }

  /**
   * @param {string} type
   * @param {object} [payload]
   * @returns {object} the event
   */
  emit(type, payload = {}) {
    const event = { seq: this.seq++, turn: this.turn, type, ...payload };
    this.all.push(event);
    return event;
  }

  /** Events emitted since the previous drain. */
  drain() {
    const out = this.all.slice(this.cursor);
    this.cursor = this.all.length;
    return out;
  }

  /** @param {string} type */
  ofType(type) {
    return this.all.filter(e => e.type === type);
  }
}
