import { Button, InlineLoading, InlineNotification, StructuredListBody, StructuredListCell, StructuredListRow, StructuredListWrapper } from '@carbon/react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { getTransaction } from '../api/transactions'
import type { Transaction } from '../types/transaction'

const FIELDS: [keyof Transaction, string][] = [
  ['transaction_type', 'Type'],
  ['amount', 'Amount'],
  ['currency', 'Currency'],
  ['account_id', 'Account ID'],
  ['customer_id', 'Customer ID'],
  ['description', 'Description'],
  ['merchant_name', 'Merchant'],
  ['merchant_category', 'Merchant category'],
  ['merchant_city', 'Merchant city'],
  ['merchant_state', 'Merchant state'],
  ['zip', 'Zip'],
  ['card_id', 'Card ID'],
  ['use_chip', 'Use chip'],
  ['channel', 'Channel'],
  ['status', 'Status'],
  ['transacted_at', 'Transacted at'],
  ['posted_at', 'Posted at'],
]

export default function TransactionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [transaction, setTransaction] = useState<Transaction | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    setLoading(true)
    setError(null)
    getTransaction(id)
      .then(setTransaction)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load transaction'))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) return <InlineLoading description="Loading…" />
  if (error) return <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />
  if (!transaction) return null

  return (
    <div className="detail">
      <div className="page-header">
        <h1>Transaction {transaction.transaction_id}</h1>
        <Button as={Link} to="/transactions" kind="secondary">Back</Button>
      </div>
      <StructuredListWrapper isCondensed>
        <StructuredListBody>
          {FIELDS.map(([key, label]) => (
            <StructuredListRow key={key}>
              <StructuredListCell noWrap>{label}</StructuredListCell>
              <StructuredListCell>{(transaction[key] as string | number | null) ?? '—'}</StructuredListCell>
            </StructuredListRow>
          ))}
        </StructuredListBody>
      </StructuredListWrapper>
    </div>
  )
}
