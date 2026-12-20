// Student fees (real endpoints: /api/fees). Separate from the platform subscription (schoolAccountService).
import { api } from './apiClient.js';

export const feeService = api.fees;
