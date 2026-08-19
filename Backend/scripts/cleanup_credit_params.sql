-- One-time cleanup script to remove calculated credit parameters from measurements table
-- Run this ONCE to clean up any old negative credit parameters

DELETE FROM measurements 
WHERE parameter IN (
  'CORCs_net_removal',
  'CORCs_issuable',
  'CORCs_issuable_final',
  'buffer_withholding',
  'buffer_pool_contribution',
  'net_removal_efficiency'
);

-- Show results
SELECT 
  COUNT(*) as remaining_credit_params,
  array_agg(DISTINCT parameter) as credit_params_found
FROM measurements
WHERE parameter IN (
  'CORCs_net_removal',
  'CORCs_issuable',
  'CORCs_issuable_final',
  'buffer_withholding',
  'buffer_pool_contribution',
  'net_removal_efficiency'
);
