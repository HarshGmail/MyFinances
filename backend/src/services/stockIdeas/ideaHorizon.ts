import { IdeaStyle } from './ideaValidation';
import { shiftIstDate } from './nseClock';

const SWING_HORIZON_DAYS = 56;
const LONG_TERM_HORIZON_MONTHS = 24;

export function horizonEndsOn(style: IdeaStyle, issuedOn: string): string {
  return style === 'swing'
    ? shiftIstDate(issuedOn, { days: SWING_HORIZON_DAYS })
    : shiftIstDate(issuedOn, { months: LONG_TERM_HORIZON_MONTHS });
}
