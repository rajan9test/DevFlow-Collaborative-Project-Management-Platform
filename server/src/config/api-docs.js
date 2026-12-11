export const apiDocumentation = Object.freeze({
  name: 'DevFlow API',
  version: '1.0.0',
  basePath: '/api',
  conventions: {
    authentication: 'Protected routes require a Bearer JWT. Each route applies its own authorization checks.',
    rateLimiting: 'API requests are rate-limited under /api. Defaults: 300 requests per 15 minutes.',
    pagination: 'Paginated endpoints document page and limit parameters in their module-specific contracts.',
    errorEnvelope: {
      success: false,
      message: 'string',
      requestId: 'string',
      optional: ['code', 'details', 'errors', 'stack']
    }
  },
  modules: [
    { name: 'Health', paths: ['/api/v1/health', '/api/health'], description: 'Service health and readiness information.' },
    { name: 'Authentication', paths: ['/api/v1/auth', '/api/auth'], description: 'Registration, login, password reset, and password changes.' },
    { name: 'Users', paths: ['/api/v1/users', '/api/users'], description: 'Authenticated user and account lifecycle operations.' },
    { name: 'Organizations', paths: ['/api/v1/organizations', '/api/organizations'], description: 'Organization membership, settings, and mentions.' },
    { name: 'Organization projects', paths: ['/api/v1/organizations/:organizationId/projects'], description: 'Project operations scoped to an organization.' },
    { name: 'Projects', paths: ['/api/v1/projects', '/api/projects'], description: 'Project creation and project read operations.' },
    { name: 'Milestones', paths: ['/api/v1/projects/:projectId/milestones', '/api/projects/:projectId/milestones'], description: 'Project-scoped milestone CRUD operations.' },
    { name: 'Tasks', paths: ['/api/v1/tasks', '/api/tasks', '/api/v1/projects/:projectId/tasks', '/api/projects/:projectId/tasks'], description: 'Task operations and project-scoped task routes.' },
    { name: 'Comments', paths: ['/api/v1', '/api'], description: 'Comment routes mounted at the versioned and legacy API roots.' },
    { name: 'Task import', paths: ['/api/v1', '/api'], description: 'Task import routes mounted at the versioned and legacy API roots.' },
    { name: 'Attachments', paths: ['/api/v1', '/api'], description: 'Attachment routes mounted at the versioned and legacy API roots.' },
    { name: 'Notifications', paths: ['/api/v1/notifications', '/api/notifications'], description: 'Notification endpoints.' },
    { name: 'Calendar', paths: ['/api/v1/calendar'], description: 'Calendar endpoints.' },
    { name: 'Onboarding', paths: ['/api/v1/onboarding'], description: 'Workspace onboarding endpoints.' },
    { name: 'Invitations', paths: ['/api/v1/invitations'], description: 'Organization invitation and acceptance endpoints.' },
    { name: 'Time entries', paths: ['/api/v1/organizations/:organizationId'], description: 'Time tracking routes scoped to an organization.' },
    { name: 'Retention', paths: ['/api/v1/organizations/:organizationId/retention'], description: 'Audit retention policy, runs, and legal holds.' }
  ]
});
