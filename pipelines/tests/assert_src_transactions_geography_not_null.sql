-- src_transactions drops rows with NULL merchant_state / merchant_zip.
SELECT transaction_id, merchant_state, merchant_zip
FROM {{ ref('src_transactions') }}
WHERE merchant_state IS NULL
   OR merchant_zip IS NULL
