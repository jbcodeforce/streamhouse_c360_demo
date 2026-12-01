-- fct_crm_summary rolls up fct_c360_profile: the customer count must match, and
-- the summed account / transaction counts must match the profile totals.
SELECT s.total_customers, p.customers,
       s.total_accounts, p.accounts,
       s.total_transactions, p.transactions
FROM {{ ref('fct_crm_summary') }} s
CROSS JOIN (SELECT COUNT(DISTINCT customer_id) AS customers,
                   SUM(account_count) AS accounts,
                   SUM(txn_count) AS transactions
            FROM {{ ref('fct_c360_profile') }}) p
WHERE s.total_customers <> p.customers
   OR s.total_accounts <> p.accounts
   OR s.total_transactions <> p.transactions
