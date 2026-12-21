/* Zorqade Ads SDK v1.0
 * Lightweight bridge allowing HTML5 games running inside Zorqade's sandboxed iframe
 * to request Interstitial and Rewarded ads from the parent portal via postMessage.
 *
 * Usage inside your game:
 *   <script src="zorqade-sdk.js"></script>
 *   await ZorqadeSDK.showInterstitial();
 *   const res = await ZorqadeSDK.showRewarded();
 *   if (res.rewarded) { // grant bonus coins or extra life }
 */
(function (global) {
  let reqCounter = 0;
  const pending = new Map();

  function generateId() {
    reqCounter += 1;
    return "zq_ad_" + Date.now() + "_" + reqCounter;
  }

  function requestAd(type, timeoutMs = 45000) {
    return new Promise((resolve) => {
      // If running outside an iframe (standalone testing), simulate instant completion
      if (!global.parent || global.parent === global) {
        resolve({ type, completed: true, rewarded: type === "rewarded", standalone: true });
        return;
      }

      const requestId = generateId();
      const timer = setTimeout(() => {
        if (pending.has(requestId)) {
          pending.delete(requestId);
          resolve({ type, completed: false, rewarded: false, error: "timeout" });
        }
      }, timeoutMs);

      pending.set(requestId, (payload) => {
        clearTimeout(timer);
        resolve(payload);
      });

      global.parent.postMessage(
        {
          source: "ZORQADE_GAME_SDK",
          action: "SHOW_AD",
          adType: type,
          requestId,
        },
        "*"
      );
    });
  }

  global.addEventListener("message", function (event) {
    const data = event.data;
    if (!data || data.source !== "ZORQADE_PORTAL" || data.action !== "AD_RESULT") return;
    const handler = pending.get(data.requestId);
    if (handler) {
      pending.delete(data.requestId);
      handler({
        type: data.adType,
        completed: Boolean(data.completed),
        rewarded: Boolean(data.rewarded),
      });
    }
  });

  global.ZorqadeSDK = {
    version: "1.0.0",
    showInterstitial: function () {
      return requestAd("interstitial");
    },
    showRewarded: function () {
      return requestAd("rewarded");
    },
    notifyReady: function () {
      if (global.parent && global.parent !== global) {
        global.parent.postMessage({ source: "ZORQADE_GAME_SDK", action: "GAME_READY" }, "*");
      }
    },
  };
})(window);
