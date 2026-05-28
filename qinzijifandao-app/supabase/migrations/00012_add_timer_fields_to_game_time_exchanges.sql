ALTER TABLE game_time_exchanges
  ADD COLUMN IF NOT EXISTS timer_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS timer_ended_at   timestamptz;

COMMENT ON COLUMN game_time_exchanges.timer_started_at IS '计时开始时间（NULL 表示未开始）';
COMMENT ON COLUMN game_time_exchanges.timer_ended_at   IS '计时结束时间（NULL 表示仍在计时中）';