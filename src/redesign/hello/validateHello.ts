import { MAX_SUBJECT_INPUT } from "./topics";

export interface HelloFormValues {
  name: string;
  email: string;
  subject: string;
  message: string;
}

export type HelloFieldName = keyof HelloFormValues;
export type HelloFieldErrors = Partial<Record<HelloFieldName, string>>;

// Matches api/shared/submissions.js and src/components/Contact/validateForm.js.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_NAME = 100;
export const MAX_EMAIL = 254;
export const MIN_MESSAGE = 10;
export const MAX_MESSAGE = 5000;

export function validateField(field: HelloFieldName, raw: string): string | undefined {
  const value = raw.trim();
  switch (field) {
    case "name":
      if (!value) return "Enter your name.";
      if (value.length > MAX_NAME) return `Keep your name under ${MAX_NAME} characters.`;
      return undefined;
    case "email":
      if (!value) return "Enter your email address.";
      if (value.length > MAX_EMAIL) return `Keep your email under ${MAX_EMAIL} characters.`;
      if (!EMAIL_PATTERN.test(value)) {
        return "Enter a valid email address, like name@company.com.";
      }
      return undefined;
    case "subject":
      if (value.length > MAX_SUBJECT_INPUT) {
        return `Keep the subject line under ${MAX_SUBJECT_INPUT} characters.`;
      }
      return undefined;
    case "message":
      if (!value) return "Write a short message.";
      if (value.length < MIN_MESSAGE) {
        return `Write at least ${MIN_MESSAGE} characters so there's enough context to reply.`;
      }
      if (value.length > MAX_MESSAGE) {
        return `Keep your message under ${MAX_MESSAGE.toLocaleString()} characters.`;
      }
      return undefined;
  }
}

const FIELD_ORDER: HelloFieldName[] = ["name", "email", "subject", "message"];

export function validateHelloFields(values: HelloFormValues): {
  errors: HelloFieldErrors;
  firstInvalid: HelloFieldName | null;
} {
  const errors: HelloFieldErrors = {};
  let firstInvalid: HelloFieldName | null = null;

  for (const field of FIELD_ORDER) {
    const error = validateField(field, values[field]);
    if (error) {
      errors[field] = error;
      if (!firstInvalid) firstInvalid = field;
    }
  }

  return { errors, firstInvalid };
}
