import axios from 'axios';
import { compactJSON } from './compact.js';

export type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

type BackendErrorBody = {
  message?: string;
  issues?: { path?: (string | number)[]; message?: string }[];
};

export function jsonResult(data: unknown): ToolResult {
  return { content: [{ type: 'text', text: compactJSON(data) }] };
}

function describeIssue(issue: { path?: (string | number)[]; message?: string }): string {
  const field = issue.path?.length ? `${issue.path.join('.')}: ` : '';
  return `${field}${issue.message ?? 'invalid'}`;
}

export function describeBackendError(err: unknown): string {
  if (!axios.isAxiosError(err)) {
    return err instanceof Error ? err.message : String(err);
  }
  const body = err.response?.data as BackendErrorBody | undefined;
  const status = err.response?.status;
  const message = body?.message ?? err.message;
  const issues = (body?.issues ?? []).map(describeIssue);
  const statusPrefix = status ? `HTTP ${status}: ` : '';
  return issues.length
    ? `${statusPrefix}${message} (${issues.join('; ')})`
    : `${statusPrefix}${message}`;
}

export function errorResult(err: unknown): ToolResult {
  return { content: [{ type: 'text', text: describeBackendError(err) }], isError: true };
}

export async function runTool(call: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return jsonResult(await call());
  } catch (err) {
    return errorResult(err);
  }
}
