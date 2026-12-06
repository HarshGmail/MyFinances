import express, { NextFunction, Request, RequestHandler, Response } from 'express';

const DEFAULT_JSON_BODY_LIMIT = '1mb';
export const WEBHOOK_BODY_LIMIT = '1mb';

interface LargeJsonRoute {
  path: RegExp;
  limit: string;
}

const LARGE_JSON_ROUTES: LargeJsonRoute[] = [
  { path: /^\/api\/epf\/parse-passbook\/?$/i, limit: '20mb' },
  { path: /^\/api\/email-integration\/import\/?$/i, limit: '5mb' },
  { path: /^\/api\/vault\/rekey\/?$/i, limit: '10mb' },
  { path: /^\/api\/wallets\/[^/]+\/rotate\/?$/i, limit: '10mb' },
];

const RAW_BODY_ROUTES: RegExp[] = [/^\/api\/webhooks\/email-received\/?$/i];

const defaultJsonParser = express.json({ limit: DEFAULT_JSON_BODY_LIMIT });
const urlEncodedParser = express.urlencoded({ extended: true });

const largeJsonParsers = LARGE_JSON_ROUTES.map(({ path, limit }) => ({
  path,
  parser: express.json({ limit }),
}));

function jsonParserFor(path: string): RequestHandler {
  return largeJsonParsers.find((route) => route.path.test(path))?.parser ?? defaultJsonParser;
}

export function routeReadsRawBody(path: string): boolean {
  return RAW_BODY_ROUTES.some((route) => route.test(path));
}

export function parseJsonBody(req: Request, res: Response, next: NextFunction): void {
  if (routeReadsRawBody(req.path)) {
    next();
    return;
  }
  jsonParserFor(req.path)(req, res, next);
}

export function parseUrlEncodedBody(req: Request, res: Response, next: NextFunction): void {
  if (routeReadsRawBody(req.path)) {
    next();
    return;
  }
  urlEncodedParser(req, res, next);
}
