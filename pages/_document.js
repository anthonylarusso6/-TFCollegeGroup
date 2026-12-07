import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html>
      <Head>
        {/* Apply the saved light/dark theme synchronously, before first paint,
            so the page never flashes the dark base color on load or navigation. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(localStorage.getItem("tf_theme")==="light"){document.documentElement.setAttribute("data-theme","light");}}catch(e){}' +
              // Lite mode (still background, no frosted glass) for the rack and for older
              // iPads/iPhones (iOS 15 and below) or low-memory devices, set before first paint.
              'try{var u=navigator.userAgent||"",m=/OS (\\d+)_/.exec(u),v=m?+m[1]:99,mac=/Macintosh/.test(u)&&navigator.maxTouchPoints>1,sv=/Version\\/(\\d+)/.exec(u);if(mac&&sv)v=+sv[1];' +
              'if(location.pathname.indexOf("/rack")===0||v<16||(navigator.deviceMemory&&navigator.deviceMemory<=2)){document.documentElement.classList.add("tf-lite");}}catch(e){}',
          }}
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
