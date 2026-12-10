import { apiRequest } from '../../lib/api.js';

export async function getOrganizationAnalyticsSummary(organizationId, options = {}) {
  const response = await apiRequest(
    `/organizations/${encodeURIComponent(organizationId)}/analytics/summary`,
    options,
  );
  if (response?.success !== true) {
    throw new Error(response?.message || 'Unable to load analytics');
  }
  return response.data;
}
