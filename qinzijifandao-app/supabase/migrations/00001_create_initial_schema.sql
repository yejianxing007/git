
-- 用户资料表（关联auth.users）
CREATE TYPE public.user_role AS ENUM ('user', 'admin');

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE,
  role user_role NOT NULL DEFAULT 'user',
  openid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 孩子信息表
CREATE TABLE public.children (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT '#FF7A00',
  total_points INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 任务模板（系统级预设，user_id为null表示系统预设）
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('boolean', 'numeric', 'time', 'countable')),
  category TEXT NOT NULL DEFAULT '其他',
  is_negative BOOLEAN NOT NULL DEFAULT FALSE,
  scoring_rule JSONB NOT NULL DEFAULT '{}',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_preset BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 每日打卡记录
CREATE TABLE public.daily_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  record_date DATE NOT NULL,
  total_score INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(child_id, record_date)
);

-- 每日任务得分记录
CREATE TABLE public.task_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_record_id UUID NOT NULL REFERENCES public.daily_records(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  raw_value JSONB NOT NULL DEFAULT '{}',
  score INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(daily_record_id, task_id)
);

-- 成就徽章定义
CREATE TABLE public.achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'star',
  condition_type TEXT NOT NULL CHECK (condition_type IN ('streak_days', 'weekly_score', 'total_points')),
  condition_value INTEGER NOT NULL,
  color TEXT NOT NULL DEFAULT '#FF7A00'
);

-- 用户获得的成就
CREATE TABLE public.child_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  achievement_id UUID NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(child_id, achievement_id)
);

-- 奖励池
CREATE TABLE public.rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  points_cost INTEGER NOT NULL DEFAULT 10,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 兑换记录
CREATE TABLE public.reward_exchanges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE CASCADE,
  points_spent INTEGER NOT NULL,
  exchanged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 触发器：新用户同步到profiles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, role, openid)
  VALUES (
    NEW.id,
    (NEW.raw_user_meta_data->>'username')::text,
    'user'::public.user_role,
    (NEW.raw_user_meta_data->>'openid')::text
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 触发器：更新updated_at
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_daily_records_updated_at BEFORE UPDATE ON public.daily_records
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_task_records_updated_at BEFORE UPDATE ON public.task_records
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.child_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_exchanges ENABLE ROW LEVEL SECURITY;

-- is_admin函数
CREATE OR REPLACE FUNCTION public.is_admin(uid uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = uid AND role = 'admin'::user_role);
$$;

-- profiles策略
CREATE POLICY "Admins full access profiles" ON public.profiles FOR ALL TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "Users view own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (role IS NOT DISTINCT FROM (SELECT role FROM public.profiles WHERE id = auth.uid()));

-- children策略
CREATE POLICY "Users manage own children" ON public.children FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- tasks策略（系统预设任务所有人可读，用户任务用户自己管理）
CREATE POLICY "All users read preset tasks" ON public.tasks FOR SELECT TO authenticated
  USING (is_preset = TRUE OR user_id = auth.uid());
CREATE POLICY "Users manage own tasks" ON public.tasks FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- daily_records策略
CREATE OR REPLACE FUNCTION public.child_belongs_to_user(cid uuid, uid uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.children WHERE id = cid AND user_id = uid);
$$;

CREATE POLICY "Users manage own daily records" ON public.daily_records FOR ALL TO authenticated
  USING (child_belongs_to_user(child_id, auth.uid()))
  WITH CHECK (child_belongs_to_user(child_id, auth.uid()));

-- task_records策略
CREATE OR REPLACE FUNCTION public.daily_record_belongs_to_user(drid uuid, uid uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_records dr
    JOIN public.children c ON c.id = dr.child_id
    WHERE dr.id = drid AND c.user_id = uid
  );
$$;

CREATE POLICY "Users manage own task records" ON public.task_records FOR ALL TO authenticated
  USING (daily_record_belongs_to_user(daily_record_id, auth.uid()))
  WITH CHECK (daily_record_belongs_to_user(daily_record_id, auth.uid()));

-- achievements所有人可读
CREATE POLICY "All users read achievements" ON public.achievements FOR SELECT TO authenticated USING (TRUE);

-- child_achievements策略
CREATE POLICY "Users manage own child achievements" ON public.child_achievements FOR ALL TO authenticated
  USING (child_belongs_to_user(child_id, auth.uid()))
  WITH CHECK (child_belongs_to_user(child_id, auth.uid()));

-- rewards策略
CREATE POLICY "Users manage own rewards" ON public.rewards FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- reward_exchanges策略
CREATE POLICY "Users manage own reward exchanges" ON public.reward_exchanges FOR ALL TO authenticated
  USING (child_belongs_to_user(child_id, auth.uid()))
  WITH CHECK (child_belongs_to_user(child_id, auth.uid()));

-- 插入预设成就徽章
INSERT INTO public.achievements (name, description, icon, condition_type, condition_value, color) VALUES
('毅力之星', '连续打卡7天，坚持就是胜利！', 'star-four-points', 'streak_days', 7, '#FF7A00'),
('坚持达人', '连续打卡14天，习惯正在形成！', 'medal', 'streak_days', 14, '#FF7A00'),
('铁人挑战', '连续打卡30天，你是真正的冠军！', 'trophy', 'streak_days', 30, '#FF7A00'),
('自律超人', '单周总分超过80分，表现优秀！', 'lightning-bolt', 'weekly_score', 80, '#22C55E'),
('积分大师', '累计积分达到500分，厉害极了！', 'crown', 'total_points', 500, '#F59E0B'),
('积分冠军', '累计积分达到1000分，你是最棒的！', 'crown-circle', 'total_points', 1000, '#8B5CF6');

-- 插入预设任务
INSERT INTO public.tasks (user_id, child_id, name, type, category, is_negative, scoring_rule, enabled, sort_order, is_preset) VALUES
(NULL, NULL, '几点起床出门', 'time', '早晨习惯', FALSE, '{"type":"time","tiers":[{"before":"07:00","score":3},{"before":"07:30","score":2},{"before":"08:00","score":1},{"default":0}]}', TRUE, 1, TRUE),
(NULL, NULL, '收拾书包', 'boolean', '早晨习惯', FALSE, '{"type":"boolean","true_score":1}', TRUE, 2, TRUE),
(NULL, NULL, '准时洗澡', 'boolean', '健康习惯', FALSE, '{"type":"boolean","true_score":2}', TRUE, 3, TRUE),
(NULL, NULL, '运动时长', 'numeric', '健康习惯', FALSE, '{"type":"numeric","unit":"分钟","per_unit":10,"score_per_unit":1,"max_score":5}', TRUE, 4, TRUE),
(NULL, NULL, '喝水情况', 'numeric', '健康习惯', FALSE, '{"type":"numeric","unit":"杯","per_unit":1,"score_per_unit":1,"max_score":5}', TRUE, 5, TRUE),
(NULL, NULL, '完成朗诵背诵', 'boolean', '学习习惯', FALSE, '{"type":"boolean","true_score":2}', TRUE, 6, TRUE),
(NULL, NULL, '读课外书', 'numeric', '学习习惯', FALSE, '{"type":"numeric","unit":"分钟","per_unit":15,"score_per_unit":1,"max_score":4}', TRUE, 7, TRUE),
(NULL, NULL, '洗碗', 'boolean', '家务习惯', FALSE, '{"type":"boolean","true_score":2}', TRUE, 8, TRUE),
(NULL, NULL, '扫地', 'boolean', '家务习惯', FALSE, '{"type":"boolean","true_score":2}', TRUE, 9, TRUE),
(NULL, NULL, '整理房间', 'boolean', '家务习惯', FALSE, '{"type":"boolean","true_score":3}', TRUE, 10, TRUE),
(NULL, NULL, '相亲相爱', 'countable', '品德行为', FALSE, '{"type":"countable","score_per_count":1,"max_score":5}', TRUE, 11, TRUE),
(NULL, NULL, '不吵闹', 'boolean', '品德行为', FALSE, '{"type":"boolean","true_score":3}', TRUE, 12, TRUE),
(NULL, NULL, '乱发脾气', 'countable', '负面行为', TRUE, '{"type":"countable","score_per_count":-2,"max_score":null}', TRUE, 13, TRUE),
(NULL, NULL, '顶嘴不尊重长辈', 'countable', '负面行为', TRUE, '{"type":"countable","score_per_count":-3,"max_score":null}', TRUE, 14, TRUE),
(NULL, NULL, '拖延写作业', 'countable', '负面行为', TRUE, '{"type":"countable","score_per_count":-1,"max_score":null}', TRUE, 15, TRUE);
