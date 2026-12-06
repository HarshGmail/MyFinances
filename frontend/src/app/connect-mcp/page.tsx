'use client';

import { useUserProfileQuery } from '@myfinances/core/api';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import {
  Bot,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AuthorizationError,
  MCP_BASE_URL,
  approveAuthorization,
  denyAuthorization,
  fetchAuthorizationRequest,
  type AuthorizationRequestDetails,
} from './mcpAuthorization';

const MCP_HEALTH_URL = `${MCP_BASE_URL}/health`;
const SUCCESS_REDIRECT_DELAY_MS = 800;
const FALLBACK_CLIENT_LABEL = 'the AI assistant';
const UNREACHABLE_SERVER_MESSAGE = 'Could not reach the MCP server. Please try again.';

type Status =
  | 'loading'
  | 'warming'
  | 'consent'
  | 'connecting'
  | 'denying'
  | 'success'
  | 'denied'
  | 'error';

async function warmUpServer(): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000); // wait up to 90s for cold start
  try {
    await fetch(MCP_HEALTH_URL, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function messageFromError(err: unknown): string {
  return err instanceof AuthorizationError ? err.message : UNREACHABLE_SERVER_MESSAGE;
}

function ConnectMcpContent() {
  const searchParams = useSearchParams();
  const requestId = searchParams.get('request_id');

  const { data: profile, isLoading, isError } = useUserProfileQuery();
  const [status, setStatus] = useState<Status>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [requestDetails, setRequestDetails] = useState<AuthorizationRequestDetails | null>(null);
  const hasStartedRef = useRef(false);

  const clientLabel = requestDetails?.clientName ?? FALLBACK_CLIENT_LABEL;

  const fail = useCallback((message: string) => {
    setStatus('error');
    setErrorMsg(message);
  }, []);

  useEffect(() => {
    if (!requestId) {
      fail('Invalid authorization request. Please try connecting again from your AI assistant.');
      return;
    }
    if (isError) {
      fail('Could not load your profile. Please make sure you are logged in.');
      return;
    }
    if (isLoading || !profile || hasStartedRef.current) return;
    if (!profile.ingestToken) {
      fail('No ingest token found. Please generate one on your Profile page first.');
      return;
    }

    hasStartedRef.current = true;

    const prepareConsent = async () => {
      setStatus('warming');
      try {
        await warmUpServer();
      } catch {
        fail('MCP server could not be reached. Please try again in a moment.');
        return;
      }

      try {
        setRequestDetails(await fetchAuthorizationRequest(requestId));
        setStatus('consent');
      } catch (err) {
        fail(messageFromError(err));
      }
    };

    prepareConsent();
  }, [profile, isLoading, isError, requestId, fail]);

  const handleApprove = async () => {
    if (!requestId || !profile?.ingestToken) return;
    setStatus('connecting');
    try {
      const redirectUrl = await approveAuthorization(requestId, profile.ingestToken);
      setStatus('success');
      setTimeout(() => {
        window.location.href = redirectUrl;
      }, SUCCESS_REDIRECT_DELAY_MS);
    } catch (err) {
      fail(messageFromError(err));
    }
  };

  const handleDeny = async () => {
    if (!requestId) return;
    setStatus('denying');
    try {
      const redirectUrl = await denyAuthorization(requestId);
      setStatus('denied');
      window.location.href = redirectUrl;
    } catch (err) {
      fail(messageFromError(err));
    }
  };

  return (
    <div className="min-h-dvh bg-zinc-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Connection diagram */}
        <div className="flex items-center justify-center gap-4 mb-8">
          <div className="flex flex-col items-center gap-2">
            <div className="w-14 h-14 rounded-2xl bg-indigo-600 flex items-center justify-center">
              <Wallet className="w-7 h-7 text-white" />
            </div>
            <span className="text-xs text-zinc-400 font-medium">My Finances</span>
          </div>

          <div className="flex items-center gap-1 mb-4">
            <div
              className={`w-8 h-0.5 transition-colors duration-500 ${status === 'loading' ? 'bg-zinc-700' : 'bg-indigo-500'}`}
            />
            <div
              className={`w-2 h-2 rounded-full transition-colors duration-700 ${status === 'success' ? 'bg-green-500' : status === 'error' || status === 'denied' ? 'bg-red-500' : status === 'loading' ? 'bg-zinc-700' : 'bg-indigo-500'}`}
            />
            <div
              className={`w-8 h-0.5 transition-colors duration-500 ${status === 'loading' ? 'bg-zinc-700' : 'bg-indigo-500'}`}
            />
          </div>

          <div className="flex flex-col items-center gap-2">
            <div className="w-14 h-14 rounded-2xl bg-zinc-800 flex items-center justify-center">
              <Bot className="w-7 h-7 text-zinc-300" />
            </div>
            <span className="text-xs text-zinc-400 font-medium max-w-24 truncate">
              {requestDetails?.clientName ?? 'AI assistant'}
            </span>
          </div>
        </div>

        {/* Card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center">
          {status === 'loading' && (
            <>
              <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Preparing connection</h1>
              <p className="text-zinc-400 text-sm">Fetching your credentials…</p>
            </>
          )}

          {status === 'warming' && (
            <>
              <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Waking up server</h1>
              <p className="text-zinc-400 text-sm">
                The server was sleeping — this takes about 30–60 seconds…
              </p>
            </>
          )}

          {status === 'consent' && requestDetails && (
            <>
              <ShieldCheck className="w-10 h-10 text-indigo-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Authorize access</h1>
              <p className="text-zinc-400 text-sm mb-6">
                <span className="text-white font-medium break-words">
                  {requestDetails.clientName}
                </span>{' '}
                at <span className="text-white font-medium">{requestDetails.redirectHost}</span>{' '}
                wants read and write access to your MyFinances data.
              </p>
              <div className="flex flex-col gap-2">
                <Button
                  onClick={handleApprove}
                  className="w-full bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  Approve
                </Button>
                <Button
                  variant="ghost"
                  onClick={handleDeny}
                  className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-zinc-200"
                >
                  Deny
                </Button>
              </div>
              <p className="text-zinc-500 text-xs mt-4">
                Only approve if you started this connection yourself.
              </p>
            </>
          )}

          {status === 'connecting' && (
            <>
              <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Connecting to {clientLabel}</h1>
              <p className="text-zinc-400 text-sm">Authorizing access to your finance data…</p>
            </>
          )}

          {status === 'success' && (
            <>
              <CheckCircle2 className="w-10 h-10 text-green-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Connected!</h1>
              <p className="text-zinc-400 text-sm">Redirecting you back to {clientLabel}…</p>
            </>
          )}

          {status === 'denying' && (
            <>
              <Loader2 className="w-10 h-10 text-zinc-500 animate-spin mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Cancelling</h1>
              <p className="text-zinc-400 text-sm">Letting {clientLabel} know you declined…</p>
            </>
          )}

          {status === 'denied' && (
            <>
              <XCircle className="w-10 h-10 text-red-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Access denied</h1>
              <p className="text-zinc-400 text-sm">Redirecting you back to {clientLabel}…</p>
            </>
          )}

          {status === 'error' && (
            <>
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold text-white mb-2">Connection failed</h1>
              <p className="text-zinc-400 text-sm mb-5">{errorMsg}</p>
              <div className="flex flex-col gap-2">
                {errorMsg.includes('ingest token') && (
                  <a
                    href="/profile"
                    className="w-full py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
                  >
                    Go to Profile
                  </a>
                )}
                {!errorMsg.includes('logged in') && (
                  <button
                    onClick={() => window.history.back()}
                    className="w-full py-2 px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium transition-colors"
                  >
                    Go back
                  </button>
                )}
                {errorMsg.includes('logged in') && (
                  <Link
                    href="/"
                    className="w-full py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors block text-center"
                  >
                    Log in
                  </Link>
                )}
              </div>
            </>
          )}
        </div>

        <p className="text-center text-xs text-zinc-600 mt-4">
          Approving grants {clientLabel} access to your expenses, stocks, and investments.
          <br />
          Revoke anytime by regenerating your ingest token on the{' '}
          <a href="/profile" className="text-zinc-500 hover:text-zinc-400 underline">
            Profile page
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export default function ConnectMcpPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-zinc-950 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
        </div>
      }
    >
      <ConnectMcpContent />
    </Suspense>
  );
}
