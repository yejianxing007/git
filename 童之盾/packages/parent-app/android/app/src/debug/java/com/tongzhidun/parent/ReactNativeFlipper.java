package com.tongzhidun.parent;

import android.content.Context;
import com.facebook.react.ReactInstanceManager;

/**
 * Class responsible of loading Flipper inside React Native debug builds.
 */
public class ReactNativeFlipper {
    public static void initializeFlipper(Context context, ReactInstanceManager reactInstanceManager) {
        // Do nothing as Flipper is no longer included in React Native 0.76+ by default.
        // Remove this class if you don't plan to use Flipper.
    }
}
