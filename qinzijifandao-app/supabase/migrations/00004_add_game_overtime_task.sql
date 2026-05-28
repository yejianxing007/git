INSERT INTO tasks (name, type, category, is_negative, scoring_rule, enabled, sort_order, is_preset, description)
VALUES (
  '玩游戏超时',
  'countable',
  '负面行为',
  true,
  '{"type":"countable","score_per_count":-2,"max_score":null}'::jsonb,
  true,
  20,
  true,
  '每超时一次扣2分，注意控制游戏时间'
);