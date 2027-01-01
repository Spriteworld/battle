/**
 * Loop a track from `start` seconds to `end`, after an intro played once. Phaser's own loop repeats the whole file:
 * let the source node do it instead, so there's no second source to schedule. Without Web Audio the whole file loops.
 * Call it before `sound.play()`.
 *
 * @param {Phaser.Sound.BaseSound} sound a sound added with `loop: true`
 * @param {number} [start] seconds; nothing for a track that loops from its beginning
 * @param {number} [end] seconds; nothing for the end of the file (a recording can repeat itself, then fade out)
 */
export function loopFrom(sound, start, end) {
  if (!start || typeof sound?.createAndStartBufferSource !== 'function') return;
  const make = sound.createBufferSource;
  sound.createBufferSource = function () {
    const source = make.call(this);
    source.loop = true;
    source.loopStart = start;
    source.loopEnd = end ?? source.buffer.duration;
    const play = source.start;
    source.start = (when, offset) => play.call(source, when, offset);  // a duration would end it
    source.onended = null;
    return source;
  };
  sound.createAndStartLoopBufferSource = () => null;
}
