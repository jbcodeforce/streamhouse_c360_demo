-- CEP Pattern 3 (fct_smb_spike): at least 3 large DEBITs (>= 200.00 each, so the
-- total is >= 600.00) inside a 1-hour window, followed by a reversal.
SELECT account_id, tx_count, spike_total, spike_start, spike_end
FROM {{ ref('fct_smb_spike') }}
WHERE tx_count < 3
   OR spike_total < 600.00
   OR spike_end < spike_start
   OR TIMESTAMPDIFF(SECOND, spike_start, spike_end) > 3600
