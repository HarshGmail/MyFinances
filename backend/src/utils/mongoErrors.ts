import { MongoServerError } from 'mongodb';

const DUPLICATE_KEY_ERROR_CODE = 11000;

export function isDuplicateKeyError(err: unknown): boolean {
  return err instanceof MongoServerError && err.code === DUPLICATE_KEY_ERROR_CODE;
}

const INDEX_OPTIONS_CONFLICT_CODE = 85;
const INDEX_KEY_SPECS_CONFLICT_CODE = 86;

export function isIndexConflictError(err: unknown): boolean {
  return (
    err instanceof MongoServerError &&
    (err.code === INDEX_OPTIONS_CONFLICT_CODE || err.code === INDEX_KEY_SPECS_CONFLICT_CODE)
  );
}
