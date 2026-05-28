# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in the Android SDK tools proguard/android-sdk-default.pro

# React Native
-keep,allowobfuscation class com.facebook.** { *; }
-keep,allowobfuscation class com.facebook.react.** { *; }

# Hermes
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }

# TongZhiDun custom modules
-keep class com.tongzhidun.background.** { *; }
-keep class com.tongzhidun.monitor.** { *; }
-keep class com.tongzhidun.receiver.** { *; }
