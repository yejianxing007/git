-- 删除旧的 numeric 版本，保留 integer 版本（oid 17777）
DROP FUNCTION IF EXISTS upsert_task_record(
  p_daily_record_id uuid,
  p_task_id uuid,
  p_raw_value jsonb,
  p_score numeric,
  p_snapshot jsonb
);
