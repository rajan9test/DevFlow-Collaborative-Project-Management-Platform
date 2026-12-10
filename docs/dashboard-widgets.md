# Dashboard widgets

The `/dashboard` page currently supports a small in-memory layout for two widget shells:

- **Project Progress** (`projectProgress`) is intended to summarize projects and task counts by status.
- **My Assigned Tasks** (`assignedTasks`) is intended to list tasks assigned to the current user.

The repository currently has no dashboard data API or frontend authentication/token provider. The widgets therefore show a **“Data integration not connected”** message and do not display project or task values.

## Layout behavior in this phase

The default order is Project Progress followed by My Assigned Tasks. Users can add either widget once, remove widgets, move them up or down, restore the default order, and use the empty state when no widgets are selected. Unsupported IDs and duplicate IDs are rejected by the layout validator.

`dashboardLayoutStore.js` is a temporary adapter implementing `loadLayout`, `saveLayout`, and `resetLayout`. It keeps state in the running JavaScript module only. A full page refresh or browser restart restores defaults; this is not durable persistence and does not use browser storage.

## Future persistence integration

The dashboard page depends on the layout-store interface rather than a browser storage API. An approved future adapter can implement the same asynchronous methods using the protected server preference API. That integration requires an existing frontend token provider; this feature does not create or store authentication tokens. Server-side per-user authorization, preference persistence, and project/task data APIs are not implemented here.
