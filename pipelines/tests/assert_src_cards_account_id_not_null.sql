-- src_cards only keeps cards attached to an account (account_id IS NOT NULL).
SELECT card_id
FROM {{ ref('src_cards') }}
WHERE account_id IS NULL
