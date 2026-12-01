-- src_transactions must exclude CANCELLED transactions.
-- A singular test returns the failing rows: zero rows = pass.
SELECT transaction_id, `status`
FROM {{ ref('src_transactions') }}
WHERE `status` = 'CANCELLED'
