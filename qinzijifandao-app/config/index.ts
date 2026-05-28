import fs from 'node:fs'
import path from 'node:path'
import {defineConfig, type UserConfigExport} from '@tarojs/cli'
import tailwindcss from 'tailwindcss'
import type {Plugin} from 'vite'
import {UnifiedViteWeappTailwindcssPlugin as uvtw} from 'weapp-tailwindcss/vite'

import devConfig from './dev'
import lintConfig from './lint'
import prodConfig from './prod'

const base = String(process.argv[process.argv.length - 1])
const publicPath = base.startsWith('http') ? base : '/'

// https://taro-docs.jd.com/docs/next/config#defineconfig-辅助函数
export default defineConfig<'vite'>(async (merge) => {
  const baseConfig: UserConfigExport<'vite'> = {
    projectName: 'taro-vite',
    date: '2025-8-25',
    designWidth: 375,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2
    },
    sourceRoot: 'src',
    outputRoot: 'dist',
    plugins: [
      '@tarojs/plugin-generator',
      'miaoda-taro-plugin-html'
    ],
    alias: {
      // cloudApi 与 api 同名导出冲突：统一走 cloudApiReexport（cloudApi 优先）
      // 必须在 '@' 之前，否则 '@' 会先匹配并解析到不存在的 api.ts
      '@/db/api': path.resolve(__dirname, '../src/db/cloudApiReexport'),
      '@': path.resolve(__dirname, '../src'),
      // 小程序场景使用微信polyfill版本supabase-js
      '@supabase/supabase-js': process.env.TARO_ENV === 'h5' ? '@supabase/supabase-js' : 'supabase-wechat-js',
    },
    defineConstants: {
      'process.env.TARO_APP_CLOUD_ENV': JSON.stringify(process.env.TARO_APP_CLOUD_ENV || ''),
      'process.env.TARO_APP_APP_ID': JSON.stringify(process.env.TARO_APP_APP_ID || ''),
      'process.env.TARO_APP_SUPABASE_URL': JSON.stringify(process.env.TARO_APP_SUPABASE_URL || ''),
      'process.env.TARO_APP_SUPABASE_ANON_KEY': JSON.stringify(process.env.TARO_APP_SUPABASE_ANON_KEY || ''),
    },
    copy: {
      patterns: [
        {from: 'src/assets/sfx/', to: 'dist/assets/sfx/'},
        {from: 'src/assets/images/', to: 'dist/assets/images/'},
        {from: 'src/pages/welcome/index.wxss', to: 'dist/pages/welcome/index.wxss'},
      ],
      options: {}
    },
    framework: 'react',
    compiler: {
      type: 'vite',
      vitePlugins: [
        {
          // 通过 vite 插件加载 postcss,
          name: 'postcss-config-loader-plugin',
          config(config) {
            // 加载 tailwindcss
            if (typeof config.css?.postcss === 'object') {
              config.css?.postcss.plugins?.unshift(tailwindcss())
            }
          }
        },
        {
          name: 'process-polyfill-plugin',
          enforce: 'post' as const,
          generateBundle(_, bundle) {
            const polyfill = 'if(typeof globalThis.process==="undefined"){globalThis.process={env:{},platform:"",setUncaughtExceptionCaptureCallback:function(){},setupUncaughtExceptionCapture:function(){}}}'
            for (const key of Object.keys(bundle)) {
              const chunk = bundle[key]
              if (chunk.type === 'chunk' && key.endsWith('.js')) {
                chunk.code = polyfill + chunk.code
              }
            }
          },
        },
        uvtw({
          // rem转rpx
          rem2rpx: {
            rootValue: 24,
            propList: ['*'],
            transformUnit: 'rpx'
          } as any,
          cssChildCombinatorReplaceValue: ['view', 'text', 'button'],
          // 除了小程序这些，其他平台都 disable
          disabled: process.env.TARO_ENV === 'h5',
          // 由于 taro vite 默认会移除所有的 tailwindcss css 变量，所以一定要开启这个配置，进行css 变量的重新注入
          injectAdditionalCssVarScope: true
        }),
        {
          name: 'ensure-mini-page-wxss',
          apply: 'build',
          enforce: 'post',
          writeBundle() {
            if (process.env.TARO_ENV !== 'weapp') return
            const distDir = path.resolve(__dirname, '../dist')
            const appJsonPath = path.join(distDir, 'app.json')
            if (!fs.existsSync(appJsonPath)) return
            try {
              const srcConfig = fs.readFileSync(
                path.resolve(__dirname, '../src/app.config.ts'),
                'utf8',
              )
              const block = srcConfig.match(/const pages\s*=\s*\[([\s\S]*?)\]\s*(?:\n|export)/)
              if (block) {
                const srcPages = [...block[1].matchAll(/['"](pages\/[^'"]+)['"]/g)].map((m) => m[1])
                if (srcPages.length) {
                  const app = JSON.parse(fs.readFileSync(appJsonPath, 'utf8')) as {
                    pages?: string[]
                  }
                  let changed = JSON.stringify(app.pages) !== JSON.stringify(srcPages)
                  if (changed) app.pages = srcPages
                  if (/lazyCodeLoading:\s*['"]requiredComponents['"]/.test(srcConfig)) {
                    if (app.lazyCodeLoading !== 'requiredComponents') {
                      app.lazyCodeLoading = 'requiredComponents'
                      changed = true
                    }
                  }
                  if (changed) {
                    fs.writeFileSync(appJsonPath, JSON.stringify(app, null, 2), 'utf8')
                  }
                }
              }
            } catch {
              /* 同步失败不阻断 wxss 补全 */
            }
            const app = JSON.parse(fs.readFileSync(appJsonPath, 'utf8')) as {pages?: string[]}
            const stub =
              '/* 页面样式由 app.wxss -> app-origin.wxss 统一提供；本文件仅供微信开发者工具编译 */\n'
            for (const page of app.pages || []) {
              const wxssPath = path.join(distDir, `${page}.wxss`)
              if (fs.existsSync(wxssPath)) continue
              fs.mkdirSync(path.dirname(wxssPath), {recursive: true})
              fs.writeFileSync(wxssPath, stub, 'utf8')
            }
          }
        }
      ] as Plugin[]
    },
    mini: {
      // 禁止将图片转换为 base64，确保图片作为独立文件输出
      imageUrlLoaderOption: {
        limit: 0
      },
      fontUrlLoaderOption: {
        limit: 0
      },
      mediaUrlLoaderOption: {
        limit: 0
      },
      postcss: {
        pxtransform: {
          enable: true,
          config: {
            baseFontSize: 12,
            minRootSize: 12
          }
        },
        cssModules: {
          enable: false, // 默认为 false，如需使用 css modules 功能，则设为 true
          config: {
            namingPattern: 'module', // 转换模式，取值为 global/module
            generateScopedName: '[name]__[local]___[hash:base64:5]'
          }
        }
      }
    },
    h5: {
      publicPath,
      staticDirectory: 'static',
      router: {
        mode: 'hash'
      },

      sassLoaderOption: {
        additionalData: `@use "@/styles/overrides.scss";`
      },

      miniCssExtractPluginOption: {
        ignoreOrder: true,
        filename: 'css/[name].[hash].css',
        chunkFilename: 'css/[name].[chunkhash].css'
      },
      postcss: {
        pxtransform: {
          enable: true,
          config: {
            baseFontSize: 12,
            minRootSize: 12
          }
        },
        autoprefixer: {
          enable: true,
          config: {}
        },
        cssModules: {
          enable: false, // 默认为 false，如需使用 css modules 功能，则设为 true
          config: {
            namingPattern: 'module', // 转换模式，取值为 global/module
            generateScopedName: '[name]__[local]___[hash:base64:5]'
          }
        }
      },
      devServer: {
        open: false
      }
    }
  }

  if (process.env.LINT_MODE === 'true') {
    return merge({}, baseConfig, lintConfig)
  }

  if (process.env.NODE_ENV === 'development') {
    // 本地开发构建配置（不混淆压缩）
    return merge({}, baseConfig, devConfig)
  }

  // 生产构建配置（默认开启压缩混淆等）
  return merge({}, baseConfig, prodConfig)
})
