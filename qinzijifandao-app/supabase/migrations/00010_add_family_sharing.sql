
-- 1. children 表新增 guardian_user_ids 数组 + share_code
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS guardian_user_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS share_code text;

-- 生成唯一邀请码（6位大写字母+数字）
CREATE OR REPLACE FUNCTION generate_share_code() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code  text := '';
  i     int;
BEGIN
  FOR i IN 1..6 LOOP
    code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  END LOOP;
  RETURN code;
END;
$$;

-- 为已有孩子补全 share_code
UPDATE public.children
SET share_code = generate_share_code()
WHERE share_code IS NULL;

-- share_code 唯一约束（冲突时重新生成）
ALTER TABLE public.children
  ADD CONSTRAINT children_share_code_unique UNIQUE (share_code);

-- share_code NOT NULL（补完后再加约束）
ALTER TABLE public.children
  ALTER COLUMN share_code SET NOT NULL;

-- 2. 更新 child_belongs_to_user：同时检查 user_id 和 guardian_user_ids
CREATE OR REPLACE FUNCTION public.child_belongs_to_user(cid uuid, uid uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = cid
      AND (user_id = uid OR uid = ANY(guardian_user_ids))
  );
$$;

-- 3. daily_record_belongs_to_user 已联查 children，child_belongs_to_user 更新后自动生效
--    但为清晰起见重建函数确保逻辑一致
CREATE OR REPLACE FUNCTION public.daily_record_belongs_to_user(drid uuid, uid uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_records dr
    JOIN public.children c ON c.id = dr.child_id
    WHERE dr.id = drid
      AND (c.user_id = uid OR uid = ANY(c.guardian_user_ids))
  );
$$;

-- 4. tasks 表：守护人也可读取孩子关联的任务
-- 已有 SELECT policy: is_preset=true OR user_id=uid
-- 新增：守护人可读取其守护孩子所属用户的任务（通过 child_id 关联查找）
DROP POLICY IF EXISTS "Guardians read children tasks" ON public.tasks;
CREATE POLICY "Guardians read children tasks" ON public.tasks
  FOR SELECT USING (
    is_preset = true
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.children c
      WHERE c.user_id = tasks.user_id
        AND auth.uid() = ANY(c.guardian_user_ids)
    )
  );

-- 守护人可修改任务记录（写操作）
DROP POLICY IF EXISTS "Guardians manage children tasks" ON public.tasks;
CREATE POLICY "Guardians manage children tasks" ON public.tasks
  FOR ALL USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.children c
      WHERE c.user_id = tasks.user_id
        AND auth.uid() = ANY(c.guardian_user_ids)
    )
  ) WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.children c
      WHERE c.user_id = tasks.user_id
        AND auth.uid() = ANY(c.guardian_user_ids)
    )
  );

-- 5. 守护人可读取 children 记录（用于 day-detail 加载）
DROP POLICY IF EXISTS "Guardians read children" ON public.children;
CREATE POLICY "Guardians read children" ON public.children
  FOR SELECT USING (
    user_id = auth.uid()
    OR auth.uid() = ANY(guardian_user_ids)
  );

-- 守护人可更新 children（total_points 等）
DROP POLICY IF EXISTS "Guardians update children" ON public.children;
CREATE POLICY "Guardians update children" ON public.children
  FOR UPDATE USING (
    user_id = auth.uid()
    OR auth.uid() = ANY(guardian_user_ids)
  ) WITH CHECK (
    user_id = auth.uid()
    OR auth.uid() = ANY(guardian_user_ids)
  );

-- 6. upsert_task_record RPC：改为 SECURITY DEFINER 让守护人也能执行
CREATE OR REPLACE FUNCTION public.upsert_task_record(
  p_daily_record_id uuid,
  p_task_id         uuid,
  p_raw_value       jsonb,
  p_score           integer,
  p_snapshot        jsonb DEFAULT NULL
) RETURNS SETOF task_records LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  INSERT INTO task_records (daily_record_id, task_id, raw_value, score, scoring_rule_snapshot)
  VALUES (p_daily_record_id, p_task_id, p_raw_value, p_score, p_snapshot)
  ON CONFLICT (daily_record_id, task_id)
  DO UPDATE SET
    raw_value  = EXCLUDED.raw_value,
    score      = EXCLUDED.score,
    updated_at = NOW()
  RETURNING *;
END;
$$;
