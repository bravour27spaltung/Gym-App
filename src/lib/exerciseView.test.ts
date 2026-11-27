import { describe, expect, it } from 'vitest';
import { ALL_METRICS, DEFAULT_PREFS, parsePrefs, resolveView, toggleMetric } from './exerciseView';

describe('exerciseView', () => {
  it('löst "default" zur allgemeinen Voreinstellung auf', () => {
    expect(resolveView('default')).toBe('both');
    expect(resolveView('default', 'reps')).toBe('reps');
    expect(resolveView('onerm', 'reps')).toBe('onerm');
  });

  it('lässt immer mindestens eine Kennzahl aktiv', () => {
    expect(toggleMetric(['total'], 'total')).toEqual(['total']);
    expect(toggleMetric(['total', 'max'], 'total')).toEqual(['max']);
    expect(toggleMetric(['max'], 'total')).toEqual(['total', 'max']);
  });

  it('liest gespeicherte Werte robust', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('kaputt{')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"view":"reps","metrics":["avg"]}')).toEqual({ view: 'reps', metrics: ['avg'] });
    expect(parsePrefs('{"view":"x","metrics":[]}')).toEqual({ view: 'default', metrics: ALL_METRICS });
  });
});
