import {useCallback, useEffect, useRef, useState} from 'react'

import {View, Text, Image} from '@tarojs/components'

import Taro, {useShareAppMessage, useShareTimeline} from '@tarojs/taro'

import {useAuth} from '@/contexts/AuthContext'

import {leaveWelcomePage} from '@/utils/navigation'



const WELCOME_IMG = '/assets/images/welcome.png'

const WELCOME_SEEN_KEY = 'welcome_seen_v1'

const AUTO_ENTER_MS = 2800



const pageStyle = {

  width: '100%',

  minHeight: '100vh',

  backgroundColor: '#87CEEB',

  position: 'relative' as const,

  overflow: 'hidden',

}



const brandBlockStyle = {

  position: 'absolute' as const,

  left: 0,

  bottom: 0,

  padding: '48px 24px 56px',

  zIndex: 3,

  maxWidth: '88%',

}



const titleStyle = {

  fontSize: '32px',

  fontWeight: 'bold' as const,

  color: '#fff',

  textShadow: '0 2px 10px rgba(0,0,0,0.5)',

  display: 'block',

  lineHeight: 1.25,

}



const taglineStyle = {

  fontSize: '15px',

  color: 'rgba(255,255,255,0.95)',

  marginTop: '10px',

  display: 'block',

  lineHeight: 1.45,

  textShadow: '0 1px 8px rgba(0,0,0,0.45)',

}



const hintStyle = {

  fontSize: '13px',

  color: 'rgba(255,255,255,0.82)',

  marginTop: '18px',

  display: 'block',

  textShadow: '0 1px 6px rgba(0,0,0,0.4)',

}



const familyLabelBlockStyle = {

  position: 'absolute' as const,

  right: 0,

  bottom: 0,

  padding: '48px 20px 56px',

  zIndex: 3,

  textAlign: 'right' as const,

}



const familyLabelStyle = {

  fontSize: '18px',

  fontWeight: 'bold' as const,

  color: '#fff',

  display: 'block',

  lineHeight: 1.35,

  textShadow: '0 2px 10px rgba(0,0,0,0.55)',

}



export default function WelcomePage() {

  const {user, loading} = useAuth()

  const [hint, setHint] = useState('加载中...')

  const enteredRef = useRef(false)

  const userRef = useRef(user)

  userRef.current = user



  useShareAppMessage(() => ({

    title: '亲子积分岛 - 每一步，都算数，养成好习惯',

    path: '/pages/welcome/index',

    imageUrl: WELCOME_IMG,

  }))

  useShareTimeline(() => ({

    title: '亲子积分岛 - 每一步，都算数，养成好习惯',

  }))



  const enterApp = useCallback(() => {

    if (enteredRef.current) return

    enteredRef.current = true

    setHint('正在进入...')

    Taro.setStorageSync(WELCOME_SEEN_KEY, '1')

    leaveWelcomePage(!!userRef.current)

  }, [])



  useEffect(() => {

    if (loading) {

      setHint('加载中...')

      return

    }



    const seen = !!Taro.getStorageSync(WELCOME_SEEN_KEY)

    if (seen) {

      setHint('正在进入...')

      const t = setTimeout(enterApp, 120)

      return () => clearTimeout(t)

    }



    setHint('点击屏幕继续')

    const t = setTimeout(enterApp, AUTO_ENTER_MS)

    return () => clearTimeout(t)

  }, [loading, enterApp])



  return (

    <View style={pageStyle} onClick={() => !loading && enterApp()}>

      <Image

        style={{position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', zIndex: 1}}

        src={WELCOME_IMG}

        mode="aspectFill"

      />

      <View style={brandBlockStyle}>

        <Text style={titleStyle}>亲子积分岛</Text>

        <Text style={taglineStyle}>每一步，都算数，养成好习惯</Text>

        <Text style={hintStyle}>{hint}</Text>

      </View>

      <View style={familyLabelBlockStyle}>

        <Text style={familyLabelStyle}>AK快乐的一家</Text>

      </View>

    </View>

  )

}


