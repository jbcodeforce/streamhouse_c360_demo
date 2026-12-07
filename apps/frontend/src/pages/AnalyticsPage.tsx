import { useEffect, useState } from 'react'
import { Renew } from '@carbon/icons-react'
import { Button, InlineLoading, InlineNotification, Tag, Tile } from '@carbon/react'
import { ApiError } from '../api/client'
import { getC360Analytics, getCustomerProfile, searchCustomerProfilesRtce } from '../api/analytics'
import { searchCustomersByName } from '../api/customers'
import { formatCurrency, formatMs, nf } from '../lib/format'
import CustomerLookup from '../components/CustomerLookup'
import ResourcesRow from '../components/ResourcesRow'
import '../styles/pages.css'
import type { DataAnalytics, CategoryCount, CategoryValue } from '../types/analytics'

interface Bar {
  label: string
  /** Numeric magnitude that sizes the bar. */
  value: number
  /** Text shown at the end of the bar (count or formatted currency). */
  display: string
}

function BarChart({ title, bars }: { title: string; bars: Bar[] }) {
  const max = bars.reduce((m, b) => Math.max(m, b.value), 0)
  return (
    <Tile className="c360-chart"><figure style={{ margin: 0 }}>
      <figcaption className="c360-chart__title">{title}</figcaption>
      {bars.length === 0 ? (
        <div className="c360-muted">No data.</div>
      ) : (
        <ul className="c360-bars">
          {bars.map((b) => (
            <li key={b.label} className="c360-bar" title={`${b.label}: ${b.display}`}>
              <span className="c360-bar__label">{b.label}</span>
              <span className="c360-bar__track">
                <span
                  className="c360-bar__fill"
                  style={{ width: max > 0 ? `${Math.max((b.value / max) * 100, 2)}%` : '0%' }}
                />
              </span>
              <span className="c360-bar__value">{b.display}</span>
            </li>
          ))}
        </ul>
      )}
    </figure></Tile>
  )
}

function countBars(items: CategoryCount[]): Bar[] {
  return items.map((c) => ({ label: c.label, value: c.count, display: nf.format(c.count) }))
}

function valueBars(items: CategoryValue[]): Bar[] {
  return items.map((c) => ({ label: c.label, value: c.value, display: formatCurrency(c.value) }))
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Tile>
      <div className="c360-stat__value">{value}</div>
      <div className="c360-stat__label">{label}</div>
      {sub && <div className="c360-muted">{sub}</div>}
    </Tile>
  )
}

export default function AnalyticsPage() {
  const [data, setData] = useState<DataAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setData(await getC360Analytics())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load analytics')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const generatedAt = data ? new Date(data.generated_at).toLocaleString() : null

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Data Analytics</h1>
          <p className="c360-subtitle">
            Snapshot of the <code>fct_c360_profile</code>, <code>fct_crm_summary</code>...  materialized tables served by the
            real-time context engine or snapshot query.
          </p>
          <a className="c360-subtitle" href="/data-products">View Current Data Products</a>
        </div>
        <Button kind="tertiary" renderIcon={Renew} onClick={() => void load()} disabled={loading}>
          Refresh
        </Button>
      </div>

      <ResourcesRow />

      <h2 className="c360-resources-title">Streamhouse Serving Results</h2>

      <CustomerLookup
        title="Customer lookup via Flink snapshot query"
        badge="Flink Statements API"
        subtitle={
          <>
            Resolve the name against the operational customer service (system of record), then
            fetch the profile with a <code>WHERE customer_id = …</code> snapshot query (reads the
            upsert changelog and collapses it to current state).
          </>
        }
        search={searchCustomersByName}
        getProfile={getCustomerProfile}
        architectureImage="/snapshot_q_app_flow.drawio.png"
      />

      <section className="c360-dashboard">
        <h2 className="c360-dashboard__title">
          <code>fct_c360_profile & crm_summary</code> — profile overview
        </h2>

        {data && (
          <div className="c360-meta">
            <Tag type={data.source_mode === 'live' ? 'green' : 'gray'}>
              {data.source_mode === 'live' ? 'Live snapshot' : 'Mock snapshot'}
            </Tag>
            <Tag type="blue" title="Backend-measured snapshot query time">
              Snapshot query {formatMs(data.query_ms)}
            </Tag>
            {generatedAt && <span className="c360-muted">Generated {generatedAt}</span>}
          </div>
        )}

        {loading && <InlineLoading description="Loading…" />}
        {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

      {!loading && !error && data && data.row_count === 0 && (
        <InlineNotification
          kind="info"
          title="No data"
          subtitle="No profile rows in this snapshot. Confirm the Flink snapshot query is configured with Flink catalog/database credentials."
          hideCloseButton
          lowContrast
        />
      )}

      {!loading && !error && data && data.row_count > 0 && (
        <>
          <div className="c360-stat-grid">
            <StatTile label="Customers" value={nf.format(data.total_customers)} />
            <StatTile label="Accounts" value={nf.format(data.total_accounts)} />
            <StatTile label="Total Tx AMOUNT" value={formatCurrency(data.total_balance)} />
            <StatTile label="Transactions" value={nf.format(data.total_transactions)} />
            <StatTile
              label="Avg balance / customer"
              value={data.avg_balance_per_customer != null ? formatCurrency(data.avg_balance_per_customer) : '—'}
            />
            <StatTile label="Avg income" value={data.avg_income != null ? formatCurrency(data.avg_income) : '—'} />
          </div>

          <div className="c360-chart-grid">
            <BarChart title="Customers by segment" bars={countBars(data.by_segment)} />
            <BarChart title="Customers by generation" bars={countBars(data.by_generation)} />
            <BarChart title="Balance by segment" bars={valueBars(data.balance_by_segment)} />
            <BarChart title="Customers by country" bars={countBars(data.by_country)} />
            <BarChart title="Customers by gender" bars={countBars(data.by_gender)} />

            <Tile className="c360-chart"><figure style={{ margin: 0 }}>
              <figcaption className="c360-chart__title">Profile completeness</figcaption>
              <dl className="c360-rows">
                <div className="c360-row">
                  <dt>Complete profiles</dt>
                  <dd>{nf.format(data.data_quality.complete)}</dd>
                </div>
                <div className="c360-row">
                  <dt>Missing email</dt>
                  <dd>{nf.format(data.data_quality.missing_email)}</dd>
                </div>
                <div className="c360-row">
                  <dt>Missing phone</dt>
                  <dd>{nf.format(data.data_quality.missing_phone)}</dd>
                </div>
              </dl>
            </figure></Tile>
          </div>
        </>
      )}
      </section>

      <CustomerLookup
        title="Customer lookup via RTCE"
        badge="Lightning Query API"
        subtitle={
          <>
            One backend call: the name is resolved to <code>customer_id</code>s in the operational
            database, then each profile is read from the Real-Time Context Engine{' '}
            <code>fct_c360_profile</code> lightning table — a millisecond point lookup that returns
            current state directly (no changelog to collapse).
          </>
        }
        searchProfiles={searchCustomerProfilesRtce}
        architectureImage="/LT_app_flow.drawio.png"
      />
    </div>
  )
}
