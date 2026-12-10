export const MAX_FILE_SIZE_BYTES = 1024 * 1024;

export const ACCEPTED_FILE_EXTENSIONS = ['.csv', '.tsv'];

export const ACCEPTED_MIME_TYPES = [
  'text/csv',
  'text/plain',
  'text/tab-separated-values',
  'application/csv',
  'application/vnd.ms-excel',
];

export const IMPORT_FIELD_DEFINITIONS = [
  {
    key: 'title',
    label: 'Title',
    required: true,
    hint: 'Required. A short name for the task.',
  },
  {
    key: 'description',
    label: 'Description',
    hint: 'Optional details about the task.',
  },
  {
    key: 'status',
    label: 'Status',
    hint: 'TODO, IN_PROGRESS or DONE. Defaults to TODO.',
  },
  {
    key: 'priority',
    label: 'Priority',
    hint: 'LOW, MEDIUM, HIGH or URGENT. Defaults to MEDIUM.',
  },
  {
    key: 'dueDate',
    label: 'Due date',
    hint: 'YYYY-MM-DD or an ISO date. Optional.',
  },
];

export const FIELD_ALIASES = {
  title: ['title', 'task', 'task title', 'name', 'summary', 'subject'],
  description: ['description', 'details', 'notes', 'body'],
  status: ['status', 'state'],
  priority: ['priority', 'severity', 'importance'],
  dueDate: ['due date', 'duedate', 'due', 'deadline', 'date'],
};
