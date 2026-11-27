import { useEffect, useMemo, useState } from 'react';
import { formatClock } from '../lib/timer';
import { fmtKg, fmtShortYear } from '../lib/format';
import { exerciseSessions, recentOneRmSeries, recentRepsSeries, setSlotHistory, type HistWorkout } from '../lib/stats';
import {
  loadPrefs,
  resolveView,
  savePrefs,
  toggleMetric,
  type ExerciseViewChoice,
  type RepsMetric,
} from '../lib/exerciseView';
import { formatKg, kgText } from '../lib/weight';
import { describeLastSets, type DraftExercise, type DraftSet } from '../lib/workout';
import { LineChart, RepsChart } from './Chart';
import { SetEditor, SetLine } from './SetRow';
import { MuscleLegend } from './MuscleFigure';
import { EquipmentField, Icon } from './ui';

interface Props {
  exercise: DraftExercise;
  /** Abgeschlossene Trainings, für die Satz-Historie ("Verlauf") im Editor. */
  history: HistWorkout[];
  /** Id und Startzeit des laufenden Trainings; damit zählen erledigte Sätze von heute im 1RM-Verlauf mit. */
  workout?: { id: string; startedAt: string };
  /** Satz, dessen Editor offen ist; null = alle Sätze erledigt oder keiner gewählt. */
  activeSetId: string | null;
  onSelect: (setId: string | null) => void;
  onSetWeight: (setId: string, kg: number) => void;
  onUpdateSet: (setId: string, patch: Partial<Pick<DraftSet, 'reps' | 'type' | 'durationSeconds'>>) => void;
  onToggleSet: (setId: string) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onWarmup: (level: 'full' | 'short') => void;
  onRest: (seconds: number) => void;
  onEquipment: (kg: number | null) => void;
  /** Notiz (z. B. Sitzeinstellung) fertig bearbeitet; wird im Plan gespeichert. */
  onNote: (note: string) => void;
  onRemove: () => void;
  /** Große Schaltfläche nach dem letzten Satz ("Weiter: …" bzw. "Training beenden"). */
  next: { label: string; onClick: () => void } | null;
}

const REST_OPTIONS = [60, 90, 120, 180, 240];

function TileDelta({ d, unit, fmt }: { d: number | null; unit: string; fmt: (n: number) => string }) {
  if (d === null) return null;
  return (
    <span className={d > 0 ? 'fx-delta up' : 'fx-delta down'}>
      {d > 0 ? '▲ +' : '▼ −'}
      {fmt(Math.abs(d))}
      {unit}
    </span>
  );
}

/**
 * Eine Übung im Fokus: Kopf, letzte Werte, Sätze als schmale Zeilen und nur beim
 * aktiven Satz die großen Eingabefelder. Seltenes (Stange/Maschine, Pause, Entfernen)
 * steckt unter "Mehr".
 */
export function ExerciseCard(props: Props) {
  const { exercise: e, activeSetId } = props;
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [showWarm, setShowWarm] = useState(false);
  const [noteText, setNoteText] = useState(e.note ?? '');
  const [noteSaved, setNoteSaved] = useState(false);
  useEffect(() => {
    if (!noteSaved) return;
    const t = setTimeout(() => setNoteSaved(false), 1800);
    return () => clearTimeout(t);
  }, [noteSaved]);
  const last = describeLastSets(e.lastSets);
  const sessions = exerciseSessions(props.history, e.exerciseId);
  // Ziel je Arbeitssatz: Zielwiederholungen × empfohlenes Gewicht (bei "Halten" das bisherige,
  // bei "Steigern" das erhöhte). Ohne bekanntes Gewicht nur die Wiederholungen.
  const targetReps = e.suggestion.targetReps ?? e.repMax;
  const targetText =
    e.suggestion.weightKg !== null ? `${targetReps} × ${kgText(e.suggestion.weightKg)} kg` : `${targetReps} Wdh.`;
  const { workout } = props;
  // Das laufende Training steht noch nicht in der Historie: erledigte Sätze von heute
  // als eigenen (hohlen) Punkt anhängen. Aufwärm- und Zeit-Sätze zählen nicht.
  const { oneRm, repsSeries } = useMemo(() => {
    const today: HistWorkout[] = workout
      ? [
          {
            id: workout.id,
            name: '',
            startedAt: workout.startedAt,
            finishedAt: null,
            exercises: [
              {
                exerciseId: e.exerciseId,
                equipmentKg: e.equipmentKg,
                sets: e.sets
                  .filter((x) => x.done && x.type === 'working' && x.durationSeconds == null)
                  .map((x) => ({ type: x.type, weightKg: x.weightKg, reps: x.reps })),
              },
            ],
          },
        ]
      : [];
    const all = [...props.history.filter((h) => h.id !== workout?.id), ...today];
    const now = Date.now();
    return { oneRm: recentOneRmSeries(all, e.exerciseId, now), repsSeries: recentRepsSeries(all, e.exerciseId, now) };
  }, [props.history, e.exerciseId, e.equipmentKg, e.sets, workout]);
  const [prefs, setPrefs] = useState(() => loadPrefs(e.exerciseId));
  useEffect(() => setPrefs(loadPrefs(e.exerciseId)), [e.exerciseId]);
  const updatePrefs = (next: typeof prefs) => {
    setPrefs(next);
    savePrefs(e.exerciseId, next);
  };
  const view = resolveView(prefs.view);
  const isLive = (id: string) => id === workout?.id;
  const done1 = oneRm.filter((p) => !isLive(p.workoutId));
  const doneR = repsSeries.filter((p) => !isLive(p.workoutId));
  const liveR = repsSeries.find((p) => isLive(p.workoutId)) ?? null;
  const lastR = doneR[doneR.length - 1];
  const prevR = doneR[doneR.length - 2];
  const last1 = done1[done1.length - 1];
  const prev1 = done1[done1.length - 2];
  const bestRmAt = oneRm.reduce<number | null>((b, p, i) => (p.best1RM !== null && (b === null || p.best1RM > (oneRm[b].best1RM ?? 0)) ? i : b), null);
  const fmtD = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');
  const delta = (a: number | undefined, b: number | undefined) =>
    a === undefined || b === undefined || Math.abs(a - b) < 0.05 ? null : a - b;
  const hasHistory = oneRm.length >= 2 || repsSeries.length >= 2;
  const METRIC_LABEL: Record<RepsMetric, string> = { total: 'Gesamt', max: 'Höchste', avg: 'Ø' };
  const VIEW_LABEL: [ExerciseViewChoice, string][] = [['default', 'Standard'], ['both', 'Beides'], ['onerm', '1RM'], ['reps', 'Wdh.']];
  const showReps = view === 'both' || view === 'reps';
  const show1Rm = view === 'both' || view === 'onerm';
  const s = e.suggestion;
  const primary = e.primaryMuscles ?? [];
  const secondary = e.secondaryMuscles ?? [];
  const doneCount = e.sets.filter((x) => x.done && x.type === 'working').length;
  const workingCount = e.sets.filter((x) => x.type === 'working').length;
  const previousByType = {
    warmup: e.lastSets.filter((x) => x.type === 'warmup'),
    working: e.lastSets.filter((x) => x.type === 'working'),
  };

  const warmSets = e.sets.filter((x) => x.type === 'warmup');
  const warmDone = warmSets.length > 0 && warmSets.every((x) => x.done);
  const activeIsWarm = warmSets.some((x) => x.id === activeSetId);
  // Erledigte Aufwärmsätze klappen zu einer Zeile zusammen, solange keiner bearbeitet wird.
  const collapseWarm = warmDone && !showWarm && !activeIsWarm;

  let workingIndex = 0;
  let warmupIndex = 0;
  let warmSummaryShown = false;

  const rows = e.sets.map((set) => {
    const idx = set.type === 'warmup' ? ++warmupIndex : ++workingIndex;
    if (set.type === 'warmup' && collapseWarm) {
      if (warmSummaryShown) return null;
      warmSummaryShown = true;
      return (
        <li key="warm-summary">
          <button type="button" className="fx-line warm done" onClick={() => setShowWarm(true)}>
            <span className="fx-badge">W</span>
            <span className="fx-val">Aufwärmen · {warmSets.length} erledigt</span>
            <span className="fx-state" aria-hidden="true">
              <Icon name="down" size={18} />
            </span>
          </button>
        </li>
      );
    }
    const previous = previousByType[set.type][idx - 1] ?? null;
    if (set.id === activeSetId) {
      return (
        <SetEditor
          key={set.id}
          index={idx}
          set={set}
          previous={previous}
          target={set.type === 'working' && set.durationSeconds == null ? targetText : null}
          history={setSlotHistory(props.history, e.exerciseId, set.type, idx)}
          equipmentKg={e.equipmentKg}
          onWeight={(kg) => props.onSetWeight(set.id, kg)}
          onReps={(reps) => props.onUpdateSet(set.id, { reps })}
          onDuration={(seconds) => props.onUpdateSet(set.id, { durationSeconds: seconds })}
          onToggle={() => props.onToggleSet(set.id)}
          onClose={() => props.onSelect(null)}
          onToggleType={() =>
            props.onUpdateSet(set.id, { type: set.type === 'warmup' ? 'working' : 'warmup' })
          }
          onRemove={() => {
            props.onSelect(null);
            props.onRemoveSet(set.id);
          }}
        />
      );
    }
    return (
      <SetLine
        key={set.id}
        index={idx}
        set={set}
        previous={previous}
        target={set.type === 'working' && set.durationSeconds == null ? targetText : null}
        onSelect={() => props.onSelect(set.id)}
      />
    );
  });

  return (
    <section className="card excard">
      <header className="excard-head">
        <div className="excard-name">
          <h2>{e.name}</h2>
          <p className="excard-sub">{e.repMin}–{e.repMax} Wdh.</p>
          <MuscleLegend primary={primary} secondary={secondary} />
        </div>
        <span className="excard-progress" aria-label={`${doneCount} von ${workingCount} Sätzen erledigt`}>
          {doneCount}/{workingCount}
        </span>
      </header>

      <label className="seatnote">
        <Icon name="note" size={14} />
        <input
          type="text"
          value={noteText}
          placeholder="Sitzeinstellung / Notiz hinzufügen"
          aria-label={`Sitzeinstellung und Notiz für ${e.name}`}
          enterKeyHint="done"
          onChange={(ev) => {
            setNoteText(ev.target.value);
            setNoteSaved(false);
          }}
          onBlur={() => {
            if (noteText.trim() === (e.note ?? '').trim()) return;
            props.onNote(noteText.trim());
            setNoteSaved(true);
          }}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter') ev.currentTarget.blur();
          }}
        />
        <span className={noteSaved ? 'seatnote-state on' : 'seatnote-state'} role="status">
          {noteSaved ? 'Gespeichert' : ''}
        </span>
      </label>

      <div className={`hint fx-hint ${s.action}`}>
        <div className="fx-hint-row">
          <strong>
            {s.action === 'no-data'
              ? 'Gewicht wählen'
              : s.action === 'increase'
                ? s.incrementKg !== null
                  ? `Steigern (+${formatKg(s.incrementKg)})`
                  : 'Steigern'
                : 'Halten'}
          </strong>
          <span className="fx-hint-target">{targetText}</span>
        </div>
        <small className="fx-hint-reason">{s.reason}</small>
      </div>

      <p className="lasttime">
        <span>Letztes Mal</span> {last || 'noch kein Training mit dieser Übung'}
      </p>

      <ul className="fx-sets">{rows}</ul>

      {props.next && (
        <button type="button" className="btn primary block fx-go" onClick={props.next.onClick}>
          {props.next.label}
        </button>
      )}

      <div className="fx-actions">
        <button type="button" className="textbtn" onClick={props.onAddSet}>
          <Icon name="plus" size={16} /> Satz
        </button>
        {warmSets.length === 0 && (
          <button type="button" className="textbtn" onClick={() => props.onWarmup('full')}>
            <Icon name="flame" size={16} /> Aufwärmsätze vorschlagen
          </button>
        )}
      </div>

      {sessions.length > 0 && (
        <details className="fx-exhist" open>
          <summary>
            <Icon name="clock" size={14} /> Verlauf · letzte {sessions.length} Training{sessions.length === 1 ? '' : 's'}
          </summary>
          <ul>
            {sessions.map((x) => (
              <li key={x.workoutId}>
                <span className="fx-exhist-date">{fmtShortYear(new Date(x.at).getTime())}</span>
                <span className="fx-exhist-sets">
                  {describeLastSets(x.sets).replace(/ × 0 kg/g, '×')}
                </span>
                {x.deltaKg !== null && x.deltaKg !== 0 && (
                  <span className={x.deltaKg > 0 ? 'fx-delta up' : 'fx-delta down'}>
                    {x.deltaKg > 0 ? '▲ +' : '▼ −'}
                    {kgText(Math.abs(x.deltaKg))} kg
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {hasHistory && (
        <details className="fx-exhist fx-onerm" open>
          <summary>
            <Icon name="clock" size={14} /> Fortschritt · 1RM und Wiederholungen
          </summary>

          <div className="fx-viewbar">
            <div className="chips sm" role="radiogroup" aria-label={`Ansicht für ${e.name}`}>
              {VIEW_LABEL.map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={prefs.view === v}
                  className={prefs.view === v ? 'chip on' : 'chip'}
                  onClick={() => updatePrefs({ ...prefs, view: v })}
                >
                  {label}
                </button>
              ))}
            </div>
            {showReps && (
              <div className="chips sm" role="group" aria-label="Wiederholungs-Kennzahlen">
                {(['total', 'max', 'avg'] as RepsMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={prefs.metrics.includes(m)}
                    className={prefs.metrics.includes(m) ? 'chip on' : 'chip'}
                    onClick={() => updatePrefs({ ...prefs, metrics: toggleMetric(prefs.metrics, m) })}
                  >
                    {METRIC_LABEL[m]}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="fx-tiles">
            {show1Rm && last1 && last1.best1RM !== null && (
              <div className="fx-tile">
                <small>1RM (geschätzt)</small>
                <strong>{fmtKg(last1.best1RM)}</strong>
                <TileDelta d={delta(last1.best1RM, prev1?.best1RM ?? undefined)} unit=" kg" fmt={fmtD} />
              </div>
            )}
            {showReps && lastR && prefs.metrics.includes('total') && (
              <div className="fx-tile">
                <small>Wdh. gesamt</small>
                <strong>{lastR.reps}</strong>
                <TileDelta d={delta(lastR.reps, prevR?.reps)} unit="" fmt={fmtD} />
              </div>
            )}
            {showReps && lastR && prefs.metrics.includes('max') && (
              <div className="fx-tile">
                <small>Höchste Wdh.</small>
                <strong>{lastR.maxReps}</strong>
                <TileDelta d={delta(lastR.maxReps, prevR?.maxReps)} unit="" fmt={fmtD} />
              </div>
            )}
            {showReps && lastR && prefs.metrics.includes('avg') && (
              <div className="fx-tile">
                <small>Ø je Satz</small>
                <strong>{fmtD(lastR.avgReps)}</strong>
                <TileDelta d={delta(lastR.avgReps, prevR?.avgReps)} unit="" fmt={fmtD} />
              </div>
            )}
          </div>
          {liveR && (
            <small className="muted">
              Heute bisher: Σ {liveR.reps} · Max {liveR.maxReps} · Ø {fmtD(liveR.avgReps)} bei {kgText(liveR.weightKg)} kg
            </small>
          )}

          {show1Rm && oneRm.length >= 2 && (
            <LineChart
              label={`Geschätztes 1RM ${e.name}`}
              format={fmtKg}
              points={oneRm.map((p) => ({
                at: p.at,
                value: p.best1RM as number,
                live: isLive(p.workoutId),
                caption: p.topSet ? `${p.topSet.reps} × ${kgText(p.topSet.weightKg)} kg` : undefined,
              }))}
            />
          )}
          {showReps && repsSeries.length >= 2 && (
            <RepsChart
              label={`Wiederholungen ${e.name}`}
              show={{ total: prefs.metrics.includes('total'), max: prefs.metrics.includes('max'), avg: prefs.metrics.includes('avg') }}
              points={repsSeries.map((p) => ({
                at: p.at,
                total: p.reps,
                max: p.maxReps,
                avg: p.avgReps,
                live: isLive(p.workoutId),
                caption: `${kgText(p.weightKg)} kg · ${p.workingSets} Sätze`,
              }))}
            />
          )}

          <table className="fx-histtable">
            <thead>
              <tr>
                <th scope="col">Datum</th>
                <th scope="col">kg</th>
                <th scope="col">Sätze</th>
                {(!showReps || prefs.metrics.includes('total')) && <th scope="col">Σ</th>}
                {(!showReps || prefs.metrics.includes('max')) && <th scope="col">Max</th>}
                {(!showReps || prefs.metrics.includes('avg')) && <th scope="col">Ø</th>}
                {show1Rm && <th scope="col">1RM</th>}
              </tr>
            </thead>
            <tbody>
              {[...repsSeries].reverse().map((p) => {
                const rmIdx = oneRm.findIndex((o) => o.workoutId === p.workoutId);
                const star = rmIdx >= 0 && rmIdx === bestRmAt && oneRm.length >= 2 && !isLive(p.workoutId);
                return (
                  <tr key={p.workoutId} className={isLive(p.workoutId) ? 'live' : undefined}>
                    <td>
                      {isLive(p.workoutId) ? '◌ heute' : fmtShortYear(p.at)}
                    </td>
                    <td>{kgText(p.weightKg)}</td>
                    <td>{p.workingSets}</td>
                    {(!showReps || prefs.metrics.includes('total')) && <td>{p.reps}</td>}
                    {(!showReps || prefs.metrics.includes('max')) && <td>{p.maxReps}</td>}
                    {(!showReps || prefs.metrics.includes('avg')) && <td>{fmtD(p.avgReps)}</td>}
                    {show1Rm && (
                      <td>
                        {rmIdx >= 0 ? fmtD(oneRm[rmIdx].best1RM as number) : '–'}
                        {star ? ' ★' : ''}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <small className="muted">
            Nur Arbeitssätze, keine Aufwärmsätze. 1RM = bester Satz, geschätzt nach Epley (bis 12 Wdh., bei vielen
            Wiederholungen ungenauer). ◌ = läuft noch, ★ = bestes 1RM.
          </small>
        </details>
      )}

      <details className="equipment fx-more">
        <summary>
          <Icon name="clock" size={16} /> Mehr · Pause {formatClock(e.restSeconds)}
          {e.equipmentKg ? ` · Stange/Maschine ${formatKg(e.equipmentKg)}` : ''}
        </summary>

        <EquipmentField name={e.name} value={e.equipmentKg} onChange={props.onEquipment} />

        <div className="rest-setting">
          <p className="fx-flabel">Pause</p>
          <div className="chips" role="radiogroup" aria-label={`Pause für ${e.name}`}>
            {[...new Set([...REST_OPTIONS, e.restSeconds])]
              .sort((a, b) => a - b)
              .map((sec) => (
                <button
                  key={sec}
                  type="button"
                  role="radio"
                  aria-checked={e.restSeconds === sec}
                  className={e.restSeconds === sec ? 'chip on' : 'chip'}
                  onClick={() => props.onRest(sec)}
                >
                  {formatClock(sec)}
                </button>
              ))}
          </div>
        </div>

        <p className="muted fx-reason">{s.reason}</p>

        {!confirmRemove ? (
          <button type="button" className="textbtn danger" onClick={() => setConfirmRemove(true)}>
            <Icon name="trash" size={16} /> Übung entfernen
          </button>
        ) : (
          <div className="banner" role="alertdialog" aria-label={`${e.name} entfernen`}>
            <p>Übung mit allen Sätzen entfernen?</p>
            <div className="row">
              <button type="button" className="btn danger compact" onClick={props.onRemove}>
                Entfernen
              </button>
              <button type="button" className="btn compact" onClick={() => setConfirmRemove(false)}>
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </details>
    </section>
  );
}
