import { useEffect, useRef, useState } from 'react';

const DEFAULT_NAME = 'LearnOS';
const GOETHE_SPLASH_LINES = [
  '亲爱的朋友',
  '一切理论都是灰色的',
  '而生命之树常青',
];

export function SplashApp() {
  const [text, setText] = useState('');
  const [switching, setSwitching] = useState(false);
  const linesRef = useRef<string[]>([]);
  const indexRef = useRef(0);

  const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const mode = params.get('mode') || '';
  const installVersion = params.get('version') || '';

  useEffect(() => {
    let intervalTimer: ReturnType<typeof setInterval> | undefined;
    let transitionTimer: ReturnType<typeof setTimeout> | undefined;

    (async () => {
      let locale = 'zh';
      let name = DEFAULT_NAME;

      try {
        const hana = window.hana;
        const splashInfo = await hana?.getSplashInfo?.();

        if (splashInfo?.agentName) name = splashInfo.agentName;
        if (splashInfo?.locale?.startsWith('en')) locale = 'en';
      } catch {}

      if (mode === 'installing') {
        const data = await fetch(`./locales/${locale}.json`).then(r => r.json()).catch(() => null);
        const tpl = data?.splash?.installing
          || (locale === 'en'
            ? '{name} is updating to v{version}, please wait...'
            : '{name} 正在更新到 v{version}，请稍候...');
        setText(tpl.replaceAll('{name}', name).replaceAll('{version}', installVersion || ''));
        return;
      }

      linesRef.current = GOETHE_SPLASH_LINES;
      indexRef.current = 0;
      setText(GOETHE_SPLASH_LINES[0]);

      intervalTimer = setInterval(() => {
        indexRef.current = (indexRef.current + 1) % linesRef.current.length;
        setSwitching(true);
        transitionTimer = setTimeout(() => {
          setText(linesRef.current[indexRef.current]);
          setSwitching(false);
        }, 400);
      }, 3000);
    })();

    return () => {
      if (intervalTimer) clearInterval(intervalTimer);
      if (transitionTimer) clearTimeout(transitionTimer);
    };
  }, [mode, installVersion]);

  return (
    <div className="splash-container">
      <div className="splash-text-row">
        <p className={`splash-text${switching ? ' switching' : ''}`}>{text}</p>
      </div>
      <div className="splash-code">LEARNOS / BOOT</div>
    </div>
  );
}
