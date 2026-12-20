// Fetch-based API client. Uses only standard fetch, so it works in browsers,
// Node 18+ and React Native.

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * @param {object} options
 * @param {string} options.baseUrl        e.g. "http://localhost:4000/api" or "/api"
 * @param {() => string|null|Promise<string|null>} [options.getToken]
 * @param {(error: ApiError) => void} [options.onUnauthorized] called on any 401
 * @param {typeof fetch} [options.fetch]
 */
/** { a: 1, b: undefined } -> "?a=1" (no URLSearchParams, which older React Native lacks). */
function toQuery(params) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function createApiClient({ baseUrl, getToken = () => null, onUnauthorized, fetch: fetchImpl } = {}) {
  const doFetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));
  const root = (baseUrl ?? '').replace(/\/+$/, '');

  async function request(method, path, body) {
    const headers = { Accept: 'application/json' };
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await doFetch(`${root}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.', err);
    }

    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!res.ok) {
      const e = data?.error ?? {};
      const error = new ApiError(res.status, e.code ?? 'HTTP_ERROR', e.message ?? `Request failed (${res.status})`, e.details);
      if (res.status === 401 && onUnauthorized) onUnauthorized(error);
      throw error;
    }
    return data;
  }

  return {
    request,
    health: () => request('GET', '/health'),
    auth: {
      /**
       * School user sign-in.
       * @param {string} schoolCode the school's sign-in code, e.g. "hi01"
       * @param {string} username a username or an email address
       * @returns {Promise<{ token: string, user: object }>} user.school.access says whether the school can be used
       */
      login: (schoolCode, username, password) => request('POST', '/auth/login', { schoolCode, username, password }),
      me: () => request('GET', '/auth/me').then((d) => d.user),
      /** @returns {Promise<{ token: string }>} a fresh token; old tokens stop working */
      changePassword: (currentPassword, newPassword) =>
        request('POST', '/auth/change-password', { currentPassword, newPassword }),
    },
    settings: {
      get: () => request('GET', '/settings').then((d) => d.settings),
      /**
       * Branding sections (appearance, loginPage, contact, registration,
       * documents) are optional; one left out keeps its saved value.
       * images: { logo: dataUrl } replaces, { logo: null } removes.
       */
      update: (settings) => request('PUT', '/settings', settings).then((d) => d.settings),
    },
    /**
     * Students of the signed-in user's school. Photo and document URLs in the
     * responses are signed paths relative to the base URL (no token needed).
     */
    students: {
      stats: () => request('GET', '/students/stats').then((d) => d.stats),
      options: () => request('GET', '/students/options').then((d) => d.options),
      nextAdmissionNumber: (academicYear) =>
        request('GET', `/students/next-admission-number${toQuery({ academicYear })}`).then((d) => d.admissionNumber),
      /** @returns {Promise<{ students: object[], page: number, pageSize: number, total: number }>} */
      list: (query = {}) => request('GET', `/students${toQuery(query)}`),
      get: (id) => request('GET', `/students/${encodeURIComponent(id)}`).then((d) => d.student),
      /** @returns {Promise<{ id: string, admissionNumber: string }>} */
      create: (student) => request('POST', '/students', student).then((d) => d.student),
      update: (id, student) => request('PUT', `/students/${encodeURIComponent(id)}`, student).then((d) => d.student),
      updateMedical: (id, medical) => request('PUT', `/students/${encodeURIComponent(id)}/medical`, medical).then((d) => d.medical),
      transfer: (id, placement) => request('POST', `/students/${encodeURIComponent(id)}/transfer`, placement).then((d) => d.student),
      archive: (id, body) => request('POST', `/students/${encodeURIComponent(id)}/archive`, body).then((d) => d.student),
      restore: (id) => request('POST', `/students/${encodeURIComponent(id)}/restore`).then((d) => d.student),
      /** The student's own sign-in account: { account, temporaryPassword } (the surname unless a password was typed). */
      createAccount: (id, body) => request('POST', `/students/${encodeURIComponent(id)}/account`, body),
      updateAccount: (id, body) => request('PATCH', `/students/${encodeURIComponent(id)}/account`, body),
      resetPassword: (id, body = {}) => request('POST', `/students/${encodeURIComponent(id)}/account/reset-password`, body),
      searchGuardians: (q) => request('GET', `/students/guardians${toQuery({ q })}`).then((d) => d.guardians),
      addDocument: (id, doc) => request('POST', `/students/${encodeURIComponent(id)}/documents`, doc).then((d) => d.document),
      deleteDocument: (id, docId) => request('DELETE', `/students/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`),
    },
    /**
     * Teachers & staff of the signed-in admin's school (admins only). Photo and
     * document URLs in the responses are signed paths relative to the base URL.
     */
    staff: {
      overview: () => request('GET', '/staff/overview').then((d) => d.overview),
      options: () => request('GET', '/staff/options').then((d) => d.options),
      nextStaffNumber: (employmentDate) => request('GET', `/staff/next-staff-number${toQuery({ employmentDate })}`).then((d) => d.staffNumber),
      /** @returns {Promise<{ staff: object[], page: number, pageSize: number, total: number }>} */
      list: (query = {}) => request('GET', `/staff${toQuery(query)}`),
      get: (id) => request('GET', `/staff/${encodeURIComponent(id)}`).then((d) => d.staff),
      /** @returns {Promise<{ id: string, staffNumber: string }>} */
      create: (body) => request('POST', '/staff', body).then((d) => d.staff),
      update: (id, body) => request('PUT', `/staff/${encodeURIComponent(id)}`, body).then((d) => d.staff),
      archive: (id, body) => request('POST', `/staff/${encodeURIComponent(id)}/archive`, body).then((d) => d.staff),
      restore: (id) => request('POST', `/staff/${encodeURIComponent(id)}/restore`).then((d) => d.staff),
      workload: (academicYear) => request('GET', `/staff/workload${toQuery({ academicYear })}`),
      assignments: (id, academicYear) => request('GET', `/staff/${encodeURIComponent(id)}/assignments${toQuery({ academicYear })}`).then((d) => d.assignments),
      addAssignments: (id, body) => request('POST', `/staff/${encodeURIComponent(id)}/assignments`, body).then((d) => d.assignments),
      removeAssignment: (id, assignmentId) => request('DELETE', `/staff/${encodeURIComponent(id)}/assignments/${encodeURIComponent(assignmentId)}`).then((d) => d.assignments),
      setClassTeacher: (id, body) => request('POST', `/staff/${encodeURIComponent(id)}/class-teacher`, body).then((d) => d.assignments),
      removeClassTeacher: (id, classId) => request('DELETE', `/staff/${encodeURIComponent(id)}/class-teacher/${encodeURIComponent(classId)}`).then((d) => d.assignments),
      departments: () => request('GET', '/staff/departments').then((d) => d.departments),
      department: (id) => request('GET', `/staff/departments/${encodeURIComponent(id)}`).then((d) => d.department),
      createDepartment: (body) => request('POST', '/staff/departments', body).then((d) => d.department),
      updateDepartment: (id, body) => request('PUT', `/staff/departments/${encodeURIComponent(id)}`, body).then((d) => d.department),
      addSuggestedDepartments: () => request('POST', '/staff/departments/suggested').then((d) => d.departments),
      linkableAccounts: () => request('GET', '/staff/linkable-accounts').then((d) => d.accounts),
      /** @returns {Promise<{ account: object, temporaryPassword: string | null }>} the password only when the API made it up. */
      createAccount: (id, body) => request('POST', `/staff/${encodeURIComponent(id)}/account`, body),
      linkAccount: (id, userId) => request('POST', `/staff/${encodeURIComponent(id)}/account/link`, { userId }),
      updateAccount: (id, body) => request('PATCH', `/staff/${encodeURIComponent(id)}/account`, body),
      resetPassword: (id, password) => request('POST', `/staff/${encodeURIComponent(id)}/account/reset-password`, { password: password || null }),
      addDocument: (id, doc) => request('POST', `/staff/${encodeURIComponent(id)}/documents`, doc).then((d) => d.document),
      deleteDocument: (id, docId) => request('DELETE', `/staff/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`),
    },
    /** The school's subjects (Classes & Subjects; admins change, teachers view). */
    subjects: {
      list: () => request('GET', '/subjects').then((d) => d.subjects),
      /** @returns {Promise<{ year, subjects }>} each subject with the grades that take it in that year. */
      listForYear: (academicYearId) => request('GET', `/subjects${toQuery({ academicYearId })}`),
      create: (body) => request('POST', '/subjects', body).then((d) => d.subject),
      update: (id, body) => request('PUT', `/subjects/${encodeURIComponent(id)}`, body).then((d) => d.subject),
      addSuggested: () => request('POST', '/subjects/suggested').then((d) => d.subjects),
      setOfferings: (id, body) => request('PUT', `/subjects/${encodeURIComponent(id)}/offerings`, body),
      remove: (id) => request('DELETE', `/subjects/${encodeURIComponent(id)}`),
    },
    /** Classes & Subjects: years, grades, classes, allocations, promotion. */
    academics: {
      overview: (academicYearId) => request('GET', `/academics/overview${toQuery({ academicYearId })}`).then((d) => d.overview),
      options: () => request('GET', '/academics/options'),
      years: () => request('GET', '/academics/years').then((d) => d.years),
      createYear: (body) => request('POST', '/academics/years', body).then((d) => d.year),
      updateYear: (id, body) => request('PUT', `/academics/years/${encodeURIComponent(id)}`, body).then((d) => d.year),
      activateYear: (id) => request('POST', `/academics/years/${encodeURIComponent(id)}/activate`).then((d) => d.year),
      archiveYear: (id) => request('POST', `/academics/years/${encodeURIComponent(id)}/archive`).then((d) => d.year),
      restoreYear: (id) => request('POST', `/academics/years/${encodeURIComponent(id)}/restore`).then((d) => d.year),
      copyYear: (id, body) => request('POST', `/academics/years/${encodeURIComponent(id)}/copy`, body),
      levels: (academicYearId) => request('GET', `/academics/levels${toQuery({ academicYearId })}`),
      updateLevel: (levelId, body) => request('PUT', `/academics/levels/${encodeURIComponent(levelId)}`, body),
      classes: (query = {}) => request('GET', `/academics/classes${toQuery(query)}`),
      class: (id) => request('GET', `/academics/classes/${encodeURIComponent(id)}`).then((d) => d.class),
      createClass: (body) => request('POST', '/academics/classes', body).then((d) => d.class),
      updateClass: (id, body) => request('PUT', `/academics/classes/${encodeURIComponent(id)}`, body).then((d) => d.class),
      archiveClass: (id) => request('POST', `/academics/classes/${encodeURIComponent(id)}/archive`).then((d) => d.class),
      restoreClass: (id) => request('POST', `/academics/classes/${encodeURIComponent(id)}/restore`).then((d) => d.class),
      classStudents: (id, query = {}) => request('GET', `/academics/classes/${encodeURIComponent(id)}/students${toQuery(query)}`),
      setClassTeacher: (id, staffId, replace = false) => request('PUT', `/academics/classes/${encodeURIComponent(id)}/class-teacher`, { staffId, replace }).then((d) => d.class),
      setSubjectTeacher: (id, subjectId, teacherId, replace = false) =>
        request('PUT', `/academics/classes/${encodeURIComponent(id)}/subjects/${encodeURIComponent(subjectId)}`, { teacherId, replace }).then((d) => d.class),
      addCoTeacher: (id, subjectId, staffId) =>
        request('POST', `/academics/classes/${encodeURIComponent(id)}/subjects/${encodeURIComponent(subjectId)}/co-teachers`, { staffId }).then((d) => d.class),
      removeCoTeacher: (id, subjectId, staffId) =>
        request('DELETE', `/academics/classes/${encodeURIComponent(id)}/subjects/${encodeURIComponent(subjectId)}/co-teachers/${encodeURIComponent(staffId)}`).then((d) => d.class),
      setClassTeachingModel: (id, teachingModel) => request('PUT', `/academics/classes/${encodeURIComponent(id)}/teaching-model`, { teachingModel }).then((d) => d.class),
      /** classes: [{ classId, teachingModel | null }] */
      setTeachingModels: (classes) => request('PUT', '/academics/teaching-models', { classes }),
      teachingStructure: (academicYearId) => request('GET', `/academics/teaching-structure${toQuery({ academicYearId })}`),
      allocations: (query = {}) => request('GET', `/academics/allocations${toQuery(query)}`),
      addAllocations: (body) => request('POST', '/academics/allocations', body),
      removeAllocation: (id) => request('DELETE', `/academics/allocations/${encodeURIComponent(id)}`),
      promotionCandidates: (fromYearId, toYearId) => request('GET', `/academics/promotion${toQuery({ fromYearId, toYearId })}`),
      /** dryRun true = preview only; false = save. */
      promote: (body) => request('POST', '/academics/promotion', body),
      promotionHistory: (query = {}) => request('GET', `/academics/promotion/history${toQuery(query)}`),
    },
    /** The signed-in user's own children (any role linked to a guardian record). */
    myChildren: () => request('GET', '/my-children'),
    attendance: {
      /** Years with terms, the classes this user can see / mark, and what they may do. */
      options: (academicYearId) => request('GET', `/attendance/options${toQuery({ academicYearId })}`),
      dashboard: (query = {}) => request('GET', `/attendance/dashboard${toQuery(query)}`),
      register: (classId, date) => request('GET', `/attendance/register${toQuery({ classId, date })}`),
      /** records: [{ studentId, status | null (clear), arrivalTime, remark }] — only the students sent change. */
      saveRegister: (body) => request('PUT', '/attendance/register', body),
      student: (id, query = {}) => request('GET', `/attendance/students/${encodeURIComponent(id)}${toQuery(query)}`),
      reports: (query = {}) => request('GET', `/attendance/reports${toQuery(query)}`),
      /** Parents: their children; students: themselves. */
      mine: () => request('GET', '/attendance/me'),
    },
    /** Examinations: exams, papers, timetable, venues, invigilators, publishing. */
    exams: {
      options: (academicYearId) => request('GET', `/exams/options${toQuery({ academicYearId })}`),
      dashboard: (academicYearId) => request('GET', `/exams/dashboard${toQuery({ academicYearId })}`).then((d) => d.dashboard),
      /** Filters: academicYearId, termId, type, status, levelId, subjectId, archived (active | archived | all), q, page. */
      list: (query = {}) => request('GET', `/exams${toQuery(query)}`),
      get: (id) => request('GET', `/exams/${encodeURIComponent(id)}`).then((d) => d.exam),
      create: (body) => request('POST', '/exams', body).then((d) => d.exam),
      update: (id, body) => request('PUT', `/exams/${encodeURIComponent(id)}`, body).then((d) => d.exam),
      submit: (id) => request('POST', `/exams/${encodeURIComponent(id)}/submit`).then((d) => d.exam),
      /** @returns {Promise<{ exam, notified }>} */
      cancel: (id, reason) => request('POST', `/exams/${encodeURIComponent(id)}/cancel`, { reason }),
      archive: (id) => request('POST', `/exams/${encodeURIComponent(id)}/archive`).then((d) => d.exam),
      restore: (id) => request('POST', `/exams/${encodeURIComponent(id)}/restore`).then((d) => d.exam),
      addPaper: (examId, body) => request('POST', `/exams/${encodeURIComponent(examId)}/papers`, body).then((d) => d.paper),
      updatePaper: (id, body) => request('PUT', `/exams/papers/${encodeURIComponent(id)}`, body).then((d) => d.paper),
      removePaper: (id) => request('DELETE', `/exams/papers/${encodeURIComponent(id)}`),
      paperDetails: (id, body) => request('PUT', `/exams/papers/${encodeURIComponent(id)}/details`, body).then((d) => d.paper),
      paperStatus: (id, status) => request('POST', `/exams/papers/${encodeURIComponent(id)}/status`, { status }).then((d) => d.paper),
      addDocument: (id, body) => request('POST', `/exams/papers/${encodeURIComponent(id)}/documents`, body).then((d) => d.paper),
      removeDocument: (id, docId) => request('DELETE', `/exams/papers/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`).then((d) => d.paper),
      /** body: { date, startTime, endTime, sessions: [{ venueId, classIds, invigilators: [{ staffId, isChief }], notes }] } → { paper, warnings } */
      schedule: (paperId, body) => request('PUT', `/exams/papers/${encodeURIComponent(paperId)}/schedule`, body),
      unschedule: (paperId) => request('DELETE', `/exams/papers/${encodeURIComponent(paperId)}/schedule`).then((d) => d.paper),
      /** Checks a slot without saving → { conflicts, warnings }. */
      check: (examId, body) => request('POST', `/exams/${encodeURIComponent(examId)}/check`, body),
      timetable: (query = {}) => request('GET', `/exams/timetable${toQuery(query)}`),
      venues: (date) => request('GET', `/exams/venues${toQuery({ date })}`),
      createVenue: (body) => request('POST', '/exams/venues', body).then((d) => d.venue),
      updateVenue: (id, body) => request('PUT', `/exams/venues/${encodeURIComponent(id)}`, body).then((d) => d.venue),
      removeVenue: (id) => request('DELETE', `/exams/venues/${encodeURIComponent(id)}`),
      invigilators: (query = {}) => request('GET', `/exams/invigilators${toQuery(query)}`),
      setInvigilators: (sessionId, invigilators) => request('PUT', `/exams/sessions/${encodeURIComponent(sessionId)}/invigilators`, { invigilators }),
      publication: (id) => request('GET', `/exams/${encodeURIComponent(id)}/publication`),
      /** @returns {Promise<{ version, status, notified }>} */
      publish: (id, body) => request('POST', `/exams/${encodeURIComponent(id)}/publish`, body),
      /** Parents and students: published timetables of their own classes. */
      published: () => request('GET', '/exams/published'),
    },
    /** Results: marks entry, workflow, grading scales, analysis, dashboard, trends. */
    results: {
      options: (academicYearId) => request('GET', `/results/options${toQuery({ academicYearId })}`),
      dashboard: (query = {}) => request('GET', `/results/dashboard${toQuery(query)}`).then((d) => d.dashboard),
      trends: (query = {}) => request('GET', `/results/trends${toQuery(query)}`),
      marks: (paperId, classId) => request('GET', `/results/marks${toQuery({ paperId, classId })}`).then((d) => d.sheet),
      /** entries: [{ studentId, state: scored | absent | exempt | missing, score, comment }] → { saved, sheet } */
      saveMarks: (body) => request('PUT', '/results/marks', body),
      grading: () => request('GET', '/results/grading'),
      saveGrading: (body) => request('PUT', '/results/grading', body),
      createAssessment: (body) => request('POST', '/results/assessments', body),
      review: (examId) => request('GET', `/results/exams/${encodeURIComponent(examId)}/review`),
      analysis: (examId, classId) => request('GET', `/results/exams/${encodeURIComponent(examId)}/analysis${toQuery({ classId })}`),
      /** action: open | complete | publish | reopen */
      setStatus: (examId, body) => request('POST', `/results/exams/${encodeURIComponent(examId)}/status`, body),
      student: (id, query = {}) => request('GET', `/results/students/${encodeURIComponent(id)}${toQuery(query)}`),
      mine: () => request('GET', '/results/me'),
    },
    reportCards: {
      options: (academicYearId) => request('GET', `/report-cards/options${toQuery({ academicYearId })}`),
      list: (termId, classId) => request('GET', `/report-cards${toQuery({ termId, classId })}`),
      generate: (examId, classId) => request('POST', '/report-cards/generate', { examId, classId }),
      publish: (body) => request('POST', '/report-cards/publish', body),
      get: (id) => request('GET', `/report-cards/${encodeURIComponent(id)}`).then((d) => d.card),
      saveComments: (id, body) => request('PUT', `/report-cards/${encodeURIComponent(id)}/comments`, body).then((d) => d.card),
      unpublish: (id) => request('POST', `/report-cards/${encodeURIComponent(id)}/unpublish`).then((d) => d.card),
      mine: () => request('GET', '/report-cards/me'),
    },
    /** Student fees (money a school collects; separate from the platform subscription). */
    dashboard: {
      get: () => request('GET', '/dashboard'),
    },
    userAccounts: {
      /** query: { tab, q, role, registeredFrom, registeredTo, sort, page } → { accounts, total, page, pageSize, stats } */
      list: (query = {}) => request('GET', `/user-accounts${toQuery(query)}`),
      get: (id) => request('GET', `/user-accounts/${encodeURIComponent(id)}`),
      /** body: { isActive, reason? } → { account, activity } */
      setStatus: (id, body) => request('POST', `/user-accounts/${encodeURIComponent(id)}/status`, body),
    },
    passwordResets: {
      /** query: { q (≥ 2 characters), role?, page? } */
      searchUsers: (query) => request('GET', `/password-resets/users${toQuery(query)}`),
      getUser: (id) => request('GET', `/password-resets/users/${encodeURIComponent(id)}`),
      /** body: { mode: 'generate' } or { mode: 'set', password, confirmPassword } → { user, resets, temporaryPassword } */
      reset: (id, body) => request('POST', `/password-resets/users/${encodeURIComponent(id)}/reset`, body),
      history: (query = {}) => request('GET', `/password-resets/history${toQuery(query)}`),
    },
    notices: {
      board: (query = {}) => request('GET', `/notices/board${toQuery(query)}`),
      unreadCount: () => request('GET', '/notices/unread-count').then((d) => d.unread),
      options: () => request('GET', '/notices/options'),
      settings: () => request('GET', '/notices/settings'),
      saveSettings: (body) => request('PUT', '/notices/settings', body),
      dashboard: () => request('GET', '/notices/dashboard').then((d) => d.dashboard),
      manage: (query = {}) => request('GET', `/notices/manage${toQuery(query)}`),
      /** kind student | guardian | staff_member | user; role narrows user accounts to one role. */
      searchRecipients: (kind, q, role) => request('GET', `/notices/recipients/search${toQuery({ kind, q, role })}`).then((d) => d.results),
      previewRecipients: (targets) => request('POST', '/notices/recipients/preview', { targets }).then((d) => d.preview),
      create: (body) => request('POST', '/notices', body),
      get: (id) => request('GET', `/notices/${id}`).then((d) => d.notice),
      update: (id, body) => request('PUT', `/notices/${id}`, body),
      remove: (id) => request('DELETE', `/notices/${id}`),
      publish: (id, body = {}) => request('POST', `/notices/${id}/publish`, body),
      pin: (id, pinned) => request('POST', `/notices/${id}/pin`, { pinned }).then((d) => d.notice),
      archive: (id) => request('POST', `/notices/${id}/archive`).then((d) => d.notice),
      restore: (id) => request('POST', `/notices/${id}/restore`).then((d) => d.notice),
      receipts: (id, query = {}) => request('GET', `/notices/${id}/receipts${toQuery(query)}`),
      addAttachment: (id, body) => request('POST', `/notices/${id}/attachments`, body).then((d) => d.notice),
      removeAttachment: (id, attId) => request('DELETE', `/notices/${id}/attachments/${attId}`).then((d) => d.notice),
    },
    fees: {
      options: (academicYearId) => request('GET', `/fees/options${toQuery({ academicYearId })}`),
      settings: () => request('GET', '/fees/settings'),
      saveSettings: (body) => request('PUT', '/fees/settings', body),
      dashboard: (query = {}) => request('GET', `/fees/dashboard${toQuery(query)}`).then((d) => d.dashboard),
      mine: () => request('GET', '/fees/me'),
      items: () => request('GET', '/fees/items'),
      createItem: (body) => request('POST', '/fees/items', body).then((d) => d.item),
      updateItem: (id, body) => request('PUT', `/fees/items/${encodeURIComponent(id)}`, body).then((d) => d.item),
      deleteItem: (id) => request('DELETE', `/fees/items/${encodeURIComponent(id)}`),
      structures: (query = {}) => request('GET', `/fees/structures${toQuery(query)}`).then((d) => d.structures),
      structure: (id) => request('GET', `/fees/structures/${encodeURIComponent(id)}`).then((d) => d.structure),
      createStructure: (body) => request('POST', '/fees/structures', body).then((d) => d.structure),
      updateStructure: (id, body) => request('PUT', `/fees/structures/${encodeURIComponent(id)}`, body).then((d) => d.structure),
      deleteStructure: (id) => request('DELETE', `/fees/structures/${encodeURIComponent(id)}`),
      copyStructure: (id, body) => request('POST', `/fees/structures/${encodeURIComponent(id)}/copy`, body).then((d) => d.structure),
      invoices: (query = {}) => request('GET', `/fees/invoices${toQuery(query)}`),
      /** dryRun true (default) previews; false creates. */
      generateInvoices: (body) => request('POST', '/fees/invoices/generate', body),
      createInvoice: (body) => request('POST', '/fees/invoices', body),
      invoice: (id) => request('GET', `/fees/invoices/${encodeURIComponent(id)}`),
      updateInvoice: (id, body) => request('PUT', `/fees/invoices/${encodeURIComponent(id)}`, body),
      deleteInvoice: (id) => request('DELETE', `/fees/invoices/${encodeURIComponent(id)}`),
      issueInvoices: (invoiceIds, notify = true) => request('POST', '/fees/invoices/issue', { invoiceIds, notify }),
      cancelInvoice: (id, reason) => request('POST', `/fees/invoices/${encodeURIComponent(id)}/cancel`, { reason }),
      studentAccount: (studentId) => request('GET', `/fees/students/${encodeURIComponent(studentId)}/account`),
      statement: (studentId, query = {}) => request('GET', `/fees/students/${encodeURIComponent(studentId)}/statement${toQuery(query)}`),
      payments: (query = {}) => request('GET', `/fees/payments${toQuery(query)}`),
      recordPayment: (body) => request('POST', '/fees/payments', body),
      payment: (id) => request('GET', `/fees/payments/${encodeURIComponent(id)}`),
      reversePayment: (id, reason) => request('POST', `/fees/payments/${encodeURIComponent(id)}/reverse`, { reason }),
      balances: (query = {}) => request('GET', `/fees/balances${toQuery(query)}`),
      reports: (query = {}) => request('GET', `/fees/reports${toQuery(query)}`).then((d) => d.report),
      adjustments: (query = {}) => request('GET', `/fees/adjustments${toQuery(query)}`),
      createAdjustment: (body) => request('POST', '/fees/adjustments', body).then((d) => d.adjustment),
      approveAdjustment: (id, note) => request('POST', `/fees/adjustments/${encodeURIComponent(id)}/approve`, { note }).then((d) => d.adjustment),
      rejectAdjustment: (id, note) => request('POST', `/fees/adjustments/${encodeURIComponent(id)}/reject`, { note }).then((d) => d.adjustment),
      reverseAdjustment: (id, reason) => request('POST', `/fees/adjustments/${encodeURIComponent(id)}/reverse`, { reason }).then((d) => d.adjustment),
      /** dryRun true previews how many reminders would go out. */
      reminders: (body) => request('POST', '/fees/reminders', body),
    },
    /** Lesson timetables, the school day and rooms. */
    timetable: {
      options: (academicYearId) => request('GET', `/timetable/options${toQuery({ academicYearId })}`),
      dashboard: (query = {}) => request('GET', `/timetable/dashboard${toQuery(query)}`).then((d) => d.dashboard),
      mine: () => request('GET', '/timetable/me'),
      periods: () => request('GET', '/timetable/periods'),
      savePeriods: (periods) => request('PUT', '/timetable/periods', { periods }),
      saveSettings: (body) => request('PUT', '/timetable/settings', body),
      rooms: (timetableId) => request('GET', `/timetable/rooms${toQuery({ timetableId })}`),
      createRoom: (body) => request('POST', '/timetable/rooms', body).then((d) => d.room),
      updateRoom: (id, body) => request('PUT', `/timetable/rooms/${encodeURIComponent(id)}`, body).then((d) => d.room),
      deleteRoom: (id) => request('DELETE', `/timetable/rooms/${encodeURIComponent(id)}`),
      create: (body) => request('POST', '/timetable/timetables', body),
      get: (id) => request('GET', `/timetable/timetables/${encodeURIComponent(id)}`),
      remove: (id) => request('DELETE', `/timetable/timetables/${encodeURIComponent(id)}`),
      publish: (id, body = {}) => request('POST', `/timetable/timetables/${encodeURIComponent(id)}/publish`, body),
      archive: (id) => request('POST', `/timetable/timetables/${encodeURIComponent(id)}/archive`),
      restore: (id) => request('POST', `/timetable/timetables/${encodeURIComponent(id)}/restore`),
      overview: (id) => request('GET', `/timetable/timetables/${encodeURIComponent(id)}/overview`),
      classGrid: (id, classId) => request('GET', `/timetable/timetables/${encodeURIComponent(id)}/classes/${encodeURIComponent(classId)}`),
      teacherGrid: (id, staffId) => request('GET', `/timetable/timetables/${encodeURIComponent(id)}/teachers/${encodeURIComponent(staffId)}`),
      roomGrid: (id, roomId) => request('GET', `/timetable/timetables/${encodeURIComponent(id)}/rooms/${encodeURIComponent(roomId)}`),
      /** → { ok, conflicts, warnings } without saving */
      checkEntry: (body) => request('POST', '/timetable/entries/check', body),
      createEntry: (body) => request('POST', '/timetable/entries', body),
      updateEntry: (id, body) => request('PUT', `/timetable/entries/${encodeURIComponent(id)}`, body),
      deleteEntry: (id) => request('DELETE', `/timetable/entries/${encodeURIComponent(id)}`),
    },
    /** In-app notifications of the signed-in user. */
    notifications: {
      list: () => request('GET', '/notifications'),
      markRead: (id) => request('POST', `/notifications/${encodeURIComponent(id)}/read`),
      markAllRead: () => request('POST', '/notifications/read-all'),
    },
    guardians: {
      stats: () => request('GET', '/guardians/stats').then((d) => d.stats),
      /** @returns {Promise<{ guardians: object[], page: number, pageSize: number, total: number }>} */
      list: (query = {}) => request('GET', `/guardians${toQuery(query)}`),
      get: (id) => request('GET', `/guardians/${encodeURIComponent(id)}`).then((d) => d.guardian),
      /** { guardian, accounts, schoolCode }: accounts = the parent account made with it (first password once). */
      create: (body) => request('POST', '/guardians', body),
      update: (id, body) => request('PUT', `/guardians/${encodeURIComponent(id)}`, body).then((d) => d.guardian),
      remove: (id) => request('DELETE', `/guardians/${encodeURIComponent(id)}`),
      /** students: [{ studentId, relationship, isPrimary, isEmergencyContact }] */
      linkStudents: (id, students) => request('POST', `/guardians/${encodeURIComponent(id)}/students`, { students }).then((d) => d.guardian),
      updateLink: (id, studentId, body) =>
        request('PATCH', `/guardians/${encodeURIComponent(id)}/students/${encodeURIComponent(studentId)}`, body).then((d) => d.guardian),
      /** @returns {Promise<{ guardian: object, promoted: { id, name, student } | null }>} */
      removeLink: (id, studentId) => request('DELETE', `/guardians/${encodeURIComponent(id)}/students/${encodeURIComponent(studentId)}`),
      linkableAccounts: () => request('GET', '/guardians/linkable-accounts').then((d) => d.accounts),
      /** @returns {Promise<{ account: object, temporaryPassword: string | null }>} */
      createAccount: (id, body) => request('POST', `/guardians/${encodeURIComponent(id)}/account`, body),
      linkAccount: (id, userId) => request('POST', `/guardians/${encodeURIComponent(id)}/account/link`, { userId }),
      /** Unlinks the account (it is kept). @returns {Promise<object>} the guardian */
      unlinkAccount: (id) => request('DELETE', `/guardians/${encodeURIComponent(id)}/account/link`).then((d) => d.guardian),
      updateAccount: (id, body) => request('PATCH', `/guardians/${encodeURIComponent(id)}/account`, body),
      /** @returns {Promise<{ temporaryPassword: string | null }>} */
      resetPassword: (id, password) => request('POST', `/guardians/${encodeURIComponent(id)}/account/reset-password`, password ? { password } : {}),
    },
    /** Public, no sign-in: a school's sign-in page branding by school code. */
    publicBranding: {
      get: (schoolCode) =>
        request('GET', `/public/schools/${encodeURIComponent(String(schoolCode).trim().toLowerCase())}/branding`).then((d) => d.branding),
    },
    /** Public: list plans and register a new school (it starts pending). */
    registration: {
      plans: () => request('GET', '/plans').then((d) => d.plans),
      register: (data) => request('POST', '/registrations', data),
    },
    /** The signed-in school admin's own platform account: status, subscriptions, payments. */
    schoolAccount: {
      get: () => request('GET', '/school-account'),
      submitPayment: (payment) => request('POST', '/school-account/payments', payment).then((d) => d.payment),
      renew: (planCode) => request('POST', '/school-account/renewals', { planCode }).then((d) => d.subscription),
    },
    /**
     * Platform administration. Use a SEPARATE client instance whose getToken
     * returns the platform token: school tokens are refused here.
     */
    platform: {
      login: (email, password) => request('POST', '/platform/auth/login', { email, password }),
      me: () => request('GET', '/platform/auth/me').then((d) => d.admin),
      /** @returns {Promise<{ token: string }>} a fresh token; old platform tokens stop working */
      changePassword: (currentPassword, newPassword) =>
        request('POST', '/platform/auth/change-password', { currentPassword, newPassword }),
      stats: () => request('GET', '/platform/stats'),
      schools: {
        list: (query = {}) => request('GET', `/platform/schools${toQuery(query)}`),
        get: (id) => request('GET', `/platform/schools/${encodeURIComponent(id)}`).then((d) => d.school),
        approve: (id) => request('POST', `/platform/schools/${encodeURIComponent(id)}/approve`).then((d) => d.school),
        reject: (id, reason) => request('POST', `/platform/schools/${encodeURIComponent(id)}/reject`, { reason }).then((d) => d.school),
        suspend: (id, reason) => request('POST', `/platform/schools/${encodeURIComponent(id)}/suspend`, { reason }).then((d) => d.school),
        reactivate: (id) => request('POST', `/platform/schools/${encodeURIComponent(id)}/reactivate`).then((d) => d.school),
      },
      payments: {
        list: (query = {}) => request('GET', `/platform/payments${toQuery(query)}`),
        verify: (id) => request('POST', `/platform/payments/${encodeURIComponent(id)}/verify`).then((d) => d.payment),
        reject: (id, reason) => request('POST', `/platform/payments/${encodeURIComponent(id)}/reject`, { reason }).then((d) => d.payment),
      },
      plans: {
        list: () => request('GET', '/platform/plans').then((d) => d.plans),
        create: (plan) => request('POST', '/platform/plans', plan).then((d) => d.plan),
        update: (id, changes) => request('PATCH', `/platform/plans/${encodeURIComponent(id)}`, changes).then((d) => d.plan),
      },
      admins: {
        list: () => request('GET', '/platform/admins').then((d) => d.admins),
        create: (admin) => request('POST', '/platform/admins', admin).then((d) => d.admin),
        update: (id, changes) => request('PATCH', `/platform/admins/${encodeURIComponent(id)}`, changes).then((d) => d.admin),
      },
      auditLog: (query = {}) => request('GET', `/platform/audit-log${toQuery(query)}`),
    },
  };
}
