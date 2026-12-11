import { apiRequest, ApiError } from '../../lib/api.js';

// PROTOTYPE CONTRACT ONLY. Not called by any application route until #148
// lands and its endpoint, permissions and version/precondition contract agree.
// The shared client owns the /api/v1 prefix, authentication and session expiry.
export function createSavedViewsApi({ organizationId, scope }, request = apiRequest) {
  if (!organizationId || !['TASK', 'PROJECT'].includes(scope)) {
    throw new Error('A valid organization and view scope are required.');
  }
  const base = '/organizations/' + encodeURIComponent(organizationId) + '/saved-views';
  const item = id => base + '/' + encodeURIComponent(id);

  async function send(path, method, signal, body) {
    const response = await request(path, { method, signal, body });
    if (response?.success !== true) {
      throw new ApiError('The saved-view API returned an unexpected response.', {
        code: response?.code,
      });
    }
    return response.data;
  }

  return {
    async list(signal) {
      const data = await send(base + '?type=' + encodeURIComponent(scope), 'GET', signal);
      if (!Array.isArray(data?.views) || data.views.some(view =>
        !view || typeof view.id !== 'string' || !view.id ||
        typeof view.name !== 'string' || view.type !== scope ||
        !['PRIVATE', 'SHARED'].includes(view.visibility))) {
        throw new Error('The server returned an unexpected saved-view list.');
      }
      return data.views;
    },
    create(input, signal) { return send(base, 'POST', signal, { ...input, type: scope }); },
    update(id, input, signal) { return send(item(id), 'PATCH', signal, input); },
    remove(id, signal) { return send(item(id), 'DELETE', signal); }
  };
}

export function errorMessage(error) {
  if (error?.status === 401) return 'Your session has expired. Sign in again.';
  if (error?.status === 403) return 'You do not have permission to perform this action.';
  if (error?.status === 404) return 'This saved view or endpoint is unavailable. Refresh and try again.';
  if (error?.status === 409 || error?.status === 412) return 'This view has changed. Refresh and try again.';
  if (error?.status === 429) return 'Too many requests. Try again shortly.';
  if (error?.status === 400 || error?.status === 422) return 'The server rejected the view. Check the name and filters.';
  return 'Unable to complete the saved-view request. Try again.';
}
