import type { Role } from './access.ts';

function text(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'string') throw new Error(`${label} is not valid.`);
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max) throw new Error(`${label} must be ${min} to ${max} characters.`);
  return cleaned;
}

export function projectInput(input: Record<string, unknown>) {
  return { name: text(input.name, 'Project name', 1, 120), description: text(input.description, 'Description', 0, 2000) };
}

export function memberInput(input: Record<string, unknown>) {
  const name = text(input.name, 'Name', 1, 120);
  const email = text(input.email, 'Email', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('The email address is not valid.');
  if (!['Admin', 'Editor', 'Viewer'].includes(String(input.role))) throw new Error('The role is not valid.');
  const password = input.password;
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('The initial password must be 12 to 128 characters.');
  }
  return { name, email, role: input.role as Role, password };
}

export function uuidInput(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error('The ID is not valid.');
  }
  return value;
}
