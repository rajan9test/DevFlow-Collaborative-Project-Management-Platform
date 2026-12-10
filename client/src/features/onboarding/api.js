import {apiRequest} from '../../lib/api.js';
async function request(path,options){const response=await apiRequest(path,options);if(response?.success!==true)throw new Error(response?.message||'Request failed');return response.data;}
export const getCurrentUser=async()=>{const data=await request('/auth/me');return data?.user||null;};
export const changePassword=(currentPassword,newPassword)=>request('/auth/password',{method:'PATCH',body:{currentPassword,newPassword}});
export const getOnboarding=()=>request('/onboarding');
export const updateOnboardingDismissal=dismissed=>request('/onboarding',{method:'PATCH',body:{dismissed}});
export async function getOrganizations(){const result=await request('/organizations');return Array.isArray(result)?result:(result.items||[]);}
export const createOrganization=name=>request('/organizations',{method:'POST',body:{name}});
export async function getOrganizationProjects(organizationId){const result=await request(`/organizations/${encodeURIComponent(organizationId)}/projects?limit=50`);return Array.isArray(result)?result:(result.items||[]);}
export const createProject=body=>request('/projects',{method:'POST',body});
export const createInvitation=(organizationId,email)=>request(`/organizations/${organizationId}/invitations`,{method:'POST',body:{email}});
export const acceptInvitation=token=>request('/invitations/accept',{method:'POST',body:{token}});
