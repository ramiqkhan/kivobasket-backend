/** "Meezan Canola Oil 5L" -> "meezan-canola-oil-5l" */
function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Adds a short suffix when the slug is already taken. */
async function uniqueSlug(Model, base) {
  if (!base) return base;
  if (!(await Model.exists({ _id: base }))) return base;
  return `${base}-${Date.now().toString(36).slice(-4)}`;
}

module.exports = { slugify, uniqueSlug };
