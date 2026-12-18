export function selectMigrationPlan(names, appliedNames, from) {
  if (!from) return names;
  const start = names.indexOf(from);
  if (start < 0) throw new Error(`Unknown starting migration: ${from}`);
  const applied = new Set(appliedNames);
  const missing = names.slice(0, start).filter(name => !applied.has(name));
  if (missing.length) throw new Error(`Earlier migrations must be applied first: ${missing.join(', ')}`);
  return names.slice(start);
}
