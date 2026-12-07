import type { StreamStatus, Transaction, TransactionCreate } from '../types/transaction'
import { request } from './client'

export function listTransactions(page?: { limit: number; offset: number }): Promise<Transaction[]> {
  if (!page) return request<Transaction[]>('/transactions')
  return request<Transaction[]>(`/transactions?limit=${page.limit}&offset=${page.offset}`)
}

export function countTransactions(): Promise<number> {
  return request<number>('/transactions/count')
}

export function getTransaction(id: string): Promise<Transaction> {
  return request<Transaction>(`/transactions/${id}`)
}

export function createTransaction(data: TransactionCreate): Promise<Transaction> {
  return request<Transaction>('/transactions', { method: 'POST', body: JSON.stringify(data) })
}

export interface GenerateTransactionsOptions {
  customerId?: string
  count?: number
}

export function generateTransactions(options?: GenerateTransactionsOptions): Promise<Transaction[]> {
  const searchParams = new URLSearchParams()
  if (options?.customerId) {
    searchParams.set('customer_id', options.customerId)
  }
  if (options?.count !== undefined) {
    searchParams.set('count', String(options.count))
  }
  const qs = searchParams.toString()
  return request<Transaction[]>(qs ? `/transactions/generate?${qs}` : '/transactions/generate', {
    method: 'POST',
  })
}

export function getStreamStatus(): Promise<StreamStatus> {
  return request<StreamStatus>('/transactions/stream')
}

export function startStream(options?: { customerId?: string; intervalSeconds?: number }): Promise<StreamStatus> {
  const searchParams = new URLSearchParams()
  if (options?.customerId) searchParams.set('customer_id', options.customerId)
  if (options?.intervalSeconds !== undefined) {
    searchParams.set('interval_seconds', String(options.intervalSeconds))
  }
  const qs = searchParams.toString()
  return request<StreamStatus>(qs ? `/transactions/stream/start?${qs}` : '/transactions/stream/start', {
    method: 'POST',
  })
}

export function stopStream(): Promise<StreamStatus> {
  return request<StreamStatus>('/transactions/stream/stop', { method: 'POST' })
}
