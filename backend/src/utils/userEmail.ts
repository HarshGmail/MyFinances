import { CollationOptions } from 'mongodb';

export const USER_EMAIL_COLLATION: CollationOptions = { locale: 'en', strength: 2 };
