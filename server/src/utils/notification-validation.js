const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateNotificationInput(input) {
  if (!isPlainObject(input)) {
    return { valid: false, error: 'Notification input must be an object' };
  }

  if (typeof input.recipientId !== 'string' || !input.recipientId.trim()) {
    return { valid: false, error: 'recipientId is required' };
  }

  if (typeof input.type !== 'string' || !input.type.trim()) {
    return { valid: false, error: 'type is required' };
  }

  if (!isPlainObject(input.payload)) {
    return { valid: false, error: 'payload must be an object' };
  }

  return { valid: true, error: null };
}
