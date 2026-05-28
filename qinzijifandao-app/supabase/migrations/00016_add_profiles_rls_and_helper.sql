-- 启用 profiles RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 防止策略递归的辅助函数
CREATE OR REPLACE FUNCTION public.get_user_role(uid uuid)
RETURNS public.user_role
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM profiles WHERE id = uid;
$$;

-- 管理员全权访问
CREATE POLICY "Admins have full access to profiles"
  ON public.profiles FOR ALL TO authenticated
  USING (get_user_role(auth.uid()) = 'admin'::public.user_role);

-- 用户查看自己
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);

-- 用户更新自己（不能改 role）
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (role IS NOT DISTINCT FROM get_user_role(auth.uid()));

-- 公开视图（可供前端读取他人基本信息）
CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT id, username, role FROM public.profiles;
