// A small checker for the parts of JSON Schema that docs/report.schema.json uses.
// Returns a list of problems; an empty list means the value fits.
export function check(schema, value, path = 'report') {
  const problems = [];
  const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : Number.isInteger(value) ? 'integer' : typeof value;
  if ('const' in schema && value !== schema.const) problems.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) problems.push(`${path}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`);
  if (schema.type && schema.type !== kind) problems.push(`${path}: expected ${schema.type}, got ${kind}`);
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) problems.push(`${path}: does not match ${schema.pattern}`);
  if (schema.oneOf) {
    const fits = schema.oneOf.map((option) => check(option, value, path));
    if (fits.filter((list) => !list.length).length !== 1) problems.push(`${path}: fits ${fits.filter((list) => !list.length).length} of the allowed shapes (${fits.map((list) => list[0]).filter(Boolean).join(' | ')})`);
  }
  if (kind === 'array' && schema.items) value.forEach((item, i) => problems.push(...check(schema.items, item, `${path}[${i}]`)));
  if (kind === 'object') {
    for (const key of schema.required || []) if (!(key in value)) problems.push(`${path}: missing ${key}`);
    for (const [key, item] of Object.entries(value)) {
      const known = schema.properties && schema.properties[key];
      if (known) problems.push(...check(known, item, `${path}.${key}`));
      else if (schema.additionalProperties === false) problems.push(`${path}: unexpected ${key}`);
      else if (schema.additionalProperties) problems.push(...check(schema.additionalProperties, item, `${path}.${key}`));
    }
  }
  return problems;
}
