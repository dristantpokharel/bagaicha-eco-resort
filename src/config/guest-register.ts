/**
 * The guest register form, in one place. Change the fields here: the form on the Today screen and the booking
 * page, validation, the printed register and the CSV all read this list. Three fields have their own database
 * columns (`column`); every other field is stored under its `name` in the entry's `details`, so adding a plain
 * field needs no migration.
 */

export type RegisterFieldKind = "text" | "textarea" | "select" | "date";

export type RegisterField = {
  /** Form field name and the key in `details` (unless `column` is set). */
  name: string;
  label: string;
  kind: RegisterFieldKind;
  max: number;
  required: boolean;
  /** Only asked of, and required for, foreign nationals. */
  foreignOnly?: boolean;
  options?: readonly { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  /** Stored in its own column instead of `details`. */
  column?: "nationality" | "idType" | "idNumber";
  /** Masked on screen until someone with permission reveals it; never logged. */
  sensitive?: boolean;
};

export const ID_TYPE_OPTIONS = [
  { value: "PASSPORT", label: "Passport" },
  { value: "NATIONAL_ID", label: "National ID card" },
  { value: "CITIZENSHIP", label: "Citizenship certificate" },
  { value: "DRIVING_LICENCE", label: "Driving licence" },
  { value: "OTHER", label: "Other" },
] as const;

export const PURPOSE_OPTIONS = [
  { value: "HOLIDAY", label: "Holiday / leisure" },
  { value: "BUSINESS", label: "Business" },
  { value: "FAMILY", label: "Visiting family or friends" },
  { value: "EVENT", label: "Event or conference" },
  { value: "OTHER", label: "Other" },
] as const;

/** The main guest of a stay. */
export const MAIN_GUEST_FIELDS: readonly RegisterField[] = [
  { name: "nationality", label: "Nationality", kind: "text", max: 80, required: true, column: "nationality", placeholder: "e.g. Nepali" },
  { name: "idType", label: "ID type", kind: "select", max: 40, required: true, column: "idType", options: ID_TYPE_OPTIONS },
  { name: "idNumber", label: "ID number", kind: "text", max: 60, required: true, column: "idNumber", sensitive: true },
  { name: "address", label: "Address", kind: "textarea", max: 300, required: true },
  { name: "purposeOfVisit", label: "Purpose of visit", kind: "select", max: 40, required: true, options: PURPOSE_OPTIONS },
  { name: "visaNumber", label: "Visa number", kind: "text", max: 60, required: true, foreignOnly: true },
  { name: "visaExpiry", label: "Visa expiry", kind: "date", max: 10, required: true, foreignOnly: true },
];

/** Optional extra guests in a room: a name is needed, the rest is optional. */
export const EXTRA_GUEST_FIELDS: readonly RegisterField[] = [
  { name: "name", label: "Full name", kind: "text", max: 120, required: true },
  { name: "nationality", label: "Nationality", kind: "text", max: 80, required: false, column: "nationality" },
  { name: "idType", label: "ID type", kind: "select", max: 40, required: false, column: "idType", options: ID_TYPE_OPTIONS },
  { name: "idNumber", label: "ID number", kind: "text", max: 60, required: false, column: "idNumber", sensitive: true },
];

/** Nationalities that count as "not foreign" (lowercase). Everyone else is asked for visa details. */
export const HOME_NATIONALITIES: readonly string[] = ["nepali", "nepalese", "nepal"];

export const MAX_EXTRA_GUESTS_PER_ROOM = 8;

/** The register report and CSV. */
export const REGISTER_EXPORT = {
  /** Longest range the report will cover at once. */
  maxRangeDays: 366,
};

/** Shown beside the form: photos of IDs are not kept in this system. */
export const ID_PHOTO_NOTE = "ID photos are not stored here. Check the original ID and enter its details.";
