/**
 * Pakistani mobile numbers.
 * Accepts 03XXXXXXXXX, 3XXXXXXXXX, +923XXXXXXXXX, 923XXXXXXXXX, with spaces/dashes.
 * Stores one canonical format: 03XXXXXXXXX (11 digits).
 */
function normalizePkPhone(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  const digits = String(input).replace(/[\s\-().]/g, '').replace(/^\+/, '');

  let local;
  if (/^923\d{9}$/.test(digits)) local = `0${digits.slice(2)}`;
  else if (/^03\d{9}$/.test(digits)) local = digits;
  else if (/^3\d{9}$/.test(digits)) local = `0${digits}`;
  else return null;

  return local;
}

function isValidPkPhone(input) {
  return normalizePkPhone(input) !== null;
}

/** 03001234567 -> 923001234567 (for wa.me links / SMS gateways). */
function toInternational(phone) {
  const local = normalizePkPhone(phone);
  return local ? `92${local.slice(1)}` : null;
}

/** 03001234567 -> +923001234567 (the format the dashboard displays and links). */
function toPlus92(phone) {
  const intl = toInternational(phone);
  return intl ? `+${intl}` : phone || null;
}

module.exports = { normalizePkPhone, isValidPkPhone, toInternational, toPlus92 };
