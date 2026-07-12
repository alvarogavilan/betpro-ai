export class DomainError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}

export const DOMAIN_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INVALID_INPUT',
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  MARKET_CLOSED: 'MARKET_CLOSED',
  INCOMPLETE_DATA: 'INCOMPLETE_DATA',
});
