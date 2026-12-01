-- Every customer in dim_customers lands in exactly one fct_crm_by_segment bucket,
-- and the segment roll-up preserves the total account balance.
SELECT f.customers AS fct_customers, d.customers AS dim_customers,
       f.balance AS fct_balance, d.balance AS dim_balance
FROM (SELECT SUM(customer_count) AS customers, SUM(account_balance) AS balance
      FROM {{ ref('fct_crm_by_segment') }}) f
CROSS JOIN (SELECT COUNT(DISTINCT customer_id) AS customers, SUM(account_balance) AS balance
            FROM {{ ref('dim_customers') }}) d
WHERE f.customers <> d.customers
   OR f.balance <> d.balance
