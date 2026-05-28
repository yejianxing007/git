-- 为 tasks 表添加默认分值列
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS default_scoring_rule JSONB;

-- 将所有预设任务的当前 scoring_rule 作为默认值写入
UPDATE tasks SET default_scoring_rule = scoring_rule WHERE is_preset = true;
