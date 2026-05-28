
-- 根据打卡记录和兑换记录精确计算孩子真实积分
CREATE OR REPLACE FUNCTION compute_child_real_points(p_child_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT GREATEST(
    0,
    COALESCE((SELECT SUM(total_score) FROM daily_records WHERE child_id = p_child_id), 0)
    - COALESCE((SELECT SUM(points_spent) FROM game_time_exchanges WHERE child_id = p_child_id), 0)
    - COALESCE((SELECT SUM(points_spent) FROM reward_exchanges WHERE child_id = p_child_id), 0)
  )::integer
$$;
