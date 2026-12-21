/**
 * Shared validation constants synchronized with firebase-blueprint.json and firestore.rules.
 */

export const SCHEMA_LIMITS = {
  idMax: 128,
  emailMax: 160,
  displayNameMin: 2,
  displayNameMax: 80,
  phoneMax: 24,
  gymNameMin: 2,
  gymNameMax: 100,
  cityMin: 2,
  cityMax: 60,
  addressMax: 200,
  descriptionMax: 500,
  urlMax: 400,
  notesMax: 300,
  planNameMax: 80,
  referenceMax: 100,
  classTitleMax: 100,
  coachMax: 80,
  capacityMax: 500,
  amountMax: 100_000_000,
  inviteCodeMin: 6,
  inviteCodeMax: 16,
  auditActionMax: 80,
} as const;

export const SCHEMA_PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  inviteCode: /^[A-Z0-9-]+$/,
  phone: /^$|^[+0-9\s\-()]{7,24}$/,
  dateKey: /^\d{4}-\d{2}-\d{2}$/,
  timeHHMM: /^([01]\d|2[0-3]):[0-5]\d$/,
  auditAction: /^[a-z0-9_.]+$/,
} as const;

export const SUPER_ADMIN_OWNER_EMAIL = 'hhmyd6748@gmail.com';
