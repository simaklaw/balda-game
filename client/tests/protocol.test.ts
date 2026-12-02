import { describe, expect, it } from 'vitest';
import { REACTIONS } from '@balda/shared';
import { parseServerMessage } from '../src/net/protocol';

describe('parseServerMessage: reaction', () => {
  const parse = (o: unknown): ReturnType<typeof parseServerMessage> => parseServerMessage(JSON.stringify(o));

  it('принимает корректную реакцию, включая границы id', () => {
    expect(parse({ type: 'reaction', from: 1, id: 2 })).toEqual({ type: 'reaction', from: 1, id: 2 });
    expect(parse({ type: 'reaction', from: 0, id: 0 })).not.toBeNull();
    expect(parse({ type: 'reaction', from: 0, id: REACTIONS.length - 1 })).not.toBeNull();
  });

  it('отбрасывает мусор', () => {
    for (const bad of [
      { type: 'reaction', from: 0, id: REACTIONS.length },
      { type: 'reaction', from: 0, id: -1 },
      { type: 'reaction', from: 0, id: 1.5 },
      { type: 'reaction', from: 0, id: '2' },
      { type: 'reaction', id: 1 },
      { type: 'reaction', from: '1', id: 1 },
      { type: 'reaction', from: 0.5, id: 1 },
    ]) {
      expect(parse(bad)).toBeNull();
    }
    expect(parseServerMessage('не json')).toBeNull();
  });
});
