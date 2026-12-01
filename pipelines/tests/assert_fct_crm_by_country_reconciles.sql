-- Every customer in dim_customers lands in exactly one fct_crm_by_country bucket.
SELECT f.total AS fct_total, d.total AS dim_total
FROM (SELECT SUM(country_count) AS total FROM {{ ref('fct_crm_by_country') }}) f
CROSS JOIN (SELECT COUNT(DISTINCT customer_id) AS total FROM {{ ref('dim_customers') }}) d
WHERE f.total <> d.total
