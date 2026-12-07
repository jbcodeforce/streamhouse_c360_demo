import { InlineLoading, InlineNotification, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listDataProducts } from '../api/dataProducts'
import type { DataProduct } from '../types/dataProduct'

export default function DataProductsPage() {
  const [dataProducts, setDataProducts] = useState<DataProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const products = await listDataProducts()
      setDataProducts(products)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load data products')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <div>
      <div className="page-header">
        <h1>Data Products</h1>
      </div>

      {loading && <InlineLoading description="Loading…" />}
      {error && <InlineNotification kind="error" title="Error" subtitle={error} hideCloseButton lowContrast />}

      {!loading && !error && (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>Name</TableHeader>
              <TableHeader>Description</TableHeader>
              <TableHeader>Statements</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {dataProducts.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <Link className="cds--link" to={`/data-products/${p.id}`} state={{ name: p.name }}>{p.name}</Link>
                </TableCell>
                <TableCell>{p.description}</TableCell>
                <TableCell>{p.statement_count}</TableCell>
              </TableRow>
            ))}
            {dataProducts.length === 0 && (
              <TableRow><TableCell colSpan={3}>No data products yet.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
