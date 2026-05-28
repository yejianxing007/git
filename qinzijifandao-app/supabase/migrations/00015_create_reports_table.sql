-- 报告配置表（每个家庭一条或每个孩子一条）
CREATE TABLE IF NOT EXISTS report_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  child_ids TEXT[] NOT NULL DEFAULT '{}',  -- 选中孩子的 id 列表
  period TEXT NOT NULL DEFAULT 'weekly' CHECK (period IN ('weekly', 'monthly')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  last_generated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 报告表
CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  report_type TEXT NOT NULL DEFAULT 'manual' CHECK (report_type IN ('manual', 'weekly', 'monthly')),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 汇总统计
  category_scores JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 各维度得分
  daily_scores JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 每日得分趋势
  highlights JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 亮点与待改进
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_reports_child_id ON reports(child_id);
CREATE INDEX IF NOT EXISTS idx_reports_generated_at ON reports(generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_report_configs_user_id ON report_configs(user_id);

-- RLS
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reports_all" ON reports FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "report_configs_all" ON report_configs FOR ALL USING (true) WITH CHECK (true);