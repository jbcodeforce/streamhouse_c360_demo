import {
  Button, InlineLoading, InlineNotification, Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow, Tag, Tile,
} from '@carbon/react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listScenarios, runScenario } from '../api/scenarios'
import {
  generateTransactions,
  getStreamStatus,
  startStream,
  stopStream,
  type GenerateTransactionsOptions,
} from '../api/transactions'
import type { ScenarioDefinition, ScenarioResult } from '../types/scenario'
import type { StreamStatus, Transaction } from '../types/transaction'
import '../styles/pages.css'

// James Carter (see apps/backend/customers/data/customers.csv)
const CARTER_CUSTOMER_ID = '00000000-0000-0000-0000-ef1234567890'
const CARTER_TRANSACTION_COUNT = 20
const INLINE_PREVIEW_ROWS = 5

// Map pattern name to a colour accent for the pattern card
function patternAccent(pattern: string): { dot: string; label: string } {
  if (pattern.includes('fraud'))    return { dot: 'var(--cds-support-error)', label: 'Fraud' }
  if (pattern.includes('smb'))      return { dot: 'var(--cds-support-warning)', label: 'Anomaly' }
  return                                   { dot: 'var(--cds-support-success)', label: 'Loyalty' }
}

function TypeTag({ type }: { type: string }) {
  return <Tag type={type.toLowerCase() === 'debit' ? 'red' : 'green'} size="sm">{type}</Tag>
}

interface GenerationScenarioProps {
  title: string
  description: string
  buttonLabel: string
  options?: GenerateTransactionsOptions
}

function GenerationScenario({ title, description, buttonLabel, options }: GenerationScenarioProps) {
  const navigate = useNavigate()
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [generated, setGenerated] = useState<Transaction[] | null>(null)

  async function run() {
    setRunning(true)
    setError(null)
    setGenerated(null)
    try {
      setGenerated(await generateTransactions(options))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to generate transactions')
    } finally {
      setRunning(false)
    }
  }

  return (
    <Tile className="c360-scenario" aria-label={title} role="region">
      <div className="c360-detail__head">
        <div>
          <h3 className="c360-detail__title">{title}</h3>
          <p className="c360-detail__desc">{description}</p>
        </div>
        <Button onClick={() => void run()} disabled={running}>
          {running ? 'Generating…' : buttonLabel}
        </Button>
      </div>

      {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

      {generated && (
        <div className="c360-result">
          <div className="c360-result__meta">
            <Tag type="green">created</Tag>
            <span className="c360-muted">
              {generated.length} transaction{generated.length !== 1 ? 's' : ''} written
            </span>
            <Button
              kind="tertiary"
              size="sm"
              onClick={() => navigate('/transactions/generated', { state: { transactions: generated } })}
            >
              View generated transactions
            </Button>
          </div>
          {generated.length > 0 && (
            <Table size="sm">
              <TableHead>
                <TableRow>
                  <TableHeader>Type</TableHeader>
                  <TableHeader>Amount</TableHeader>
                  <TableHeader>Merchant</TableHeader>
                  <TableHeader>Category</TableHeader>
                  <TableHeader>Time</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {generated.slice(0, INLINE_PREVIEW_ROWS).map((t) => (
                  <TableRow key={t.transaction_id}>
                    <TableCell>
                      <TypeTag type={t.transaction_type} />
                    </TableCell>
                    <TableCell style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                      ${t.amount.toFixed(2)}
                    </TableCell>
                    <TableCell>{t.merchant_name ?? '—'}</TableCell>
                    <TableCell>{t.merchant_category ?? '—'}</TableCell>
                    <TableCell style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {t.transacted_at ? new Date(t.transacted_at).toLocaleTimeString() : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {generated.length > INLINE_PREVIEW_ROWS && (
            <p className="c360-subtitle">
              Showing the first {INLINE_PREVIEW_ROWS} of {generated.length} transactions.
            </p>
          )}
        </div>
      )}
    </Tile>
  )
}

const STREAM_POLL_MS = 2000

function ContinuousScenario() {
  const [status, setStatus] = useState<StreamStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const running = status?.running ?? false

  useEffect(() => {
    let cancelled = false
    const refresh = () =>
      getStreamStatus()
        .then((s) => { if (!cancelled) setStatus(s) })
        .catch(() => { /* transient; keep the last known status */ })
    void refresh()
    if (!running) return () => { cancelled = true }
    const timer = setInterval(() => void refresh(), STREAM_POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [running])

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      setStatus(await (running ? stopStream() : startStream()))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to update the continuous generation')
    } finally {
      setBusy(false)
    }
  }

  const title = 'Run continuous transactions'
  return (
    <Tile className="c360-scenario" aria-label={title} role="region">
      <div className="c360-detail__head">
        <div>
          <h3 className="c360-detail__title">{title}</h3>
          <p className="c360-detail__desc">
            Keep writing new realistic transactions at a steady pace, timestamped now,
            across all active accounts and cards, until you stop it.
          </p>
        </div>
        <Button
          kind={running ? 'secondary' : 'primary'}
          onClick={() => void toggle()}
          disabled={busy}
        >
          {running ? 'Stop continuous transactions' : 'Start continuous transactions'}
        </Button>
      </div>

      {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}
      {status?.last_error && (
        <InlineNotification kind="error" title="Error" subtitle={status.last_error} hideCloseButton lowContrast />
      )}

      {status && (running || status.generated > 0) && (
        <div className="c360-result">
          <div className="c360-result__meta">
            <Tag type={running ? 'green' : 'gray'}>
              {running ? 'running' : 'stopped'}
            </Tag>
            <span className="c360-muted">
              {status.generated} transaction{status.generated !== 1 ? 's' : ''} written
              {status.last_transaction_at &&
                ` — last at ${new Date(status.last_transaction_at).toLocaleTimeString()}`}
            </span>
          </div>
        </div>
      )}
    </Tile>
  )
}

export default function ScenariosPage() {
  const [scenarios, setScenarios] = useState<ScenarioDefinition[]>([])
  const [selected, setSelected] = useState<ScenarioDefinition | null>(null)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<ScenarioResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    listScenarios()
      .then((s) => {
        setScenarios(s)
        if (s.length > 0) setSelected(s[0])
      })
      .catch((e) => setLoadError(e instanceof ApiError ? e.message : 'Failed to load scenarios'))
      .finally(() => setLoading(false))
  }, [])

  function selectScenario(sc: ScenarioDefinition) {
    setSelected(sc)
    setResult(null)
    setError(null)
  }

  async function trigger() {
    if (!selected) return
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const res = await runScenario(selected.scenario_id)
      setResult(res)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to run scenario')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 style={{ margin: 0 }}>Scenarios</h1>
          <p className="c360-subtitle">
            Run demo scenarios: generate realistic transaction traffic, or trigger a Flink
            complex event processing pattern and watch it detect the event sequence in real time.
          </p>
        </div>
      </div>

      <div className="c360-section-box c360-section-box--generation">
      <h2 className="c360-section-box__title">Transaction generation</h2>
      <GenerationScenario
        title="Create 200 transactions"
        description="Generate a batch of 200 random realistic transactions across all active accounts and cards."
        buttonLabel="Create 200 transactions"
      />
      <GenerationScenario
        title="Create transactions for Mr Carter"
        description={`Generate ${CARTER_TRANSACTION_COUNT} random realistic transactions only on James Carter's accounts and cards.`}
        buttonLabel="Create transactions for Mr Carter"
        options={{ customerId: CARTER_CUSTOMER_ID, count: CARTER_TRANSACTION_COUNT }}
      />
      <ContinuousScenario />
      </div>

      <div className="c360-section-box c360-section-box--cep">
      <h2 className="c360-section-box__title">Complex Event Processing</h2>
      <p className="c360-subtitle c360-section-box__intro">
        Three <code className="c360-code">MATCH_RECOGNIZE</code> patterns — trigger a scenario and watch Flink
        detect the event sequence in real time.
      </p>

      {loading && <InlineLoading description="Loading scenarios…" />}
      {loadError && <InlineNotification kind="error" title="Error" subtitle={loadError} hideCloseButton lowContrast />}

      {!loading && !loadError && (
        <>
          {/* Pattern cards */}
          <div className="c360-pattern-cards">
            {scenarios.map((sc) => {
              const accent = patternAccent(sc.pattern)
              const isActive = selected?.scenario_id === sc.scenario_id
              return (
                <button
                  key={sc.scenario_id}
                  type="button"
                  className={`c360-pattern${isActive ? ' c360-pattern--active' : ''}`}
                  style={{ borderColor: isActive ? accent.dot : undefined }}
                  onClick={() => selectScenario(sc)}
                >
                  <div className="c360-pattern__dot" style={{ background: accent.dot }} />
                  <div>
                    <div className="c360-pattern__label">{accent.label}</div>
                    <div className="c360-pattern__title">{sc.label}</div>
                    <div><code className="c360-code">{sc.pattern}</code></div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Detail panel */}
          {selected && (
            <Tile>
              <div className="c360-detail__head">
                <div>
                  <h2 className="c360-detail__title">{selected.label}</h2>
                  <p className="c360-detail__desc">{selected.description}</p>
                </div>
                <Button onClick={() => void trigger()} disabled={running}>
                  {running ? 'Running…' : 'Trigger Scenario'}
                </Button>
              </div>

              {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

              {result && (
                <div className="c360-result">
                  <div className="c360-result__meta">
                    <Tag type="green">injected</Tag>
                    <span className="c360-muted">
                      {new Date(result.triggered_at).toLocaleTimeString()} —{' '}
                      {result.transactions.length} transaction
                      {result.transactions.length !== 1 ? 's' : ''} written
                    </span>
                  </div>
                  <Table size="sm">
                    <TableHead>
                      <TableRow>
                        <TableHeader>Type</TableHeader>
                        <TableHeader>Amount</TableHeader>
                        <TableHeader>Merchant</TableHeader>
                        <TableHeader>Category</TableHeader>
                        <TableHeader>Channel</TableHeader>
                        <TableHeader>Time</TableHeader>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {result.transactions.map((t) => (
                        <TableRow key={t.transaction_id}>
                          <TableCell>
                            <TypeTag type={t.transaction_type} />
                          </TableCell>
                          <TableCell style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                            ${t.amount.toFixed(2)}
                          </TableCell>
                          <TableCell>{t.merchant_name ?? '—'}</TableCell>
                          <TableCell>{t.merchant_category ?? '—'}</TableCell>
                          <TableCell>{t.channel ?? '—'}</TableCell>
                          <TableCell style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {t.transacted_at
                              ? new Date(t.transacted_at).toLocaleTimeString()
                              : '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Tile>
          )}
        </>
      )}
      </div>
    </div>
  )
}
