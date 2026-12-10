import { apiRequest } from '../../lib/api.js';
import { getOrganizations } from '../onboarding/api.js';

export { getOrganizations };

export async function getAllOrganizationProjects(organizationId, { signal } = {}) {
  const items = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await apiRequest(
      `/organizations/${encodeURIComponent(organizationId)}/projects?page=${page}&limit=50`,
      { signal },
    );
    if (response?.success !== true) throw new Error(response?.message || 'Unable to load projects');
    const data = response.data;
    if (Array.isArray(data)) {
      items.push(...data);
      break;
    }
    if (!Array.isArray(data?.items)) throw new Error('The projects API returned an invalid response');
    items.push(...data.items);
    totalPages = Math.max(1, Number(data.pagination?.totalPages) || 1);
    page += 1;
  } while (page <= totalPages);
  return items;
}
