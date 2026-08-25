import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  isDialablePhone,
  normalizePhone,
  phonesMatch,
  sanitizePhoneForMeta,
} from '../../src/domain/phone';

describe('phone', () => {
  it('strips everything Meta will not accept', () => {
    expect(sanitizePhoneForMeta('+370 63949836')).toBe('37063949836');
    expect(sanitizePhoneForMeta('(415) 555-0100')).toBe('4155550100');
    expect(sanitizePhoneForMeta('')).toBe('');
  });

  it('matches numbers that differ only by a domestic trunk zero', () => {
    expect(phonesMatch('370063949836', '+370 63949836')).toBe(true);
    expect(phonesMatch('+14155550100', '14155550100')).toBe(true);
  });

  it('does not match different subscribers', () => {
    expect(phonesMatch('+14155550100', '+14155550101')).toBe(false);
  });

  it('never matches on an empty number', () => {
    expect(phonesMatch('', '')).toBe(false);
    expect(phonesMatch('+14155550100', '')).toBe(false);
  });

  it('accepts a dialable number however it was typed', () => {
    expect(isDialablePhone('+14155550100')).toBe(true);
    expect(isDialablePhone('14155550100')).toBe(true);
    expect(isDialablePhone('+1 (415) 555-0100')).toBe(true);
    expect(isDialablePhone('+0415555')).toBe(false);
    expect(isDialablePhone('12345')).toBe(false);
    expect(isDialablePhone('not a phone')).toBe(false);
    expect(isDialablePhone('')).toBe(false);
  });

  it('formats for display', () => {
    expect(formatPhone('37063949836')).toBe('+37063949836');
    expect(formatPhone('')).toBe('');
    expect(normalizePhone('+370 639 49836')).toBe('37063949836');
  });
});
