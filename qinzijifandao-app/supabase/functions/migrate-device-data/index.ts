import {createClient} from 'jsr:@supabase/supabase-js'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

/**
 * 把旧设备账号名下的所有数据迁移到新的微信账号
 * 接收 device_email（如 dev_xxx@familyapp.local）和 wechat_user_id
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {status: 204, headers: CORS_HEADERS})
  }

  try {
    const {device_email, wechat_user_id} = await req.json().catch(() => ({}))
    if (!device_email || !wechat_user_id) {
      return new Response(JSON.stringify({message: '缺少 device_email 或 wechat_user_id'}), {
        status: 400,
        headers: {'Content-Type': 'application/json', ...CORS_HEADERS},
      })
    }

    // 通过 email 查找旧设备账号的 user_id
    const {data: {users}, error: listErr} = await supabaseAdmin.auth.admin.listUsers({perPage: 1000})
    if (listErr) {
      return new Response(JSON.stringify({message: listErr.message}), {
        status: 500,
        headers: {'Content-Type': 'application/json', ...CORS_HEADERS},
      })
    }

    const oldUser = users.find((u) => u.email === device_email)
    if (!oldUser) {
      return new Response(JSON.stringify({migrated: false, reason: 'device account not found'}), {
        status: 200,
        headers: {'Content-Type': 'application/json', ...CORS_HEADERS},
      })
    }

    const device_user_id = oldUser.id
    if (device_user_id === wechat_user_id) {
      return new Response(JSON.stringify({migrated: false, reason: 'same user'}), {
        status: 200,
        headers: {'Content-Type': 'application/json', ...CORS_HEADERS},
      })
    }

    // 检查旧账号是否有孩子数据
    const {data: oldChildren} = await supabaseAdmin
      .from('children')
      .select('id')
      .eq('user_id', device_user_id)

    if (!oldChildren || oldChildren.length === 0) {
      return new Response(JSON.stringify({migrated: false, reason: 'no data to migrate'}), {
        status: 200,
        headers: {'Content-Type': 'application/json', ...CORS_HEADERS},
      })
    }

    // 迁移各表 user_id
    const tables = ['children', 'tasks', 'rewards', 'report_configs', 'reports']
    for (const table of tables) {
      await supabaseAdmin.from(table).update({user_id: wechat_user_id}).eq('user_id', device_user_id)
    }

    return new Response(
      JSON.stringify({migrated: true, count: oldChildren.length, from: device_user_id, to: wechat_user_id}),
      {status: 200, headers: {'Content-Type': 'application/json', ...CORS_HEADERS}},
    )
  } catch (error) {
    return new Response(JSON.stringify({message: error.message}), {
      status: 500,
      headers: {'Content-Type': 'application/json', ...CORS_HEADERS},
    })
  }
})
