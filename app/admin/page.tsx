'use client';

import { useEffect, useState, useCallback } from 'react';
import { FREE_WINDOW_LIMIT } from '@/lib/chat/free-limits';
import { cn } from '@/lib/utils';
import { Button } from '@/app/components/Button';
import { Divider, LoadingSpinner } from '@/app/components/Common';
import { HiCheck } from 'react-icons/hi2';
import RedisKeysTable, { type RedisKey } from './components/RedisKeysTable';
import KnowledgeStatusPanel from './components/KnowledgeStatusPanel';
import ChatCreditsPanel, { type CreditStats } from './components/ChatCreditsPanel';
import RagSourcesPanel from './components/RagSourcesPanel';
import FeedbackPanel from './components/FeedbackPanel';
import { useAdminFetch } from './hooks/useAdminFetch';

interface RuntimeConfig {
  fixtureYearOn: boolean;
  fixtureYear: number | null;
  graphqlOn: boolean;
  redisOn: boolean;
  rateLimitOn: boolean;
  inSeasonOverride: boolean;
  aiChatOn: boolean;
  ragOn: boolean;
  chatRateLimitOn: boolean;
  environment: 'local' | 'preview' | 'production';
  availableFixtureYears: number[];
  cascadeEffects?: string[];
}

interface KnowledgeStatus {
  totalChunks: number;
  lastBatchId: string | null;
  lastIngestedAt: string | null;
  byConference: Record<string, number>;
  apiKeys: {
    nvidia: { configured: boolean };
    cloudflare: { configured: boolean };
    voyage: { configured: boolean };
  };
  tokenUsage: {
    month: { input: number; output: number; messages: number };
  };
  lastEmbeddingError: { timestamp: string; message: string } | null;
  cfbdAiUsage: Array<{ endpoint: string; calls: number }>;
}

interface CfbdStatus {
  remainingCalls: number | null;
  tierLimit: number | null;
  patronLevel: number | null;
  activeKeyIndex: number;
  poolSize: number;
  usage: Record<string, unknown>;
}

export default function AdminPage() {
  const adminFetch = useAdminFetch();
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [cfbdStatus, setCfbdStatus] = useState<CfbdStatus | null>(null);
  const [knowledgeStatus, setKnowledgeStatus] = useState<KnowledgeStatus | null>(null);
  const [creditStats, setCreditStats] = useState<CreditStats | null>(null);
  const [redisKeys, setRedisKeys] = useState<RedisKey[]>([]);
  const [redisKeysError, setRedisKeysError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [cascadeMessages, setCascadeMessages] = useState<string[]>([]);

  const showMessage = useCallback((msg: string) => {
    setActionMessage(msg);
    setTimeout(() => setActionMessage(null), 3000);
  }, []);

  const fetchConfig = useCallback(async () => {
    const res = await adminFetch('/api/admin/config');
    if (!res) return;
    const data = await res.json();
    setConfig(data);
    if (data.cascadeEffects?.length) {
      setCascadeMessages(data.cascadeEffects);
      setTimeout(() => setCascadeMessages([]), 5000);
    }
  }, [adminFetch]);

  const fetchCfbdStatus = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/cfbd-status');
      if (!res) return;
      const data = await res.json();
      setCfbdStatus(data);
    } catch {
      /* CFBD status not available */
    }
  }, [adminFetch]);

  const fetchKnowledgeStatus = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/knowledge-status');
      if (!res) return;
      const data = await res.json();
      setKnowledgeStatus(data);
    } catch {
      /* Knowledge status not available */
    }
  }, [adminFetch]);

  const fetchCreditStats = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/credit-stats');
      if (!res) return;
      const data = await res.json();
      setCreditStats(data);
    } catch {
      /* Credit stats not available */
    }
  }, [adminFetch]);

  const fetchRedisKeys = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/redis-keys');
      if (!res) return;
      const data = await res.json();
      setRedisKeys(data.keys ?? []);
      setRedisKeysError(data.keys ? null : data.error);
    } catch {
      setRedisKeysError('The list of keys could not be read');
    }
  }, [adminFetch]);

  const deleteRedisKeys = useCallback(
    async (keys: string[]) => {
      const res = await adminFetch('/api/admin/redis-keys', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys }),
      });
      if (!res) return;
      const data = await res.json();
      showMessage(`Deleted ${data.deletedCount} keys`);
      void fetchRedisKeys();
    },
    [adminFetch, showMessage, fetchRedisKeys]
  );

  useEffect(() => {
    const load = async () => {
      await Promise.all([
        fetchConfig(),
        fetchCfbdStatus(),
        fetchKnowledgeStatus(),
        fetchCreditStats(),
        fetchRedisKeys(),
      ]);
      setLoading(false);
    };
    void load();
  }, [fetchConfig, fetchCfbdStatus, fetchKnowledgeStatus, fetchCreditStats, fetchRedisKeys]);

  const updateConfig = async (patch: Partial<RuntimeConfig>) => {
    const res = await adminFetch('/api/admin/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res) return;
    const data = await res.json();
    setConfig(data);
    if (data.cascadeEffects?.length) {
      setCascadeMessages(data.cascadeEffects);
      setTimeout(() => setCascadeMessages([]), 5000);
    }
  };

  const flushRedis = async () => {
    const res = await adminFetch('/api/admin/flush-redis', { method: 'POST' });
    if (!res) return;
    const data = await res.json();
    showMessage(data.message ?? data.error);
    void fetchRedisKeys();
  };

  const clearDb = async (target?: string) => {
    const res = await adminFetch('/api/admin/clear-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
    });
    if (!res) return;
    const data = await res.json();
    showMessage(data.message ?? data.error);
  };

  if (loading || !config) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  const isLocal = config.environment === 'local';
  const isPreview = config.environment === 'preview';

  return (
    <div className="mx-auto space-y-6 px-4 sm:px-8">
      <h1 className="text-2xl font-bold">Admin Dashboard</h1>

      {actionMessage && (
        <div className="bg-info/10 rounded-lg border border-info px-4 py-3 text-sm text-info">
          {actionMessage}
        </div>
      )}

      {cascadeMessages.length > 0 && (
        <div className="bg-warning/10 rounded-lg border border-warning px-4 py-3 text-sm text-warning">
          <p className="font-semibold">Cascade effects applied:</p>
          <ul className="mt-1 list-inside list-disc">
            {cascadeMessages.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {isLocal && (
        <Card title={config.environment}>
          <Toggle
            label="Fixture Year"
            description="Override season with fixture data (requires JSON server)"
            checked={config.fixtureYearOn}
            onChange={(v) => updateConfig({ fixtureYearOn: v })}
          />

          {config.fixtureYearOn && (
            <div className="dropdown mt-2">
              <label
                tabIndex={0}
                className="btn btn-ghost btn-sm border border-stroke font-semibold"
              >
                {config.fixtureYear ?? config.availableFixtureYears[0] ?? 'Year'}
              </label>
              <ul className="dropdown-content menu z-[1] w-32 rounded-lg border-2 border-stroke bg-base-100 p-2 shadow-lg">
                {config.availableFixtureYears.map((year) => {
                  const selected = year === (config.fixtureYear ?? config.availableFixtureYears[0]);
                  return (
                    <li key={year}>
                      <a
                        onClick={(e) => {
                          e.preventDefault();
                          void updateConfig({ fixtureYear: year });
                          (document.activeElement as HTMLElement)?.blur();
                        }}
                        className={cn(
                          'dropdown-close flex items-center gap-2 rounded-md py-2 pl-[calc(0.75rem+1rem+0.5rem)] pr-3 font-semibold',
                          selected && 'bg-base-200 text-primary dark:text-accent'
                        )}
                      >
                        {selected ? (
                          <HiCheck className="absolute left-3 h-4 w-4 flex-shrink-0 text-primary dark:text-accent" />
                        ) : (
                          <span className="absolute left-3 h-4 w-4" />
                        )}
                        <span>{year}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <Divider className="my-4" />

          <h3 className="mb-3 font-semibold text-red-700">Danger Zone</h3>
          <div className="flex flex-wrap gap-2">
            <Button size="md" color="error" onClick={() => clearDb('local')}>
              Clear Dev Database
            </Button>
            <Button size="md" color="error" onClick={() => clearDb('preview')}>
              Clear Preview Database
            </Button>
            <Button size="md" color="error" onClick={flushRedis}>
              Flush Redis
            </Button>
          </div>
        </Card>
      )}

      {isPreview && (
        <Card title={config.environment}>
          <h3 className="mb-3 font-semibold text-red-700">Danger Zone</h3>
          <div className="flex flex-wrap gap-2">
            <Button size="md" color="error" onClick={() => clearDb('preview')}>
              Clear Preview Database
            </Button>
            <Button size="md" color="error" onClick={flushRedis}>
              Flush Redis
            </Button>
          </div>
        </Card>
      )}

      <Card title="Feature Toggles">
        <div className="space-y-1">
          <Toggle
            label="In-Season Override"
            description="Force in-season behavior (SSE subscriptions, short cache TTLs, GraphQL game fetching)"
            checked={config.inSeasonOverride}
            onChange={(v) => updateConfig({ inSeasonOverride: v })}
          />
          <Divider />
          <Toggle
            label="GraphQL"
            description="When off, all data fetches use REST API. Auto-enables In-Season Override when turned on outside of season"
            checked={config.graphqlOn}
            disabled={true}
            disabledReason="Not yet implemented"
            onChange={(v) => updateConfig({ graphqlOn: v })}
          />
          <Divider />
          <Toggle
            label="Redis Cache"
            description="When off, requests bypass cache. Flushed on toggle"
            checked={config.redisOn}
            disabled={config.fixtureYearOn}
            disabledReason="Disabled while fixtures are active"
            onChange={(v) => updateConfig({ redisOn: v })}
          />
          <Divider />
          <Toggle
            label="Rate Limiting"
            description="Upstash rate limiter (60 req/min)"
            checked={config.rateLimitOn}
            onChange={(v) => updateConfig({ rateLimitOn: v })}
          />
        </div>
      </Card>

      {cfbdStatus && (
        <Card title="CFBD API Status">
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <Stat
              label="API Calls"
              value={
                cfbdStatus.remainingCalls !== null && cfbdStatus.tierLimit !== null
                  ? `${cfbdStatus.remainingCalls.toLocaleString()} / ${cfbdStatus.tierLimit.toLocaleString()}`
                  : 'N/A'
              }
            />
            <Stat label="Patron Level" value={cfbdStatus.patronLevel ?? 'N/A'} />
            <Stat label="Active Key" value={`#${cfbdStatus.activeKeyIndex + 1}`} />
            <Stat label="Pool Size" value={cfbdStatus.poolSize} />
          </div>
        </Card>
      )}

      <Card title="AI Chat">
        <div className="space-y-1">
          <Toggle
            label="Enabled"
            description="When off, chat uses fixture responses. When on, chat calls free models on NVIDIA and Cloudflare"
            checked={config.aiChatOn}
            onChange={(v) => updateConfig({ aiChatOn: v })}
          />
          <Divider />
          <Toggle
            label="RAG Context"
            description="Chat retrieves tiebreaker rule documents via vector search"
            checked={config.ragOn}
            disabled={!config.aiChatOn}
            disabledReason="Requires AI Chat to be enabled"
            onChange={(v) => updateConfig({ ragOn: v })}
          />
          <Divider />
          <Toggle
            label="Rate Limiting"
            description={`Per-user ${FREE_WINDOW_LIMIT} msg / 4 hr free window. The per-address window stays on`}
            checked={config.chatRateLimitOn}
            disabled={!config.aiChatOn}
            disabledReason="Requires AI Chat to be enabled"
            onChange={(v) => updateConfig({ chatRateLimitOn: v })}
          />
          <Divider />
          <Toggle
            label="CFBD Caching"
            description="Chat API lookups cached in Redis until next Saturday 11 AM ET"
            checked={config.redisOn}
            disabled={true}
            disabledReason="Follows Redis Cache toggle"
            onChange={() => {}}
          />
        </div>

        {knowledgeStatus && <KnowledgeStatusPanel knowledgeStatus={knowledgeStatus} />}

        {creditStats && (
          <ChatCreditsPanel
            creditStats={creditStats}
            onRefresh={fetchCreditStats}
            showMessage={showMessage}
          />
        )}
      </Card>

      <RagSourcesPanel showMessage={showMessage} />

      <FeedbackPanel />

      <Card
        title={redisKeysError ? 'Redis Cache' : `Redis Cache (${redisKeys.length} keys)`}
        action={
          <Button.Stroked size="xs" color="primary" onClick={fetchRedisKeys}>
            Refresh
          </Button.Stroked>
        }
      >
        {config.fixtureYearOn && (
          <p className="mb-3 text-xs text-base-content">
            Redis is disabled while fixtures are active — cache is empty.
          </p>
        )}
        {redisKeysError ? (
          <p role="alert" data-testid="redis-keys-error" className="text-sm text-error">
            {redisKeysError}
          </p>
        ) : (
          <RedisKeysTable data={redisKeys} onDelete={deleteRedisKeys} />
        )}
      </Card>
    </div>
  );
}

const Card = ({
  title,
  badge,
  action,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) => {
  return (
    <div className="rounded-lg border border-stroke bg-base-200 p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          {badge}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
};

const Toggle = ({
  label,
  description,
  checked,
  disabled,
  disabledReason,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onChange: (value: boolean) => void;
}) => {
  return (
    <div className="flex items-center justify-between py-3">
      <div className="flex-1 pr-4">
        <span className="font-medium">{label}</span>
        <p className="text-xs text-base-content">{description}</p>
        {disabled && disabledReason && (
          <p className="text-xs text-base-content">{disabledReason}</p>
        )}
      </div>
      <label
        className={cn(
          'relative inline-flex cursor-pointer items-center',
          disabled && 'cursor-not-allowed opacity-40'
        )}
      >
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <div className="relative h-7 w-12 rounded-full bg-base-300 transition-colors peer-checked:bg-primary dark:bg-[#555] dark:peer-checked:bg-accent">
          <div className="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-base-100 shadow transition-all peer-checked:left-[calc(100%-1.625rem)]" />
        </div>
      </label>
    </div>
  );
};

const Stat = ({ label, value }: { label: string; value: string | number }) => {
  return (
    <div>
      <div className="text-xs text-base-content">{label}</div>
      <div className="text-lg font-semibold">{String(value)}</div>
    </div>
  );
};
