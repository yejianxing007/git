import {useCallback, useEffect, useState} from 'react'
import Taro from '@tarojs/taro'
import {Button} from '@tarojs/components'
import {ensureUserInviteCode} from '@/db/api'
import {useAuth} from '@/contexts/AuthContext'
import {setInviteShareCode} from '@/utils/inviteShare'

export function UserInviteCodeCard() {
  const {user, refreshUserProfile} = useAuth()
  const [code, setCode] = useState<string | null>(
    user?.user_invite_code ? String(user.user_invite_code) : null,
  )
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const c = await ensureUserInviteCode()
      if (c) {
        setCode(c)
      } else {
        Taro.showToast({title: '邀请码生成失败，请稍后重试', icon: 'none'})
      }
      await refreshUserProfile()
    } finally {
      setLoading(false)
    }
  }, [refreshUserProfile])

  useEffect(() => {
    const cached = user?.user_invite_code
    if (cached && /^[A-Z0-9]{6}$/.test(String(cached))) {
      setCode(String(cached).toUpperCase())
    } else {
      load()
    }
  }, [user?.id, user?.user_invite_code, load])

  const prepareInviteShare = () => {
    if (code) setInviteShareCode(code)
  }

  return (
    <div className="bg-card rounded-2xl p-5 shadow-card mb-4">
      <div className="flex items-center gap-2 mb-2">
        <div className="i-mdi-qrcode text-2xl text-primary" />
        <p className="text-xl font-bold text-foreground">我的邀请码</p>
      </div>
      <p className="text-base text-muted-foreground mb-3">
        注册成功后自动生成。其他家长输入此码后，可同步查看您账号下所有孩子的实时打卡与积分
      </p>
      <div className="flex items-center gap-3 mb-3">
        <div className="flex-1 bg-muted rounded-2xl px-5 py-3 flex items-center justify-center min-h-[56px]">
          <span className="text-4xl font-bold tracking-widest text-primary">
            {loading ? '…' : code || '------'}
          </span>
        </div>
        <button
          type="button"
          className="bg-primary rounded-2xl px-4 py-3 flex items-center justify-center leading-none"
          disabled={!code || loading}
          onClick={() => {
            if (!code) {
              load()
              return
            }
            Taro.setClipboardData({
              data: code,
              success: () => Taro.showToast({title: '邀请码已复制', icon: 'success'}),
            })
          }}
        >
          <div className="i-mdi-content-copy text-2xl text-white" />
        </button>
      </div>
      <div className="flex gap-3">
        <Button
          openType="share"
          className="flex-1 py-3 rounded-2xl text-xl font-bold bg-secondary text-white flex items-center justify-center leading-none m-0 border-0"
          disabled={!code || loading}
          onTouchStart={prepareInviteShare}
          onClick={prepareInviteShare}
        >
          发给微信好友
        </Button>
        {!code && !loading && (
          <button
            type="button"
            className="px-4 py-3 rounded-2xl text-base font-medium text-primary border-2 border-primary/30"
            onClick={load}
          >
            重新生成
          </button>
        )}
      </div>
    </div>
  )
}
