package com.rnmaps.maps;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.uimanager.ViewManager;

import java.util.Arrays;
import java.util.List;

public class MapsPackage implements ReactPackage {

  @Override
  public List<NativeModule> createNativeModules(ReactApplicationContext reactContext) {
    return List.of(new MapModule(reactContext));
  }

  @Override
  public List<ViewManager> createViewManagers(ReactApplicationContext reactContext) {
    return Arrays.asList(
      new MapManager(reactContext),
      new MapMarkerManager(),
      new MapCalloutManager(),
      new MapPolygonManager(reactContext),
      new MapPolylineManager(reactContext),
      new MapCircleManager(reactContext),
      new MapOverlayManager(reactContext),
      new MapUrlTileManager(reactContext),
      new MapWMSTileManager(reactContext),
      new MapGradientPolylineManager(reactContext),
      new MapLocalTileManager(reactContext),
      new MapHeatmapManager()
    );
  }
}
