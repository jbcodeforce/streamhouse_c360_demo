-- CEP Pattern 1 (fct_fraud_probe): the probe charge is a micro-charge (<= 10.00)
-- and the follow-up large charges are >= 499.00 (OTHER_TX threshold).
SELECT probe_account_id, probe_amount, last_large_amount, large_count
FROM {{ ref('fct_fraud_probe') }}
WHERE probe_amount > 10.00
   OR last_large_amount < 499.00
   OR large_count < 1
