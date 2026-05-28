-- 将"洗碗"改名为"协助大人做家务"，合并两项分值为+3分
UPDATE tasks
SET
  name = '协助大人做家务',
  scoring_rule = '{"type":"boolean","true_score":3}'::jsonb,
  description = '帮大人洗碗、扫地等家务，积极劳动 +3分'
WHERE id = 'a0625ae2-eb01-4dc0-9c9c-4ee37af196a9';

-- 删除"扫地"预设任务（如果已有打卡记录则保留历史，仅删除任务本身）
DELETE FROM tasks WHERE id = '98f42888-e34a-4ea2-9dcd-fad75ccda242';