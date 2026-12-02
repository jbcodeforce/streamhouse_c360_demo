import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/analytics'
import { ApiError } from '../api/client'
import type { DataAnalytics, DemoResources } from '../types/analytics'
import AnalyticsPage from './AnalyticsPage'

const sample: DataAnalytics = {
  source_mode: 'mock',
  generated_at: '2026-10-26T12:00:00Z',
  query_ms: 12.3,
  row_count: 10,
  total_customers: 10,
  total_accounts: 31,
  total_balance: 932001.5,
  total_transactions: 2146,
  total_txn_amount: 3124240,
  avg_balance_per_customer: 93200.15,
  avg_income: 52000,
  data_quality: { complete: 8, missing_email: 0, missing_phone: 2 },
  by_segment: [
    { label: 'RETAIL', count: 6 },
    { label: 'SMB', count: 4 },
  ],
  by_generation: [{ label: 'Millennial', count: 5 }],
  by_gender: [{ label: 'F', count: 5 }],
  by_country: [{ label: 'US', count: 10 }],
  balance_by_segment: [{ label: 'SMB', value: 743850 }],
}

const resources: DemoResources = {
  stages: [
    { stage: 'capture', title: 'Capture', count: 1, noun: 'source connectors', detail: '1 of 1 running', available: true },
    { stage: 'transport', title: 'Transport', count: 24, noun: 'Kafka topics', detail: '3 raw CDC topics', available: true },
    { stage: 'transform', title: 'Transform', count: 5, noun: 'Flink statements', detail: '5 of 5 running', available: true },
    { stage: 'serve', title: 'Serve', count: null, noun: 'Lightning tables', detail: 'RTCE Lightning API is not configured', available: false },
  ],
}

beforeEach(() => {
  vi.spyOn(api, 'getResources').mockResolvedValue(resources)
})

afterEach(() => vi.restoreAllMocks())

function renderPage() {
  return render(
    <MemoryRouter>
      <AnalyticsPage />
    </MemoryRouter>,
  )
}

describe('AnalyticsPage', () => {
  it('shows the Capture / Transport / Transform / Serve resources row', async () => {
    vi.spyOn(api, 'getC360Analytics').mockResolvedValue(sample)
    renderPage()

    expect(await screen.findByText('24 Kafka topics')).toBeInTheDocument()
    expect(screen.getByText('1 source connectors')).toBeInTheDocument()
    expect(screen.getByText('5 Flink statements')).toBeInTheDocument()
    // An unavailable stage still renders, with its reason.
    expect(screen.getByText('— Lightning tables')).toBeInTheDocument()
    expect(screen.getByText(/not configured/i)).toBeInTheDocument()
  })

  it('hides the resources row when the request fails', async () => {
    vi.spyOn(api, 'getResources').mockRejectedValue(new ApiError(500, 'boom'))
    vi.spyOn(api, 'getC360Analytics').mockResolvedValue(sample)
    renderPage()
    await screen.findByText('Data Analytics')
    await waitFor(() => expect(screen.queryByText(/loading resources/i)).not.toBeInTheDocument())
    expect(screen.queryByLabelText('Streamhouse resources')).not.toBeInTheDocument()
  })

  it('renders KPI tiles and distributions from the snapshot', async () => {
    vi.spyOn(api, 'getC360Analytics').mockResolvedValue(sample)
    renderPage()

    expect(await screen.findByText('Data Analytics')).toBeInTheDocument()
    // KPI tiles with unambiguous values.
    expect(screen.getByText('Customers')).toBeInTheDocument()
    expect(screen.getByText('31')).toBeInTheDocument() // total accounts
    expect(screen.getByText('$52,000')).toBeInTheDocument() // avg income
    // Segment distribution bars (SMB also appears in the balance chart).
    expect(screen.getByText('RETAIL')).toBeInTheDocument()
    expect(screen.getAllByText('SMB').length).toBeGreaterThan(0)
    // Data-quality rollup.
    expect(screen.getByText('Missing phone')).toBeInTheDocument()
  })

  it('labels the snapshot source mode', async () => {
    vi.spyOn(api, 'getC360Analytics').mockResolvedValue(sample)
    renderPage()
    expect(await screen.findByText(/mock snapshot/i)).toBeInTheDocument()
  })

  it('shows the backend-measured snapshot query time', async () => {
    vi.spyOn(api, 'getC360Analytics').mockResolvedValue(sample)
    renderPage()
    expect(await screen.findByText(/snapshot query 12 ms/i)).toBeInTheDocument()
  })

  it('shows an empty state when the snapshot has no rows', async () => {
    vi.spyOn(api, 'getC360Analytics').mockResolvedValue({ ...sample, row_count: 0, source_mode: 'live' })
    renderPage()
    expect(await screen.findByText(/no profile rows/i)).toBeInTheDocument()
  })

  it('shows an error message when the request fails', async () => {
    vi.spyOn(api, 'getC360Analytics').mockRejectedValue(new ApiError(500, 'boom'))
    renderPage()
    expect(await screen.findByText(/boom/)).toBeInTheDocument()
  })

  it('refetches when Refresh is clicked', async () => {
    const spy = vi.spyOn(api, 'getC360Analytics').mockResolvedValue(sample)
    renderPage()
    await screen.findByText('Data Analytics')
    await userEvent.click(screen.getByRole('button', { name: /refresh/i }))
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
  })
})
