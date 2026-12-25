import type { AppProps } from "next/app";
import Head from "next/head";
import { Manrope } from "next/font/google";
import { ThemeProvider } from "next-themes";
import "../styles/globals.css";
import "../styles/rich-text-editor.css";
import "../styles/color-picker.css";
import { AuthProvider } from "../contexts/AuthContext";
import type { PageWithLayout } from "../types/page";

// No 800: the wordmark asks for it and is drawn at 700, as in the emails
const manrope = Manrope({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

function MyApp({ Component, pageProps }: AppProps & { Component: PageWithLayout }) {
  const page = <Component {...pageProps} />;
  return (
    <AuthProvider>
      {/* defaultTheme stays "light": System is an explicit opt-in, so nobody's appearance changes without their action (zero drift - see standards.md) */}
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
        <Head>
          {/* On :root, not a wrapper, because menus and dialogs are drawn in document.body */}
          <style
            dangerouslySetInnerHTML={{
              __html: `:root{--font-manrope:${manrope.style.fontFamily}}`,
            }}
          />
          <title>{"Asetta | Know what's due. Know what you need."}</title>
          <meta
            name="description"
            content="Upload your course outlines and Asetta tracks every assessment, deadline and grade."
          />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta charSet="utf-8" />
          <link rel="icon" href="/images/favicon.ico" />
          <link rel="apple-touch-icon" sizes="180x180" href="/images/apple-touch-icon.png" />
          <link rel="icon" type="image/png" sizes="32x32" href="/images/favicon-32x32.png" />
          <link rel="icon" type="image/png" sizes="16x16" href="/images/favicon-16x16.png" />
          <link
            rel="icon"
            type="image/png"
            sizes="192x192"
            href="/images/android-chrome-192x192.png"
          />
          <link
            rel="icon"
            type="image/png"
            sizes="512x512"
            href="/images/android-chrome-512x512.png"
          />
          <meta name="theme-color" content="#ffffff" />
        </Head>
        <main>{Component.getLayout ? Component.getLayout(page) : page}</main>
      </ThemeProvider>
    </AuthProvider>
  );
}

export default MyApp;
