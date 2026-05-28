import {createContext, useContext, useState, useEffect, useCallback, type ReactNode} from 'react'
import Taro from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {getChildren} from '@/db/cloudApi'
import type {Child} from '@/db/types'

interface ChildContextType {
  children: Child[]
  currentChild: Child | null
  setCurrentChild: (child: Child) => void
  refreshChildren: () => Promise<void>
  loading: boolean
}

const ChildContext = createContext<ChildContextType | undefined>(undefined)

const STORAGE_KEY_CURRENT_CHILD = 'currentChildId'

export function ChildProvider({children: reactChildren}: {children: ReactNode}) {
  const {user} = useAuth()
  const [children, setChildren] = useState<Child[]>([])
  const [currentChild, setCurrentChildState] = useState<Child | null>(null)
  const [loading, setLoading] = useState(false)

  const refreshChildren = useCallback(async () => {
    if (!user) {
      setChildren([])
      setCurrentChildState(null)
      return
    }
    setLoading(true)
    try {
      const data = await getChildren(user.id)
      setChildren(data)
      // 恢复上次选择的孩子
      const savedId = Taro.getStorageSync(STORAGE_KEY_CURRENT_CHILD)
      if (savedId) {
        const found = data.find((c) => c.id === savedId)
        if (found) {
          setCurrentChildState(found)
          return
        }
      }
      if (data.length > 0) {
        setCurrentChildState(data[0])
      } else {
        setCurrentChildState(null)
      }
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    refreshChildren()
  }, [refreshChildren])

  const setCurrentChild = (child: Child) => {
    setCurrentChildState(child)
    Taro.setStorageSync(STORAGE_KEY_CURRENT_CHILD, child.id)
    // 同步更新列表中的孩子数据
    setChildren((prev) => prev.map((c) => (c.id === child.id ? child : c)))
  }

  return (
    <ChildContext.Provider value={{children, currentChild, setCurrentChild, refreshChildren, loading}}>
      {reactChildren}
    </ChildContext.Provider>
  )
}

export function useChild() {
  const ctx = useContext(ChildContext)
  if (!ctx) throw new Error('useChild must be used within ChildProvider')
  return ctx
}
