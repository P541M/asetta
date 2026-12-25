import { Html, Head, Main, NextScript } from "next/document";
import { ACCENT_SCRIPT } from "../utils/theme";

export default function Document() {
  return (
    <Html lang="en">
      <Head />
      <body>
        <script dangerouslySetInnerHTML={{ __html: ACCENT_SCRIPT }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
