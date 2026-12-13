(function () {
'use strict';
const KEY = 'sintala-workspace-v1';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const clone = value => JSON.parse(JSON.stringify(value));
function validateModel(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || input.version !== 1) { throw new Error('This is not a compatible SINTALA backup (version 1 is required).'); }
  if (!Array.isArray(input.students) || !input.students.length || !Array.isArray(input.classes) || !input.classes.length) {
    throw new Error('The backup must contain at least one student and one class record.');
  }
  const candidate = clone(input);
  const arrayFields = ['teachers', 'appointments', 'interventions', 'notifications', 'activity'];
  arrayFields.forEach(field => {
    if (candidate[field] === undefined) candidate[field] = [];
    if (!Array.isArray(candidate[field])) throw new Error(`The backup contains an invalid ${field} collection.`);
  });
  if (!candidate.profiles || typeof candidate.profiles !== 'object' || Array.isArray(candidate.profiles) || !candidate.profiles.teacher || typeof candidate.profiles.teacher !== 'object') {
    throw new Error('The backup is missing a valid faculty profile.');
  }
  candidate.gradeStates = candidate.gradeStates && typeof candidate.gradeStates === 'object' && !Array.isArray(candidate.gradeStates) ? candidate.gradeStates : {};
  candidate.thresholds = candidate.thresholds && typeof candidate.thresholds === 'object' && !Array.isArray(candidate.thresholds) ? candidate.thresholds : { failingPercent: 75, atRiskGradePoint: 3 };
  candidate.settings = candidate.settings && typeof candidate.settings === 'object' && !Array.isArray(candidate.settings) ? candidate.settings : {};
  candidate.availability = candidate.availability && typeof candidate.availability === 'object' && !Array.isArray(candidate.availability) ? candidate.availability : { teacherId: 'TCH-0001', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', slotMinutes: 30 };
  const failingPercent = Number(candidate.thresholds.failingPercent ?? 75);
  const atRiskGradePoint = Number(candidate.thresholds.atRiskGradePoint ?? 3);
  if (!Number.isFinite(failingPercent) || failingPercent < 0 || failingPercent > 100 || !Number.isFinite(atRiskGradePoint) || atRiskGradePoint < 1 || atRiskGradePoint > 5) {
    throw new Error('The backup contains invalid academic monitoring thresholds.');
  }
  candidate.thresholds = { failingPercent, atRiskGradePoint };
  const clock = value => typeof value === 'string' && TIME_PATTERN.test(value);
  const days = candidate.availability.days;
  const slotMinutes = Number(candidate.availability.slotMinutes || 30);
  if (!Array.isArray(days) || !days.length || days.some(day => !Number.isInteger(day) || day < 0 || day > 6) || new Set(days).size !== days.length || !clock(candidate.availability.start) || !clock(candidate.availability.end) || candidate.availability.start >= candidate.availability.end || !Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 240) {
    throw new Error('The backup contains invalid faculty consultation availability.');
  }
  candidate.availability = { ...candidate.availability, days, slotMinutes };
  const studentIds = new Set();
  for (const student of candidate.students) {
    if (!student || typeof student.id !== 'string' || !student.id.trim() || studentIds.has(student.id)) { throw new Error('The backup contains a missing or duplicate student identifier.'); }
    studentIds.add(student.id);
    if (student.semesters === undefined) student.semesters = [];
    if (!Array.isArray(student.semesters)) throw new Error(`The academic history for ${student.id} is invalid.`);
    for (const semester of student.semesters) {
      if (!semester || !Array.isArray(semester.subjects)) throw new Error(`A semester record for ${student.id} is invalid.`);
      for (const subject of semester.subjects) {
        if (!subject || typeof subject.code !== 'string' || !subject.code.trim()) throw new Error(`A subject record for ${student.id} is invalid.`);
        if (subject.parts === undefined) subject.parts = [];
        if (!Array.isArray(subject.parts)) throw new Error(`Assessment details for ${subject.code} are invalid.`);
        if (subject.parts.some(part => !Array.isArray(part) || part.length < 3 || !Number.isFinite(Number(part[1])) || Number(part[1]) < 0 || (part[2] !== null && part[2] !== '' && part[2] !== undefined && (!Number.isFinite(Number(part[2])) || Number(part[2]) < 0 || Number(part[2]) > 100)))) {
          throw new Error(`Assessment values for ${subject.code} are invalid.`);
        }
      }
    }
  }
  const classIds = new Set();
  for (const classRecord of candidate.classes) {
    if (!classRecord || typeof classRecord.id !== 'string' || !classRecord.id.trim() || classIds.has(classRecord.id)) { throw new Error('The backup contains a missing or duplicate class identifier.'); }
    classIds.add(classRecord.id);
    if (!Array.isArray(classRecord.assessments) || !classRecord.assessments.length || !classRecord.grades || typeof classRecord.grades !== 'object' || Array.isArray(classRecord.grades)) {
      throw new Error(`The grade structure for ${classRecord.id} is invalid.`);
    }
    for (const assessment of classRecord.assessments) {
      const weight = Number(assessment?.weight);
      if (!assessment || typeof assessment.name !== 'string' || !Number.isFinite(weight) || weight < 0 || weight > 100) { throw new Error(`The assessment structure for ${classRecord.id} is invalid.`); }
    }
    for (const [studentId, scores] of Object.entries(classRecord.grades)) {
      if (!studentIds.has(studentId) || !Array.isArray(scores) || scores.length > classRecord.assessments.length) { throw new Error(`The grade records for ${studentId} in ${classRecord.id} are invalid.`); }
      if (scores.some(score => score !== null && score !== '' && (!Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > 100))) {
        throw new Error(`The backup contains an invalid score for ${studentId} in ${classRecord.id}.`);
      }
    }
  }
  const validDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00`);
    if (!Number.isFinite(date.getTime())) return false;
    const pad = number => String(number).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` === value;
  };
  const appointmentStatuses = new Set(['pending', 'confirmed', 'declined', 'cancelled', 'completed']);
  const appointmentIds = new Set();
  for (const appointment of candidate.appointments) {
    if (!appointment || typeof appointment.id !== 'string' || !appointment.id.trim() || appointmentIds.has(appointment.id) || !studentIds.has(appointment.studentId) || typeof appointment.teacherId !== 'string' || !appointment.teacherId) {
      throw new Error('The backup contains an appointment with an invalid or duplicate identifier or participant.');
    }
    appointmentIds.add(appointment.id);
    if (!appointmentStatuses.has(appointment.status) || !validDate(appointment.date) || !TIME_PATTERN.test(appointment.time || '') || !['student', 'teacher'].includes(appointment.initiatedBy)) {
      throw new Error(`The appointment schedule or status for ${appointment.id || ''} is invalid.`);
    }
    if (appointment.proposedSchedule) {
      const proposal = appointment.proposedSchedule;
      if (appointment.status !== 'confirmed' || proposal.status !== 'pending' || !['student', 'teacher'].includes(proposal.initiatedBy) || !validDate(proposal.date) || !TIME_PATTERN.test(proposal.time || '')) {
        throw new Error(`The proposed schedule for appointment ${appointment.id || ''} is invalid.`);
      }
    }
  }
  if (candidate.settings.classId && !classIds.has(candidate.settings.classId)) { candidate.settings.classId = candidate.classes[0]?.id || ''; }
  return candidate;
}
function migrateIdentity(stored) {
  if (!stored || typeof stored !== 'object') return stored;
  const seed = (window.SintalaData.model.students || []);
  const update = person => {
    if (!person || typeof person !== 'object') return;
    const base = seed.find(item => item.id === person.id);
    if (!base) return;
    if (/^\d{4}-\d{5}$/.test(String(person.studentNo || '').trim()) && base.studentNo.startsWith(String(person.studentNo).trim())) person.studentNo = base.studentNo;
    if (/@example\.com$/i.test(String(person.email || '').trim()) && base.email) person.email = base.email;
  };
  if (Array.isArray(stored.students)) stored.students.forEach(update);
  if (stored.profiles) update(stored.profiles.student);
  return stored;
}
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return validateModel(migrateIdentity(JSON.parse(raw))); } catch (error) { console.warn('SINTALA local storage could not be loaded; using the fictional demo seed data.', error); }
  return validateModel(window.SintalaData.model);
}
let model = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(model)); return true; } catch (error) { console.error('SINTALA local storage could not be written.', error); return false; } }
function reset() {
  const previous = model;
  model = validateModel(window.SintalaData.model);
  if (!save()) { model = previous; throw new Error('The browser could not save the reset workspace. The existing data has been preserved.'); }
  return model;
}
function importJSON(parsed) {
  const candidate = validateModel(parsed);
  const previous = model;
  model = candidate;
  if (!save()) { model = previous; throw new Error('The browser could not save this backup. The current workspace has been preserved.'); }
  return model;
}
window.SintalaStore = { get: () => model, save, reset, exportJSON: () => JSON.stringify(model, null, 2), importJSON };
})();
