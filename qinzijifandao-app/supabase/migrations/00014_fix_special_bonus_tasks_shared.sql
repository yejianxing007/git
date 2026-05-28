-- 1. 将第一条特殊加分任务改为全局共享（child_id = null）
UPDATE tasks
SET child_id = NULL
WHERE id = 'e7e6ac14-5828-435f-b482-f90e50020e87';

-- 2. 将第二条任务的 task_records 指向第一条（避免历史打卡数据丢失）
UPDATE task_records
SET task_id = 'e7e6ac14-5828-435f-b482-f90e50020e87'
WHERE task_id = '76ec2518-a14b-4b97-a487-5e54f314032b';

-- 3. 删除重复的第二条任务
DELETE FROM tasks WHERE id = '76ec2518-a14b-4b97-a487-5e54f314032b';
