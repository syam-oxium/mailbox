import { describe, it, expect } from 'vitest';
import {
  pickActiveSpeaker,
  SPEAKING_THRESHOLD,
} from '@app/app/mail/chats/huddle/use-active-speaker';

describe('pickActiveSpeaker', () => {
  it('returns nobody when everyone is below the threshold', () => {
    const levels = new Map([
      ['a@x.com', 0.01],
      ['b@x.com', 0.02],
    ]);
    expect(pickActiveSpeaker(levels)).toEqual({ active: null, speaking: [] });
  });

  it('marks everyone over the threshold as speaking', () => {
    const levels = new Map([
      ['a@x.com', SPEAKING_THRESHOLD + 0.1],
      ['b@x.com', SPEAKING_THRESHOLD + 0.2],
      ['c@x.com', 0.0],
    ]);
    const { speaking } = pickActiveSpeaker(levels);
    expect(speaking.sort()).toEqual(['a@x.com', 'b@x.com']);
  });

  it('picks the loudest as the active speaker', () => {
    const levels = new Map([
      ['quiet@x.com', SPEAKING_THRESHOLD + 0.05],
      ['loud@x.com', SPEAKING_THRESHOLD + 0.4],
    ]);
    expect(pickActiveSpeaker(levels).active).toBe('loud@x.com');
  });

  it('treats a level exactly at the threshold as speaking', () => {
    const levels = new Map([['a@x.com', SPEAKING_THRESHOLD]]);
    expect(pickActiveSpeaker(levels).speaking).toEqual(['a@x.com']);
  });

  it('respects a custom threshold', () => {
    const levels = new Map([['a@x.com', 0.3]]);
    expect(pickActiveSpeaker(levels, 0.5)).toEqual({ active: null, speaking: [] });
    expect(pickActiveSpeaker(levels, 0.2).active).toBe('a@x.com');
  });
});
