-- src_accounts excludes SUSPENDED accounts (status <> 'SUSPENDED').
SELECT account_id, `status`
FROM {{ ref('src_accounts') }}
WHERE `status` = 'SUSPENDED'
