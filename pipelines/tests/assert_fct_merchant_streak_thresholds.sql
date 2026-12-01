-- CEP Pattern 2 (fct_merchant_streak): a streak is 3+ consecutive transactions
-- within a 2-hour window.
SELECT first_customer_id, streak_category, streak_length, streak_start, streak_end
FROM {{ ref('fct_merchant_streak') }}
WHERE streak_length < 3
   OR streak_end < streak_start
   OR TIMESTAMPDIFF(SECOND, streak_start, streak_end) > 7200
