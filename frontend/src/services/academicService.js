// Classes & Subjects for the signed-in user's school (the API takes the school
// from the token). Real endpoints: /api/academics … and /api/subjects …
// (backend/src/routes/academics.js, routes/subjects.js). Student photo links
// come back as signed paths; they become full URLs here.
import { resolveImageUrl } from '@smc/shared';
import { api, API_URL } from './apiClient.js';

const full = (path) => resolveImageUrl(API_URL, path);
const withPhotos = (list) => list?.map((s) => ({ ...s, photoUrl: full(s.photoUrl) }));

export const academicService = {
  overview: (yearId) => api.academics.overview(yearId),
  options: () => api.academics.options(),

  years: () => api.academics.years(),
  createYear: (body) => api.academics.createYear(body),
  updateYear: (id, body) => api.academics.updateYear(id, body),
  activateYear: (id) => api.academics.activateYear(id),
  archiveYear: (id) => api.academics.archiveYear(id),
  restoreYear: (id) => api.academics.restoreYear(id),
  copyYear: (id, body) => api.academics.copyYear(id, body),

  levels: (yearId) => api.academics.levels(yearId),
  updateLevel: (levelId, body) => api.academics.updateLevel(levelId, body),

  classes: (query) => api.academics.classes(query),
  class: (id) => api.academics.class(id),
  createClass: (body) => api.academics.createClass(body),
  updateClass: (id, body) => api.academics.updateClass(id, body),
  archiveClass: (id) => api.academics.archiveClass(id),
  restoreClass: (id) => api.academics.restoreClass(id),
  classStudents: (id, query) => api.academics.classStudents(id, query).then((d) => ({ ...d, students: withPhotos(d.students) })),
  setClassTeacher: (id, staffId, replace) => api.academics.setClassTeacher(id, staffId, replace),
  setSubjectTeacher: (id, subjectId, teacherId, replace) => api.academics.setSubjectTeacher(id, subjectId, teacherId, replace),

  subjects: (yearId) => api.subjects.listForYear(yearId),
  createSubject: (body) => api.subjects.create(body),
  updateSubject: (id, body) => api.subjects.update(id, body),
  addSuggestedSubjects: () => api.subjects.addSuggested(),
  setOfferings: (id, body) => api.subjects.setOfferings(id, body),
  deleteSubject: (id) => api.subjects.remove(id),

  allocations: (query) => api.academics.allocations(query),
  teachingStructure: (yearId) => api.academics.teachingStructure(yearId),
  setTeachingModels: (classes) => api.academics.setTeachingModels(classes),
  setClassTeachingModel: (id, model) => api.academics.setClassTeachingModel(id, model),
  addCoTeacher: (id, subjectId, staffId) => api.academics.addCoTeacher(id, subjectId, staffId),
  removeCoTeacher: (id, subjectId, staffId) => api.academics.removeCoTeacher(id, subjectId, staffId),
  addAllocations: (body) => api.academics.addAllocations(body),
  removeAllocation: (id) => api.academics.removeAllocation(id),

  promotionCandidates: (fromYearId, toYearId) =>
    api.academics.promotionCandidates(fromYearId, toYearId).then((d) => ({ ...d, groups: d.groups.map((g) => ({ ...g, students: withPhotos(g.students) })) })),
  promote: (body) => api.academics.promote(body),
  promotionHistory: (query) => api.academics.promotionHistory(query),
};
