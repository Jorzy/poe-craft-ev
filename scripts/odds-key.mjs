// Stable key for an odds spec: object keys sorted at every level.
const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v;
export const oddsKey = (o) => JSON.stringify(stable(o));
