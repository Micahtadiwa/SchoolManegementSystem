// Examinations for the signed-in user's school (the API takes the school from
// the token). Real endpoints: /api/exams … (backend/src/routes/exams.js).
import { api } from './apiClient.js';

export const examService = api.exams;
