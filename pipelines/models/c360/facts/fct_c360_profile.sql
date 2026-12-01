{{ config(
    materialized = 'materialized_table',
    distributed_by={'columns': ['customer_id'], 'buckets': 1},
    tableflow={
        'table_formats': ['ICEBERG'],
        'storage': {'kind': 'Managed'},
        'config': {
            'retention_ms': 604800000,
            'error_handling': {'mode': 'LOG', 'target': 'error_log'},
        },
    },
    with= {
        'changelog.mode': 'upsert',
        'connector': 'confluent',
        'kafka.cleanup-policy': 'compact',
        'scan.bounded.mode': 'unbounded',
        'scan.startup.mode': 'earliest-offset',
        'value.format': 'avro-registry'
    }
) }}


SELECT
    c.customer_id,
    c.first_name,
    c.last_name,
    c.date_of_birth,
    c.birth_year,
    c.birth_month,
    c.customer_segment,
    c.customer_since,
    c.gender,
    c.city,
    c.postal_code,
    c.country,
    c.state,
    c.days_since_registration,
    c.generation_segment,
    c.yearly_income,
    c.retirement_age,
    c.credit_score,
    c.years_to_retirement,
    c.income_band,
    c.missing_email_flag,
    c.missing_phone_flag,
    c.card_brand, 
    c.card_type, 
    c.card_credit_limit,
    t.account_count,
    t.total_balance,
    t.txn_count,
    t.txn_total
FROM {{ref('dim_customers') }} c 
LEFT JOIN  {{ ref( 'dim_tx_x_account') }} t
ON c.customer_id = t.customer_id