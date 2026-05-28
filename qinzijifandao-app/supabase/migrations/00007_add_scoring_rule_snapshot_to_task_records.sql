
-- 1. 给 task_records 加 scoring_rule_snapshot 字段，记录打卡时的规则快照
ALTER TABLE task_records
  ADD COLUMN IF NOT EXISTS scoring_rule_snapshot JSONB;

-- 2. RPC 函数：upsert task_record
--    首次 INSERT 时写入 scoring_rule_snapshot
--    UPDATE 时只更新 raw_value / score，快照永不覆写
CREATE OR REPLACE FUNCTION upsert_task_record(
  p_daily_record_id UUID,
  p_task_id         UUID,
  p_raw_value       JSONB,
  p_score           NUMERIC,
  p_snapshot        JSONB DEFAULT NULL
)
RETURNS SETOF task_records
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  INSERT INTO task_records (daily_record_id, task_id, raw_value, score, scoring_rule_snapshot)
  VALUES (p_daily_record_id, p_task_id, p_raw_value, p_score, p_snapshot)
  ON CONFLICT (daily_record_id, task_id)
  DO UPDATE SET
    raw_value  = EXCLUDED.raw_value,
    score      = EXCLUDED.score,
    updated_at = NOW()
    -- scoring_rule_snapshot 不在此处：ON CONFLICT 不更新它，保留首次打卡时的值
  RETURNING *;
END;
$$;
