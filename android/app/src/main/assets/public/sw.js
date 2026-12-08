/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c79fb72f52b58e42cd36ea9d32175f1a"
  }, {
    "url": "pwa-512x512.png",
    "revision": "9bd849fa0f1bf79f09b6301b008fa85f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "5121dd741ae3fd6aa35596fbf57e650e"
  }, {
    "url": "index.html",
    "revision": "aae23172079c26129fa284e8a3e69882"
  }, {
    "url": "icon.svg",
    "revision": "7585092474530bbfd83bb8a47cc6672a"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "0376c7c0365b4a1cf93eca6fdec47f91"
  }, {
    "url": "assets/web-nLipTSrk.js",
    "revision": null
  }, {
    "url": "assets/web-C-Eari0q.js",
    "revision": null
  }, {
    "url": "assets/web-Bphp6Nlv.js",
    "revision": null
  }, {
    "url": "assets/index-EALQIaSw.js",
    "revision": null
  }, {
    "url": "assets/index-CdrIOh7z.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "0376c7c0365b4a1cf93eca6fdec47f91"
  }, {
    "url": "icon.svg",
    "revision": "7585092474530bbfd83bb8a47cc6672a"
  }, {
    "url": "pwa-192x192.png",
    "revision": "5121dd741ae3fd6aa35596fbf57e650e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "9bd849fa0f1bf79f09b6301b008fa85f"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c79fb72f52b58e42cd36ea9d32175f1a"
  }, {
    "url": "manifest.webmanifest",
    "revision": "16a8affe47498ad810cc15360d708d4e"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/\/models\/.*\.glb$/i, new workbox.CacheFirst({
    "cacheName": "mafia-village-3d-models",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 60,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
