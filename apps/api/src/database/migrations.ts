/**
 * Миграции баз, файлы из packages/contracts/sql. Порядок важен, уже применённые не менять.
 * omr.sqlite общая с воркером (services/omr-worker), поэтому его тесты применяют те же файлы.
 */
export const OMR_MIGRATIONS = [
  'omr_001_jobs.sql',
  'omr_002_device_options.sql',
  'omr_003_hue_dismissed.sql',
] as const;

export const APP_MIGRATIONS = [
  'app_001_devices_pieces.sql',
  'app_002_piece_details.sql',
  'app_003_piece_cover.sql',
  'app_004_users.sql',
  'app_005_attempts.sql',
] as const;
