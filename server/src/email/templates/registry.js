import { ZodError } from 'zod';
import { EmailTemplateError } from '../errors.js';
import { passwordResetTemplateV1 } from './password-reset.v1.js';

function formatZodIssues(error) {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'variables';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

function parseVersionParts(version) {
  const normalized = String(version).trim().replace(/^v/i, '');
  if (!/^\d+(?:\.\d+)*$/.test(normalized)) return null;
  return normalized.split('.').map((part) => Number(part));
}

function compareTemplateVersions(left, right) {
  const leftParts = parseVersionParts(left);
  const rightParts = parseVersionParts(right);

  if (leftParts && rightParts) {
    const length = Math.max(leftParts.length, rightParts.length);
    for (let i = 0; i < length; i += 1) {
      const a = leftParts[i] ?? 0;
      const b = rightParts[i] ?? 0;
      if (a !== b) return a - b;
    }
    return 0;
  }

  return String(left).localeCompare(String(right), undefined, { numeric: true });
}

/**
 * Creates a versioned email template registry with strict variable validation.
 */
export function createTemplateRegistry(initialTemplates = [passwordResetTemplateV1]) {
  const templates = new Map();

  function register(template) {
    if (!template || typeof template.id !== 'string' || typeof template.version !== 'string') {
      throw new EmailTemplateError('Template must define string id and version', {
        code: 'EMAIL_TEMPLATE_INVALID_DEFINITION',
      });
    }
    if (typeof template.render !== 'function') {
      throw new EmailTemplateError(`Template "${template.id}@${template.version}" must define render()`, {
        code: 'EMAIL_TEMPLATE_INVALID_DEFINITION',
      });
    }

    let entry = templates.get(template.id);
    if (!entry) {
      entry = { latestVersion: template.version, versions: new Map() };
      templates.set(template.id, entry);
    }

    entry.versions.set(template.version, template);
    if (compareTemplateVersions(template.version, entry.latestVersion) > 0) {
      entry.latestVersion = template.version;
    }
  }

  for (const template of initialTemplates) {
    register(template);
  }

  function getTemplate(templateId, version) {
    const entry = templates.get(templateId);
    if (!entry) {
      throw new EmailTemplateError(`Unknown email template: "${templateId}"`, {
        code: 'EMAIL_TEMPLATE_NOT_FOUND',
        field: 'templateId',
      });
    }

    const resolvedVersion = version ?? entry.latestVersion;
    const template = entry.versions.get(resolvedVersion);
    if (!template) {
      throw new EmailTemplateError(
        `Unknown version "${resolvedVersion}" for email template "${templateId}"`,
        {
          code: 'EMAIL_TEMPLATE_VERSION_NOT_FOUND',
          field: 'version',
        },
      );
    }

    return template;
  }

  function render(templateId, variables, { version } = {}) {
    if (variables === null || typeof variables !== 'object' || Array.isArray(variables)) {
      throw new EmailTemplateError('Template variables must be a plain object', {
        code: 'EMAIL_TEMPLATE_VARIABLES_INVALID',
        field: 'variables',
      });
    }

    const template = getTemplate(templateId, version);
    try {
      return template.render(variables);
    } catch (error) {
      if (error instanceof EmailTemplateError) throw error;
      if (error instanceof ZodError) {
        const firstField = error.issues[0]?.path?.[0] ? String(error.issues[0].path[0]) : 'variables';
        throw new EmailTemplateError(
          `Invalid variables for template "${template.id}@${template.version}": ${formatZodIssues(error)}`,
          {
            code: 'EMAIL_TEMPLATE_VARIABLES_INVALID',
            field: firstField,
            cause: error,
          },
        );
      }
      throw new EmailTemplateError(
        `Failed to render template "${template.id}@${template.version}"`,
        {
          code: 'EMAIL_TEMPLATE_RENDER_FAILED',
          cause: error,
        },
      );
    }
  }

  function listTemplates() {
    return [...templates.entries()].map(([id, entry]) => ({
      id,
      latestVersion: entry.latestVersion,
      versions: [...entry.versions.keys()],
    }));
  }

  return {
    register,
    getTemplate,
    render,
    listTemplates,
  };
}

export const defaultTemplateRegistry = createTemplateRegistry();
