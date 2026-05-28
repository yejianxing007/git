
-- 游戏时间兑换记录表
CREATE TABLE IF NOT EXISTS game_time_exchanges (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id      UUID        NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  minutes       INTEGER     NOT NULL CHECK (minutes > 0),
  points_spent  INTEGER     NOT NULL CHECK (points_spent > 0),
  points_after  INTEGER     NOT NULL DEFAULT 0,
  exchange_date DATE        NOT NULL DEFAULT CURRENT_DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gte_child_date
  ON game_time_exchanges (child_id, exchange_date);

ALTER TABLE game_time_exchanges ENABLE ROW LEVEL SECURITY;

-- 拥有者策略：通过 children.user_id 验证
CREATE POLICY "game_time_owner_all" ON game_time_exchanges
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM children c
      WHERE c.id = game_time_exchanges.child_id
        AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM children c
      WHERE c.id = game_time_exchanges.child_id
        AND c.user_id = auth.uid()
    )
  );
