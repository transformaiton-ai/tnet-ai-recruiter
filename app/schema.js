// Checks an AI answer against the JSON Schema it was asked for, before the app uses it.
// Covers the parts of JSON Schema the files in app/schemas use. Returns '' when valid, or the first problem.
function validate(schema, value, at = 'answer') {
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.join(', ')}`;
  const types = [].concat(schema.type || []);
  if (types.length && !types.some(t => isType(t, value))) return `${at} must be ${types.join(' or ')}`;
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) return `${at} must be at least ${schema.minimum}`;
    if (schema.maximum != null && value > schema.maximum) return `${at} must be at most ${schema.maximum}`;
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) return `${at} needs at least ${schema.minItems} items`;
    if (schema.maxItems != null && value.length > schema.maxItems) return `${at} can have at most ${schema.maxItems} items`;
    if (schema.items) for (let i = 0; i < value.length; i++) { const e = validate(schema.items, value[i], `${at}[${i}]`); if (e) return e; }
  } else if (value && typeof value === 'object') {
    const props = schema.properties || {};
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) return `${at}.${k} is missing`;
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(props, k)) { const e = validate(props[k], v, `${at}.${k}`); if (e) return e; }
      else if (schema.additionalProperties === false) return `${at}.${k} is not expected`;
    }
  }
  return '';
}

function isType(type, v) {
  if (type === 'null') return v === null;
  if (type === 'array') return Array.isArray(v);
  if (type === 'object') return !!v && typeof v === 'object' && !Array.isArray(v);
  if (type === 'integer') return Number.isInteger(v);
  if (type === 'number') return typeof v === 'number' && Number.isFinite(v);
  return typeof v === type;
}

module.exports = { validate };
