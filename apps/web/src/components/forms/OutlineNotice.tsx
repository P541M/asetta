import { MARKETING_URL } from "../../constants/links";

/**
 * Where an outline's text goes, under every outline drop zone and never in it: the file input
 * covers the whole zone, so a link inside couldn't be pressed.
 */
const OutlineNotice = ({ id }: { id: string }) => (
  <p id={id} className="mt-3 text-center text-meta text-balance text-muted-foreground">
    Read by Google&apos;s Gemini, which may keep and use the text. Remove personal details first.{" "}
    <a
      href={`${MARKETING_URL}/privacy#ai-processing`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-4"
    >
      Learn more<span className="sr-only"> about how Gemini uses outlines</span>
    </a>
  </p>
);

export default OutlineNotice;
