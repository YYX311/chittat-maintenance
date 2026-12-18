import React from "react";
import { Export, PlusSquare, DotsThreeVertical, DownloadSimple } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

export function useAppInstall() {
  const [request, setRequest] = useState(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const mode = window.matchMedia("(display-mode: standalone)");
    const update = () => setInstalled(mode.matches || navigator.standalone === true);
    const ready = event => {
      event.preventDefault();
      setRequest(event);
    };
    const done = () => { setRequest(null); setInstalled(true); };
    update();
    mode.addEventListener("change", update);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      mode.removeEventListener("change", update);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  async function install() {
    if (!request) return;
    setRequest(null);
    try {
      await request.prompt();
      await request.userChoice;
    } catch { /* Browser menu instructions remain available. */ }
  }
  return {installed, install: request ? install : null};
}

export function AppInstallControl({state, t}) {
  const [platform, setPlatform] = useState(() =>
    typeof navigator === "undefined" || /iP(ad|hone|od)/.test(navigator.userAgent) ||
    (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1) ? "ios" : "chrome");
  if (state.installed) return null;
  const ios = platform==="ios";
  const steps = ios ? [
    [<Export key="share"/>,t("用 Safari 打開系統，點「分享」。也可從頁面選單找到。","Open in Safari and tap Share, directly or in the page menu.")],
    [<PlusSquare key="add"/>,t("向下滑，選「加入主畫面」。","Scroll down and choose Add to Home Screen.")],
    [t("加入","Add"),t("如有「打開為網頁 App」，請開啟，再點「加入」。","Enable Open as Web App if shown, then tap Add.")]
  ] : [
    [<DotsThreeVertical key="menu"/>,t("在 Chrome 或 Edge 打開瀏覽器選單。","Open the menu in Chrome or Edge.")],
    [<DownloadSimple key="install"/>,t("找「加入主畫面」或「安裝應用程式」。","Find Add to Home screen or Install app.")],
    [t("安裝","Install"),t("按「安裝」或「新增」，從裝置上的圖示開啟。","Confirm Install or Add and open the new icon.")]
  ];
  return <details className="install-help">
    <summary>{t("加入主畫面","Add to home screen")}</summary>
    <div className="install-platform" role="group" aria-label={t("裝置","Device")}>
      <button type="button" aria-pressed={ios} onClick={()=>setPlatform("ios")}>iPhone / iPad</button>
      <button type="button" aria-pressed={!ios} onClick={()=>setPlatform("chrome")}>{t("Android / 電腦","Android / PC")}</button>
    </div>
    <ol className="install-steps">{steps.map(([image,copy],i)=><li key={i}>
      <figure aria-hidden="true"><b>{image}</b></figure><span>{i+1}. {copy}</span>
    </li>)}</ol>
    {!ios && state.install && <button type="button" className="ux-btn primary" onClick={state.install}>{t("立即安裝","Install now")}</button>}
  </details>;
}
