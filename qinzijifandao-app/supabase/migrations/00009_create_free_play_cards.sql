
-- 畅玩卡表：周末满分自动颁发，每天每孩子最多一张
CREATE TABLE IF NOT EXISTS free_play_cards (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id      uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  card_date     date NOT NULL,                         -- 获得（有效）日期
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 唯一约束：每个孩子每天只能有一张
CREATE UNIQUE INDEX IF NOT EXISTS free_play_cards_child_date_uidx
  ON free_play_cards(child_id, card_date);

-- RLS
ALTER TABLE free_play_cards ENABLE ROW LEVEL SECURITY;

CREATE POLICY "free_play_cards_select"
  ON free_play_cards FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM children c
      WHERE c.id = free_play_cards.child_id
        AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "free_play_cards_insert"
  ON free_play_cards FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM children c
      WHERE c.id = free_play_cards.child_id
        AND c.user_id = auth.uid()
    )
  );
