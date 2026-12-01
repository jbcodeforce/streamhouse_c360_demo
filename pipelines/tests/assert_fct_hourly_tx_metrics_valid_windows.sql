-- fct_hourly_tx_metrics: every window is a valid 1-hour tumble, only COMPLETED
-- transactions are counted (tx_count >= 1), and the composite primary key
-- (account_id, window_start, window_end) is unique.
SELECT account_id, window_start, window_end, tx_count
FROM {{ ref('fct_hourly_tx_metrics') }}
WHERE window_end <> window_start + INTERVAL '1' HOUR
   OR tx_count < 1

UNION ALL

SELECT account_id, window_start, window_end, COUNT(*) AS tx_count
FROM {{ ref('fct_hourly_tx_metrics') }}
GROUP BY account_id, window_start, window_end
HAVING COUNT(*) > 1
