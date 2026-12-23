import { isDate } from './dates.js';

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function text(value, label, { max = 80, required = false } = {}) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && !clean) throw new InputError(`Preencha ${label}.`);
  if (clean.length > max) throw new InputError(`${label} deve ter até ${max} caracteres.`);
  return clean;
}

export function amount(value, label) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e9) {
    throw new InputError(`${label} deve ser um número positivo.`);
  }
  return value;
}

export function date(value, label) {
  if (!isDate(value)) throw new InputError(`${label} inválida.`);
  return value;
}
