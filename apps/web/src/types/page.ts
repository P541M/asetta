import type { ReactElement, ReactNode } from "react";
import type { NextPage } from "next";

/**
 * A page inside a layout that outlives it: `_app` renders what `getLayout` returns, so two pages
 * with the same one keep it mounted, state and all, when the student goes from one to the other.
 */
export type PageWithLayout = NextPage & { getLayout?: (page: ReactElement) => ReactNode };
