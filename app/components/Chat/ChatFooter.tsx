import { FREE_WINDOW_LIMIT } from '@/lib/chat/free-limits';
import type { useSignInLink } from '@/app/hooks/useSignInLink';

type SignInLink = ReturnType<typeof useSignInLink>;

interface ChatFooterProps {
  providerLimit: boolean;
  windowResetsAt: number | null;
  countdown: string;
  email: string | null;
  signInLink: SignInLink;
  isMaintainer: boolean;
  usage: { freeRemaining: number; creditsRemaining: number } | null;
}

const ProviderLimitNotice = ({ visible }: { visible: boolean }) => {
  if (!visible) return null;

  return (
    <div
      className="border-t border-base-300 px-4 py-3 text-center text-sm text-base-content"
      data-testid="provider-limit-notice"
    >
      The chat is resting. It runs on free AI models, and they have hit their limit for now. This
      message didn&apos;t count against yours. Try again later.
    </div>
  );
};

const SignInForm = ({ signInLink }: { signInLink: SignInLink }) => {
  const { address, setAddress, sending, sent, error, send, useAnotherAddress } = signInLink;

  if (sent) {
    return (
      <>
        <p className="text-center text-xs text-success">Check your email for a sign-in link.</p>
        <button
          type="button"
          onClick={useAnotherAddress}
          className="mx-auto block text-xs text-base-content underline underline-offset-2"
          data-testid="chat-sign-in-another"
        >
          Use another email
        </button>
      </>
    );
  }

  return (
    <>
      <p className="text-base-content/50 text-center text-xs">
        Want more? Sign in to link donations.
      </p>
      <div className="flex gap-2">
        <input
          type="email"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Email"
          data-testid="chat-sign-in-email"
          className="flex-1 rounded-md border border-base-300 bg-base-100 px-3 py-1.5 text-sm"
        />
        <button
          onClick={() => void send()}
          disabled={sending || !address}
          data-testid="chat-sign-in-submit"
          className="btn btn-primary btn-sm whitespace-nowrap rounded-md"
        >
          {sending ? '...' : 'Send link'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-center text-xs text-error" data-testid="chat-sign-in-error">
          {error}
        </p>
      )}
    </>
  );
};

const WindowRateLimit = ({
  windowResetsAt,
  providerLimit,
  countdown,
  email,
  signInLink,
}: {
  windowResetsAt: number | null;
  providerLimit: boolean;
  countdown: string;
  email: string | null;
  signInLink: SignInLink;
}) => {
  if (!windowResetsAt || providerLimit) return null;

  return (
    <div className="space-y-3 border-t border-base-300 px-4 py-3" data-testid="rate-limit-section">
      <p className="text-base-content/60 text-center text-xs">
        Free messages reset in {countdown}.
      </p>
      {!email ? (
        <div className="space-y-2">
          <SignInForm signInLink={signInLink} />
          <a
            href="https://buymeacoffee.com/whoclinches"
            target="_blank"
            rel="noopener noreferrer"
            className="text-base-content/50 block text-center text-xs underline"
          >
            Support on Buy Me a Coffee
          </a>
        </div>
      ) : (
        <div className="text-center">
          <a
            href="https://buymeacoffee.com/whoclinches"
            target="_blank"
            rel="noopener noreferrer"
            className="text-base-content/50 text-xs underline"
          >
            Get more credits on Buy Me a Coffee
          </a>
        </div>
      )}
    </div>
  );
};

const MaintainerBadge = ({ visible }: { visible: boolean }) => {
  if (!visible) return null;

  return (
    <div
      className="border-t border-base-300 px-4 py-1 text-center text-[10px] text-success"
      data-testid="maintainer-badge"
    >
      Maintainer mode
    </div>
  );
};

const UsageDisplay = ({
  usage,
  windowResetsAt,
  providerLimit,
  isMaintainer,
  countdown,
}: {
  usage: { freeRemaining: number; creditsRemaining: number } | null;
  windowResetsAt: number | null;
  providerLimit: boolean;
  isMaintainer: boolean;
  countdown: string;
}) => {
  if (!usage || windowResetsAt || providerLimit || isMaintainer) return null;

  return (
    <div
      className="flex flex-col items-center border-t border-base-300 px-4 py-1"
      data-testid="usage-display"
    >
      <div className="text-base-content/40 flex items-center gap-1.5 text-[10px]">
        <span>Remaining Messages:</span>
        {usage.creditsRemaining > 0 ? (
          <>
            <span>{`${usage.freeRemaining}/${FREE_WINDOW_LIMIT}`} free</span>
            <span>{usage.creditsRemaining} donation</span>
          </>
        ) : (
          <span>{`${usage.freeRemaining}/${FREE_WINDOW_LIMIT}`}</span>
        )}
        {countdown && <span>— resets in {countdown}</span>}
      </div>
      {usage.freeRemaining === 0 && usage.creditsRemaining === 0 && (
        <p className="text-base-content/40 text-[10px]">
          You&apos;ve run out of free messages. If you don&apos;t want to wait, you can{' '}
          <a
            href="https://buymeacoffee.com/whoclinches"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            donate to server costs here
          </a>{' '}
          and you&apos;ll regain immediate access.
        </p>
      )}
    </div>
  );
};

const ChatFooter = ({
  providerLimit,
  windowResetsAt,
  countdown,
  email,
  signInLink,
  isMaintainer,
  usage,
}: ChatFooterProps) => (
  <>
    <ProviderLimitNotice visible={providerLimit} />
    <WindowRateLimit
      windowResetsAt={windowResetsAt}
      providerLimit={providerLimit}
      countdown={countdown}
      email={email}
      signInLink={signInLink}
    />
    <MaintainerBadge visible={isMaintainer} />
    <UsageDisplay
      usage={usage}
      windowResetsAt={windowResetsAt}
      providerLimit={providerLimit}
      isMaintainer={isMaintainer}
      countdown={countdown}
    />
  </>
);

export default ChatFooter;
