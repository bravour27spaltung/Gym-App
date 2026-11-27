/**
 * Ansicht des Übungsverlaufs: welche Diagramme (1RM, Wiederholungen) und welche
 * Wiederholungs-Kennzahlen (gesamt, höchste, Ø) sichtbar sind. Wird je Übung lokal im
 * Browser gespeichert; "default" folgt der allgemeinen Voreinstellung (vorerst "both").
 */
export type ExerciseViewChoice = 'default' | 'both' | 'onerm' | 'reps';
export type RepsMetric = 'total' | 'max' | 'avg';

export interface ExerciseViewPrefs {
  view: ExerciseViewChoice;
  metrics: RepsMetric[];
}

export const DEFAULT_VIEW: Exclude<ExerciseViewChoice, 'default'> = 'both';
export const ALL_METRICS: RepsMetric[] = ['total', 'max', 'avg'];
export const DEFAULT_PREFS: ExerciseViewPrefs = { view: 'default', metrics: ALL_METRICS };

const VIEWS: ExerciseViewChoice[] = ['default', 'both', 'onerm', 'reps'];
const storageKey = (exerciseId: string) => `gym.exerciseView.${exerciseId}`;

export function resolveView(v: ExerciseViewChoice, globalDefault = DEFAULT_VIEW): Exclude<ExerciseViewChoice, 'default'> {
  return v === 'default' ? globalDefault : v;
}

/** Schaltet eine Kennzahl um; mindestens eine bleibt immer aktiv. Reihenfolge bleibt fix. */
export function toggleMetric(current: RepsMetric[], m: RepsMetric): RepsMetric[] {
  const has = current.includes(m);
  if (has && current.length === 1) return current;
  const next = has ? current.filter((x) => x !== m) : [...current, m];
  return ALL_METRICS.filter((x) => next.includes(x));
}

export function parsePrefs(raw: string | null): ExerciseViewPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const o = JSON.parse(raw) as Partial<ExerciseViewPrefs>;
    const view = VIEWS.includes(o.view as ExerciseViewChoice) ? (o.view as ExerciseViewChoice) : 'default';
    const metrics = Array.isArray(o.metrics) ? ALL_METRICS.filter((m) => o.metrics?.includes(m)) : [];
    return { view, metrics: metrics.length > 0 ? metrics : ALL_METRICS };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function loadPrefs(exerciseId: string): ExerciseViewPrefs {
  try {
    return parsePrefs(localStorage.getItem(storageKey(exerciseId)));
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(exerciseId: string, prefs: ExerciseViewPrefs): void {
  try {
    localStorage.setItem(storageKey(exerciseId), JSON.stringify(prefs));
  } catch {
    /* Speicher gesperrt: Auswahl gilt nur für diese Sitzung. */
  }
}
