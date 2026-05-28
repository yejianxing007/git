-- 1. 新增 description 字段
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS description TEXT;

-- 2. 更新已有15条预设任务的描述
UPDATE tasks SET description = '7点前+3分，7:30前+2分，8点前+1分' WHERE name = '几点起床出门' AND is_preset = true;
UPDATE tasks SET description = '自己收拾好书包，养成自理能力 +1分' WHERE name = '收拾书包' AND is_preset = true;
UPDATE tasks SET description = '在规定时间内完成洗澡 +2分' WHERE name = '准时洗澡' AND is_preset = true;
UPDATE tasks SET description = '每运动10分钟得1分，最多+5分' WHERE name = '运动时长' AND is_preset = true;
UPDATE tasks SET description = '每喝1杯水+1分，最多+5分，多喝水更健康' WHERE name = '喝水情况' AND is_preset = true;
UPDATE tasks SET description = '按时完成朗读或背诵任务 +2分' WHERE name = '完成朗诵背诵' AND is_preset = true;
UPDATE tasks SET description = '每阅读15分钟+1分，最多+4分' WHERE name = '读课外书' AND is_preset = true;
UPDATE tasks SET description = '饭后主动洗碗，培养劳动意识 +2分' WHERE name = '洗碗' AND is_preset = true;
UPDATE tasks SET description = '主动扫地保持整洁 +2分' WHERE name = '扫地' AND is_preset = true;
UPDATE tasks SET description = '整理好个人房间，保持整洁 +3分' WHERE name = '整理房间' AND is_preset = true;
UPDATE tasks SET description = '对家人友善，每次+1分，最多+5分' WHERE name = '相亲相爱' AND is_preset = true;
UPDATE tasks SET description = '全天保持安静不吵闹 +3分' WHERE name = '不吵闹' AND is_preset = true;
UPDATE tasks SET description = '每发一次脾气扣2分，控制情绪' WHERE name = '乱发脾气' AND is_preset = true;
UPDATE tasks SET description = '对长辈不礼貌，每次扣3分' WHERE name = '顶嘴不尊重长辈' AND is_preset = true;
UPDATE tasks SET description = '拖延不按时写作业，每次扣1分' WHERE name = '拖延写作业' AND is_preset = true;

-- 3. 插入4条新预设任务
INSERT INTO tasks (name, type, category, is_negative, scoring_rule, enabled, sort_order, is_preset, description)
VALUES
  (
    '每天要写日记',
    'boolean',
    '学习习惯',
    false,
    '{"type":"boolean","true_score":2}'::jsonb,
    true,
    16,
    true,
    '每天坚持写日记，记录生活点滴 +2分'
  ),
  (
    '早上自行起床',
    'boolean',
    '早晨习惯',
    false,
    '{"type":"boolean","true_score":2}'::jsonb,
    true,
    17,
    true,
    '无需家长叫醒，自己按时起床 +2分'
  ),
  (
    '不浪费食物',
    'boolean',
    '品德行为',
    false,
    '{"type":"boolean","true_score":2}'::jsonb,
    true,
    18,
    true,
    '光盘行动，珍惜粮食不浪费 +2分'
  ),
  (
    '整理习惯：家务和书桌',
    'boolean',
    '家务习惯',
    false,
    '{"type":"boolean","true_score":2}'::jsonb,
    true,
    19,
    true,
    '主动整理家务并保持书桌整洁 +2分'
  );