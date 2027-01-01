import { loopFrom } from './loopFrom.js';

const webSound = () => {
  const source = { buffer: { duration: 60 }, start: jest.fn(), onended: () => {} };
  return { source, sound: { createBufferSource: () => source, createAndStartBufferSource: jest.fn(), createAndStartLoopBufferSource: () => 'second' } };
};

test('the source loops from the start point to the end, and plays with no set length', () => {
  const { source, sound } = webSound();
  loopFrom(sound, 12.5);
  const { start } = source;
  expect(sound.createBufferSource()).toBe(source);
  expect(source).toMatchObject({ loop: true, loopStart: 12.5, loopEnd: 60, onended: null });
  source.start(1, 2, 58);
  expect(start).toHaveBeenCalledWith(1, 2);
  expect(sound.createAndStartLoopBufferSource()).toBeNull();
});

test('a track that fades out at its end loops from a point before that', () => {
  const { source, sound } = webSound();
  loopFrom(sound, 2, 14);
  sound.createBufferSource();
  expect(source).toMatchObject({ loop: true, loopStart: 2, loopEnd: 14 });
});

test('no start point, or no Web Audio: the sound is left as it is', () => {
  const { sound } = webSound();
  const before = { ...sound };
  loopFrom(sound, undefined);
  expect(sound).toEqual(before);
  const html5 = { play: jest.fn() };
  loopFrom(html5, 12.5);
  expect(Object.keys(html5)).toEqual(['play']);
  expect(() => loopFrom(null, 3)).not.toThrow();
});
