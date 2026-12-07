import { Add, Edit, TrashCan, View } from '@carbon/icons-react'
import {
  Button, InlineLoading, InlineNotification, Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from '@carbon/react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ConfirmDialog from '../components/ConfirmDialog'
import { ApiError } from '../api/client'
import { deleteCustomer, listCustomers } from '../api/customers'
import { formatCurrency } from '../lib/format'
import type { Customer } from '../types/customer'

const HEADERS = [
  'Name', 'Email', 'Phone', 'Segment', 'Status', 'Yearly income', 'Credit score', 'Actions',
]

export default function CustomersPage() {
  const navigate = useNavigate()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Customer | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setCustomers(await listCustomers())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load customers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function confirmDelete() {
    if (!pendingDelete) return
    try {
      await deleteCustomer(pendingDelete.customer_id)
      setPendingDelete(null)
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to delete customer')
      setPendingDelete(null)
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Customers</h1>
        <Button renderIcon={Add} onClick={() => navigate('/customers/new')}>Add customer</Button>
      </div>

      {loading && <InlineLoading description="Loading…" />}
      {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

      {!loading && !error && (
        <Table>
          <TableHead>
            <TableRow>
              {HEADERS.map((h) => <TableHeader key={h}>{h}</TableHeader>)}
            </TableRow>
          </TableHead>
          <TableBody>
            {customers.map((c) => (
              <TableRow key={c.customer_id}>
                <TableCell>{c.first_name} {c.last_name}</TableCell>
                <TableCell>{c.email}</TableCell>
                <TableCell>{c.phone ?? '—'}</TableCell>
                <TableCell>{c.segment ?? '—'}</TableCell>
                <TableCell>{c.status ?? '—'}</TableCell>
                <TableCell>{c.yearly_income != null ? formatCurrency(Number(c.yearly_income)) : '—'}</TableCell>
                <TableCell>{c.credit_score ?? '—'}</TableCell>
                <TableCell>
                  <div className="row-actions">
                    <Button hasIconOnly kind="ghost" size="sm" renderIcon={View} iconDescription="View" tooltipPosition="left" onClick={() => navigate(`/customers/${c.customer_id}`)} />
                    <Button hasIconOnly kind="ghost" size="sm" renderIcon={Edit} iconDescription="Edit" tooltipPosition="left" onClick={() => navigate(`/customers/${c.customer_id}/edit`)} />
                    <Button hasIconOnly kind="danger--ghost" size="sm" renderIcon={TrashCan} iconDescription="Delete" tooltipPosition="left" onClick={() => setPendingDelete(c)} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {customers.length === 0 && (
              <TableRow><TableCell colSpan={HEADERS.length}>No customers yet.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete customer"
        message={pendingDelete ? `Delete ${pendingDelete.first_name} ${pendingDelete.last_name}? This cannot be undone.` : ''}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
