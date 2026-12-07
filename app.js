'use strict';

// Mis Turnos v8 — valores de cómputo nocturno y feriados precargados, sin edición desde Configuración.
const STORAGE_KEY = 'mis-turnos-data-v2';
const UI_PREFS_KEY = 'mis-turnos-ui-v1';
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DEFAULT_COLORS = { franco: '#F7D7DE', descanso: '#DDE9EA', exit: '#FFF0C2', normal: '#DCEBFF', extra: '#FFE0BD', second: '#E8E0FB', vacation: '#BFE8CC', profile: '#D8E4FF' };
// Feriados nacionales 2026 y los feriados especiales aplicables en Provincia de Buenos Aires.
// Los días no laborables se registran por separado y no se computan como feriados.
const DEFAULT_HOLIDAYS_2026 = [
  ['2026-01-01','Año Nuevo','feriado'],['2026-02-16','Carnaval','feriado'],['2026-02-17','Carnaval','feriado'],
  ['2026-03-23','Día no laborable con fines turísticos','noLaborable'],['2026-03-24','Día Nacional de la Memoria por la Verdad y la Justicia','feriado'],
  ['2026-04-02','Día del Veterano y de los Caídos en la Guerra de Malvinas','feriado'],['2026-04-03','Viernes Santo','feriado'],
  ['2026-05-01','Día del Trabajador','feriado'],['2026-05-25','Revolución de Mayo','feriado'],
  ['2026-06-15','Paso a la Inmortalidad del Gral. Martín Miguel de Güemes (trasladado)','feriado'],['2026-06-20','Paso a la Inmortalidad del Gral. Manuel Belgrano','feriado'],
  ['2026-07-09','Día de la Independencia','feriado'],['2026-07-10','Día no laborable con fines turísticos','noLaborable'],
  ['2026-08-17','Paso a la Inmortalidad del Gral. José de San Martín','feriado'],['2026-10-12','Día del Respeto a la Diversidad Cultural','feriado'],
  ['2026-11-09','Feriado nacional especial por visita del Papa León XIV','feriado'],
  ['2026-11-23','Día de la Soberanía Nacional (trasladado)','feriado'],['2026-12-07','Día no laborable con fines turísticos','noLaborable'],
  ['2026-12-08','Inmaculada Concepción de María','feriado'],['2026-12-25','Navidad','feriado']
].map(([date,name,type])=>({date,name,type,origin:'default-2026'}));
const DEFAULT_HOUR_RULES = { nightStart:'21:00', nightEnd:'05:00' };
function normalizeHourRules(rules = {}) {
  const normalized = { ...DEFAULT_HOUR_RULES, ...(rules || {}) };
  // Migra el valor predeterminado anterior (06:00) al nuevo límite solicitado (05:00).
  if (normalized.nightEnd === '06:00') normalized.nightEnd = '05:00';
  delete normalized.saturday100Start;
  return normalized;
}
const clone = (value) => JSON.parse(JSON.stringify(value));
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
function safeStorageGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
function safeStorageSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } }
const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function emptyPlanner(name = 'Mi calendario') {
  return {
    name,
    mode: 'rotation',
    settings: { anchorFranco: '', firstShiftId: '', rotationDirection: 'forward', rotationPattern: 'legacy', fixedFrancoWeekday: 0, weeklyFullFranco: false, workDays: 5, restDays: 0, hourRules: clone(DEFAULT_HOUR_RULES) },
    shifts: [],
    holidays: clone(DEFAULT_HOLIDAYS_2026),
    colors: clone(DEFAULT_COLORS),
    fixedRules: Array.from({ length: 7 }, () => ({ type: 'none' })),
    manualEntries: {},
    vacations: [],
    dayNotes: {}
  };
}
function normalizePlanner(input, fallbackName = 'Mi calendario') {
  const base = emptyPlanner(fallbackName);
  const p = input && typeof input === 'object' ? input : {};
  return {
    ...base, ...p,
    name: String(p.name || fallbackName),
    mode: p.mode === 'fixed' ? 'fixed' : 'rotation',
    settings: { ...base.settings, ...(p.settings || {}), rotationDirection: p.settings?.rotationDirection === 'reverse' ? 'reverse' : 'forward', rotationPattern: p.settings?.rotationPattern === 'weekly' ? 'weekly' : 'legacy',
      fixedFrancoWeekday: /^[0-6]$/.test(String(p.settings?.fixedFrancoWeekday)) ? Number(p.settings.fixedFrancoWeekday) : 0,
      weeklyFullFranco: p.settings?.weeklyFullFranco === true,
      hourRules: normalizeHourRules(p.settings?.hourRules) },
    shifts: Array.isArray(p.shifts) ? p.shifts : [],
    holidays: Array.isArray(p.holidays) ? p.holidays : clone(DEFAULT_HOLIDAYS_2026),
    colors: { ...base.colors, ...(p.colors || {}) },
    fixedRules: Array.isArray(p.fixedRules) && p.fixedRules.length === 7 ? p.fixedRules : base.fixedRules,
    manualEntries: p.manualEntries && typeof p.manualEntries === 'object' ? p.manualEntries : {},
    vacations: Array.isArray(p.vacations) ? p.vacations.filter((v) => v && /^\d{4}-\d{2}-\d{2}$/.test(v.startDate || '') && /^\d{4}-\d{2}-\d{2}$/.test(v.endDate || '') && v.startDate <= v.endDate).map((v) => ({ id: v.id || uid('vacation'), startDate: v.startDate, endDate: v.endDate, note: String(v.note || '').slice(0,120) })) : [],
    dayNotes: p.dayNotes && typeof p.dayNotes === 'object' ? p.dayNotes : {}
  };
}
function newState() {
  const planner = emptyPlanner('Mi calendario');
  return { version: 2, activeProfileId: 'personal', profiles: [{ id: 'personal', name: 'Mi calendario', planner }], receivedProfiles: [], activeReceivedProfileId: '' };
}
function loadState() {
  try {
    const raw = safeStorageGet(STORAGE_KEY);
    if (!raw) return newState();
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.profiles)) {
      const state = {
        version: 2,
        activeProfileId: parsed.activeProfileId || parsed.profiles[0]?.id || 'personal',
        profiles: parsed.profiles.map((p) => ({ id: p.id || uid('profile'), name: p.name || 'Perfil', planner: normalizePlanner(p.planner, p.name) })),
        receivedProfiles: Array.isArray(parsed.receivedProfiles) ? parsed.receivedProfiles : [],
        activeReceivedProfileId: parsed.activeReceivedProfileId || ''
      };
      if (!state.profiles.length) state.profiles = newState().profiles;
      if (!state.profiles.some((p) => p.id === state.activeProfileId)) state.activeProfileId = state.profiles[0].id;
      return state;
    }
    // Importación suave de respaldos v1 anteriores, pero no de los datos de demostración.
    if (parsed && Array.isArray(parsed.shifts)) {
      const old = normalizePlanner(parsed, 'Mi calendario');
      return { ...newState(), profiles: [{ id: 'personal', name: 'Mi calendario', planner: old }] };
    }
  } catch (error) { console.warn('No se pudo leer el almacenamiento local:', error); }
  return newState();
}
let appState = loadState();
let activeProfileId = appState.activeProfileId;
let activeProfile = appState.profiles.find((p) => p.id === activeProfileId) || appState.profiles[0];
let data = clone(activeProfile.planner);
let visibleMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedDate = isoDate(new Date());
let toastTimer = null;
let installPrompt = null;
let dialogEditingDate = null;
let vacationEditingId = null;
function loadUiPreferences() {
  try {
    const saved = JSON.parse(safeStorageGet(UI_PREFS_KEY) || '{}');
    return { calendarMode: saved.calendarMode === 'list' ? 'list' : 'grid', largeInterface: saved.largeInterface === true };
  } catch (_) { return { calendarMode: 'grid', largeInterface: false }; }
}
let uiPreferences = loadUiPreferences();
function saveUiPreferences() { safeStorageSet(UI_PREFS_KEY, JSON.stringify(uiPreferences)); }
function applyDisplayPreferences() {
  document.body.classList.toggle('large-interface', uiPreferences.largeInterface);
  $('#calendarCard').classList.toggle('hidden', uiPreferences.calendarMode !== 'grid');
  $('#calendarList').classList.toggle('hidden', uiPreferences.calendarMode !== 'list');
  $('#calendarGridView').classList.toggle('active', uiPreferences.calendarMode === 'grid');
  $('#calendarListView').classList.toggle('active', uiPreferences.calendarMode === 'list');
  $('#calendarGridView').setAttribute('aria-pressed', String(uiPreferences.calendarMode === 'grid'));
  $('#calendarListView').setAttribute('aria-pressed', String(uiPreferences.calendarMode === 'list'));
  $('#largeInterfaceToggle').setAttribute('aria-pressed', String(uiPreferences.largeInterface));
  $('#largeInterfaceToggle').textContent = uiPreferences.largeInterface ? 'A− Tamaño normal' : 'A+ Agrandar vista';
}

function isoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function dateFromISO(iso) {
  const [year, month, day] = String(iso).split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}
function addDays(iso, days) { const d = dateFromISO(iso); d.setDate(d.getDate() + days); return isoDate(d); }
function sameMonth(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth(); }
function formatLongDate(iso) { const d = dateFromISO(iso); return `${WEEKDAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`; }
function formatMonth(date) { const s = MONTHS[date.getMonth()]; return `${s.charAt(0).toUpperCase()}${s.slice(1)} ${date.getFullYear()}`; }
function timeMinutes(value) { const [h, m] = String(value || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function minutesToTime(value) { const n = ((value % 1440) + 1440) % 1440; return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; }
function durationHours(start, end) { let mins = timeMinutes(end) - timeMinutes(start); if (mins <= 0) mins += 1440; return mins / 60; }
function formatHours(minutes) { const whole=Math.floor(minutes/60), rest=minutes%60; return rest?`${whole} h ${String(rest).padStart(2,'0')} min`:`${whole} h`; }
function getHoliday(dateISO, source=data) { return (source.holidays || []).find((h)=>h.date===dateISO) || null; }
function isNightMinute(date, rules) {
  const minute=date.getHours()*60+date.getMinutes(), start=timeMinutes(rules.nightStart), end=timeMinutes(rules.nightEnd);
  return start===end ? true : start<end ? minute>=start&&minute<end : minute>=start||minute<end;
}
function eventSegments(event, source) {
  if (!event) return [];
  if (event.type==='shift') { const shift=shiftById(event.shiftId,source); return shift?[{start:shift.start,end:shift.end,kind:'normal'}]:[]; }
  return event.type==='work'&&Array.isArray(event.segments)?event.segments:[];
}
function monthHourMetrics(month) {
  const first=isoDate(new Date(month.getFullYear(),month.getMonth(),1,12));
  const last=isoDate(new Date(month.getFullYear(),month.getMonth()+1,0,12));
  const metrics={total:0,night:0,holiday:0,nonLaborable:0,holidayDays:new Set(),nonLaborableDays:new Set()};
  // Cuenta los días del calendario aunque no tengan una jornada cargada.
  for(let dayISO=first;dayISO<=last;dayISO=addDays(dayISO,1)) {
    const dayInfo=getDisplayInfo(dayISO), holiday=getHoliday(dayISO,dayInfo.source);
    if(holiday?.type==='feriado') metrics.holidayDays.add(dayISO);
    if(holiday?.type==='noLaborable') metrics.nonLaborableDays.add(dayISO);
  }
  // Incluye turnos que empiezan el último día del mes anterior y terminan dentro del mes.
  for(let dateISO=addDays(first,-1);dateISO<=last;dateISO=addDays(dateISO,1)) {
    const info=getDisplayInfo(dateISO), event=info.event, source=info.source;
    for(const seg of eventSegments(event,source)) {
      if(!seg.start||!seg.end) continue;
      const start=new Date(dateFromISO(dateISO)); start.setHours(Math.floor(segmentStart(seg)/60),segmentStart(seg)%60,0,0);
      const duration=Math.max(0,Math.round(durationHours(seg.start,seg.end)*60));
      for(let offset=0;offset<duration;offset++) {
        const minute=new Date(start.getTime()+offset*60000), dayISO=isoDate(minute);
        if(dayISO<first||dayISO>last) continue;
        const dayInfo=getDisplayInfo(dayISO), holiday=getHoliday(dayISO,dayInfo.source);
        if (dayInfo.event?.type === 'vacation') continue; // Las horas de una jornada anterior no se computan dentro de las vacaciones.
        metrics.total++;
        if(isNightMinute(minute,source.settings?.hourRules||DEFAULT_HOUR_RULES)) metrics.night++;
        if(holiday?.type==='feriado') metrics.holiday++;
        if(holiday?.type==='noLaborable') metrics.nonLaborable++;
      }
    }
  }
  return metrics;
}

function isOvernight(shift) { return !!shift && timeMinutes(shift.end) <= timeMinutes(shift.start); }
function shiftById(id, source = data) { return source.shifts.find((s) => s.id === id) || null; }
function safeText(value) { return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function saveData() {
  const index = appState.profiles.findIndex((p) => p.id === activeProfileId);
  const snapshot = normalizePlanner(data, activeProfile?.name || 'Mi calendario');
  if (index >= 0) appState.profiles[index] = { ...appState.profiles[index], name: snapshot.name, planner: snapshot };
  appState.activeProfileId = activeProfileId;
  try { safeStorageSet(STORAGE_KEY, JSON.stringify(appState)); }
  catch (error) { showToast('No se pudieron guardar los cambios. Exportá un respaldo y revisá el espacio disponible.'); }
}
function cloneEntry(event) { return event ? clone(event) : null; }
function eventForShift(shift) { return shift ? { type: 'shift', shiftId: shift.id, note: '' } : null; }

// Midnight is the start of the next date, but a shift ending then has no work on that date.
function hasWorkAfterMidnight(shift) {
  return isOvernight(shift) && timeMinutes(shift.end) > 0;
}
function weeklyRotationMap(endISO) {
  const map = new Map();
  const {anchorFranco, firstShiftId, rotationDirection, fixedFrancoWeekday, weeklyFullFranco} = data.settings;
  if (!validISODate(anchorFranco) || !data.shifts.length) return map;
  const delta = (fixedFrancoWeekday - dateFromISO(anchorFranco).getDay() + 7) % 7;
  const firstFranco = addDays(anchorFranco, delta);
  if (endISO < firstFranco) return map;
  map.set(firstFranco, {type:'franco', note:'Franco fijo de referencia'});
  let shiftIndex = Math.max(0, data.shifts.findIndex((shift) => shift.id === firstShiftId));
  const direction = rotationDirection === 'reverse' ? -1 : 1;
  for (let block = 0, start = addDays(firstFranco, 1); start <= endISO && block < 5000; block++, start = addDays(start, 7)) {
    const shift = data.shifts[shiftIndex];
    const overnight = hasWorkAfterMidnight(shift);
    const startDays = weeklyFullFranco && overnight ? 5 : 6;
    for (let day = 0; day < startDays; day++) {
      map.set(addDays(start, day), eventForShift(shift));
    }
    if (weeklyFullFranco && overnight) map.set(addDays(start, 5), {type:'exit', shiftId:shift.id, note:`Salida ${shift.end}`});
    map.set(addDays(start, 6), {type:'franco', note:'Franco fijo'});
    shiftIndex = (shiftIndex + direction + data.shifts.length) % data.shifts.length;
  }
  return map;
}
function rotationMap(endISO) {
  if (data.settings.rotationPattern === 'weekly') return weeklyRotationMap(endISO);
  const map = new Map();
  const anchor = data.settings.anchorFranco;
  if (!anchor || endISO < anchor || !data.shifts.length) return map;
  map.set(anchor, { type: 'franco', note: 'Franco de referencia' });
  let shiftIndex = Math.max(0, data.shifts.findIndex((s) => s.id === data.settings.firstShiftId));
  const rotationStep = data.settings.rotationDirection === 'reverse' ? -1 : 1;
  let cursor = addDays(anchor, 1);
  const workDays = Math.max(1, Math.min(31, Number(data.settings.workDays) || 5));
  const restDays = Math.max(0, Math.min(14, Number(data.settings.restDays) || 0));
  let guard = 0;
  while (cursor <= endISO && guard < 5000) {
    guard += 1;
    const shift = data.shifts[shiftIndex];
    if (!shift) break;
    for (let i = 0; i < workDays; i += 1) {
      map.set(cursor, eventForShift(shift));
      if (i === workDays - 1 && hasWorkAfterMidnight(shift)) map.set(addDays(cursor, 1), { type: 'exit', shiftId: shift.id, note: `Salida ${shift.end}` });
      cursor = addDays(cursor, 1);
    }
    if (hasWorkAfterMidnight(shift)) cursor = addDays(cursor, 1); // la salida no es franco
    for (let i = 0; i < restDays; i += 1) { map.set(cursor, { type: 'descanso', note: 'Descanso previo al franco' }); cursor = addDays(cursor, 1); }
    map.set(cursor, { type: 'franco' });
    cursor = addDays(cursor, 1);
    shiftIndex = (shiftIndex + rotationStep + data.shifts.length) % data.shifts.length;
  }
  return map;
}
function fixedMap(startISO, endISO) {
  const map = new Map(); let cursor = startISO;
  while (cursor <= endISO) {
    const d = dateFromISO(cursor); const rule = data.fixedRules[d.getDay()] || { type: 'none' };
    if (rule.type === 'shift') {
      const shift = shiftById(rule.shiftId);
      if (shift) {
        map.set(cursor, eventForShift(shift));
        const next = addDays(cursor, 1); const nextRule = data.fixedRules[dateFromISO(next).getDay()] || { type: 'none' };
        if (hasWorkAfterMidnight(shift) && nextRule.type === 'none') map.set(next, { type: 'exit', shiftId: shift.id, note: `Salida ${shift.end}` });
      }
    } else if (['franco', 'descanso'].includes(rule.type)) map.set(cursor, { type: rule.type });
    cursor = addDays(cursor, 1);
  }
  return map;
}
function vacationAt(dateISO, excludeId = '') {
  return (data.vacations || []).find((v) => v.id !== excludeId && v.startDate <= dateISO && v.endDate >= dateISO) || null;
}
function vacationEvent(vacation) {
  return { type:'vacation', startDate:vacation.startDate, endDate:vacation.endDate, note:vacation.note || '' };
}
function validISODate(dateISO) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateISO || '') && isoDate(dateFromISO(dateISO)) === dateISO;
}
function nextWorkAfter(endISO, received = null, excludeId = '') {
  if (!validISODate(endISO)) return null;
  const start = addDays(endISO, 1);
  const end = received ? received.endDate : addDays(endISO, 450);
  if (!end || start > end) return null;
  const generated = received ? null : data.mode === 'rotation' ? rotationMap(end) : fixedMap(start, end);
  for (let dateISO = start; dateISO <= end; dateISO = addDays(dateISO, 1)) {
    if (!received && vacationAt(dateISO, excludeId)) continue;
    const event = received ? received.entries?.[dateISO] :
      Object.prototype.hasOwnProperty.call(data.manualEntries, dateISO) ? data.manualEntries[dateISO] : generated.get(dateISO);
    const source = received ? { shifts:received.shifts || [] } : data;
    const segments = eventSegments(event, source);
    if (!segments.length) continue;
    const named = event?.type === 'shift' ? shiftById(event.shiftId, source)?.name : '';
    return { date:dateISO, shift:named || (segments.length > 1 ? 'Jornada con varios tramos' : 'Jornada de trabajo'),
      schedule:segments.map((s) => `${s.start}–${s.end}${s.dayOffset?' (día siguiente)':''}`).join(' · ') };
  }
  return null;
}
function vacationReturnDescription(endISO, received = null, excludeId = '') {
  const following = addDays(endISO, 1);
  const work = nextWorkAfter(endISO, received, excludeId);
  if (!work) return `Licencia hasta el ${formatLongDate(endISO)} (inclusive). Aún no se puede calcular la próxima jornada: revisá los turnos configurados${received ? ' o el período de vigencia del perfil recibido' : ' y el franco de referencia'}.`;
  const rest = work.date === following ? '' : ` Entre el final de las vacaciones y la reincorporación hay días sin jornada asignada.`;
  return `Las vacaciones terminan el ${formatLongDate(endISO)}. Reincorporación: ${formatLongDate(work.date)} · ${work.shift} · ${work.schedule}.${rest}`;
}
function getBaseEvent(dateISO) {
  let generated = null;
  if (data.mode === 'rotation') generated = rotationMap(dateISO).get(dateISO) || null;
  if (data.mode === 'fixed') generated = fixedMap(addDays(dateISO, -1), dateISO).get(dateISO) || null;
  const vacation = vacationAt(dateISO);
  if (vacation) return vacationEvent(vacation);
  if (Object.prototype.hasOwnProperty.call(data.manualEntries,dateISO)) return data.manualEntries[dateISO];
  const prior=data.manualEntries[addDays(dateISO,-1)];
  const spill=prior?.type==='work' ? eventSegments(prior,data).filter(seg=>segmentStart(seg)<1440&&segmentEnd(seg)>1440) : [];
  if (!generated && spill.length) return {type:'exit',note:`Salida ${spill.at(-1).end}`};
  if (generated?.type==='exit' && prior && !spill.length) return null;
  if (generated?.type==='exit' && spill.length) return {...generated,note:`Salida ${spill.at(-1).end}`};
  return generated;
}
function activeReceivedProfile() { return appState.receivedProfiles.find((p) => p.id === appState.activeReceivedProfileId && p.enabled !== false) || null; }
function getDisplayInfo(dateISO) {
  const received = activeReceivedProfile();
  if (received && dateISO >= received.effectiveDate && dateISO <= received.endDate && Object.prototype.hasOwnProperty.call(received.entries || {}, dateISO)) {
    return { event: received.entries[dateISO] || null, source: { shifts: received.shifts || [], colors: { ...DEFAULT_COLORS, ...(received.colors || {}) }, holidays: received.holidays || data.holidays || [], settings: { ...data.settings, hourRules: normalizeHourRules(received.settings?.hourRules) } }, received, isOverlay: true };
  }
  return { event: getBaseEvent(dateISO), source: data, received: null, isOverlay: false };
}
function eventTitle(event, source = data) {
  if (!event) return '';
  if (event.type === 'vacation') return 'VACACIONES';
  if (event.type === 'franco') return 'FRANCO';
  if (event.type === 'descanso') return 'DESCANSO';
  if (event.type === 'exit') return event.note || `Salida ${shiftById(event.shiftId, source)?.end || 'del turno'}`;
  if (event.type === 'shift') { const s = shiftById(event.shiftId, source); return s ? `${s.start}–${s.end}` : 'Turno'; }
  if (event.type === 'work') {
    const segs = Array.isArray(event.segments) ? event.segments : [];
    if (!segs.length) return 'Jornada';
    const first = segs[0];
    return segs.length === 1 ? `${first.start}–${first.end}` : `${segs.length} tramos de trabajo`;
  }
  return 'Actividad';
}
function eventName(event, source = data) {
  if (!event) return 'No hay actividad asignada para este día.';
  if (event.type === 'vacation') return `Vacaciones del ${formatLongDate(event.startDate)} al ${formatLongDate(event.endDate)} (inclusive).`;
  if (event.type === 'franco') return 'Día franco.';
  if (event.type === 'descanso') return 'Día de descanso.';
  if (event.type === 'exit') return `${event.note || `Salida ${shiftById(event.shiftId, source)?.end || ''}`}. Este día no se considera franco.`;
  if (event.type === 'shift') { const s = shiftById(event.shiftId, source); return s ? `${s.name}: ${s.start} a ${s.end}${isOvernight(s) ? ' (finaliza al día siguiente)' : ''}.` : 'Turno de trabajo.'; }
  if (event.type === 'work') {
    const parts = (event.segments || []).map((s, i) => {
      const label = s.kind === 'extra' ? 'Horas extra' : s.kind === 'second' ? 'Doble turno' : 'Jornada';
      return `${label} ${i + 1}: ${s.start}–${s.end} (${formatHours(segmentEnd(s)-segmentStart(s))})${s.dayOffset?' desde el día siguiente':segmentEnd(s)>1440?' hasta el día siguiente':''}`;
    });
    return parts.join(' · ') || 'Jornada de trabajo.';
  }
  return 'Actividad programada.';
}
function eventColor(event, source = data) {
  if (!event) return '';
  const colors = { ...DEFAULT_COLORS, ...(source.colors || {}) };
  if (event.type === 'vacation') return colors.vacation;
  if (event.type === 'franco') return colors.franco;
  if (event.type === 'descanso') return colors.descanso;
  if (event.type === 'exit') return colors.exit;
  if (event.type === 'shift') return shiftById(event.shiftId, source)?.color || colors.normal;
  if (event.type === 'work') {
    const first = (event.segments || [])[0];
    return first?.kind === 'extra' ? colors.extra : first?.kind === 'second' ? colors.second : colors.normal;
  }
  return colors.normal;
}
function hexToRgba(hex, alpha) {
  const clean = String(hex || '#ffffff').replace('#', ''); const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = Number.parseInt(full, 16); if (!Number.isFinite(value)) return `rgba(230,235,250,${alpha})`;
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}
function contrastColor(hex) { const rgba = hexToRgba(hex, 1).match(/\d+/g); if (!rgba) return '#293252'; const [r,g,b] = rgba.map(Number); return (r*299+g*587+b*114)/1000 > 155 ? '#34405f' : '#ffffff'; }
function modeLabel() { return data.mode === 'rotation' ? 'Rotación automática' : data.mode === 'fixed' ? 'Turnos fijos' : 'Carga manual'; }
function renderCalendar() {
  $('#monthTitle').textContent = formatMonth(visibleMonth);
  $('#modeBadge').textContent = activeProfile.name || 'Mi calendario';
  const first = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1, 12);
  const offset = (first.getDay() + 6) % 7; const gridStart = new Date(first); gridStart.setDate(first.getDate() - offset);
  const cells = []; for (let i = 0; i < 42; i += 1) { const d = new Date(gridStart); d.setDate(gridStart.getDate() + i); cells.push(isoDate(d)); }
  const today = isoDate(new Date()); const counts = { shift: 0, work: 0, franco: 0, descanso: 0, vacation: 0, extra: 0 };
  const grid = $('#calendarGrid'); grid.innerHTML = '';
  cells.forEach((dateISO) => {
    const info = getDisplayInfo(dateISO); const event = info.event; const holiday=getHoliday(dateISO,info.source); const date = dateFromISO(dateISO);
    if (sameMonth(date, visibleMonth) && event) {
      if (['shift','work'].includes(event.type)) counts.shift += 1;
      else if (counts[event.type] !== undefined) counts[event.type] += 1;
      if (event.type === 'work' && (event.segments || []).some((s) => s.kind === 'extra' || s.kind === 'second')) counts.extra += 1;
    }
    const cell = document.createElement('button'); cell.type = 'button'; cell.className = 'day-cell';
    if (!sameMonth(date, visibleMonth)) cell.classList.add('outside-month');
    if (dateISO === selectedDate) cell.classList.add('selected'); if (dateISO === today) cell.classList.add('today'); if(holiday) cell.classList.add(holiday.type==='feriado'?'holiday-day':'nonwork-day');
    const carried=continuationLabel(dateISO,info);
    cell.setAttribute('aria-label', `${formatLongDate(dateISO)}. ${event ? eventName(event, info.source) : 'Sin turno cargado'}${carried?' '+carried:''}`);
    const number = document.createElement('span'); number.className = 'day-number'; number.textContent = String(date.getDate()); cell.appendChild(number);
    if (info.received && dateISO === info.received.effectiveDate) {
      const marker = document.createElement('span'); marker.className = 'profile-marker'; marker.textContent = `Perfil ${info.received.name} en vigencia`; cell.appendChild(marker);
    }
    if (event) {
      const label = document.createElement('span'); label.className = 'day-event'; label.textContent = eventTitle(event, info.source);
      const color = eventColor(event, info.source); label.style.backgroundColor = color; label.style.color = contrastColor(color); cell.appendChild(label);
      if (event.note && !['franco','descanso','Franco de referencia'].includes(event.note)) { const note = document.createElement('span'); note.className = 'event-note'; note.textContent = event.note; cell.appendChild(note); }
      cell.style.borderTop = `3px solid ${color}`;
    } else { const empty = document.createElement('span'); empty.className = 'empty-day'; empty.textContent = '—'; cell.appendChild(empty); }
    if(carried){const n=document.createElement('span');n.className='event-note carry-note';n.textContent=carried;cell.appendChild(n);}
    if(holiday){const h=document.createElement('span');h.className=holiday.type==='feriado'?'holiday-chip':'nonwork-chip';h.textContent=holiday.type==='feriado'?'FERIADO':'NO LABORABLE';h.title=holiday.name;cell.appendChild(h);}
    if (data.dayNotes?.[dateISO]) { const dot = document.createElement('span'); dot.className = 'note-dot'; dot.textContent = 'Detalle'; cell.appendChild(dot); }
    cell.addEventListener('click', () => { selectedDate = dateISO; if (!sameMonth(date, visibleMonth)) visibleMonth = new Date(date.getFullYear(), date.getMonth(), 1); renderCalendar(); });
    grid.appendChild(cell);
  });
  renderMonthList();
  applyDisplayPreferences();
  $('#monthSummary').innerHTML = `
    <div class="summary-item"><span>Jornadas</span><strong>${counts.shift}</strong></div>
    <div class="summary-item"><span>Francos</span><strong>${counts.franco}</strong></div>
    <div class="summary-item"><span>Vacaciones</span><strong>${counts.vacation}</strong></div>
    <div class="summary-item"><span>Extras / dobles</span><strong>${counts.extra}</strong></div>`;
  const hours=monthHourMetrics(visibleMonth);
  $('#hoursSummary').innerHTML=`<div class="hours-summary-title">Cómputo de horas del mes <small>(según los horarios y feriados cargados)</small></div><div class="hours-summary-grid"><div class="hours-metric emphasis"><span>Horas nocturnas (21:00–05:00)</span><strong>${formatHours(hours.night)}</strong></div><div class="hours-metric"><span>Días feriados</span><strong>${hours.holidayDays.size}</strong></div><div class="hours-metric"><span>Horas trabajadas en feriados</span><strong>${formatHours(hours.holiday)}</strong></div><div class="hours-metric"><span>Días no laborables</span><strong>${hours.nonLaborableDays.size}</strong></div><div class="hours-metric"><span>Horas en días no laborables</span><strong>${formatHours(hours.nonLaborable)}</strong></div></div><p class="hours-summary-foot">Las horas nocturnas se cuentan por minuto dentro del período configurado (por defecto, de 21:00 a 05:00). Los días feriados se cuentan aunque no haya trabajo asignado; las horas de feriado incluyen únicamente el tiempo efectivamente trabajado. Los días no laborables se muestran por separado.</p>`;
  renderLegend(); renderSelectedDay();
}
function renderMonthList() {
  const list = $('#calendarList');
  list.innerHTML = '';
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const totalDays = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= totalDays; day += 1) {
    const dateISO = isoDate(new Date(year, month, day, 12));
    const info = getDisplayInfo(dateISO);
    const event = info.event;
    const holiday = getHoliday(dateISO, info.source);
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'month-list-item';
    if (dateISO === selectedDate) item.classList.add('selected');
    const date = dateFromISO(dateISO);
    const dateBlock = document.createElement('span');
    dateBlock.className = 'list-date';
    dateBlock.innerHTML = `<strong>${String(day).padStart(2,'0')}</strong><small>${WEEKDAYS[date.getDay()]}</small>`;
    const copy = document.createElement('span');
    copy.className = 'list-copy';
    const title = document.createElement('strong');
    title.className = 'list-event-title';
    title.textContent = event ? eventTitle(event, info.source) : 'Sin asignación';
    const detail = document.createElement('small');
    const note = event?.note && !['Franco de referencia','Descanso previo al franco'].includes(event.note) ? ` · ${event.note}` : '';
    detail.textContent = `${event ? eventName(event, info.source) : 'No hay un turno cargado para este día.'}${note}${continuationLabel(dateISO,info)?' · '+continuationLabel(dateISO,info):''}${data.dayNotes?.[dateISO] ? ` · Observación: ${data.dayNotes[dateISO]}` : ''}`;
    copy.append(title, detail);
    item.append(dateBlock, copy);
    if (event) {
      const color = eventColor(event, info.source);
      item.style.borderLeftColor = color;
    }
    if (holiday) {
      const tag = document.createElement('span');
      tag.className = holiday.type === 'feriado' ? 'holiday-chip list-holiday-chip' : 'nonwork-chip list-holiday-chip';
      tag.textContent = holiday.type === 'feriado' ? 'FERIADO' : 'NO LABORABLE';
      tag.title = holiday.name;
      item.appendChild(tag);
    }
    if (info.received && dateISO === info.received.effectiveDate) {
      const marker = document.createElement('span');
      marker.className = 'profile-marker';
      marker.textContent = 'Nuevo perfil en vigencia';
      item.appendChild(marker);
    }
    item.addEventListener('click', () => { selectedDate = dateISO; renderCalendar(); });
    list.appendChild(item);
  }
}

function renderLegend() {
  const entries = [
    ...data.shifts.map((s) => ({ label: `${s.name} (${s.start}–${s.end})`, color: s.color })),
    { label: 'Jornada', color: data.colors.normal }, { label: 'Horas extra', color: data.colors.extra },
    { label: 'Doble turno', color: data.colors.second }, { label: 'Franco', color: data.colors.franco },
    { label: 'Descanso', color: data.colors.descanso }, { label: 'Vacaciones', color: data.colors.vacation }, { label: 'Salida', color: data.colors.exit }, { label:'Feriado',color:'#f4b7a8' }, { label:'Día no laborable',color:'#e4d9a8' }
  ];
  $('#calendarLegend').innerHTML = entries.map((item) => `<span class="legend-item"><i class="legend-dot" style="background:${safeText(item.color)}"></i>${safeText(item.label)}</span>`).join('');
}
function renderSelectedDay() {
  const info = getDisplayInfo(selectedDate); const event = info.event;
  $('#selectedDateTitle').textContent = formatLongDate(selectedDate);
  let description = eventName(event, info.source);
  const carried=continuationLabel(selectedDate,info);
  if(carried) description += ` ${carried}.`;
  const selectedHoliday=getHoliday(selectedDate,info.source);
  if(selectedHoliday) description += ` ${selectedHoliday.type==='feriado'?'Feriado':'Día no laborable'}: ${selectedHoliday.name}.`;
  if (info.received && selectedDate === info.received.effectiveDate) description = `Perfil ${info.received.name} en vigencia. ${description}`;
  if (event?.note && !['Franco de referencia','Descanso previo al franco'].includes(event.note)) description += ` Aclaración: ${event.note}.`;
  if (info.received?.notes?.[selectedDate]) description += ` Observación del perfil: ${info.received.notes[selectedDate]}.`;
  if (Object.prototype.hasOwnProperty.call(data.manualEntries, selectedDate) && event?.type !== 'vacation') description += ' (Jornada modificada)';
  $('#selectedDescription').textContent = description;
  $('#dayNote').value = data.dayNotes?.[selectedDate] || '';
  const received = Boolean(info.received);
  $('#manageDayButton').textContent = '✎ Modificar jornada';
  $('#manageDayButton').disabled = received || event?.type === 'vacation';
  $('#manageDayButton').title = received ? 'Este turno fue recibido de otro perfil. Podés agregar una observación local.' : event?.type === 'vacation' ? 'Para cambiar las fechas, usá el botón Vacaciones.' : '';
  $('#vacationButton').disabled = received;
  $('#vacationButton').textContent = event?.type === 'vacation' && !received ? '☀ Editar vacaciones' : '☀ Vacaciones';
  $('#vacationButton').title = received ? 'Este perfil recibido es de solo lectura.' : '';
  const vacationDayInfo = $('#vacationDayInfo');
  vacationDayInfo.classList.toggle('hidden', event?.type !== 'vacation');
  vacationDayInfo.textContent = event?.type === 'vacation' ? vacationReturnDescription(event.endDate, info.received) : '';
  $('#receivedDayHint').textContent = received ? `Asignación de ${info.received.name}. Para modificarla, hacé el cambio en el perfil que la generó y compartí una actualización.` : '';
}
function renderSettings() {
  $$('input[name="scheduleMode"]').forEach((r) => { r.checked = r.value === data.mode; });
  $('#rotationSettings').classList.toggle('hidden', data.mode !== 'rotation');
  $('#fixedSettings').classList.toggle('hidden', data.mode !== 'fixed');
  $('#anchorFranco').value = data.settings.anchorFranco || '';
  $('#workDays').value = data.settings.workDays; $('#restDays').value = data.settings.restDays;
  $('#firstShift').innerHTML = data.shifts.map((s) => `<option value="${safeText(s.id)}">${safeText(s.name)} (${safeText(s.start)}–${safeText(s.end)})</option>`).join('');
  $('#firstShift').value = data.settings.firstShiftId || '';
  $('#rotationDirection').value = data.settings.rotationDirection || 'forward';
  const weekly = data.settings.rotationPattern === 'weekly';
  $('#rotationPattern').value = weekly ? 'weekly' : 'legacy';
  $('#fixedFrancoWeekday').value = String(data.settings.fixedFrancoWeekday);
  $('#weeklyFullFranco').value = data.settings.weeklyFullFranco ? 'full' : 'allow-exit';
  $('#weeklyControls').classList.toggle('hidden', !weekly);
  $('#legacyWorkDays').classList.toggle('hidden', weekly);
  $('#legacyRestDays').classList.toggle('hidden', weekly);
  $('#legacyRotationHelp').classList.toggle('hidden', weekly);
  $('#anchorFrancoLabel').textContent = weekly ? 'Fecha de referencia para el primer franco fijo' : 'Fecha del franco de referencia';
  $('#nightStart').value = data.settings.hourRules?.nightStart || DEFAULT_HOUR_RULES.nightStart;
  $('#nightEnd').value = data.settings.hourRules?.nightEnd || DEFAULT_HOUR_RULES.nightEnd;
  renderFixedRules(); renderShiftsEditor(); renderSpecialColors(); renderHolidayList();
}
function ruleValue(rule) { if (!rule || rule.type === 'none') return 'none'; if (['franco','descanso'].includes(rule.type)) return rule.type; if (rule.type === 'shift') return `shift:${rule.shiftId}`; return 'none'; }
function parseRule(value) { if (value.startsWith('shift:')) return { type: 'shift', shiftId: value.slice(6) }; if (['franco','descanso'].includes(value)) return { type: value }; return { type: 'none' }; }
function renderFixedRules() {
  const names = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  $('#fixedRules').innerHTML = names.map((name, day) => {
    const options = ['<option value="none">Sin asignar</option>','<option value="franco">Franco</option>','<option value="descanso">Descanso</option>', ...data.shifts.map((s) => `<option value="shift:${safeText(s.id)}">${safeText(s.name)} · ${safeText(s.start)}–${safeText(s.end)}</option>`)].join('');
    return `<div class="fixed-rule"><label for="fixed-${day}">${name}</label><select id="fixed-${day}" data-fixed-day="${day}">${options}</select></div>`;
  }).join('');
  data.fixedRules.forEach((rule, day) => { const el = $(`#fixed-${day}`); if (el) el.value = ruleValue(rule); });
  $$('[data-fixed-day]').forEach((el) => el.addEventListener('change', () => { data.fixedRules[Number(el.dataset.fixedDay)] = parseRule(el.value); saveData(); renderCalendar(); }));
}
function renderShiftsEditor() {
  $('#shiftsEditor').innerHTML = data.shifts.length ? data.shifts.map((s, i) => `
    <div class="shift-editor-card" data-shift-card="${safeText(s.id)}">
      <label class="field"><span>Nombre del turno</span><input data-shift-field="name" value="${safeText(s.name)}" maxlength="30"></label>
      <label class="field"><span>Desde</span><input data-shift-field="start" type="time" value="${safeText(s.start)}"></label>
      <label class="field"><span>Hasta</span><input data-shift-field="end" type="time" value="${safeText(s.end)}"></label>
      <label class="field"><span>Color</span><input data-shift-field="color" type="color" value="${safeText(s.color)}"></label>
      <div class="move-controls"><button class="mini-button" type="button" data-move="up" aria-label="Mover ${safeText(s.name)} hacia arriba" title="Mover hacia arriba" ${i===0?'disabled':''}>↑</button><button class="mini-button" type="button" data-move="down" aria-label="Mover ${safeText(s.name)} hacia abajo" title="Mover hacia abajo" ${i===data.shifts.length-1?'disabled':''}>↓</button><button class="mini-button delete-shift" type="button" data-delete-shift>×</button></div>
    </div>`).join('') : '<p class="empty-message">Todavía no hay turnos configurados. Podés crear los que necesites con jornadas de 4, 6, 8, 12 horas o cualquier duración.</p>';
  $$('[data-shift-card]').forEach((card) => {
    const id = card.dataset.shiftCard;
    card.querySelectorAll('[data-shift-field]').forEach((input) => input.addEventListener('change', () => { const s = shiftById(id); if (!s) return; s[input.dataset.shiftField] = input.value; saveData(); renderFixedRules(); renderCalendar(); }));
    card.querySelector('[data-move="up"]')?.addEventListener('click', () => moveShift(id, -1));
    card.querySelector('[data-move="down"]')?.addEventListener('click', () => moveShift(id, 1));
    card.querySelector('[data-delete-shift]')?.addEventListener('click', () => deleteShift(id));
  });
}
function refreshShiftDependentControls() { $('#firstShift').innerHTML = data.shifts.map((s) => `<option value="${safeText(s.id)}">${safeText(s.name)} (${safeText(s.start)}–${safeText(s.end)})</option>`).join(''); $('#firstShift').value = data.settings.firstShiftId || ''; renderFixedRules(); renderCalendar(); }
function moveShift(id, direction) { const i=data.shifts.findIndex(s=>s.id===id), j=i+direction; if(i<0||j<0||j>=data.shifts.length)return; [data.shifts[i],data.shifts[j]]=[data.shifts[j],data.shifts[i]]; saveData(); renderSettings(); renderCalendar(); }
function deleteShift(id) {
  if (!confirm('¿Eliminar este turno? Las asignaciones manuales que lo usaban quedarán como jornada manual.')) return;
  const replacement = data.shifts.find((s) => s.id !== id);
  data.shifts = data.shifts.filter((s) => s.id !== id);
  if (data.settings.firstShiftId === id) data.settings.firstShiftId = replacement?.id || '';
  data.fixedRules = data.fixedRules.map((r) => r.type === 'shift' && r.shiftId === id ? { type: 'none' } : r);
  for (const [date, entry] of Object.entries(data.manualEntries)) if (entry?.type === 'shift' && entry.shiftId === id) data.manualEntries[date] = { type: 'work', segments: replacement ? [{ start: replacement.start, end: replacement.end, kind: 'normal' }] : [], note: entry.note || '' };
  saveData(); renderSettings(); renderCalendar(); showToast('Turno eliminado.');
}
function renderSpecialColors() {
  const labels = { franco:'Franco', descanso:'Descanso', vacation:'Vacaciones', exit:'Salida', normal:'Jornada', extra:'Horas extra', second:'Doble turno', profile:'Inicio de perfil' };
  $('#specialColors').innerHTML = Object.entries(labels).map(([k,v]) => `<label class="color-setting"><span>${v}</span><input type="color" data-special-color="${k}" value="${safeText(data.colors[k])}"></label>`).join('');
  $$('[data-special-color]').forEach((input) => input.addEventListener('input', () => { data.colors[input.dataset.specialColor]=input.value; saveData(); renderCalendar(); }));
}
function renderHolidayList() {
  const list=$('#holidayList');
  const holidays=[...(data.holidays||[])].sort((a,b)=>a.date.localeCompare(b.date));
  list.innerHTML=holidays.length?holidays.map((h)=>`<div class="holiday-row"><div><strong>${safeText(h.date)}</strong><span>${safeText(h.name)}</span><small>${h.type==='feriado'?'Feriado':'Día no laborable'}${h.origin==='default-2026'?' · Calendario nacional 2026':''}</small></div><button class="mini-button delete-shift" type="button" data-remove-holiday="${safeText(h.date)}" aria-label="Quitar fecha">×</button></div>`).join(''):'<p class="empty-message">No hay fechas cargadas.</p>';
  $$('[data-remove-holiday]').forEach((button)=>button.addEventListener('click',()=>{const date=button.dataset.removeHoliday;data.holidays=(data.holidays||[]).filter((h)=>h.date!==date);saveData();renderHolidayList();renderCalendar();showToast('Fecha eliminada del calendario.');}));
}
function addHoliday(date,name,type) {
  if(!date||!name.trim())return false;
  const existing=(data.holidays||[]).find((h)=>h.date===date);
  if(existing){existing.name=name.trim();existing.type=type;existing.origin='custom';}
  else data.holidays.push({date,name:name.trim(),type,origin:'custom'});
  data.holidays.sort((a,b)=>a.date.localeCompare(b.date));saveData();renderHolidayList();renderCalendar();return true;
}
function showToast(message) { const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2800); }
function setView(viewId) {
  $$('.tab').forEach((t)=>t.classList.toggle('active',t.dataset.view===viewId));
  ['calendarView','settingsView','profilesView'].forEach((id)=>$('#'+id).classList.toggle('hidden',id!==viewId));
  if(viewId==='settingsView') renderSettings(); if(viewId==='profilesView') renderProfiles();
}
function refreshAll() { saveData(); renderSettings(); renderCalendar(); }


function renderSegmentRow(segment = { start:'08:00', end:'14:00', kind:'normal' }) {
  const row = document.createElement('div'); row.className='segment-row';
  row.priorSegment=segment;
  row.innerHTML = `
    <label class="field"><span>Tipo de tramo</span><select data-seg-kind><option value="normal">Jornada</option><option value="extra">Horas extra</option><option value="second">Doble turno</option></select></label>
    <label class="field" data-seg-time><span>Desde</span><input data-seg-start type="time" value="${safeText(segment.start)}"></label>
    <label class="field" data-seg-time><span>Hasta</span><input data-seg-end type="time" value="${safeText(segment.end)}"></label>
    <label class="field" data-extra-field><span>Horas extra (desde el fin del tramo anterior)</span><select data-extra-hours>${segment.kind==='extra' && !segment.extraHours && !segment.fresh ? '<option value="legacy">Conservar horario anterior</option>' : ''}${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1} ${i===0?'hora':'horas'}</option>`).join('')}</select></label>
    <label class="field" data-double-field><span>Turno ya cargado</span><select data-double-shift></select></label>
    <span class="segment-duration" aria-live="polite"></span>
    <button type="button" class="mini-button delete-shift segment-remove" title="Quitar tramo" aria-label="Quitar tramo">×</button>`;
  row.querySelector('[data-seg-kind]').value = segment.kind || 'normal';
  row.querySelector('[data-extra-hours]').value = String(segment.extraHours || (segment.kind==='extra'&&!segment.fresh?'legacy':1));
  row.doubleChoice=segment.templateShiftId || (segment.kind==='second'&&!segment.fresh?'legacy':'');
  row.querySelector('[data-double-shift]').addEventListener('change', (e)=>{row.doubleChoice=e.target.value; refreshSegmentPreview();});
  row.querySelectorAll('[data-seg-start],[data-seg-end],[data-seg-kind],[data-extra-hours]').forEach((el) => el.addEventListener('input', refreshSegmentPreview));
  row.querySelector('.segment-remove').addEventListener('click',()=>{if($('#segmentsContainer').children.length>1){row.remove();refreshSegmentPreview();}});
  return row;
}
function segmentStart(seg) { return (Math.max(0,Math.trunc(Number(seg?.dayOffset)||0))*1440) + timeMinutes(seg.start); }
function segmentEnd(seg) { return segmentStart(seg)+Math.round(durationHours(seg.start,seg.end)*60); }
function makeTimedSegment(kind, from, to, metadata={}) {
  return {kind,start:minutesToTime(from),end:minutesToTime(to),dayOffset:Math.floor(from/1440),...metadata};
}
function refreshSegmentPreview() {
  const dateISO=$('#eventDate').value;
  const segments=[];
  let error='';
  const rows=$$('#segmentsContainer .segment-row');
  rows.forEach((row,index)=>{
    const kind=row.querySelector('[data-seg-kind]').value;
    const extra=row.querySelector('[data-extra-hours]');
    const double=row.querySelector('[data-double-shift]');
    const start=row.querySelector('[data-seg-start]').value;
    const end=row.querySelector('[data-seg-end]').value;
    const prev=segments[segments.length-1];
    const prior=row.priorSegment;
    const original=kind===prior.kind && (kind==='extra'?extra.value==='legacy':kind==='second'&&row.doubleChoice==='legacy');
    row.querySelectorAll('[data-seg-time]').forEach(el=>el.hidden=kind!=='normal');
    row.querySelector('[data-extra-field]').hidden=kind!=='extra';
    row.querySelector('[data-double-field]').hidden=kind!=='second';
    let seg=null, issue='';
    if(kind==='normal') {
      if(!start||!end) issue='Completá Desde y Hasta.';
      else seg={kind,start,end,dayOffset:0};
    } else if(!prev) {
      issue='Primero cargá la jornada base.';
    } else if(kind==='extra'){
      const n=Number(extra.value), from=segmentEnd(prev);
      if(original) seg={...prior};
      else if(Number.isInteger(n)&&n>=1&&n<=12) seg=makeTimedSegment(kind,from,from+n*60,{extraHours:n});
      else issue='Elegí entre 1 y 12 horas extra.';
    } else {
      const base=segments[0];
      const opts=data.shifts.filter(sh=>sh.id===row.doubleChoice || !(base && sh.start===base.start && sh.end===base.end));
      double.replaceChildren(new Option(opts.length?'Elegí un turno':'No hay otro turno cargado',''));
      if(prior.kind==='second'&&!prior.fresh) double.add(new Option('Conservar horario anterior','legacy'));
      for(const sh of opts) double.add(new Option(`${sh.name} · ${sh.start}–${sh.end}`,sh.id));
      if(!opts.some(sh=>sh.id===row.doubleChoice) && row.doubleChoice!=='legacy' && prior.kind==='second'&&!prior.fresh) row.doubleChoice='legacy';
      double.value=row.doubleChoice;
      const sh=opts.find(v=>v.id===row.doubleChoice);
      if(sh) {
        const prevEnd=segmentEnd(prev);
        let from=timeMinutes(sh.start);
        // Si el turno empieza después de medianoche y el anterior ya pasó de día,
        // conservamos la fecha real en vez de volver a la fecha inicial.
        if(from<segmentStart(prev) || (prevEnd>=1440 && from<prevEnd)) from+=1440;
        const to=from+Math.round(durationHours(sh.start,sh.end)*60);
        seg=makeTimedSegment(kind,from,to,{templateShiftId:sh.id});
      } else if(row.doubleChoice==='legacy' && prior.kind==='second'&&!prior.fresh) seg={...prior};
      else issue='Elegí uno de los otros turnos cargados.';
    }
    if(seg&&!original) {
      const from=segmentStart(seg), to=segmentEnd(seg);
      if(from>=2880 || to>2880) issue='El tramo supera el día siguiente; cargalo en su fecha correspondiente.';
      else if(kind==='second' && prev && from<segmentEnd(prev)) issue='Ese doble turno se superpone con la jornada anterior.';
      else if(segments.some(other=>from<segmentEnd(other)&&to>segmentStart(other))) issue='Este tramo se superpone con otro de la misma jornada.';
    }
    if(issue) error ||= `Tramo ${index+1}: ${issue}`;
    if(seg&&!issue) segments.push(seg);
    const stamp=seg ? `${seg.start}–${seg.end} · ${formatHours(segmentEnd(seg)-segmentStart(seg))}` : '';
    const into=seg && segmentEnd(seg)>1440 && dateISO ? ` · continúa el ${formatLongDate(addDays(dateISO,1))}` : '';
    const at=seg && segmentEnd(seg)===1440 && dateISO ? ' · termina a medianoche, sin horas al día siguiente' : '';
    row.querySelector('.segment-duration').textContent=issue || stamp+into+at;
  });
  const nextMsg=$('#nextDayPreview');
  const continuations=segments.filter(seg=>segmentEnd(seg)>1440);
  nextMsg.textContent=continuations.length && dateISO ? `El ${formatLongDate(addDays(dateISO,1))} se mostrará la continuación. No se reemplazará la jornada ni el franco de ese día.` : '';
  if(continuations.length && dateISO) {
    const nextInfo=getDisplayInfo(addDays(dateISO,1));
    const nextSegments=eventSegments(nextInfo.event,nextInfo.source);
    if (continuations.some(c=>nextSegments.some(seg=>Math.max(1440,segmentStart(c))<1440+segmentEnd(seg)&&segmentEnd(c)>1440+segmentStart(seg)))) {
      nextMsg.textContent += ' Atención: hay superposición con un turno del día siguiente.';
    }
  }
  nextMsg.hidden=!nextMsg.textContent;
  return {segments,error};
}
function continuationLabel(dateISO, info = getDisplayInfo(dateISO)) {
  const previous=getDisplayInfo(addDays(dateISO,-1));
  if(previous.received!==info.received) return ''; // No cruza calendarios distintos.
  const overnight=eventSegments(previous.event,previous.source).filter(seg=>segmentEnd(seg)>1440);
  const labels=[];
  const extras=overnight.filter(seg=>seg.kind==='extra');
  for(const seg of extras) labels.push(`Horas extra del día anterior: ${minutesToTime(Math.max(1440,segmentStart(seg)))}–${seg.end}`);
  for(const seg of overnight.filter(seg=>seg.kind==='second')) labels.push(`Doble turno del día anterior: ${minutesToTime(Math.max(1440,segmentStart(seg)))}–${seg.end}`);
  const regular=overnight.filter(seg=>!['extra','second'].includes(seg.kind) && segmentStart(seg)<1440);
  if(regular.length && (info.event?.type!=='exit' || extras.length)) labels.unshift(`Salida ${regular.at(-1).end} del turno anterior`);
  for(const seg of overnight.filter(seg=>seg.kind==='normal'&&segmentStart(seg)>=1440)) labels.push(`Tramo del día anterior: ${seg.start}–${seg.end}`);
  return labels.join(' · ');
}
function fillSegmentEditor(segments) { const box=$('#segmentsContainer'); box.innerHTML=''; (segments?.length?segments:[{start:'08:00',end:'14:00',kind:'normal'}]).forEach((s)=>box.appendChild(renderSegmentRow(s))); }
function updateEventTypeFields() { $('#eventShiftFields').classList.toggle('hidden',$('#eventType').value!=='work'); if($('#eventType').value==='work') refreshSegmentPreview(); }
function openEventDialog(dateISO=selectedDate) {
  dialogEditingDate=dateISO; const info=getDisplayInfo(dateISO); const current=info.event; const isManual=Object.prototype.hasOwnProperty.call(data.manualEntries,dateISO);
  if (current?.type === 'vacation') { openVacationDialog(dateISO); return; }
  $('#dialogTitle').textContent='Modificar jornada';
  $('#eventDate').value=dateISO; $('#eventNote').value=isManual?(current?.note||''):'';
  const type=current?.type==='shift'?'work':current?.type||'work'; $('#eventType').value=['work','franco','descanso','exit'].includes(type)?type:'work';
  let segments=[];
  if(current?.type==='shift') { const s=shiftById(current.shiftId,info.source); if(s)segments=[{start:s.start,end:s.end,kind:'normal'}]; }
  else if(current?.type==='work') segments=current.segments||[];
  fillSegmentEditor(segments); updateEventTypeFields();
  refreshSegmentPreview();
  $('#deleteManualButton').hidden=!isManual;
  $('#eventDialog').showModal();
}
function closeEventDialog(){ $('#eventDialog').close(); }
function submitEvent(event) {
  event.preventDefault(); const dateISO=$('#eventDate').value; if(!dateISO){showToast('Elegí una fecha.');return;}
  if (vacationAt(dateISO)) { showToast('Ese día está de vacaciones. Editá el período desde Vacaciones.'); return; }
  const type=$('#eventType').value; const entry={type,note:$('#eventNote').value.trim()};
  if(type==='work') {
    const draft=refreshSegmentPreview();
    if(draft.error||!draft.segments.length){$('#nextDayPreview').textContent=draft.error||'Cargá una jornada.';$('#nextDayPreview').hidden=false;return;}
    entry.segments=draft.segments;
  }
  if(type==='exit') { const shift=data.shifts[0]; if(shift)entry.shiftId=shift.id; if(!entry.note)entry.note='Salida de turno'; }
  const next=addDays(dateISO,1); if(data.manualEntries[next]?.autoGeneratedFrom===dateISO)delete data.manualEntries[next];
  data.manualEntries[dateISO]=entry;
  selectedDate=dateISO; const d=dateFromISO(dateISO); visibleMonth=new Date(d.getFullYear(),d.getMonth(),1);
  closeEventDialog(); saveData(); renderCalendar(); showToast('Jornada guardada.');
}
function deleteManualEntry() {
  const dateISO=$('#eventDate').value; delete data.manualEntries[dateISO]; const next=addDays(dateISO,1); if(data.manualEntries[next]?.autoGeneratedFrom===dateISO)delete data.manualEntries[next];
  closeEventDialog(); saveData(); renderCalendar(); showToast('Se restableció la jornada de la planificación.');
}
function openVacationDialog(dateISO = selectedDate) {
  const info = getDisplayInfo(dateISO);
  if (info.received) { showToast('Este perfil recibido es de solo lectura.'); return; }
  const existing = vacationAt(dateISO);
  vacationEditingId = existing?.id || null;
  $('#vacationTitle').textContent = existing ? 'Editar vacaciones' : 'Programar vacaciones';
  $('#vacationFrom').value = existing?.startDate || dateISO;
  $('#vacationTo').value = existing?.endDate || dateISO;
  $('#vacationNote').value = existing?.note || '';
  $('#deleteVacationButton').hidden = !existing;
  updateVacationPreview();
  $('#vacationDialog').showModal();
}
function closeVacationDialog() { $('#vacationDialog').close(); vacationEditingId = null; }
function updateVacationPreview() {
  const start = $('#vacationFrom').value, end = $('#vacationTo').value, preview = $('#vacationReturnPreview');
  if (!validISODate(start) || !validISODate(end)) { preview.textContent = 'Elegí las fechas de inicio y finalización.'; return; }
  if (start > end) { preview.textContent = 'La fecha de finalización no puede ser anterior a la de inicio.'; return; }
  const conflict = (data.vacations || []).some((v) => v.id !== vacationEditingId && v.startDate <= end && v.endDate >= start);
  if (conflict) { preview.textContent = 'Este período se superpone con otras vacaciones. Modificá las fechas.'; return; }
  preview.textContent = vacationReturnDescription(end, null, vacationEditingId);
}
function saveVacation(event) {
  event.preventDefault();
  const startDate = $('#vacationFrom').value, endDate = $('#vacationTo').value;
  if (!validISODate(startDate) || !validISODate(endDate) || startDate > endDate) { showToast('Revisá las fechas de las vacaciones.'); return; }
  if ((data.vacations || []).some((v) => v.id !== vacationEditingId && v.startDate <= endDate && v.endDate >= startDate)) { showToast('Las vacaciones se superponen con otro período.'); return; }
  const value = {id: vacationEditingId || uid('vacation'), startDate, endDate, note:$('#vacationNote').value.trim()};
  if (!Array.isArray(data.vacations)) data.vacations = [];
  const index = data.vacations.findIndex((v) => v.id === value.id);
  if (index >= 0) data.vacations[index] = value; else data.vacations.push(value);
  data.vacations.sort((a,b) => a.startDate.localeCompare(b.startDate));
  selectedDate = startDate;
  const when = dateFromISO(startDate); visibleMonth = new Date(when.getFullYear(),when.getMonth(),1);
  closeVacationDialog(); saveData(); renderCalendar(); showToast('Vacaciones guardadas.');
}
function deleteVacation() {
  if (!vacationEditingId) return;
  if (!confirm('¿Eliminar este período de vacaciones? Se recuperarán los turnos de la planificación.')) return;
  data.vacations = (data.vacations || []).filter((v) => v.id !== vacationEditingId);
  closeVacationDialog(); saveData(); renderCalendar(); showToast('Vacaciones eliminadas.');
}
function saveDayNote() {
  const value=$('#dayNote').value.trim(); if(value)data.dayNotes[selectedDate]=value; else delete data.dayNotes[selectedDate];
  saveData(); renderCalendar(); showToast('Detalle del día guardado.');
}
function exportBackup() {
  saveData(); const payload={kind:'mis-turnos-backup',...appState,exportedAt:new Date().toISOString(),app:'Mis Turnos'};
  downloadJSON(payload,`respaldo-mis-turnos-${isoDate(new Date())}.json`); showToast('Respaldo exportado.');
}
function downloadJSON(payload, filename) {
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function importBackup(file) {
  if(!file)return;
  try {
    const parsed=JSON.parse(await file.text());
    if(parsed.kind==='mis-turnos-backup' && Array.isArray(parsed.profiles)) {
      appState={version:2,activeProfileId:parsed.activeProfileId||parsed.profiles[0]?.id,profiles:parsed.profiles.map((p)=>({...p,planner:normalizePlanner(p.planner,p.name)})),receivedProfiles:Array.isArray(parsed.receivedProfiles)?parsed.receivedProfiles:[],activeReceivedProfileId:parsed.activeReceivedProfileId||''};
      activeProfileId=appState.activeProfileId; activeProfile=appState.profiles.find((p)=>p.id===activeProfileId)||appState.profiles[0]; data=clone(activeProfile.planner);
    } else if(Array.isArray(parsed.shifts)&&parsed.settings) { data=normalizePlanner(parsed,'Mi calendario'); activeProfile.planner=clone(data); }
    else throw new Error('Formato');
    safeStorageSet(STORAGE_KEY,JSON.stringify(appState)); renderEverything(); showToast('Respaldo importado.');
  }catch(error){showToast('No se pudo importar: el respaldo no tiene un formato reconocido.');}
  finally{$('#importFile').value='';}
}

// Perfiles de planificación locales (un espacio independiente por empleado).
function switchPlannerProfile(id) {
  saveData(); const target=appState.profiles.find((p)=>p.id===id); if(!target)return;
  activeProfileId=id; appState.activeProfileId=id; activeProfile=target; data=clone(normalizePlanner(target.planner,target.name));
  saveData(); renderEverything(); setView('calendarView'); showToast(`Perfil ${target.name} abierto.`);
}
function renderProfiles() {
  const list=$('#localProfiles');
  list.innerHTML=appState.profiles.map((p)=>`<div class="profile-row"><div class="profile-row-copy"><strong>${safeText(p.name)}</strong><small>${p.id===activeProfileId?'En edición':'Perfil independiente'}</small></div><div class="profile-row-actions"><button type="button" class="soft-button" data-open-profile="${safeText(p.id)}">${p.id===activeProfileId?'Abierto':'Abrir'}</button>${p.id!=='personal'?`<button type="button" class="soft-button danger-outline" data-remove-profile="${safeText(p.id)}">Eliminar</button>`:''}</div></div>`).join('');
  $$('[data-open-profile]').forEach((b)=>b.addEventListener('click',()=>switchPlannerProfile(b.dataset.openProfile)));
  $$('[data-remove-profile]').forEach((b)=>b.addEventListener('click',()=>removeLocalProfile(b.dataset.removeProfile)));
  renderReceivedProfiles();
  $('#currentProfileName').textContent=activeProfile.name;
  if (!$('#shareEmployee').value) $('#shareEmployee').value=activeProfile.name;
}
function renderReceivedProfiles() {
  const received=$('#receivedProfiles');
  received.innerHTML=appState.receivedProfiles.length?appState.receivedProfiles.map((p)=>`<div class="profile-row"><div class="profile-row-copy"><strong>${safeText(p.name)}</strong><small>${safeText(p.employeeName||'Empleado')} · Vigencia desde ${safeText(p.effectiveDate)} hasta ${safeText(p.endDate)}</small></div><div class="profile-row-actions"><button type="button" class="${p.id===appState.activeReceivedProfileId?'primary-button':'soft-button'}" data-activate-received="${safeText(p.id)}">${p.id===appState.activeReceivedProfileId?'Visible en calendario':'Mostrar'}</button><button type="button" class="soft-button danger-outline" data-delete-received="${safeText(p.id)}">Quitar</button></div></div>`).join(''):'<p class="empty-message">Todavía no recibiste perfiles compartidos.</p>';
  $$('[data-activate-received]').forEach((b)=>b.addEventListener('click',()=>{appState.activeReceivedProfileId=b.dataset.activateReceived; safeStorageSet(STORAGE_KEY,JSON.stringify(appState)); renderReceivedProfiles(); renderCalendar(); showToast('Perfil recibido visible en el calendario.');}));
  $$('[data-delete-received]').forEach((b)=>b.addEventListener('click',()=>{const id=b.dataset.deleteReceived;appState.receivedProfiles=appState.receivedProfiles.filter((p)=>p.id!==id);if(appState.activeReceivedProfileId===id)appState.activeReceivedProfileId='';safeStorageSet(STORAGE_KEY,JSON.stringify(appState));renderReceivedProfiles();renderCalendar();showToast('Perfil recibido quitado.');}));
}
function removeLocalProfile(id) {
  if(appState.profiles.length<=1){showToast('Debe quedar al menos un perfil.');return;}
  const target=appState.profiles.find((p)=>p.id===id); if(!target)return;
  if(!confirm(`¿Eliminar el perfil ${target.name}? Se borrará su planificación local.`))return;
  appState.profiles=appState.profiles.filter((p)=>p.id!==id);
  if(activeProfileId===id){activeProfileId=appState.profiles[0].id;activeProfile=appState.profiles[0];data=clone(activeProfile.planner);appState.activeProfileId=activeProfileId;}
  safeStorageSet(STORAGE_KEY,JSON.stringify(appState));renderEverything();renderProfiles();showToast('Perfil eliminado.');
}
function createLocalProfile(name) {
  const p={id:uid('profile'),name:name.trim(),planner:emptyPlanner(name.trim())};
  appState.profiles.push(p); switchPlannerProfile(p.id);
}
function buildSharePackage() {
  const effective=$('#shareEffective').value, end=$('#shareTo').value;
  if(!effective||!end||effective>end){showToast('Revisá la fecha de vigencia y la fecha final.');return null;}
  const employee=$('#shareEmployee').value.trim() || activeProfile.name;
  const map=new Map();
  if(data.mode==='rotation')rotationMap(end).forEach((event,date)=>map.set(date,event));
  if(data.mode==='fixed')fixedMap(addDays(effective,-1),end).forEach((event,date)=>map.set(date,event));
  for(const [date,event] of Object.entries(data.manualEntries))if(date>=effective&&date<=end)map.set(date,event);
  for (const vacation of data.vacations || []) {
    for (let date = vacation.startDate > effective ? vacation.startDate : effective; date <= vacation.endDate && date <= end; date = addDays(date,1)) map.set(date, vacationEvent(vacation));
  }
  const entries={}; const notes={};
  for(let date=effective;date<=end;date=addDays(date,1)) { entries[date]=cloneEntry(map.get(date)||null); if(data.dayNotes[date])notes[date]=data.dayNotes[date]; }
  return {kind:'mis-turnos-profile',version:1,id:uid('shared'),name:employee,employeeName:employee,effectiveDate:effective,startDate:effective,endDate:end,entries,notes,shifts:clone(data.shifts),colors:clone(data.colors),holidays:clone(data.holidays),settings:clone(data.settings),createdAt:new Date().toISOString(),senderProfile:activeProfile.name};
}
async function shareCurrentProfile() {
  const pkg=buildSharePackage();if(!pkg)return;
  const safeName=(pkg.employeeName||pkg.name).toLowerCase().replace(/[^a-z0-9áéíóúñ_-]+/gi,'-');
  const file=new File([JSON.stringify(pkg,null,2)],`turnos-${safeName}.turnos.json`,{type:'application/json'});
  try {
    if(navigator.canShare && navigator.canShare({files:[file]})) await navigator.share({files:[file],title:`Turnos de ${pkg.employeeName}`,text:`Planificación de turnos. Vigencia desde ${pkg.effectiveDate}. Abrí Mis Turnos e importá este archivo.`});
    else {downloadJSON(pkg,file.name);showToast('Archivo preparado. Adjuntalo en WhatsApp.');}
  } catch(error) { if(error.name!=='AbortError'){downloadJSON(pkg,file.name);showToast('Archivo descargado para compartir.');} }
}
async function importSharedProfile(file) {
  if(!file)return;
  try {
    const p=JSON.parse(await file.text());
    if(p.kind!=='mis-turnos-profile'||!p.effectiveDate||!p.endDate||!p.entries||typeof p.entries!=='object')throw new Error('Formato');
    const id=uid('received');
    appState.receivedProfiles.push({...p,id,enabled:true});appState.activeReceivedProfileId=id;
    safeStorageSet(STORAGE_KEY,JSON.stringify(appState));renderProfiles();renderReceivedProfiles();renderCalendar();showToast(`Perfil ${p.name||''} importado. Se activa desde ${p.effectiveDate}.`);
  }catch(error){console.error('Error al importar perfil:',error);showToast('No se pudo importar. Seleccioná un archivo .turnos.json válido.');}
  finally{$('#importProfileFile').value='';}
}
function renderEverything(){renderSettings();renderCalendar();renderProfiles();}

// Navegación y formularios.
$$('.tab').forEach((tab)=>tab.addEventListener('click',()=>setView(tab.dataset.view)));
$('#prevMonth').addEventListener('click',()=>{visibleMonth=new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()-1,1);renderCalendar();});
$('#nextMonth').addEventListener('click',()=>{visibleMonth=new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()+1,1);renderCalendar();});
$('#calendarGridView').addEventListener('click',()=>{uiPreferences.calendarMode='grid';saveUiPreferences();applyDisplayPreferences();});
$('#calendarListView').addEventListener('click',()=>{uiPreferences.calendarMode='list';saveUiPreferences();applyDisplayPreferences();});
$('#largeInterfaceToggle').addEventListener('click',()=>{uiPreferences.largeInterface=!uiPreferences.largeInterface;saveUiPreferences();applyDisplayPreferences();});

$('#todayButton').addEventListener('click',()=>{const d=new Date();visibleMonth=new Date(d.getFullYear(),d.getMonth(),1);selectedDate=isoDate(d);renderCalendar();});
$('#manageDayButton').addEventListener('click',()=>openEventDialog(selectedDate));
$('#vacationButton').addEventListener('click',()=>openVacationDialog(selectedDate));
$('#vacationForm').addEventListener('submit',saveVacation);
['vacationFrom','vacationTo'].forEach((id)=>$('#'+id).addEventListener('change',updateVacationPreview));
$('#closeVacationDialog').addEventListener('click',closeVacationDialog);
$('#cancelVacationDialog').addEventListener('click',closeVacationDialog);
$('#deleteVacationButton').addEventListener('click',deleteVacation);
$('#closeDialog').addEventListener('click',closeEventDialog);$('#cancelDialog').addEventListener('click',closeEventDialog);
$('#eventForm').addEventListener('submit',submitEvent);$('#eventType').addEventListener('change',updateEventTypeFields);
function addEnhancedSegment(kind) {
  $('#segmentsContainer').appendChild(renderSegmentRow({start:'',end:'',kind,fresh:true}));
  refreshSegmentPreview();
}
$('#addSegmentButton').addEventListener('click',()=>addEnhancedSegment('extra'));
$('#addDoubleButton').addEventListener('click',()=>addEnhancedSegment('second'));
$('#eventDate').addEventListener('change',refreshSegmentPreview);
$('#deleteManualButton').addEventListener('click',deleteManualEntry);
$('#saveDayNoteButton').addEventListener('click',saveDayNote);
$('#dayNote').addEventListener('keydown',(e)=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter')saveDayNote();});
$('#addShiftForm').addEventListener('submit',(event)=>{
  event.preventDefault();const name=$('#newShiftName').value.trim(),start=$('#newShiftStart').value,end=$('#newShiftEnd').value;if(!name||!start||!end)return;
  const id=uid('shift');data.shifts.push({id,name,start,end,color:$('#newShiftColor').value});if(!data.settings.firstShiftId)data.settings.firstShiftId=id;
  $('#newShiftName').value='';saveData();renderSettings();renderCalendar();showToast('Turno agregado.');
});
$$('input[name="scheduleMode"]').forEach((radio)=>radio.addEventListener('change',()=>{if(!radio.checked)return;data.mode=radio.value;saveData();renderSettings();renderCalendar();}));
$('#anchorFranco').addEventListener('change',()=>{data.settings.anchorFranco=$('#anchorFranco').value;refreshAll();});
$('#firstShift').addEventListener('change',()=>{data.settings.firstShiftId=$('#firstShift').value;refreshAll();});
$('#rotationDirection').addEventListener('change',()=>{data.settings.rotationDirection=$('#rotationDirection').value==='reverse'?'reverse':'forward';refreshAll();});
$('#rotationPattern').addEventListener('change',()=>{data.settings.rotationPattern=$('#rotationPattern').value==='weekly'?'weekly':'legacy';refreshAll();});
$('#fixedFrancoWeekday').addEventListener('change',()=>{data.settings.fixedFrancoWeekday=Number($('#fixedFrancoWeekday').value);refreshAll();});
$('#weeklyFullFranco').addEventListener('change',()=>{data.settings.weeklyFullFranco=$('#weeklyFullFranco').value==='full';refreshAll();});
$('#workDays').addEventListener('change',()=>{data.settings.workDays=Math.max(1,Math.min(31,Number($('#workDays').value)||5));refreshAll();});
$('#restDays').addEventListener('change',()=>{data.settings.restDays=Math.max(0,Math.min(14,Number($('#restDays').value)||0));refreshAll();});
['nightStart','nightEnd'].forEach((id)=>$('#'+id).addEventListener('change',()=>{data.settings.hourRules=normalizeHourRules({...data.settings.hourRules,[id]:$('#'+id).value});saveData();renderCalendar();}));
$('#holidayForm').addEventListener('submit',(event)=>{event.preventDefault();const ok=addHoliday($('#holidayDate').value,$('#holidayName').value,$('#holidayType').value);if(ok){$('#holidayName').value='';showToast('Fecha agregada al calendario.');}});
$('#exportButton').addEventListener('click',exportBackup);$('#importFile').addEventListener('change',(e)=>importBackup(e.target.files?.[0]));
$('#createProfileForm').addEventListener('submit',(e)=>{e.preventDefault();const name=$('#newProfileName').value.trim();if(!name)return;if(appState.profiles.some((p)=>p.name.toLowerCase()===name.toLowerCase())){showToast('Ya existe un perfil con ese nombre.');return;}$('#newProfileName').value='';createLocalProfile(name);});
$('#shareProfileButton').addEventListener('click',shareCurrentProfile);
$('#importProfileFile').addEventListener('change',(e)=>importSharedProfile(e.target.files?.[0]));
$('#exportProfileBackup').addEventListener('click',()=>{saveData();const profile=appState.profiles.find((p)=>p.id===activeProfileId);downloadJSON({kind:'mis-turnos-planner',version:1,profileName:profile.name,planner:clone(data)},`perfil-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}.json`);showToast('Perfil exportado.');});

// Modo oscuro persistente (independiente de los perfiles).
const THEME_KEY='mis-turnos-theme-v1';
function applyTheme(theme){const dark=theme==='dark';document.body.classList.toggle('dark-mode',dark);const btn=$('#themeToggle');if(btn){btn.textContent=dark?'☀ Modo claro':'☾ Modo oscuro';btn.setAttribute('aria-pressed',String(dark));}const meta=$('#themeColorMeta');if(meta)meta.setAttribute('content',dark?'#111827':'#202b57');}
applyTheme(safeStorageGet(THEME_KEY)||'light');
applyDisplayPreferences();
$('#themeToggle').addEventListener('click',()=>{const dark=!document.body.classList.contains('dark-mode');const theme=dark?'dark':'light';safeStorageSet(THEME_KEY,theme);applyTheme(theme);});

// PWA instalación/actualización.
window.addEventListener('beforeinstallprompt',(event)=>{event.preventDefault();installPrompt=event;$('#installButton').hidden=false;});
$('#installButton').addEventListener('click',async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('#installButton').hidden=true;});
window.addEventListener('appinstalled',()=>showToast('Aplicación instalada.'));
if('serviceWorker'in navigator&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then((reg)=>reg.update()).catch((e)=>console.warn('No se pudo registrar el service worker:',e)));
}
renderEverything();
